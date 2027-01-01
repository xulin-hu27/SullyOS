import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { CharacterProfile, Message } from '../../types';
import { DB } from '../../utils/db';
import { migrateDataUrlToRef } from '../../utils/blobRef';
import { getLocalDateKey } from '../../utils/localDate';
import {
    composeImageGenPrompt,
    extractCharacterAppearanceText,
    generateImageFromPreset,
    getDefaultImageGenPreset,
    getImageGenOriginalPrompt,
    loadImageGenGlobalPrompt,
    loadImageGenStore,
    type ImageGenPreset,
} from '../../utils/imageGenPresets';
import ChatImage from './ChatImage';

/**
 * 角色回复里出现 [[IMAGE_GEN: 画面描述]] 时落库的生图卡片。
 * 点击「生成图片」先弹出确认框，可切换预设、修改画面描述并展开预览最终提示词；
 * 确认后才调用生图接口，结果写回 metadata 并同步保存到本地相册。
 */
const ImageGenCard: React.FC<{
    m: Message;
    charName?: string;
    commonLayout: (content: React.ReactNode) => JSX.Element;
    selectionMode: boolean;
}> = ({ m, charName, commonLayout, selectionMode }) => {
    const meta = m.metadata || {};
    const originalPrompt = String(meta.imageGenPrompt ?? m.content ?? '').trim();
    const initialImage = typeof meta.imageGenImage === 'string' ? meta.imageGenImage : '';
    const initialDescription = typeof meta.imageGenPrompt === 'string' && meta.imageGenPrompt.trim()
        ? meta.imageGenPrompt.trim()
        : originalPrompt;
    const [generatedImage, setGeneratedImage] = useState(initialImage);
    const [savedDescription, setSavedDescription] = useState(initialDescription);
    const [generating, setGenerating] = useState(false);
    const [error, setError] = useState('');
    const [ownerChar, setOwnerChar] = useState<CharacterProfile | undefined>(undefined);
    const [modalOpen, setModalOpen] = useState(false);
    const [presetOptions, setPresetOptions] = useState<ImageGenPreset[]>([]);
    const [selectedPresetId, setSelectedPresetId] = useState('');
    const [draftPrompt, setDraftPrompt] = useState(initialDescription);
    const [showActualPrompt, setShowActualPrompt] = useState(false);
    const [modalError, setModalError] = useState('');
    const inFlightRef = useRef(false);
    const openingRef = useRef(false);

    useEffect(() => {
        const image = typeof m.metadata?.imageGenImage === 'string' ? m.metadata.imageGenImage : '';
        setGeneratedImage(image);
        const desc = typeof m.metadata?.imageGenPrompt === 'string' && m.metadata.imageGenPrompt.trim()
            ? m.metadata.imageGenPrompt.trim()
            : getImageGenOriginalPrompt(m);
        if (desc) setSavedDescription(desc);
    }, [m.metadata?.imageGenImage, m.metadata?.imageGenPrompt, m.metadata?.imageGenOriginalPrompt, m.content]);

    // 消息列表有时还拿着生成前的旧 metadata（例如卡片卸载重挂），这里按 id 回查一次数据库保持状态一致。
    useEffect(() => {
        if (generatedImage) return;
        let cancelled = false;
        DB.getMessageById(m.id)
            .then((row) => {
                if (cancelled || !row) return;
                const image = typeof row.metadata?.imageGenImage === 'string' ? row.metadata.imageGenImage : '';
                if (image) setGeneratedImage(image);
                const desc = typeof row.metadata?.imageGenPrompt === 'string' ? row.metadata.imageGenPrompt.trim() : '';
                if (desc) setSavedDescription(desc);
            })
            .catch(() => {});
        return () => { cancelled = true; };
    }, [m.id, generatedImage]);

    // 读取当前角色的外貌设定与人物锁脸配置
    useEffect(() => {
        if (!m.charId) return;
        let cancelled = false;
        DB.getCharacter(m.charId)
            .then((character) => { if (!cancelled) setOwnerChar(character); })
            .catch(() => {});
        return () => { cancelled = true; };
    }, [m.charId]);

    const selectedPreset = useMemo(
        () => presetOptions.find(preset => preset.id === selectedPresetId) || null,
        [presetOptions, selectedPresetId],
    );

    const actualPromptPreview = useMemo(() => {
        if (!modalOpen) return { prompt: '', negativePrompt: '' };
        return composeImageGenPrompt(draftPrompt, loadImageGenGlobalPrompt(), {
            characterName: ownerChar?.name || charName || '',
            characterAppearance: extractCharacterAppearanceText(ownerChar),
            faceLockEnabled: !!ownerChar?.faceLockEnabled,
        });
    }, [modalOpen, draftPrompt, ownerChar, charName]);

    const openConfirmModal = async () => {
        if (selectionMode || generating || generatedImage || inFlightRef.current || openingRef.current) return;
        openingRef.current = true;
        setError('');
        try {
            if (m.charId) {
                try {
                    const fresh = await DB.getCharacter(m.charId);
                    if (fresh) setOwnerChar(fresh);
                } catch (readErr) {
                    console.warn('[ImageGen] 读取角色外貌/锁脸设置失败，使用缓存', readErr);
                }
            }
            const store = loadImageGenStore();
            const options = store.presets;
            const preferred = getDefaultImageGenPreset();
            const initialPreset = preferred && options.some(preset => preset.id === preferred.id)
                ? preferred
                : options[0];
            setPresetOptions(options);
            setSelectedPresetId(initialPreset?.id || '');
            setDraftPrompt(savedDescription || originalPrompt);
            setShowActualPrompt(false);
            setModalError('');
            setModalOpen(true);
        } finally {
            openingRef.current = false;
        }
    };

    const closeModal = () => {
        setModalOpen(false);
        setModalError('');
    };

    const runGeneration = async (preset: ImageGenPreset, description: string, owner: CharacterProfile | undefined) => {
        inFlightRef.current = true;
        setGenerating(true);
        setError('');
        try {
            let referenceImage: string | undefined;
            const faceLocked = !!owner?.faceLockEnabled;
            if (faceLocked) {
                const ref = String(owner?.faceLockImage || '').trim();
                if (!ref) {
                    throw new Error('已开启人物锁脸，但还没有设置参考图。请先到「神经链接」角色编辑页上传或选择一张参考图。');
                }
                referenceImage = ref;
            }
            const source = await generateImageFromPreset(preset, description, {
                referenceImage,
                faceLockEnabled: faceLocked,
                character: owner,
                characterName: owner?.name || charName || '',
                characterAppearance: extractCharacterAppearanceText(owner),
                meta: {
                    appId: 'chat',
                    appName: '消息',
                    charId: m.charId,
                    ...(charName ? { charName } : {}),
                    purpose: faceLocked ? '聊天生图（人物锁脸）' : '聊天生图',
                },
            });
            const stored = source.startsWith('data:') ? await migrateDataUrlToRef(source) : source;
            const generatedAt = Date.now();
            let gallerySaved = true;
            try {
                await DB.saveGalleryImage({
                    id: `img-${generatedAt}-${Math.random().toString(36).slice(2, 8)}`,
                    charId: m.charId,
                    url: stored,
                    timestamp: generatedAt,
                    sourceMessageId: m.id,
                    savedDate: getLocalDateKey(new Date(generatedAt)),
                });
            } catch (galleryErr) {
                gallerySaved = false;
                console.warn('[ImageGen] 卡片生图保存相册失败，聊天图片照常保留', galleryErr);
            }
            await DB.updateMessageMetadata(m.id, (prev: any) => {
                const originalPrompt = getImageGenOriginalPrompt({ content: m.content, metadata: prev });
                return {
                    ...(prev || {}),
                    imageGenOriginalPrompt: originalPrompt,
                    imageGenRawTag: (prev?.imageGenRawTag || (originalPrompt ? `[[IMAGE_GEN: ${originalPrompt}]]` : '')),
                    imageGenPrompt: description,
                    imageGenStatus: 'generated',
                    imageGenImage: stored,
                    imageGenModel: preset.model,
                    imageGenPresetId: preset.id,
                    imageGenPresetName: preset.name,
                    imageGenGeneratedAt: generatedAt,
                    imageGenGallerySaved: gallerySaved,
                    imageGenFaceLock: faceLocked,
                };
            });
            setSavedDescription(description);
            setGeneratedImage(stored);
        } catch (err: any) {
            const reason = err?.message || '请检查生图服务设置';
            console.warn('[ImageGen] 手动生图失败', {
                messageId: m.id,
                preset: preset.name,
                model: preset.model,
                reason,
            });
            setError(`生成失败：${reason}`);
        } finally {
            inFlightRef.current = false;
            setGenerating(false);
        }
    };

    const handleConfirm = async () => {
        if (inFlightRef.current) return;
        const preset = presetOptions.find(item => item.id === selectedPresetId) || getDefaultImageGenPreset();
        if (!preset) {
            setModalError('还没有可用的生图预设，请先到「设置 → API 配置 → 生图服务」添加预设并设为当前。');
            return;
        }
        const description = draftPrompt.trim();
        if (!description) {
            setModalError('请填写照片画面描述。');
            return;
        }
        if (ownerChar?.faceLockEnabled && !String(ownerChar.faceLockImage || '').trim()) {
            setModalError(`人物锁脸已开启，但 ${ownerChar.name || '角色'} 还没有参考图；请先到「神经链接」角色编辑页上传或选择参考图。`);
            return;
        }
        let owner = ownerChar;
        try {
            if (m.charId) {
                const fresh = await DB.getCharacter(m.charId);
                if (fresh) {
                    owner = fresh;
                    setOwnerChar(fresh);
                }
            }
        } catch (readErr) {
            console.warn('[ImageGen] 确认前刷新角色设置失败，使用缓存', readErr);
        }
        setModalError('');
        setModalOpen(false);
        await runGeneration(preset, description, owner);
    };

    if (generatedImage) {
        return commonLayout(
            <ChatImage
                value={generatedImage}
                messageId={m.id}
                selectionMode={selectionMode}
                inMessage={false}
                viewerCaption={savedDescription}
                className="max-w-[220px] max-h-[320px] rounded-2xl"
            />
        );
    }

    const faceLockReference = String(ownerChar?.faceLockImage || '').trim();
    const modalNode = modalOpen && typeof document !== 'undefined' ? createPortal(
        <div
            className="fixed inset-0 z-[999] flex items-end justify-center bg-slate-900/45 p-4 backdrop-blur-sm sm:items-center"
            role="dialog"
            aria-modal="true"
            aria-label="确认生成图片"
            onMouseDown={(event) => { if (event.target === event.currentTarget) closeModal(); }}
        >
            <div
                className="flex max-h-[88vh] w-full max-w-md flex-col overflow-hidden rounded-3xl bg-white shadow-2xl ring-1 ring-black/5"
                onMouseDown={event => event.stopPropagation()}
                onClick={event => event.stopPropagation()}
            >
                <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                    <div>
                        <div className="text-sm font-bold text-slate-800">确认生成图片</div>
                        <div className="mt-0.5 text-[11px] text-slate-400">确认后才会调用生图接口并保存到相册</div>
                    </div>
                    <button
                        type="button"
                        onClick={closeModal}
                        aria-label="关闭确认弹窗"
                        className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-500 active:scale-95"
                    >
                        ✕
                    </button>
                </div>

                <div className="space-y-4 overflow-y-auto px-4 py-4">
                    <div>
                        <label className="block text-xs font-bold text-slate-600" htmlFor="image-gen-preset-select">生图预设</label>
                        {presetOptions.length > 0 ? (
                            <>
                                <select
                                    id="image-gen-preset-select"
                                    value={selectedPresetId}
                                    onChange={event => { setSelectedPresetId(event.target.value); setModalError(''); }}
                                    className="mt-1.5 w-full min-h-[44px] rounded-2xl border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none focus:border-slate-400"
                                >
                                    {presetOptions.map(preset => (
                                        <option key={preset.id} value={preset.id}>
                                            {preset.name || '未命名预设'}{preset.id === getDefaultImageGenPreset()?.id ? '（默认）' : ''} · {preset.model || '未填模型'}
                                        </option>
                                    ))}
                                </select>
                                {selectedPreset && (
                                    <div className="mt-1.5 truncate text-[10px] text-slate-400">
                                        {selectedPreset.model} · {selectedPreset.size} · {selectedPreset.baseUrl}
                                    </div>
                                )}
                            </>
                        ) : (
                            <div className="mt-1.5 rounded-2xl bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-700">
                                还没有可用的生图预设，请先到「设置 → API 配置 → 生图服务」添加并保存预设。
                            </div>
                        )}
                    </div>

                    <div>
                        <label className="block text-xs font-bold text-slate-600" htmlFor="image-gen-draft-prompt">照片画面描述</label>
                        <textarea
                            id="image-gen-draft-prompt"
                            value={draftPrompt}
                            onChange={event => { setDraftPrompt(event.target.value); setModalError(''); }}
                            rows={4}
                            className="mt-1.5 w-full resize-y rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm leading-relaxed text-slate-700 outline-none focus:border-slate-400"
                            placeholder="描述想生成的照片画面..."
                        />
                    </div>

                    {ownerChar?.faceLockEnabled && (
                        <div className={`rounded-2xl px-3 py-2 text-[11px] leading-relaxed ${faceLockReference ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
                            {faceLockReference
                                ? `人物锁脸已开启：生成时会携带参考图，仅用于保持 ${ownerChar.name || '角色'} 的面部特征。`
                                : `人物锁脸已开启，但 ${ownerChar.name || '角色'} 还没有参考图；请先到「神经链接」角色编辑页上传或选择参考图。`}
                        </div>
                    )}

                    <div className="rounded-2xl border border-slate-200 bg-slate-50/70">
                        <button
                            type="button"
                            onClick={() => setShowActualPrompt(value => !value)}
                            className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-xs font-bold text-slate-600"
                            aria-expanded={showActualPrompt}
                        >
                            <span>{showActualPrompt ? '收起实际生图提示词' : '展开查看实际生图提示词'}</span>
                            <span className="text-slate-400">{showActualPrompt ? '▴' : '▾'}</span>
                        </button>
                        {showActualPrompt && (
                            <div className="space-y-2 border-t border-slate-200 px-3 py-2.5">
                                <div>
                                    <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">实际提示词</div>
                                    <pre className="mt-1 max-h-44 overflow-y-auto whitespace-pre-wrap break-words font-sans text-[11px] leading-relaxed text-slate-600">
                                        {actualPromptPreview.prompt || '（空）'}
                                    </pre>
                                </div>
                                <div>
                                    <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">负面提示词</div>
                                    <pre className="mt-1 max-h-24 overflow-y-auto whitespace-pre-wrap break-words font-sans text-[11px] leading-relaxed text-slate-500">
                                        {actualPromptPreview.negativePrompt || '（无）'}
                                    </pre>
                                </div>
                            </div>
                        )}
                    </div>

                    {modalError && (
                        <div className="rounded-2xl bg-red-50 px-3 py-2 text-[11px] leading-relaxed text-red-600">
                            {modalError}
                        </div>
                    )}
                </div>

                <div className="flex gap-2 border-t border-slate-100 px-4 py-3">
                    <button
                        type="button"
                        onClick={closeModal}
                        className="min-h-[44px] flex-1 rounded-2xl bg-slate-100 px-3 text-xs font-bold text-slate-600 active:scale-95"
                    >
                        取消
                    </button>
                    <button
                        type="button"
                        onClick={() => void handleConfirm()}
                        disabled={!presetOptions.length || !draftPrompt.trim()}
                        className="min-h-[44px] flex-[1.4] rounded-2xl bg-slate-900 px-3 text-xs font-bold text-white active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                        确认生成
                    </button>
                </div>
            </div>
        </div>,
        document.body,
    ) : null;

    return commonLayout(
        <>
            <div className="sully-chat-card-face w-64 max-w-full overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
                <div className="sully-chat-card-body px-3.5 pb-3 pt-3">
                    <div className="sully-chat-card-header flex items-center gap-2.5">
                        <div className="sully-chat-card-icon flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sky-50 text-lg text-sky-500">
                            🎨
                        </div>
                        <div className="min-w-0 flex-1">
                            <div className="sully-chat-card-title text-xs font-bold text-slate-700">画面生成</div>
                            <div className="sully-chat-card-subtitle mt-0.5 text-[10px] text-slate-400">
                                {charName ? `${charName} 想分享一张图片` : '角色想分享一张图片'}
                            </div>
                        </div>
                    </div>
                    <p className="mt-2.5 whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-600">{savedDescription || '（没有画面描述）'}</p>
                    {error && (
                        <div className="mt-2 rounded-xl bg-red-50 px-2.5 py-2 text-[11px] leading-relaxed text-red-600">
                            {error}
                        </div>
                    )}
                    <div className="mt-3 flex">
                        <button
                            type="button"
                            onClick={() => void openConfirmModal()}
                            disabled={generating || selectionMode || !savedDescription}
                            className="min-h-[36px] flex-1 rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 sully-chat-card-action"
                        >
                            {generating ? '生成中…' : '生成图片'}
                        </button>
                    </div>
                </div>
                <div className="sully-chat-card-footer flex items-center justify-between gap-2 border-t border-slate-100 bg-slate-50 px-3.5 py-1.5 text-[10px] text-slate-400">
                    <span>🎨 生图卡片</span>
                    <span className="truncate">点击后确认预设与画面</span>
                </div>
            </div>
            {modalNode}
        </>
    );
};

export default ImageGenCard;
