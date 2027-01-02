import React, { useEffect, useState } from 'react';
import { useOS } from '../../context/OSContext';
import Switch from '../os/Switch';
import { readAppLocks, writeAppLocks } from '../../utils/appLock';
import {
    PHONE_LOCK_SHORTCUT_GUIDE,
    formatPhoneLockMinutes,
    isAppleMobileWeb,
    isStandalonePwa,
    normalizeWhitelist,
    readPhoneLockSettings,
    runPhoneLockShortcut,
    usePhoneLockSettings,
    writePhoneLockSettings,
    type PhoneLockSettings,
} from '../../utils/phoneLock';

const SwitchRow: React.FC<{ label: string; checked: boolean; disabled?: boolean; onChange: (next: boolean) => void }> = ({ label, checked, disabled, onChange }) => (
    <div className={`flex items-center justify-between gap-3 ${disabled ? 'opacity-40' : ''}`}>
        <span className="text-sm text-slate-600">{label}</span>
        <Switch aria-label={label} checked={checked} disabled={disabled} onChange={onChange} />
    </div>
);

const inputClass = 'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-primary/50';

/** 设置 › 手机锁：iPhone/iPad 网页端与 PWA 的真实手机锁总开关、快捷指令与 App/网站白名单。 */
export default function PhoneLockSettingsSection() {
    const { characters, addToast } = useOS();
    const settings = usePhoneLockSettings();
    const [shortcutName, setShortcutName] = useState(settings.shortcutName);
    const [unlockShortcutName, setUnlockShortcutName] = useState(settings.unlockShortcutName);
    const [appWhitelistText, setAppWhitelistText] = useState(settings.appWhitelist.join('\n'));
    const [websiteWhitelistText, setWebsiteWhitelistText] = useState(settings.websiteWhitelist.join('\n'));
    const [now, setNow] = useState(Date.now());

    useEffect(() => {
        setShortcutName(settings.shortcutName);
        setUnlockShortcutName(settings.unlockShortcutName);
        setAppWhitelistText(settings.appWhitelist.join('\n'));
        setWebsiteWhitelistText(settings.websiteWhitelist.join('\n'));
    }, [settings.shortcutName, settings.unlockShortcutName, settings.appWhitelist.join('\n'), settings.websiteWhitelist.join('\n')]);

    useEffect(() => {
        const timer = window.setInterval(() => setNow(Date.now()), 30_000);
        return () => window.clearInterval(timer);
    }, []);

    const phoneLocks = readAppLocks().filter(lock => lock.kind === 'phone' && lock.until > now);
    const enabledCharacters = characters.filter(char => char.phoneLockEnabled === true);

    const save = (patch: Partial<PhoneLockSettings>) => {
        const next: PhoneLockSettings = {
            ...readPhoneLockSettings(),
            shortcutName,
            unlockShortcutName,
            appWhitelist: normalizeWhitelist(appWhitelistText),
            websiteWhitelist: normalizeWhitelist(websiteWhitelistText),
            ...patch,
        };
        writePhoneLockSettings(next);
    };

    const saveWhitelists = () => {
        save({});
        addToast('手机锁快捷指令与白名单已保存', 'success');
    };

    const releaseAll = () => {
        const remaining = readAppLocks().filter(lock => lock.kind !== 'phone');
        writeAppLocks(remaining);
        setNow(Date.now());
        addToast('已解除全部真实手机锁', 'success');
    };

    const testShortcut = () => {
        save({ shortcutName, unlockShortcutName });
        const started = runPhoneLockShortcut('lock', {
            lockerName: '测试',
            minutes: 15,
            note: '这是一条来自 SullyOS 的测试锁定',
            until: Date.now() + 15 * 60_000,
        });
        if (started) {
            addToast('已尝试打开快捷指令，请在快捷指令中确认执行', 'success');
        } else {
            addToast('当前设备不是 iPhone/iPad 网页/PWA，无法调起系统快捷指令', 'info');
        }
    };

    return (
        <div className="space-y-4">
            <p className="text-xs text-slate-500 leading-relaxed">
                iPhone / iPad 的网页端与 PWA 通过「快捷指令」联动真实手机锁：开启总开关并在角色「神经链接 › 应用锁」下方打开对应角色的单独开关后，
                TA 就能触发真实手机锁。网页无法直接调用系统 API 屏蔽 App，真正的系统级限制由你在快捷指令中配置的动作完成。
            </p>

            <div className="rounded-xl bg-slate-50 px-3 py-2.5 text-[11px] leading-relaxed text-slate-500">
                当前环境：{isAppleMobileWeb() ? 'iPhone / iPad' : '非 Apple 移动设备'} · {isStandalonePwa() ? '已作为 PWA 运行' : '网页模式'}
                {enabledCharacters.length > 0 ? ` · 已授权 ${enabledCharacters.length} 个角色` : ' · 尚未给任何角色打开单独开关'}
            </div>

            <div className="border-t border-slate-100 pt-3 space-y-4">
                <SwitchRow label="开启手机锁总开关" checked={settings.enabled} onChange={enabled => save({ enabled })} />
                <SwitchRow label="同时锁定 SullyOS 网页 / PWA 自身" checked={settings.lockPwa} disabled={!settings.enabled} onChange={lockPwa => save({ lockPwa })} />
            </div>

            <div className={`space-y-3 border-t border-slate-100 pt-3 ${settings.enabled ? '' : 'opacity-50'}`}>
                <div>
                    <label className="mb-1.5 block text-xs font-bold text-slate-500">锁定快捷指令名称</label>
                    <input
                        value={shortcutName}
                        onChange={e => setShortcutName(e.target.value)}
                        disabled={!settings.enabled}
                        placeholder="例如：SullyOS 手机锁"
                        className={inputClass}
                    />
                </div>
                <div>
                    <label className="mb-1.5 block text-xs font-bold text-slate-500">解锁快捷指令名称（可留空）</label>
                    <input
                        value={unlockShortcutName}
                        onChange={e => setUnlockShortcutName(e.target.value)}
                        disabled={!settings.enabled}
                        placeholder="例如：SullyOS 解除手机锁"
                        className={inputClass}
                    />
                </div>
                <div>
                    <label className="mb-1.5 block text-xs font-bold text-slate-500">App 白名单（锁机期间允许使用）</label>
                    <textarea
                        value={appWhitelistText}
                        onChange={e => setAppWhitelistText(e.target.value)}
                        disabled={!settings.enabled}
                        rows={3}
                        placeholder={'每行一个，例如：\n电话\n微信\n地图'}
                        className={`${inputClass} resize-none leading-relaxed`}
                    />
                </div>
                <div>
                    <label className="mb-1.5 block text-xs font-bold text-slate-500">网站白名单（锁机期间允许访问）</label>
                    <textarea
                        value={websiteWhitelistText}
                        onChange={e => setWebsiteWhitelistText(e.target.value)}
                        disabled={!settings.enabled}
                        rows={3}
                        placeholder={'每行一个，例如：\nbaidu.com\nmap.baidu.com'}
                        className={`${inputClass} resize-none leading-relaxed`}
                    />
                </div>
                <div className="flex gap-2">
                    <button
                        type="button"
                        onClick={saveWhitelists}
                        disabled={!settings.enabled}
                        className="flex-1 rounded-xl bg-primary py-2.5 text-xs font-bold text-white disabled:opacity-40"
                    >
                        保存快捷指令与白名单
                    </button>
                    <button
                        type="button"
                        onClick={testShortcut}
                        disabled={!settings.enabled}
                        className="flex-1 rounded-xl bg-slate-100 py-2.5 text-xs font-bold text-slate-600 disabled:opacity-40"
                    >
                        测试快捷指令
                    </button>
                </div>
                <div className="rounded-xl bg-slate-50 px-3 py-2.5">
                    <div className="text-xs font-bold text-slate-500">iPhone / iPad 快捷指令联动说明</div>
                    <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-[11px] leading-relaxed text-slate-500">
                        {PHONE_LOCK_SHORTCUT_GUIDE.map((line, index) => <li key={index}>{line}</li>)}
                    </ol>
                </div>
            </div>

            {phoneLocks.length > 0 && (
                <div className="border-t border-slate-100 pt-3 space-y-2">
                    <div className="text-xs font-bold text-slate-500">正在生效的真实手机锁</div>
                    {phoneLocks.map(lock => (
                        <div key={`${lock.byCharId}:${lock.kind}:${lock.targetId}`} className="flex items-center justify-between gap-3 text-sm">
                            <span className="min-w-0 truncate text-slate-600">
                                真实手机锁
                                <span className="text-slate-500"> · {characters.find(c => c.id === lock.byCharId)?.name || '已删除的角色'}</span>
                            </span>
                            <span className="shrink-0 text-xs text-slate-500 tabular-nums">剩余 {formatPhoneLockMinutes(lock.until - now)}</span>
                        </div>
                    ))}
                </div>
            )}

            <button
                type="button"
                disabled={!phoneLocks.length}
                onClick={releaseAll}
                className="w-full rounded-2xl bg-slate-100 py-2.5 text-sm font-medium text-slate-600 transition active:scale-[0.98] disabled:opacity-40 disabled:active:scale-100"
            >
                一键解除真实手机锁
            </button>
        </div>
    );
}
