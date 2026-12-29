import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isImageGenAvailable } from './imageGenPrompt';
import {
  degradeImageGenTags,
  extractImageGenPrompts,
  fetchImageGenModels,
  generateImageFromPreset,
  getDefaultImageGenPreset,
  loadImageGenStore,
  normalizeImageGenBaseUrl,
  normalizeImageGenStore,
  resolveImageGenEndpoint,
  resolveImageModelsEndpoint,
  resolveImageSize,
  saveImageGenStore,
  type ImageGenPreset,
} from './imageGenPresets';

const preset = (overrides: Partial<ImageGenPreset> = {}): ImageGenPreset => ({
  id: 'preset-1',
  name: '测试预设',
  baseUrl: 'https://relay.example',
  apiKey: 'sk-test',
  model: 'gpt-image-1',
  size: '1:1',
  createdAt: 1,
  updatedAt: 1,
  ...overrides,
});

const memoryStorage = (): Storage => {
  const data = new Map<string, string>();
  return {
    get length() { return data.size; },
    clear: () => data.clear(),
    getItem: (key: string) => data.get(key) ?? null,
    key: (index: number) => Array.from(data.keys())[index] ?? null,
    removeItem: (key: string) => { data.delete(key); },
    setItem: (key: string, value: string) => { data.set(key, String(value)); },
  };
};

describe('生图端点与尺寸', () => {
  it('归一化根地址 / v1 / 完整端点', () => {
    expect(normalizeImageGenBaseUrl('https://api.openai.com')).toBe('https://api.openai.com/v1');
    expect(resolveImageGenEndpoint('https://api.openai.com')).toBe('https://api.openai.com/v1/images/generations');
    expect(resolveImageGenEndpoint('https://relay.example/v1/')).toBe('https://relay.example/v1/images/generations');
    expect(resolveImageGenEndpoint('https://relay.example/v1/images/generations')).toBe('https://relay.example/v1/images/generations');
    expect(resolveImageGenEndpoint('https://relay.example/proxy/v1/chat/completions')).toBe('https://relay.example/proxy/v1/images/generations');
    expect(resolveImageModelsEndpoint('https://relay.example/v1/models')).toBe('https://relay.example/v1/models');
    expect(resolveImageGenEndpoint('')).toBe('');
  });

  it('按模型适配常见尺寸比例', () => {
    expect(resolveImageSize(preset({ model: 'flux-schnell', size: '1:1' }))).toBe('1024x1024');
    expect(resolveImageSize(preset({ model: 'flux-schnell', size: '3:4' }))).toBe('768x1024');
    expect(resolveImageSize(preset({ model: 'flux-schnell', size: '16:9' }))).toBe('1536x864');
    expect(resolveImageSize(preset({ model: 'gpt-image-1', size: '3:4' }))).toBe('1024x1536');
    expect(resolveImageSize(preset({ model: 'gpt-image-1', size: '16:9' }))).toBe('1536x1024');
    expect(resolveImageSize(preset({ model: 'dall-e-3', size: '4:3' }))).toBe('1792x1024');
  });
});

describe('生图标签解析', () => {
  it('抽取单个和多个标签并清理正文', () => {
    const result = extractImageGenPrompts('看这里\n[[IMAGE_GEN: 一只橘猫坐在窗边]]\n\n[[IMAGE_GEN：雨夜霓虹街道]]\n晚安');
    expect(result.prompts).toEqual(['一只橘猫坐在窗边', '雨夜霓虹街道']);
    expect(result.cleanedContent).toBe('看这里\n\n晚安');
  });

  it('没有标签时原样返回，空描述不生成任务', () => {
    expect(extractImageGenPrompts('普通回复')).toEqual({ prompts: [], cleanedContent: '普通回复' });
    expect(extractImageGenPrompts('前[[IMAGE_GEN:   ]]后').prompts).toEqual([]);
  });

  it('无预设时标签降级为可读文字', () => {
    expect(degradeImageGenTags('在这里[[IMAGE_GEN: 海边日落]]')).toBe('在这里[图片：海边日落]');
  });
});

describe('生图预设本地存储', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', memoryStorage());
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('保存后读取默认预设，并可供提示词判断可用', () => {
    expect(isImageGenAvailable()).toBe(false);
    const saved = saveImageGenStore({
      presets: [preset(), preset({ id: 'preset-2', name: '第二个', baseUrl: 'https://second.example/v1' })],
      defaultPresetId: 'preset-2',
    });
    expect(saved.defaultPresetId).toBe('preset-2');
    expect(loadImageGenStore().presets).toHaveLength(2);
    expect(getDefaultImageGenPreset()?.name).toBe('第二个');
    expect(isImageGenAvailable()).toBe(true);
  });

  it('归一化坏数据、去重 id 并回退默认预设', () => {
    const normalized = normalizeImageGenStore({
      presets: [
        { id: 'dup', name: ' A ', baseUrl: ' https://a.example ', model: ' m1 ', size: 'bad' },
        { id: 'dup', name: 'B', baseUrl: 'https://b.example', model: 'm2', size: '16:9' },
        null,
      ],
      defaultPresetId: 'missing',
    });
    expect(normalized.presets).toHaveLength(2);
    expect(normalized.presets[0]).toMatchObject({ name: 'A', baseUrl: 'https://a.example', model: 'm1', size: '1:1' });
    expect(normalized.presets[0].id).not.toBe(normalized.presets[1].id);
    expect(normalized.presets[1].size).toBe('16:9');
    expect(normalized.defaultPresetId).toBe(normalized.presets[0].id);
  });

  it('损坏的本地数据按空配置处理', () => {
    localStorage.setItem('os_image_gen_presets', '{坏');
    expect(loadImageGenStore()).toEqual({ presets: [], defaultPresetId: null });
    expect(isImageGenAvailable()).toBe(false);
  });
});

describe('生图接口调用', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'info').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('兼容 b64_json 返回并发送标准 /v1/images/generations 请求', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      data: [{ b64_json: 'iVBORw0KGgo=' }],
    }), { status: 200, headers: { 'content-type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);

    const source = await generateImageFromPreset(preset(), '一只橘猫');
    expect(source).toBe('data:image/png;base64,iVBORw0KGgo=');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://relay.example/v1/images/generations');
    expect(init.method).toBe('POST');
    expect(JSON.parse(String(init.body))).toMatchObject({
      model: 'gpt-image-1',
      prompt: '一只橘猫',
      n: 1,
      size: '1024x1024',
    });
  });

  it('接口返回错误时保留服务端报错信息', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      error: { message: 'invalid api key' },
    }), { status: 401 })));
    await expect(generateImageFromPreset(preset(), '测试')).rejects.toThrow('invalid api key');
  });

  it('拉取模型列表并去重', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      data: [{ id: 'gpt-image-1' }, { id: 'flux-schnell' }, { id: 'gpt-image-1' }],
    }), { status: 200 })));
    await expect(fetchImageGenModels({ baseUrl: 'https://relay.example/v1', apiKey: 'sk' }))
      .resolves.toEqual(['gpt-image-1', 'flux-schnell']);
  });
});
