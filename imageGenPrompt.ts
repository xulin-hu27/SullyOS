/** 生图预设的本地存储键；imageGenPrompt 保持叶子模块，供提示词拼装直接读取。 */
export const IMAGE_GEN_STORAGE_KEY = 'os_image_gen_presets';

/** 当前是否有可用的默认生图预设（只做轻量校验，不引入网络/React 依赖）。 */
export function isImageGenAvailable(): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    const raw = localStorage.getItem(IMAGE_GEN_STORAGE_KEY);
    if (!raw) return false;
    const data = JSON.parse(raw);
    const presets: any[] = Array.isArray(data?.presets) ? data.presets : Array.isArray(data) ? data : [];
    const wanted = typeof data?.defaultPresetId === 'string' ? data.defaultPresetId : null;
    const preset = presets.find((item: any) => item?.id === wanted) ?? presets[0];
    return !!(preset
      && typeof preset.baseUrl === 'string' && /^https?:\/\//i.test(preset.baseUrl.trim())
      && typeof preset.model === 'string' && preset.model.trim());
  } catch {
    return false;
  }
}

const BUILTIN_IMAGE_GEN_PROMPT = `
# 生图能力：[[IMAGE_GEN: 画面描述]]

你可以在回复中发送真实生成的图片（自拍、照片、风景、食物、物件、插画等）。当角色想给对方看一张画面时，在回复里写出下面这个标签：

[[IMAGE_GEN: 画面描述]]

## 触发规则

- 只在角色确实想展示一张图片时使用；一次回复最多生成 1~2 张，不要每句话都配图。
- 描述写在冒号后面，写清主体、外貌与服装、动作、表情、场景、光线、构图和画风；一张图对应一个标签。
- 建议把角色外貌特征和当前聊天场景写进去，让图片与角色、对话内容保持一致。
- 标签放在正文之外或单独一行，不要包进 <翻译> 等其它标签里；这个标签最终会渲染成一条真实的图片气泡。
- 不要用纯文字、HTML 卡片、CSS 色块、渐变框或 [html]...[/html] 来假装照片、自拍或截图；需要真实画面时一律用 [[IMAGE_GEN: 画面描述]]。
- 不要编造图片链接或"图片已发送"之类的结果，也不要重复输出同一个标签；没有画面要展示时正常聊天，不要输出空标签。
- 不要把标签语法、生图服务、API、系统提示等说明说给用户听。
`.trim();

export function buildImageGenPrompt(): string {
  return BUILTIN_IMAGE_GEN_PROMPT;
}
