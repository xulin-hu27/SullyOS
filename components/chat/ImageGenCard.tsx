import React, { useEffect, useRef, useState } from 'react';
import type { Message } from '../../types';
import { DB } from '../../utils/db';
import { migrateDataUrlToRef } from '../../utils/blobRef';
import { getLocalDateKey } from '../../utils/localDate';
import { generateImageFromPreset, getDefaultImageGenPreset } from '../../utils/imageGenPresets';
import ChatImage from './ChatImage';

/**
 * 角色回复里出现 [[IMAGE_GEN: 画面描述]] 时落库的生图卡片。
 * 默认只展示画面描述和「生成图片」按钮，不自动请求接口；用户点击后再调用当前默认生图预设，
 * 生成结果写回这条消息的 metadata 并同步保存到本地相册。
 */
const ImageGenCard: React.FC<{
    m: Message;
    charName?: string;
    commonLayout: (content: React.ReactNode) => JSX.Element;
    selectionMode: boolean;
}> = ({ m, charName, commonLayout, selectionMode }) => {
    const meta = m.metadata || {};
    const prompt = String(meta.imageGenPrompt ?? m.content ?? '').trim();
    const initialImage = typeof meta.imageGenImage === 'string' ? meta.imageGenImage : '';
    const [generatedImage, setGeneratedImage] = useState(initialImage);
    const [generating, setGenerating] = useState(false);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState(() => {
        if (!initialImage) return '';
        return meta.imageGenGallerySaved === false ? '图片已生成，但保存到相册失败' : '已保存到相册';
    });
    const inFlightRef = useRef(false);

    useEffect(() => {
        const image = typeof m.metadata?.imageGenImage === 'string' ? m.metadata.imageGenImage : '';
        if (image) {
            setGeneratedImage(image);
            setNotice(m.metadata?.imageGenGallerySaved === false ? '图片已生成，但保存到相册失败' : '已保存到相册');
        }
    }, [m.metadata?.imageGenImage, m.metadata?.imageGenGallerySaved]);

    // 消息列表有时还拿着生成前的旧 metadata（例如卡片卸载重挂），这里按 id 回查一次数据库保持状态一致。
    useEffect(() => {
        if (generatedImage) return;
        let cancelled = false;
        DB.getMessageById(m.id)
            .then((row) => {
                if (cancelled || !row) return;
                const image = typeof row.metadata?.imageGenImage === 'string' ? row.metadata.imageGenImage : '';
                if (!image) return;
                setGeneratedImage(image);
                setNotice(row.metadata?.imageGenGallerySaved === false ? '图片已生成，但保存到相册失败' : '已保存到相册');
            })
            .catch(() => {});
        return () => { cancelled = true; };
    }, [m.id, generatedImage]);

    const handleGenerate = async (event: React.MouseEvent<HTMLButtonElement>) => {
        event.preventDefault();
        event.stopPropagation();
        if (selectionMode || inFlightRef.current || generatedImage) return;
        if (!prompt) {
            setError('画面描述为空，无法生成图片。');
            return;
        }
        const preset = getDefaultImageGenPreset();
        if (!preset) {
            setError('还没有可用的生图预设，请先到「设置 → API 配置 → 生图服务」添加预设并设为当前。');
            return;
        }
        inFlightRef.current = true;
        setGenerating(true);
        setError('');
        try {
            const source = await generateImageFromPreset(preset, prompt, {
                meta: {
                    appId: 'chat',
                    appName: '消息',
                    charId: m.charId,
                    ...(charName ? { charName } : {}),
                    purpose: '聊天生图',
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
            await DB.updateMessageMetadata(m.id, (prev: any) => ({
                ...(prev || {}),
                imageGenPrompt: prompt,
                imageGenStatus: 'generated',
                imageGenImage: stored,
                imageGenModel: preset.model,
                imageGenPresetName: preset.name,
                imageGenGeneratedAt: generatedAt,
                imageGenGallerySaved: gallerySaved,
            }));
            setGeneratedImage(stored);
            setNotice(gallerySaved ? '已保存到相册' : '图片已生成，但保存到相册失败');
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

    if (generatedImage) {
        return commonLayout(
            <div className="flex flex-col items-start gap-1.5">
                <ChatImage
                    value={generatedImage}
                    messageId={m.id}
                    selectionMode={selectionMode}
                    inMessage={false}
                    className="max-w-[220px] max-h-[320px] rounded-2xl"
                />
                {prompt && (
                    <div className="max-w-[220px] rounded-xl bg-white/70 px-2.5 py-1.5 text-[11px] leading-relaxed text-slate-500 whitespace-pre-wrap break-words">
                        {prompt}
                    </div>
                )}
                {notice && <div className="text-[10px] text-slate-400">{notice}</div>}
            </div>
        );
    }

    return commonLayout(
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
                <p className="mt-2.5 whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-600">{prompt || '（没有画面描述）'}</p>
                {error && (
                    <div className="mt-2 rounded-xl bg-red-50 px-2.5 py-2 text-[11px] leading-relaxed text-red-600">
                        {error}
                    </div>
                )}
                <div className="mt-3 flex">
                    <button
                        type="button"
                        onClick={handleGenerate}
                        disabled={generating || selectionMode || !prompt}
                        className="min-h-[36px] flex-1 rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 sully-chat-card-action"
                    >
                        {generating ? '生成中…' : error ? '重试生成' : '生成图片'}
                    </button>
                </div>
            </div>
            <div className="sully-chat-card-footer flex items-center justify-between gap-2 border-t border-slate-100 bg-slate-50 px-3.5 py-1.5 text-[10px] text-slate-400">
                <span>🎨 生图卡片</span>
                <span className="truncate">点击后调用默认生图预设</span>
            </div>
        </div>
    );
};

export default ImageGenCard;
