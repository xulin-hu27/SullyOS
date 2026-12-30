/**
 * 生图服务预设：本地存储、OpenAI 兼容 /v1/images/generations 调用、模型列表与连接测试。
 * 兼容根地址 / .../v1 / 完整端点三种 Base URL 写法，以及 b64_json / url 两种返回。
 */
import { fetchLlm } from './anthropicApi';
import { extractModelIds } from './modelList';
import { IMAGE_GEN_STORAGE_KEY } from './imageGenPrompt';
import { getBlobForRef, isBlobRef } from './blobRef';

export { IMAGE_GEN_STORAGE_KEY };
export const IMAGE_GEN_CHANGE_EVENT = 'sully-image-gen-presets-changed';
export const IMAGE_GEN_GLOBAL_PROMPT_STORAGE_KEY = 'os_image_gen_global_prompt';
export const IMAGE_GEN_GLOBAL_PROMPT_CHANGE_EVENT = 'sully-image-gen-global-prompt-changed';

/** 每次生图自动拼接的通用提示词。 */
export interface ImageGenGlobalPrompt {
  positive: string;
  negative: string;
}

export const EMPTY_IMAGE_GEN_GLOBAL_PROMPT: ImageGenGlobalPrompt = {
  positive: '',
  negative: '',
};

export type ImageGenAspectRatio = '1:1' | '3:4' | '4:3' | '16:9' | '9:16';

export interface ImageGenPreset {
  id: string;
  name: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  size: ImageGenAspectRatio;
  createdAt: number;
  updatedAt: number;
}

export interface ImageGenStore {
  presets: ImageGenPreset[];
  defaultPresetId: string | null;
}

export const IMAGE_GEN_SIZE_OPTIONS: ReadonlyArray<{
  value: ImageGenAspectRatio;
  label: string;
  hint: string;
  size: string;
}> = [
  { value: '1:1', label: '1:1', hint: '方形', size: '1024x1024' },
  { value: '3:4', label: '3:4', hint: '竖图', size: '768x1024' },
  { value: '4:3', label: '4:3', hint: '横图', size: '1024x768' },
  { value: '16:9', label: '16:9', hint: '宽屏', size: '1536x864' },
  { value: '9:16', label: '9:16', hint: '竖屏', size: '864x1536' },
];

export const DEFAULT_IMAGE_GEN_MODELS: readonly string[] = [
  'gpt-image-1',
  'gpt-image-1-mini',
  'dall-e-3',
  'flux-1.1-pro',
  'flux-schnell',
  'seedream-4.0',
  'gemini-2.5-flash-image',
  'qwen-image',
];

/** 全局匹配 [[IMAGE_GEN: 画面描述]]，兼容全角冒号。 */
const IMAGE_GEN_TAG_PATTERN = /\[\[IMAGE_GEN\s*[:：]\s*([\s\S]*?)\]\]/gi;

const isAspectRatio = (value: unknown): value is ImageGenAspectRatio =>
  typeof value === 'string' && IMAGE_GEN_SIZE_OPTIONS.some(option => option.value === value);

