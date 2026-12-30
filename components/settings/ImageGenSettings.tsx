import React, { useEffect, useMemo, useState } from 'react';
import { useOS } from '../../context/OSContext';
import {
  DEFAULT_IMAGE_GEN_MODELS,
  IMAGE_GEN_SIZE_OPTIONS,
  createImageGenPresetId,
  fetchImageGenModels,
  loadImageGenGlobalPrompt,
  loadImageGenStore,
  resolveImageSize,
  saveImageGenGlobalPrompt,
  saveImageGenStore,
  subscribeImageGenStore,
  testImageGenPreset,
  validateImageGenPresetDraft,
  type ImageGenAspectRatio,
  type ImageGenGlobalPrompt,
  type ImageGenPreset,
  type ImageGenStore,
} from '../../utils/imageGenPresets';
import {
  FIELD_CLASS,
  FIELD_HELP_CLASS,
  FIELD_LABEL_CLASS,
  INLINE_BUTTON_CLASS,
} from '../os/fieldStyles';
import { ApiInput } from './ApiInput';
import SearchField from '../os/SearchField';

type StatusTone = 'info' | 'success' | 'error';

const hostOf = (url: string): string => {
  try { return new URL(url).host; } catch { return ''; }
};

const emptyPreset = (): ImageGenPreset => {
  const now = Date.now();
  return {
    id: createImageGenPresetId(),
    name: '',
    baseUrl: '',
    apiKey: '',
    model: '',
    size: '1:1',
    createdAt: now,
    updatedAt: now,
  };
};

const initialDraft = (store: ImageGenStore): ImageGenPreset | null => {
  const preset = store.presets.find(item => item.id === store.defaultPresetId) ?? store.presets[0];
  return preset ? { ...preset } : null;
};

/**
 * 设置页「生图服务」模块：多预设的新建 / 编辑 / 切换、模型搜索、尺寸比例、连接测试。
 * 数据存 localStorage（os_image_gen_presets），聊天后处理管线直接读取默认预设。
 */
