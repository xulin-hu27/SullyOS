import type { CollaborationArtifactFormat, CollaborationAttachment } from './types';

/** 每个协同窗口（作品）单独保存的输入框草稿。 */
export interface CollaborationComposerDraft {
  text: string;
  outputFormat?: CollaborationArtifactFormat | null;
  /** 还没发出去的附件元数据；文件本体已在协同 assets 表里。 */
  attachments?: CollaborationAttachment[];
  updatedAt: number;
}

const DRAFT_KEY_PREFIX = 'sully:collaboration:draft:v1:';

const draftKey = (charId: string, sessionId: string): string => `${DRAFT_KEY_PREFIX}${charId}:${sessionId}`;

const storage = (): Storage | null => {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch {
    return null;
  }
};

export function readCollaborationDraft(charId: string, sessionId: string): CollaborationComposerDraft | null {
  if (!charId || !sessionId) return null;
  try {
    const raw = storage()?.getItem(draftKey(charId, sessionId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CollaborationComposerDraft> | null;
    if (!parsed || typeof parsed !== 'object') return null;
    const text = typeof parsed.text === 'string' ? parsed.text : '';
    const outputFormat = parsed.outputFormat === 'txt' || parsed.outputFormat === 'md' || parsed.outputFormat === 'html'
      || parsed.outputFormat === 'json' || parsed.outputFormat === 'docx' || parsed.outputFormat === 'pdf'
      ? parsed.outputFormat
      : null;
    const attachments = Array.isArray(parsed.attachments)
      ? parsed.attachments.filter((item): item is CollaborationAttachment => Boolean(item && typeof item.assetId === 'string' && item.assetId))
      : [];
    if (!text && !outputFormat && attachments.length === 0) return null;
    return { text, outputFormat, attachments, updatedAt: Number(parsed.updatedAt) || Date.now() };
  } catch {
    return null;
  }
}

export function writeCollaborationDraft(
  charId: string,
  sessionId: string,
  draft: Omit<CollaborationComposerDraft, 'updatedAt'>,
): void {
  if (!charId || !sessionId) return;
  const text = typeof draft.text === 'string' ? draft.text : '';
  const outputFormat = draft.outputFormat || null;
  const attachments = draft.attachments?.length ? draft.attachments : undefined;
  try {
    const store = storage();
    if (!store) return;
    if (!text && !outputFormat && !attachments) {
      store.removeItem(draftKey(charId, sessionId));
      return;
    }
    const record: CollaborationComposerDraft = {
      text,
      ...(outputFormat ? { outputFormat } : {}),
      ...(attachments ? { attachments } : {}),
      updatedAt: Date.now(),
    };
    store.setItem(draftKey(charId, sessionId), JSON.stringify(record));
  } catch {
    // 存储满或被禁用时静默降级，不影响正常发送。
  }
}

export function clearCollaborationDraft(charId: string, sessionId: string): void {
  if (!charId || !sessionId) return;
  try {
    storage()?.removeItem(draftKey(charId, sessionId));
  } catch {
    // ignore
  }
}

/** 列表里判断是否有未发送草稿（只读，不解析附件本体）。 */
export function hasCollaborationDraft(charId: string, sessionId: string): boolean {
  const draft = readCollaborationDraft(charId, sessionId);
  return Boolean(draft && (draft.text.trim() || draft.attachments?.length));
}