export function createImageGenPresetId(): string {
  return `imggen_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * 去掉用户可能粘贴的 /images/generations、/models、/chat/completions 尾巴并补 /v1。
 * 例如：https://api.openai.com → https://api.openai.com/v1；
 * https://relay.example/v1/images/generations → https://relay.example/v1。
 */
export function normalizeImageGenBaseUrl(input: string): string {
  let url = (input || '').trim().replace(/\/+$/, '');
  if (!url) return '';
  url = url.replace(/\/images\/generations$/i, '').replace(/\/chat\/completions$/i, '').replace(/\/models$/i, '');
  if (/\/v\d+(?:beta)?$/i.test(url)) return url;
  if (/\/v\d+(?:beta)?\/openai$/i.test(url)) return url;
  return `${url}/v1`;
}

export function resolveImageGenEndpoint(baseUrl: string): string {
  const base = normalizeImageGenBaseUrl(baseUrl);
  return base ? `${base}/images/generations` : '';
}

export function resolveImageModelsEndpoint(baseUrl: string): string {
  const base = normalizeImageGenBaseUrl(baseUrl);
  return base ? `${base}/models` : '';
}

/** 把比例映射成主流中转站/OpenAI 能接受的 size；gpt-image / dall-e-3 只接受各自的固定档。 */
export function resolveImageSize(preset: Pick<ImageGenPreset, 'size' | 'model'>): string {
  const model = (preset.model || '').toLowerCase();
  const ratio = isAspectRatio(preset.size) ? preset.size : '1:1';
  if (model.includes('gpt-image')) {
    if (ratio === '1:1') return '1024x1024';
    return ratio === '3:4' || ratio === '9:16' ? '1024x1536' : '1536x1024';
  }
  if (model.includes('dall-e-3') || model.includes('dalle-3') || model.includes('dalle3')) {
    if (ratio === '1:1') return '1024x1024';
    return ratio === '3:4' || ratio === '9:16' ? '1024x1792' : '1792x1024';
  }
  if (ratio === '1:1') return '1024x1024';
  if (ratio === '3:4') return '768x1024';
  if (ratio === '4:3') return '1024x768';
  if (ratio === '16:9') return '1536x864';
  return '864x1536';
}

export function validateImageGenPresetDraft(preset: Partial<ImageGenPreset> | null | undefined): string | null {
  if (!preset) return '请先填写生图预设';
  if (!String(preset.name || '').trim()) return '请填写预设名称';
  const baseUrl = String(preset.baseUrl || '').trim();
  if (!baseUrl) return '请填写 Base URL';
  if (!/^https?:\/\/[^\s/]+/i.test(baseUrl) || /\s/.test(baseUrl)) return 'Base URL 需以 http:// 或 https:// 开头';
  if (!String(preset.model || '').trim()) return '请填写或选择生图模型';
  return null;
}

/** 真正用于生图时的轻量校验（不要求预设名称）。 */
export function validateImageGenPresetForUse(preset: Partial<ImageGenPreset> | null | undefined): string | null {
  if (!preset) return '未配置生图预设';
  const baseUrl = String(preset.baseUrl || '').trim();
  if (!baseUrl || !/^https?:\/\/[^\s/]+/i.test(baseUrl)) return '生图预设的 Base URL 无效';
  if (!String(preset.model || '').trim()) return '生图预设未填写模型';
  return null;
}

export function normalizeImageGenStore(input: unknown): ImageGenStore {
  const rawPresets: unknown[] = Array.isArray(input)
    ? input
    : (input && typeof input === 'object' && Array.isArray((input as any).presets) ? (input as any).presets : []);
  const seen = new Set<string>();
  const presets: ImageGenPreset[] = [];
  for (const raw of rawPresets) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    let id = typeof item.id === 'string' && item.id.trim() ? item.id.trim() : createImageGenPresetId();
    while (seen.has(id)) id = createImageGenPresetId();
    seen.add(id);
    const rawSize = item.size ?? item.aspectRatio;
    const now = Date.now();
    presets.push({
      id,
      name: typeof item.name === 'string' ? item.name.trim() : '',
      baseUrl: typeof item.baseUrl === 'string' ? item.baseUrl.trim() : '',
      apiKey: typeof item.apiKey === 'string' ? item.apiKey.trim() : '',
      model: typeof item.model === 'string' ? item.model.trim() : '',
      size: isAspectRatio(rawSize) ? rawSize : '1:1',
      createdAt: typeof item.createdAt === 'number' && Number.isFinite(item.createdAt) ? item.createdAt : now,
      updatedAt: typeof item.updatedAt === 'number' && Number.isFinite(item.updatedAt) ? item.updatedAt : now,
    });
  }
  const wanted = input && typeof input === 'object' && typeof (input as any).defaultPresetId === 'string'
    ? (input as any).defaultPresetId
    : null;
  const defaultPresetId = presets.some(preset => preset.id === wanted) ? wanted : (presets[0]?.id ?? null);
  return { presets, defaultPresetId };
}

const storageOf = (): Storage | null => {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
};

export function loadImageGenStore(): ImageGenStore {
  const storage = storageOf();
  if (!storage) return { presets: [], defaultPresetId: null };
  try {
    const raw = storage.getItem(IMAGE_GEN_STORAGE_KEY);
    if (!raw) return { presets: [], defaultPresetId: null };
    return normalizeImageGenStore(JSON.parse(raw));
  } catch (err) {
    console.warn('[ImageGen] 本地生图预设读取失败，按空配置处理', err);
    return { presets: [], defaultPresetId: null };
  }
}

function emitImageGenChange(): void {
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new Event(IMAGE_GEN_CHANGE_EVENT));
    }
  } catch { /* 无 window 的环境（测试/Worker）不需要通知 */ }
}

export function subscribeImageGenStore(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(IMAGE_GEN_CHANGE_EVENT, listener);
  return () => window.removeEventListener(IMAGE_GEN_CHANGE_EVENT, listener);
}

export function saveImageGenStore(store: ImageGenStore): ImageGenStore {
  const normalized = normalizeImageGenStore(store);
  const storage = storageOf();
  if (!storage) throw new Error('当前环境无法写入本地存储');
  try {
    storage.setItem(IMAGE_GEN_STORAGE_KEY, JSON.stringify(normalized));
  } catch (err) {
    console.warn('[ImageGen] 保存生图预设失败', err);
    throw new Error('保存失败：本地存储空间不足或被禁用');
  }
  emitImageGenChange();
  return normalized;
}

export function normalizeImageGenGlobalPrompt(input: unknown): ImageGenGlobalPrompt {
  if (!input || typeof input !== 'object') return { ...EMPTY_IMAGE_GEN_GLOBAL_PROMPT };
  const item = input as Record<string, unknown>;
  return {
    positive: typeof item.positive === 'string' ? item.positive.trim() : '',
    negative: typeof item.negative === 'string' ? item.negative.trim() : '',
  };
}

export function loadImageGenGlobalPrompt(): ImageGenGlobalPrompt {
  const storage = storageOf();
  if (!storage) return { ...EMPTY_IMAGE_GEN_GLOBAL_PROMPT };
  try {
    const raw = storage.getItem(IMAGE_GEN_GLOBAL_PROMPT_STORAGE_KEY);
    if (!raw) return { ...EMPTY_IMAGE_GEN_GLOBAL_PROMPT };
    return normalizeImageGenGlobalPrompt(JSON.parse(raw));
  } catch (err) {
    console.warn('[ImageGen] 通用提示词读取失败，按空配置处理', err);
    return { ...EMPTY_IMAGE_GEN_GLOBAL_PROMPT };
  }
}

export function saveImageGenGlobalPrompt(input: Partial<ImageGenGlobalPrompt> | null | undefined): ImageGenGlobalPrompt {
  const normalized = normalizeImageGenGlobalPrompt(input);
  const storage = storageOf();
  if (!storage) throw new Error('当前环境无法写入本地存储');
  try {
    storage.setItem(IMAGE_GEN_GLOBAL_PROMPT_STORAGE_KEY, JSON.stringify(normalized));
  } catch (err) {
    console.warn('[ImageGen] 保存通用提示词失败', err);
    throw new Error('保存失败：本地存储空间不足或被禁用');
  }
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new Event(IMAGE_GEN_GLOBAL_PROMPT_CHANGE_EVENT));
    }
  } catch { /* 无 window 环境不需要通知 */ }
  return normalized;
}

/** 把通用正面/负面提示词与本次画面描述组合；正面接在描述后，负面交给接口的 negative_prompt 字段。 */
export function composeImageGenPrompt(
  prompt: string,
  globalPrompt: ImageGenGlobalPrompt = loadImageGenGlobalPrompt(),
): { prompt: string; negativePrompt: string } {
  const base = String(prompt || '').trim();
  const positive = String(globalPrompt?.positive || '').trim();
  const negativePrompt = String(globalPrompt?.negative || '').trim();
  return {
    prompt: positive ? `${base}, ${positive}` : base,
    negativePrompt,
  };
}

/** 把锁脸参考图（blobref 令牌 / data URL / 网址）解析成接口可提交的 data URL。 */
export async function resolveImageGenReferenceDataUrl(reference: string | undefined | null): Promise<string> {
  const raw = String(reference || '').trim();
  if (!raw) return '';
  if (raw.startsWith('data:image/')) return raw;
  if (isBlobRef(raw)) {
    const blob = await getBlobForRef(raw);
    if (!blob) throw new Error('人物锁脸参考图已丢失，请重新上传或选择');
    return await blobToDataUrl(blob);
  }
  if (/^(?:https?:)?\//i.test(raw)) {
    const local = await fetchRemoteImageAsDataUrl(raw, 45000);
    return local || raw;
  }
  return raw;
}

/** 当前默认且填写可用的生图预设；没有则返回 null。 */
export function getDefaultImageGenPreset(): ImageGenPreset | null {
  const store = loadImageGenStore();
  const preset = store.presets.find(item => item.id === store.defaultPresetId) ?? store.presets[0];
  if (!preset || validateImageGenPresetForUse(preset)) return null;
  return preset;
}

/** 从回复文本中抽出所有 [[IMAGE_GEN: 描述]]，并返回抹掉标签后的正文。 */
export function extractImageGenPrompts(content: string): { prompts: string[]; cleanedContent: string } {
  if (!content || !/\[\[IMAGE_GEN\s*[:：]/i.test(content)) {
    return { prompts: [], cleanedContent: content };
  }
  const prompts: string[] = [];
  const cleanedContent = content.replace(IMAGE_GEN_TAG_PATTERN, (_full, raw: string) => {
    const prompt = String(raw || '').replace(/\s+/g, ' ').trim();
    if (prompt) prompts.push(prompt);
    return '';
  }).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return { prompts, cleanedContent };
}

/** 没有可用的生图预设时，把标签降级成可读的文字占位，避免原文标签漏进气泡。 */
export function degradeImageGenTags(content: string): string {
  return content.replace(IMAGE_GEN_TAG_PATTERN, (_full, raw: string) => {
    const prompt = String(raw || '').replace(/\s+/g, ' ').trim();
    return prompt ? `[图片：${prompt}]` : '';
  });
}

function sniffImageMime(base64: string): string {
  if (base64.startsWith('/9j/')) return 'image/jpeg';
  if (base64.startsWith('iVBOR')) return 'image/png';
  if (base64.startsWith('UklGR')) return 'image/webp';
  if (base64.startsWith('R0lGOD')) return 'image/gif';
  return 'image/png';
}

function base64ToDataUrl(base64: string, mimeHint?: string): string {
  const raw = base64.trim();
  if (raw.startsWith('data:image/')) return raw;
  const compact = raw.replace(/\s+/g, '');
  return `data:${mimeHint || sniffImageMime(compact)};base64,${compact}`;
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  if (typeof FileReader !== 'undefined') {
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(reader.error || new Error('读取图片失败'));
      reader.readAsDataURL(blob);
    });
  }
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return `data:${blob.type || 'image/png'};base64,${btoa(binary)}`;
}

function tryJson(text: string): any {
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

function extractErrorMessage(json: any, text: string, status: number): string {
  const candidates = [
    json?.error?.message,
    json?.error?.msg,
    json?.error,
    json?.message,
    json?.msg,
    typeof json === 'string' ? json : '',
  ];
  const found = candidates.find(item => typeof item === 'string' && item.trim());
  if (found) return String(found).trim().slice(0, 300);
  const plain = (text || '').trim();
  if (plain && !plain.startsWith('<')) return plain.slice(0, 300);
  return `HTTP ${status}`;
}

interface ImageWireResult {
  b64?: string;
  url?: string;
}

function pickImageResult(json: any): ImageWireResult | null {
  const firstString = (...values: unknown[]): string | undefined => {
    for (const value of values) {
      if (typeof value === 'string' && value.trim()) return value.trim();
    }
    return undefined;
  };
  const readItem = (raw: unknown): ImageWireResult | null => {
    if (typeof raw === 'string') {
      const value = raw.trim();
      if (!value) return null;
      if (value.startsWith('data:image/')) return { url: value };
      if (/^https?:\/\//i.test(value)) return { url: value };
      if (value.length > 64) return { b64: value };
      return null;
    }
    if (!raw || typeof raw !== 'object') return null;
    const item = raw as Record<string, any>;
    const b64 = firstString(item.b64_json, item.b64, item.base64, item.image_base64, item.imageBase64);
    if (b64) return { b64 };
    const imageUrl = typeof item.image_url === 'string' ? item.image_url : item.image_url?.url;
    const url = firstString(item.url, imageUrl, item.image);
    if (url) return url.startsWith('data:image/') || /^https?:\/\//i.test(url) ? { url } : { b64: url };
    return null;
  };

  const buckets = [json?.data, json?.images, json?.output, json?.result, json?.data?.images];
  for (const bucket of buckets) {
    if (Array.isArray(bucket)) {
      for (const raw of bucket) {
        const found = readItem(raw);
        if (found) return found;
      }
    } else if (bucket && typeof bucket === 'object' && !Array.isArray(bucket)) {
      // 兼容 { data: { images: [...] } } / { data: { b64_json } } 这类中转站变体
      const nested = (bucket as any).images ?? (bucket as any).data;
      if (nested !== undefined) {
        const found = readItem(nested) ?? (Array.isArray(nested) ? nested.map(readItem).find(Boolean) : null);
        if (found) return found;
      }
      const found = readItem(bucket);
      if (found) return found;
    }
  }
  return readItem(json);
}

async function fetchRemoteImageAsDataUrl(url: string, timeoutMs = 60000): Promise<string | null> {
  if (url.startsWith('data:image/')) return url;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : undefined;
  try {
    const response = await fetch(url, { signal: controller?.signal });
    if (!response.ok) return null;
    const blob = await response.blob();
    if (!blob.size) return null;
    return await blobToDataUrl(blob);
  } catch (err) {
    console.warn('[ImageGen] 下载远程图片失败，将尝试让接口直接返回 base64', err);
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export interface ImageGenCallOptions {
  signal?: AbortSignal;
  meta?: { appId?: string; appName?: string; charId?: string; charName?: string; purpose?: string };
  timeoutMs?: number;
  /** 人物锁脸参考图：blobref 令牌 / data URL / 图片地址；由调用方按角色设置传入 */
  referenceImage?: string;
}

async function requestImageOnce(
  preset: ImageGenPreset,
  prompt: string,
  negativePrompt: string,
  referenceImage: string,
  responseFormat: 'b64_json' | undefined,
  options: ImageGenCallOptions,
): Promise<ImageWireResult> {
  const endpoint = resolveImageGenEndpoint(preset.baseUrl);
  if (!endpoint) throw new Error('生图预设未填写 Base URL');
  const buildBody = (includeNegative: boolean): Record<string, unknown> => {
    const body: Record<string, unknown> = {
      model: preset.model.trim(),
      prompt,
      n: 1,
      size: resolveImageSize(preset),
    };
    if (responseFormat) body.response_format = responseFormat;
    if (includeNegative && negativePrompt) body.negative_prompt = negativePrompt;
    if (referenceImage) body.image = referenceImage;
    return body;
  };
  let body = buildBody(true);

  const timeoutMs = options.timeoutMs ?? 180000;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  let timedOut = false;
  const timer = controller ? setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs) : undefined;
  const onOuterAbort = () => controller?.abort();
  if (controller && options.signal) {
    if (options.signal.aborted) controller.abort();
    else options.signal.addEventListener('abort', onOuterAbort, { once: true });
  }
  let status: number | undefined;
  let reported: Error | null = null;
  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      const response = await fetchLlm(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${preset.apiKey.trim() || 'sk-none'}`,
        },
        body: JSON.stringify(body),
        signal: controller?.signal,
        __sullyMeta: { appId: 'chat', appName: '消息', purpose: '生图', ...(options.meta || {}) },
      } as RequestInit);
      status = response.status;
      const text = await response.text();
      const json = tryJson(text);
      if (!response.ok) {
        const detail = extractErrorMessage(json, text, response.status);
        // 一些 OpenAI 官方/严格接口不认识 negative_prompt，去掉后再试一次；仍失败才报错
        if (
          attempt === 0
          && negativePrompt
          && body.negative_prompt
          && response.status === 400
          && /negative[_ -]?prompt|unrecognized|unknown|unsupported|not support|extra input|additional propert/i.test(detail)
        ) {
          console.warn('[ImageGen] 接口不接受 negative_prompt，去掉后重试', {
            host: safeHost(endpoint), model: preset.model, detail,
          });
          body = buildBody(false);
          continue;
        }
        const finalDetail = referenceImage && [400, 404, 415, 422].includes(response.status)
          ? `当前生图接口不支持人物锁脸参考图或拒绝了参考图请求：${detail}`
          : detail;
        console.warn('[ImageGen] 生图接口返回错误', {
          host: safeHost(endpoint), model: preset.model, status: response.status, detail: finalDetail,
        });
        reported = new Error(finalDetail);
        throw reported;
      }
      const picked = pickImageResult(json);
      if (!picked) {
        console.warn('[ImageGen] 生图接口响应里没有图片数据', { host: safeHost(endpoint), model: preset.model });
        reported = new Error('接口已响应，但没有返回图片数据');
        throw reported;
      }
      return picked;
    }
    throw reported || new Error('接口没有返回图片数据');
  } catch (err: any) {
    if (reported) throw reported;
    const reason = timedOut ? `请求超时（${Math.round(timeoutMs / 1000)} 秒）`
      : options.signal?.aborted ? '已取消'
        : err?.name === 'AbortError' ? '请求已取消或超时'
          : `网络请求失败：${err?.message || '请检查 Base URL 或网络'}`;
    console.warn('[ImageGen] 生图请求没有成功', { host: safeHost(endpoint), model: preset.model, status, reason });
    throw new Error(reason);
  } finally {
    if (timer) clearTimeout(timer);
    options.signal?.removeEventListener('abort', onOuterAbort);
  }
}

