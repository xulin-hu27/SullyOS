import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useOS } from '../../context/OSContext';
import { activeAppLocks, readAppLocks, useAppLocks, writeAppLocks, type AppLock } from '../../utils/appLock';
import { isImageValue, useBlobRefUrl } from '../../utils/blobRef';
import {
    formatPhoneLockMinutes,
    isAppleMobileWeb,
    runPhoneLockShortcut,
    usePhoneLockSettings,
} from '../../utils/phoneLock';

const AUTO_SHORTCUT_KEY = 'os_phone_lock_last_auto_shortcut';

/**
 * 真实手机锁遮罩：锁住 SullyOS 网页 / PWA 自身，并尝试通过 shortcuts:// 调起快捷指令锁真机。
 * 仅当设置总开关开启且角色单独开关打开（由 appLockActions 校验落锁）后才会出现锁记录。
 */
export default function PhoneLockOverlay() {
    const { characters } = useOS();
    const settings = usePhoneLockSettings();
    const locks = useAppLocks();
    const [now, setNow] = useState(Date.now());

    useEffect(() => {
        const timer = window.setInterval(() => setNow(Date.now()), 1000);
        return () => window.clearInterval(timer);
    }, []);

    const activePhoneLocks = useMemo(
        () => activeAppLocks(locks, now).filter(lock => lock.kind === 'phone'),
        [locks, now],
    );
    const latestLock = activePhoneLocks.reduce<AppLock | null>((latest, lock) => (!latest || lock.until > latest.until ? lock : latest), null);
    const lastLockKeyRef = useRef('');

    useEffect(() => {
        const key = latestLock ? `${latestLock.byCharId}:${latestLock.at}` : '';
        if (lastLockKeyRef.current && !key && settings.enabled) {
            runPhoneLockShortcut('unlock', { until: Date.now() });
        }
        lastLockKeyRef.current = key;
    }, [latestLock?.byCharId, latestLock?.at, settings.enabled]);

    useEffect(() => {
        // 即使不锁 SullyOS 网页 / PWA 自身，真实手机锁仍要通过快捷指令联动。
        if (!settings.enabled || !latestLock) return;
        if (!isAppleMobileWeb()) return;
        try {
            const autoKey = `${latestLock.byCharId}:${latestLock.at}`;
            if (sessionStorage.getItem(AUTO_SHORTCUT_KEY) === autoKey) return;
            sessionStorage.setItem(AUTO_SHORTCUT_KEY, autoKey);
        } catch { /* sessionStorage 不可用时仍可手动点按钮 */ }
        const locker = characters.find(c => c.id === latestLock.byCharId);
        runPhoneLockShortcut('lock', {
            lockerName: locker?.name || '对方',
            minutes: Math.max(1, Math.ceil((latestLock.until - latestLock.at) / 60_000)),
            note: latestLock.note || '',
            until: latestLock.until,
        });
        // 只对每一把新锁自动触发一次
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [settings.enabled, latestLock?.byCharId, latestLock?.at, latestLock?.until]);

    const locker = latestLock ? characters.find(c => c.id === latestLock.byCharId) : undefined;
    const avatarUrl = useBlobRefUrl(isImageValue(locker?.avatar) ? locker?.avatar : undefined);
    if (!settings.enabled || !settings.lockPwa || !latestLock) return null;
    const lockerName = locker?.name || '已删除的角色';

    const triggerShortcut = () => {
        const started = runPhoneLockShortcut('lock', {
            lockerName,
            minutes: Math.max(1, Math.ceil((latestLock.until - latestLock.at) / 60_000)),
            note: latestLock.note || '',
            until: latestLock.until,
        });
        if (!started) {
            try { window.alert('请在 iPhone / iPad 的 Safari 或 PWA 中打开本页，才能调起快捷指令锁定真实手机。'); } catch { /* ignore */ }
        }
    };

    const emergencyUnlock = () => {
        try {
            const ok = window.confirm('确定要提前解除真实手机锁吗？');
            if (!ok) return;
        } catch { /* ignore */ }
        writeAppLocks(readAppLocks().filter(lock => !(lock.kind === 'phone' && lock.byCharId === latestLock.byCharId && lock.targetId === latestLock.targetId)));
        setNow(Date.now());
    };

    return (
        <div className="fixed inset-0 z-[99990] flex flex-col items-center justify-center gap-3 bg-[#f1f5f9] px-6 text-center text-slate-800">
            <div className="h-20 w-20 overflow-hidden rounded-full bg-slate-200 shadow-sm">
                {avatarUrl
                    ? <img src={avatarUrl} alt="" className="h-full w-full object-cover" referrerPolicy="no-referrer" />
                    : <div className="flex h-full w-full items-center justify-center text-2xl font-bold text-slate-500">{Array.from(lockerName)[0] || '锁'}</div>}
            </div>
            <div className="text-sm font-semibold text-slate-700">{lockerName} 锁了你的手机</div>
            {latestLock.note && (
                <div className="max-w-xs whitespace-pre-wrap break-words rounded-2xl bg-white px-4 py-2.5 text-xs leading-relaxed text-slate-600 shadow-sm">
                    {latestLock.note}
                </div>
            )}
            <div className="text-4xl font-light tabular-nums tracking-wide text-slate-800">
                {formatPhoneLockMinutes(latestLock.until - now)}
            </div>
            <div className="max-w-xs space-y-1 rounded-2xl bg-white/80 px-4 py-3 text-left text-[11px] leading-relaxed text-slate-500 shadow-sm">
                <div className="font-bold text-slate-600">解锁后允许使用</div>
                <div>App 白名单：{settings.appWhitelist.length ? settings.appWhitelist.join('、') : '未设置（全部 App 受限）'}</div>
                <div>网站白名单：{settings.websiteWhitelist.length ? settings.websiteWhitelist.join('、') : '未设置（全部网站受限）'}</div>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
                <button onClick={triggerShortcut} className="rounded-full bg-slate-800 px-4 py-2 text-xs font-bold text-white">
                    {isAppleMobileWeb() ? '调起快捷指令锁定真机' : '当前非 iPhone/iPad 设备'}
                </button>
                <button onClick={() => runPhoneLockShortcut('unlock', { lockerName, until: Date.now() })} className="rounded-full bg-white px-4 py-2 text-xs font-bold text-slate-600 shadow-sm">
                    调起解锁快捷指令
                </button>
            </div>
            <button onClick={emergencyUnlock} className="px-4 py-1.5 text-xs text-slate-400 underline underline-offset-2">
                紧急提前解除
            </button>
            <div className="text-[11px] text-slate-400">真实手机的系统级限制由 iPhone/iPad 快捷指令执行；SullyOS 同时锁定当前网页 / PWA。</div>
        </div>
    );
}