export default function ImageGenSettings() {
  const { addToast } = useOS();
  const [store, setStore] = useState<ImageGenStore>(() => loadImageGenStore());
  const [draft, setDraft] = useState<ImageGenPreset | null>(() => initialDraft(loadImageGenStore()));
  const [isNew, setIsNew] = useState(false);
  const [status, setStatus] = useState<{ tone: StatusTone; text: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const [testPreview, setTestPreview] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [showModelPanel, setShowModelPanel] = useState(false);
  const [models, setModels] = useState<string[]>([]);
  const [modelQuery, setModelQuery] = useState('');
  const [loadingModels, setLoadingModels] = useState(false);
  const [modelsStatus, setModelsStatus] = useState('');
  const [globalPrompt, setGlobalPrompt] = useState<ImageGenGlobalPrompt>(() => loadImageGenGlobalPrompt());
  const [savingGlobalPrompt, setSavingGlobalPrompt] = useState(false);
  const [globalPromptStatus, setGlobalPromptStatus] = useState<{ tone: StatusTone; text: string } | null>(null);

  useEffect(() => subscribeImageGenStore(() => {
    const next = loadImageGenStore();
    setStore(next);
    setDraft(current => {
      if (!current) return initialDraft(next);
      const fresh = next.presets.find(item => item.id === current.id);
      return fresh ? { ...fresh } : initialDraft(next);
    });
  }), []);

  const modelChoices = useMemo(() => {
    const source = models.length > 0 ? models : [...DEFAULT_IMAGE_GEN_MODELS];
    const query = modelQuery.trim().toLowerCase();
    const unique = Array.from(new Set(source));
    return query ? unique.filter(name => name.toLowerCase().includes(query)) : unique;
  }, [models, modelQuery]);

  const resetTransient = () => {
    setStatus(null);
    setTestPreview(null);
    setShowModelPanel(false);
    setModelQuery('');
    setModelsStatus('');
    setDeletingId(null);
  };

  const updateDraft = (patch: Partial<ImageGenPreset>) => {
    setDraft(current => (current ? { ...current, ...patch } : current));
    setStatus(null);
    setTestPreview(null);
  };

  const selectPresetForEdit = (preset: ImageGenPreset) => {
    setDraft({ ...preset });
    setIsNew(false);
    setModels([]);
    resetTransient();
  };

  const startNewPreset = () => {
    setDraft(emptyPreset());
    setIsNew(true);
    setModels([]);
    resetTransient();
  };

  const setDefaultPreset = (preset: ImageGenPreset) => {
    try {
      const saved = saveImageGenStore({ ...store, defaultPresetId: preset.id });
      setStore(saved);
      const fresh = saved.presets.find(item => item.id === preset.id);
      if (fresh) setDraft({ ...fresh });
      setIsNew(false);
      resetTransient();
      addToast(`已切换默认生图预设：${preset.name || '未命名预设'}`, 'success');
    } catch (err: any) {
      const message = err?.message || '保存失败';
      setStatus({ tone: 'error', text: message });
      addToast(message, 'error');
    }
  };

  const saveDraft = () => {
    if (!draft) return;
    const problem = validateImageGenPresetDraft(draft);
    if (problem) {
      setStatus({ tone: 'error', text: problem });
      return;
    }
    setSaving(true);
    try {
      const now = Date.now();
      const normalized: ImageGenPreset = {
        ...draft,
        name: draft.name.trim(),
        baseUrl: draft.baseUrl.trim().replace(/\/+$/, ''),
        apiKey: draft.apiKey.trim(),
        model: draft.model.trim(),
        updatedAt: now,
      };
      const exists = store.presets.some(item => item.id === normalized.id);
      const nextPresets = exists
        ? store.presets.map(item => (item.id === normalized.id ? normalized : item))
        : [...store.presets, normalized];
      const nextStore: ImageGenStore = {
        presets: nextPresets,
        // 新建的预设直接设为当前使用；编辑现有预设不改变当前选择
        defaultPresetId: isNew || !store.presets.some(item => item.id === store.defaultPresetId)
          ? normalized.id
          : store.defaultPresetId,
      };
      const saved = saveImageGenStore(nextStore);
      const fresh = saved.presets.find(item => item.id === normalized.id) || normalized;
      setStore(saved);
      setDraft({ ...fresh });
      setIsNew(false);
      setStatus({ tone: 'success', text: isNew ? '已保存并设为当前默认生图预设' : '已保存修改' });
      addToast('生图预设已保存', 'success');
    } catch (err: any) {
      const message = err?.message || '保存失败';
      setStatus({ tone: 'error', text: message });
      addToast(message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const deleteDraftPreset = () => {
    if (!draft) return;
    try {
      const remaining = store.presets.filter(item => item.id !== draft.id);
      const nextDefault = store.defaultPresetId === draft.id
        ? (remaining[0]?.id ?? null)
        : store.defaultPresetId;
      const saved = saveImageGenStore({ presets: remaining, defaultPresetId: nextDefault });
      setStore(saved);
      setDraft(initialDraft(saved));
      setIsNew(false);
      resetTransient();
      addToast('生图预设已删除', 'info');
    } catch (err: any) {
      const message = err?.message || '删除失败';
      setStatus({ tone: 'error', text: message });
      addToast(message, 'error');
    }
  };

  const fetchModels = async () => {
    if (!draft) return;
    if (!/^https?:\/\/[^\s/]+/i.test(draft.baseUrl.trim())) {
      setModelsStatus('请先填写以 http:// 或 https:// 开头的 Base URL');
      return;
    }
    setLoadingModels(true);
    setModelsStatus('正在获取模型列表…');
    try {
      const list = await fetchImageGenModels({ baseUrl: draft.baseUrl, apiKey: draft.apiKey });
      setModels(list);
      setModelsStatus(list.length
        ? `获取到 ${list.length} 个模型，可搜索或点击选择；也可以直接手动输入`
        : '接口没有返回模型列表，下面是常用模型，可直接手动输入');
    } catch (err: any) {
      setModels([]);
      const reason = err?.message || '请检查地址或密钥';
      setModelsStatus(`获取模型列表失败：${reason}；可手动输入模型名称`);
      console.warn('[ImageGen] 设置页获取模型列表失败', err);
    } finally {
      setLoadingModels(false);
    }
  };

  const openModelPicker = () => {
    setShowModelPanel(true);
    if (!loadingModels && models.length === 0) void fetchModels();
  };

  const testConnection = async () => {
    if (!draft || testing) return;
    const problem = validateImageGenPresetDraft(draft);
    if (problem) {
      setStatus({ tone: 'error', text: problem });
      return;
    }
    setTesting(true);
    setTestPreview(null);
    setStatus({ tone: 'info', text: '正在测试生图连接，会真实生成一张测试图片…' });
    try {
      const result = await testImageGenPreset(draft);
      setTestPreview(result.source);
      setStatus({ tone: 'success', text: `连接成功：${draft.model.trim()} · ${resolveImageSize(draft)} · ${(result.ms / 1000).toFixed(1)}s` });
      addToast('生图连接测试成功', 'success');
    } catch (err: any) {
      const reason = err?.message || '请检查 Base URL、API Key 与模型';
      setStatus({ tone: 'error', text: `连接失败：${reason}` });
      addToast(`生图连接测试失败：${reason}`, 'error');
    } finally {
      setTesting(false);
    }
  };

  const updateGlobalPrompt = (patch: Partial<ImageGenGlobalPrompt>) => {
    setGlobalPrompt(current => ({ ...current, ...patch }));
    setGlobalPromptStatus(null);
  };

  const saveGlobalPrompt = () => {
    if (savingGlobalPrompt) return;
    setSavingGlobalPrompt(true);
    try {
      const saved = saveImageGenGlobalPrompt(globalPrompt);
      setGlobalPrompt(saved);
      setGlobalPromptStatus({ tone: 'success', text: '通用提示词已保存，之后每次生图都会自动拼接' });
      addToast('通用提示词已保存', 'success');
    } catch (err: any) {
      const message = err?.message || '保存失败';
      setGlobalPromptStatus({ tone: 'error', text: message });
      addToast(message, 'error');
    } finally {
      setSavingGlobalPrompt(false);
    }
  };

  const activeId = store.defaultPresetId;
  const toneClass = status?.tone === 'error'
    ? 'bg-red-50 text-red-700'
    : status?.tone === 'success'
      ? 'bg-emerald-50 text-emerald-700'
      : 'bg-slate-50 text-slate-600';

  return (
    <div className="mt-4 space-y-3 border-t border-slate-100 pt-4" data-image-gen-settings>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-sm font-medium text-slate-700">生图服务</div>
          <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
            兼容 OpenAI <span className="font-mono">/v1/images/generations</span> 及主流中转站。配置后角色可在聊天中用 <span className="font-mono">[[IMAGE_GEN: 画面描述]]</span> 发送真实生成的图片。
          </p>
        </div>
        <button type="button" onClick={startNewPreset} className={INLINE_BUTTON_CLASS}>＋ 新建预设</button>
      </div>

      {store.presets.length === 0 && !draft ? (
        <div className="rounded-2xl bg-slate-50 px-4 py-4 text-xs leading-relaxed text-slate-500">
          还没有生图预设。点击右上角「新建预设」，填写 Base URL、API Key 和模型后即可在聊天里生图。
        </div>
      ) : (
        <div className="space-y-2">
          {store.presets.map(preset => {
            const active = preset.id === activeId;
            const editing = draft?.id === preset.id && !isNew;
            const host = hostOf(preset.baseUrl);
            return (
              <div
                key={preset.id}
                className={`flex items-center gap-2 rounded-2xl border px-3 py-2.5 transition ${editing ? 'border-primary/60 bg-primary/5' : 'border-slate-200/80 bg-white'}`}
              >
                <button
                  type="button"
                  className="min-w-0 flex-1 text-left"
                  aria-label={`编辑生图预设 ${preset.name || '未命名预设'}`}
                  aria-pressed={editing}
                  onClick={() => selectPresetForEdit(preset)}
                >
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-sm font-semibold text-slate-700">{preset.name || '未命名预设'}</span>
                    {active && <span className="shrink-0 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">当前使用</span>}
                  </span>
                  <span className="mt-0.5 block truncate text-[11px] text-slate-500">
                    {preset.model || '未填写模型'} · {preset.size} · {host || '未填写地址'}
                  </span>
                </button>
                {!active && (
                  <button
                    type="button"
                    onClick={() => setDefaultPreset(preset)}
                    className="min-h-[36px] shrink-0 rounded-xl bg-slate-100 px-3 text-xs font-bold text-slate-600 transition-colors hover:bg-slate-200"
                  >
                    设为当前
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {draft && (
        <div className="space-y-3 rounded-2xl border border-slate-200/80 bg-white p-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="text-[11px] font-bold tracking-[0.12em] text-slate-500">
              {isNew ? '新建生图预设' : '编辑生图预设'}
            </div>
            {!isNew && (
              deletingId === draft.id ? (
                <div className="flex items-center gap-3 text-xs">
                  <button type="button" onClick={deleteDraftPreset} className="font-bold text-red-600">确认删除</button>
                  <button type="button" onClick={() => setDeletingId(null)} className="text-slate-500">取消</button>
                </div>
              ) : (
                <button type="button" onClick={() => setDeletingId(draft.id)} className="text-xs font-bold text-slate-400">删除</button>
              )
            )}
          </div>

          <label className="block">
            <span className={FIELD_LABEL_CLASS}>预设名称</span>
            <ApiInput
              className={FIELD_CLASS}
              value={draft.name}
              onChange={event => updateDraft({ name: event.target.value })}
              placeholder="例如：OpenAI 官方 / 中转站生图"
            />
          </label>

          <label className="block">
            <span className={FIELD_LABEL_CLASS}>Base URL</span>
            <ApiInput
              className={FIELD_CLASS}
              value={draft.baseUrl}
              onChange={event => updateDraft({ baseUrl: event.target.value })}
              placeholder="https://api.openai.com/v1 或中转站地址"
            />
            <span className={FIELD_HELP_CLASS}>支持根地址、以 /v1 结尾的地址或完整 /images/generations 地址。</span>
          </label>

          <label className="block">
            <span className={FIELD_LABEL_CLASS}>API Key</span>
            <ApiInput
              className={FIELD_CLASS}
              type="password"
              value={draft.apiKey}
              onChange={event => updateDraft({ apiKey: event.target.value })}
              placeholder="sk-...（本地中转站可留空）"
            />
          </label>

          <div>
            <label className={FIELD_LABEL_CLASS} htmlFor="image-gen-model-input">模型</label>
            <div className="flex items-center gap-2">
              <ApiInput
                id="image-gen-model-input"
                className={FIELD_CLASS}
                value={draft.model}
                onChange={event => updateDraft({ model: event.target.value })}
                placeholder="如 gpt-image-1 / dall-e-3 / flux-schnell"
              />
              <button type="button" onClick={openModelPicker} className={INLINE_BUTTON_CLASS}>
                {loadingModels ? '获取中…' : '选择模型'}
              </button>
            </div>
            {showModelPanel && (
              <div className="mt-2 space-y-2 rounded-2xl bg-slate-50 p-2.5">
                <SearchField
                  aria-label="搜索生图模型"
                  value={modelQuery}
                  onChange={setModelQuery}
                  placeholder="搜索模型名称"
                />
                <div className="flex items-center justify-between gap-2">
                  <span className="min-w-0 flex-1 text-[11px] leading-relaxed text-slate-500">{modelsStatus || '点「获取模型」可拉取接口实际模型列表，也可以直接在上方手动输入。'}</span>
                  <button type="button" onClick={() => void fetchModels()} disabled={loadingModels} className="shrink-0 text-xs font-bold text-primary-text disabled:opacity-50">
                    {loadingModels ? '获取中…' : models.length ? '重新获取' : '获取模型'}
                  </button>
                </div>
                <div className="max-h-44 overflow-y-auto rounded-xl bg-white p-1 ring-1 ring-slate-200/80">
                  {modelChoices.length > 0 ? modelChoices.map(name => (
                    <button
                      key={name}
                      type="button"
                      onClick={() => {
                        updateDraft({ model: name });
                        setShowModelPanel(false);
                      }}
                      className={`block w-full truncate rounded-lg px-2.5 py-2 text-left text-xs font-medium transition-colors ${name === draft.model ? 'bg-primary/10 text-primary-text' : 'text-slate-600 hover:bg-slate-50'}`}
                    >
                      {name}
                    </button>
                  )) : (
                    <div className="px-2.5 py-3 text-xs text-slate-400">没有匹配的模型，可直接在上方手动输入</div>
                  )}
                </div>
                {models.length === 0 && (
                  <p className="text-[11px] leading-relaxed text-slate-400">当前显示常用模型；获取成功后会替换为接口返回的列表。</p>
                )}
              </div>
            )}
          </div>

          <div>
            <span className={FIELD_LABEL_CLASS}>图像尺寸</span>
            <div className="grid grid-cols-5 gap-2" role="group" aria-label="图像尺寸">
              {IMAGE_GEN_SIZE_OPTIONS.map(option => {
                const selected = draft.size === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => updateDraft({ size: option.value as ImageGenAspectRatio })}
                    className={`rounded-xl px-1 py-2 text-center transition ${selected ? 'bg-primary-fill text-on-primary' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                  >
                    <span className="block text-xs font-bold">{option.value}</span>
                    <span className="mt-0.5 block text-[10px] opacity-70">{option.hint}</span>
                  </button>
                );
              })}
            </div>
            <p className={FIELD_HELP_CLASS}>实际请求尺寸：{resolveImageSize(draft)}（不同模型会自动适配最接近的尺寸档）</p>
          </div>

          {status && (
            <div className={`whitespace-pre-line rounded-2xl px-3 py-2 text-xs leading-relaxed ${toneClass}`}>{status.text}</div>
          )}
          {testPreview && (
            <div className="flex items-center gap-3 rounded-2xl bg-slate-50 p-2.5">
              <img src={testPreview} alt="生图测试预览" className="h-20 w-20 shrink-0 rounded-xl border border-slate-200 object-cover" />
              <span className="text-xs leading-relaxed text-slate-500">测试图片已生成。把它保存为当前默认预设后，角色就能在聊天里用 <span className="font-mono">[[IMAGE_GEN: ...]]</span> 发图了。</span>
            </div>
          )}

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void testConnection()}
              disabled={testing || saving}
              className="min-h-[44px] flex-1 rounded-2xl bg-slate-100 px-3 text-xs font-bold text-slate-600 transition-colors hover:bg-slate-200 disabled:opacity-50"
            >
              {testing ? '测试中…' : '测试连接'}
            </button>
            <button
              type="button"
              onClick={saveDraft}
              disabled={saving || testing}
              className="min-h-[44px] flex-1 rounded-2xl bg-primary-fill px-3 text-xs font-bold text-on-primary transition-colors hover:bg-primary-fill-focus disabled:opacity-50"
            >
              {saving ? '保存中…' : isNew ? '保存预设' : '保存修改'}
            </button>
          </div>
          <p className="text-[11px] leading-relaxed text-slate-400">保存后即可在聊天中使用；当前「设为当前」的预设会作为默认生图服务。测试连接会真实请求一次生图接口。</p>
        </div>
      )}

      <div className="space-y-3 rounded-2xl border border-slate-200/80 bg-white p-3.5" data-image-gen-global-prompt>
        <div>
          <div className="text-[11px] font-bold tracking-[0.12em] text-slate-500">通用提示词</div>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">
            保存后每次生图都会自动拼接：正面提示词追加在画面描述之后，负面提示词通过接口的 negative_prompt 字段发送；不支持的接口会自动去掉该字段重试。
          </p>
        </div>
        <label className="block" htmlFor="image-gen-positive-prompt">
          <span className={FIELD_LABEL_CLASS}>正面提示词</span>
          <textarea
            id="image-gen-positive-prompt"
            className={`${FIELD_CLASS} min-h-[92px] resize-y`}
            value={globalPrompt.positive}
            onChange={event => updateGlobalPrompt({ positive: event.target.value })}
            placeholder="例如：masterpiece, best quality, soft lighting, film photograph"
          />
          <span className={FIELD_HELP_CLASS}>每次生图时自动接在画面描述后面，留空则不追加。</span>
        </label>
        <label className="block" htmlFor="image-gen-negative-prompt">
          <span className={FIELD_LABEL_CLASS}>负面提示词</span>
          <textarea
            id="image-gen-negative-prompt"
            className={`${FIELD_CLASS} min-h-[92px] resize-y`}
            value={globalPrompt.negative}
            onChange={event => updateGlobalPrompt({ negative: event.target.value })}
            placeholder="例如：lowres, blurry, deformed hands, extra fingers, text, watermark"
          />
          <span className={FIELD_HELP_CLASS}>发送给支持负面提示词的生图接口；留空则不发送。</span>
        </label>
        {globalPromptStatus && (
          <div className={`whitespace-pre-line rounded-2xl px-3 py-2 text-xs leading-relaxed ${globalPromptStatus.tone === 'error' ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700'}`}>
            {globalPromptStatus.text}
          </div>
        )}
        <button
          type="button"
          onClick={saveGlobalPrompt}
          disabled={savingGlobalPrompt}
          className="min-h-[44px] w-full rounded-2xl bg-primary-fill px-3 text-xs font-bold text-on-primary transition-colors hover:bg-primary-fill-focus disabled:opacity-50"
        >
          {savingGlobalPrompt ? '保存中…' : '保存通用提示词'}
        </button>
      </div>
    </div>
  );
}