function safeHost(url: string): string {
  try { return new URL(url).host; } catch { return ''; }
}

/**
 * 调用生图接口并返回可用于消息/相册的图片地址。
 * 优先生成 data URL（随后由调用方转成 blobref 存入 blob_assets）；仅在远程图无法下载时保留 http 外链。
 */
export async function generateImageFromPreset(
  preset: ImageGenPreset,
  prompt: string,
  options: ImageGenCallOptions = {},
): Promise<string> {
  const cleanPrompt = String(prompt || '').trim();
  if (!cleanPrompt) throw new Error('画面描述为空');
  const invalid = validateImageGenPresetForUse(preset);
  if (invalid) throw new Error(invalid);

  const started = Date.now();
  const { prompt: finalPrompt, negativePrompt } = composeImageGenPrompt(cleanPrompt);
  const referenceImage = await resolveImageGenReferenceDataUrl(options.referenceImage);
  const first = await requestImageOnce(preset, finalPrompt, negativePrompt, referenceImage, undefined, options);
  if (first.b64) {
    const source = base64ToDataUrl(first.b64);
    console.info('[ImageGen] 生图完成', { model: preset.model, size: resolveImageSize(preset), ms: Date.now() - started });
    return source;
  }
  if (first.url) {
    if (first.url.startsWith('data:image/')) return first.url;
    const local = await fetchRemoteImageAsDataUrl(first.url, Math.min(options.timeoutMs ?? 60000, 60000));
    if (local) {
      console.info('[ImageGen] 生图完成', { model: preset.model, size: resolveImageSize(preset), ms: Date.now() - started });
      return local;
    }
    // 远程地址下载常被 CORS 拦住：请求接口直接返回 b64_json（dall-e / 部分中转站支持）
    console.warn('[ImageGen] 图片外链无法下载，改用 b64_json 重试', { host: safeHost(preset.baseUrl) });
    try {
      const second = await requestImageOnce(preset, finalPrompt, negativePrompt, referenceImage, 'b64_json', options);
      if (second.b64) return base64ToDataUrl(second.b64);
      if (second.url) {
        if (second.url.startsWith('data:image/')) return second.url;
        const localRetry = await fetchRemoteImageAsDataUrl(second.url, 30000);
        if (localRetry) return localRetry;
        return second.url;
      }
    } catch (retryErr: any) {
      if (options.signal?.aborted) throw retryErr;
      console.warn('[ImageGen] b64_json 重试失败，保留远程图片地址', retryErr?.message || retryErr);
    }
    return first.url;
  }
  throw new Error('接口没有返回图片数据');
}

