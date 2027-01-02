import type { CollaborationMessageRole, CollaborationSession } from './types';

export type CollaborationWorkStatus = 'in_progress' | 'unfinished' | 'completed';

export interface CollaborationWorkStatusMeta {
  label: string;
  /** 状态点/徽标用的语义色。 */
  tone: 'progress' | 'unfinished' | 'completed';
}

export const COLLABORATION_WORK_STATUS_META: Record<CollaborationWorkStatus, CollaborationWorkStatusMeta> = {
  in_progress: { label: '进行中', tone: 'progress' },
  unfinished: { label: '未完成', tone: 'unfinished' },
  completed: { label: '已完成', tone: 'completed' },
};

export interface CollaborationWorkStatusInput {
  /** 当前窗口是否有正在生成的一轮（或后台归档总结）。 */
  running?: boolean;
  /** 最近一次生成失败或被停止。 */
  failed?: boolean;
  /** 是否有未发送的草稿（输入框内容、待发附件或正在制作）。 */
  hasDraft?: boolean;
  lastMessageRole?: CollaborationMessageRole;
  lastMessagePreview?: string;
}

/**
 * 作品/窗口进度：
 * - 正在生成，或还留着没发出去的草稿 → 进行中；
 * - 最后一条是用户消息（角色还没回）、生成失败/被停止、或空白窗口 → 未完成；
 * - 最后一条是角色的回复 → 已完成。
 */
export function resolveCollaborationWorkStatus(input: CollaborationWorkStatusInput): CollaborationWorkStatus {
  if (input.running) return 'in_progress';
  if (input.hasDraft) return 'in_progress';
  if (input.failed) return 'unfinished';
  if (input.lastMessageRole === 'assistant') return 'completed';
  if (input.lastMessageRole === 'user') return 'unfinished';
  if (input.lastMessageRole === 'system') return input.lastMessagePreview ? 'completed' : 'unfinished';
  // 旧数据没有记录 lastMessageRole：有预览视为已有回复，否则当作还没写完。
  return input.lastMessagePreview ? 'completed' : 'unfinished';
}

export function resolveSessionWorkStatus(
  session: Pick<CollaborationSession, 'lastMessageRole' | 'lastMessagePreview'>,
  extra: { running?: boolean; failed?: boolean; hasDraft?: boolean } = {},
): CollaborationWorkStatus {
  return resolveCollaborationWorkStatus({
    running: extra.running,
    failed: extra.failed,
    hasDraft: extra.hasDraft,
    lastMessageRole: session.lastMessageRole,
    lastMessagePreview: session.lastMessagePreview,
  });
}
