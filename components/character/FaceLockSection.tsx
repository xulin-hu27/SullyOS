import React, { useEffect, useState } from 'react';
import { useOS } from '../../context/OSContext';
import type { CharacterProfile, GalleryImage } from '../../types';
import { DB } from '../../utils/db';
import { putImageBlobDeduped } from '../../utils/blobRef';
import { processImageToBlob } from '../../utils/file';
import { useImagePicker } from '../../hooks/useImagePicker';
import TokenImg from '../os/TokenImg';
import Switch from '../os/Switch';

/**
 * 神经链接 · 角色编辑页「人物锁脸」。
 * 开启后聊天生图会附带参考图（blobref 令牌 / data URL / 图片地址）以尽量保持角色面部一致。
 */
const FaceLockSection: React.FC<{ char: CharacterProfile }> = ({ char }) => {
    const { updateCharacter, addToast } = useOS();
    const [pickerOpen, setPickerOpen] = useState(false);
    const [photos, setPhotos] = useState<GalleryImage[]>([]);
    const [loadingPhotos, setLoadingPhotos] = useState(false);
    const [photosError, setPhotosError] = useState('');
    const enabled = !!char.faceLockEnabled;
    const reference = String(char.faceLockImage || '').trim();

    const imagePicker = useImagePicker('人物锁脸参考图', async (file) => {
        const blob = await processImageToBlob(file);
        const { token } = await putImageBlobDeduped(blob);
        await updateCharacter(char.id, { faceLockImage: token });
        addToast('人物锁脸参考图已保存', 'success');
    });

    useEffect(() => {
        setPickerOpen(false);
        setPhotos([]);
        setPhotosError('');
    }, [char.id]);

    const handleToggle = async (next: boolean) => {
        try {
            await updateCharacter(char.id, { faceLockEnabled: next });
            if (next && !reference) addToast('已开启人物锁脸，请上传或选择一张参考图', 'info');
        } catch (err) {
            console.warn('[FaceLock] 切换人物锁脸失败', err);
            addToast('保存失败，请重试', 'error');
        }
    };

    const openPhotoPicker = async () => {
        if (pickerOpen) {
            setPickerOpen(false);
            return;
        }
        setPickerOpen(true);
        setLoadingPhotos(true);
        setPhotosError('');
        try {
            let list = await DB.getGalleryImages(char.id);
            if (!list.length) list = await DB.getGalleryImages();
            list.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
            setPhotos(list);
        } catch (err) {
            console.warn('[FaceLock] 读取已生成照片失败', err);
            setPhotosError('读取已生成照片失败');
            setPhotos([]);
        } finally {
            setLoadingPhotos(false);
        }
    };

    const choosePhoto = async (photo: GalleryImage) => {
        if (!photo?.url) return;
        try {
            await updateCharacter(char.id, { faceLockImage: photo.url });
            setPickerOpen(false);
            addToast('已设为人物锁脸参考图', 'success');
        } catch (err) {
            console.warn('[FaceLock] 保存参考图失败', err);
            addToast('保存失败，请重试', 'error');
        }
    };

    const removeReference = async () => {
        try {
            await updateCharacter(char.id, { faceLockImage: '' });
            addToast('人物锁脸参考图已移除', 'info');
        } catch (err) {
            console.warn('[FaceLock] 移除参考图失败', err);
            addToast('移除失败，请重试', 'error');
        }
    };

    return (
        <div className="rounded-2xl border border-slate-200/80 bg-white/80 p-4 space-y-3 shadow-sm">
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-700">人物锁脸</div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-500">
                        开启后，聊天里生成图片会自动带上参考图以保持面部特征一致；如果当前生图接口不支持参考图，会报错提示。
                    </p>
                </div>
                <Switch
                    aria-label="人物锁脸"
                    checked={enabled}
                    onChange={next => void handleToggle(next)}
                />
            </div>

            <div className="flex items-center gap-3 rounded-2xl bg-slate-50 p-3">
                <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white">
                    {reference ? (
                        <TokenImg value={reference} className="h-full w-full object-cover" alt="人物锁脸参考图" />
                    ) : (
                        <span className="px-1 text-center text-[10px] leading-tight text-slate-400">未设置参考图</span>
                    )}
                </div>
                <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap gap-2">
                        <button
                            type="button"
                            onClick={imagePicker.open}
                            disabled={imagePicker.reading}
                            className="min-h-[36px] rounded-xl bg-white px-3 text-xs font-bold text-slate-700 ring-1 ring-slate-200 active:scale-95 disabled:opacity-50"
                        >
                            {imagePicker.reading ? '读取中…' : reference ? '更换参考图' : '上传参考图'}
                        </button>
                        <button
                            type="button"
                            onClick={() => void openPhotoPicker()}
                            className="min-h-[36px] rounded-xl bg-white px-3 text-xs font-bold text-slate-700 ring-1 ring-slate-200 active:scale-95"
                        >
                            {pickerOpen ? '收起照片列表' : '从已生成照片选择'}
                        </button>
                        {reference && (
                            <button
                                type="button"
                                onClick={() => void removeReference()}
                                className="min-h-[36px] rounded-xl bg-red-50 px-3 text-xs font-bold text-red-600 active:scale-95"
                            >
                                移除参考图
                            </button>
                        )}
                    </div>
                    <p className="text-[11px] leading-relaxed text-slate-400">建议使用正脸清晰、光线均匀的半身或大头照。</p>
                </div>
            </div>

            {pickerOpen && (
                <div className="rounded-2xl border border-slate-200/80 bg-slate-50 p-2.5">
                    {loadingPhotos ? (
                        <div className="py-4 text-center text-xs text-slate-400">正在读取已生成照片…</div>
                    ) : photosError ? (
                        <div className="py-3 text-center text-xs text-red-500">{photosError}</div>
                    ) : photos.length === 0 ? (
                        <div className="py-3 text-center text-xs text-slate-400">还没有已生成的照片，先在聊天里生成一张再回来选择。</div>
                    ) : (
                        <div className="grid max-h-64 grid-cols-3 gap-2 overflow-y-auto">
                            {photos.map(photo => (
                                <button
                                    key={photo.id}
                                    type="button"
                                    onClick={() => void choosePhoto(photo)}
                                    aria-label="选择这张照片作为人物锁脸参考图"
                                    className={`relative aspect-square overflow-hidden rounded-xl bg-white ring-1 transition active:scale-95 ${photo.url === reference ? 'ring-2 ring-primary' : 'ring-slate-200'}`}
                                >
                                    <TokenImg value={photo.url} className="h-full w-full object-cover" alt="已生成照片" />
                                </button>
                            ))}
                        </div>
                    )}
                </div>
            )}
            {imagePicker.input}
        </div>
    );
};

export default FaceLockSection;