/** 测试连接：真实发一次最小生图请求，返回可直接预览的图片地址。 */
export async function testImageGenPreset(
  preset: ImageGenPreset,
  options: ImageGenCallOptions = {},
): Promise<{ source: string; ms: number }> {
  const started = Date.now();
  const source = await generateImageFromPreset(
    preset,
    'A simple red circle centered on a clean white background, flat minimal illustration.',
    { ...options, timeoutMs: options.timeoutMs ?? 120000, meta: { appId: 'settings', appName: '设置', purpose: '测试生图连接', ...(options.meta || {}) } },
  );
  return { source, ms: Date.now() - started };
}

/** 拉取 OpenAI 兼容 /models 列表；不兼容的站点会抛错，由调用方提示手动输入。 */
export async function fetchImageGenModels(input: { baseUrl: string; apiKey?: string }): Promise<string[]> {
  const endpoint = resolveImageModelsEndpoint(input.baseUrl);
  if (!endpoint) throw new Error('请先填写 Base URL');
  let response: Response;
  try {
    response = await fetchLlm(endpoint, {
      headers: { Authorization: `Bearer ${(input.apiKey || '').trim() || 'sk-none'}` },
      __sullyMeta: { appId: 'settings', appName: '设置', purpose: '获取生图模型列表' },
    } as RequestInit);
  } catch (err: any) {
    const reason = err?.message || '网络错误';
    console.warn('[ImageGen] 获取模型列表请求失败', { host: safeHost(endpoint), reason });
    throw new Error(reason);
  }
  const text = await response.text();
  const json = tryJson(text);
  if (!response.ok) {
    const detail = extractErrorMessage(json, text, response.status);
    console.warn('[ImageGen] 获取模型列表接口返回错误', { host: safeHost(endpoint), status: response.status, detail });
    throw new Error(detail);
  }
  return extractModelIds(json);
}
