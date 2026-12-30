import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
    ArrowLeft,
    ArrowsClockwise,
    BookOpen,
    Check,
    Clock,
    FloppyDisk,
    PencilSimple,
    Plus,
    Sparkle,
    SpinnerGap,
    Star,
    Trash,
    UploadSimple,
    X,
} from '@phosphor-icons/react';
import { useOS } from '../../../context/OSContext';
import TokenImg from '../../os/TokenImg';
import {
    LITTLE_THEATER_TEMPLATES,
    buildLittleTheaterMessages,
    buildLittleTheaterTitle,
    collectLittleTheaterPersonas,
    countLittleTheaterWords,
    createLittleTheaterId,
    estimateLittleTheaterReadingMinutes,
    extractLittleTheaterTitle,
    generateLittleTheaterStory,
    loadLittleTheaterRulePresets,
    loadLittleTheaterStories,
    parseImportedWorldbookText,
    removeLittleTheaterRulePreset,
    removeLittleTheaterStory,
    resolveLittleTheaterWordRequirement,
    saveLittleTheaterRulePreset,
    upsertLittleTheaterStory,
    type LittleTheaterConfig,
    type LittleTheaterImportedWorldbook,
    type LittleTheaterRulePreset,
    type LittleTheaterStory,
    type LittleTheaterTemplate,
} from '../../../utils/littleTheater';

interface LittleTheaterProps {
    onSwitchCompanion: () => void;
    onSwitchStory: () => void;
    onClose: () => void;
}

const CARD_CLASS = 'rounded-3xl bg-white/75 p-4 shadow-sm ring-1 ring-white/80';
const INPUT_CLASS = 'w-full rounded-2xl border border-white/80 bg-white/85 px-3 py-2.5 text-sm leading-relaxed text-slate-700 outline-none transition focus:border-violet-300';
const SECTION_LABEL_CLASS = 'text-[10px] uppercase tracking-[.22em] font-bold text-violet-400';

function formatStoryDate(timestamp: number): string {
    const date = new Date(timestamp);
    return `${date.getMonth() + 1}月${date.getDate()}日`;
}

const LittleTheater: React.FC<LittleTheaterProps> = ({ onSwitchCompanion, onSwitchStory, onClose }) => {
    const { characters, userProfile, worldbooks, apiConfig, addToast } = useOS();
    const [view, setView] = useState<'home' | 'config' | 'reader'>('home');
    const [stories, setStories] = useState<LittleTheaterStory[]>(() => loadLittleTheaterStories());
    const [activeStoryId, setActiveStoryId] = useState<string | null>(null);

    // 新建故事配置
    const [personaId, setPersonaId] = useState('default');
    const [selectedCharIds, setSelectedCharIds] = useState<string[]>([]);
    const [selectedWorldbookIds, setSelectedWorldbookIds] = useState<string[]>([]);
    const [importedWorldbooks, setImportedWorldbooks] = useState<LittleTheaterImportedWorldbook[]>([]);
    const [selectedImportedIds, setSelectedImportedIds] = useState<string[]>([]);
    const [customRules, setCustomRules] = useState('');
    const [instruction, setInstruction] = useState('');
    const [activeTemplateId, setActiveTemplateId] = useState<string | undefined>();
    const [templateTitle, setTemplateTitle] = useState('');

    const [generating, setGenerating] = useState(false);
    const [generationPhase, setGenerationPhase] = useState<'new' | 'continue' | 'regenerate' | null>(null);
    const [generationHint, setGenerationHint] = useState('');
    const [error, setError] = useState('');

    // 世界书 + 头部规则预设方案
    const [rulePresets, setRulePresets] = useState<LittleTheaterRulePreset[]>(() => loadLittleTheaterRulePresets());
    const [savingPreset, setSavingPreset] = useState(false);
    const [presetNameDraft, setPresetNameDraft] = useState('');

    // 长按菜单与标题编辑
    const [menuStoryId, setMenuStoryId] = useState<string | null>(null);
    const [editingTitleId, setEditingTitleId] = useState<string | null>(null);
    const [titleDraft, setTitleDraft] = useState('');
    const longPressRef = useRef<{ timer: ReturnType<typeof setTimeout> | null; triggered: boolean }>({ timer: null, triggered: false });

    const generationAbortRef = useRef<AbortController | null>(null);
    const importInputRef = useRef<HTMLInputElement>(null);
    const readerScrollRef = useRef<HTMLElement | null>(null);

    const activeStory = stories.find(story => story.id === activeStoryId) || null;
    const menuStory = stories.find(story => story.id === menuStoryId) || null;
    const editingTitleStory = stories.find(story => story.id === editingTitleId) || null;
    const personaOptions = useMemo(
        () => collectLittleTheaterPersonas(userProfile, characters),
        [userProfile, characters],
    );
    const activePersonaId = personaOptions.some(option => option.id === personaId) ? personaId : 'default';
    const availableWorldbooks = useMemo(
        () => worldbooks.filter(book => !book.disable && !book.bookDisabled),
        [worldbooks],
    );
    const instructionRequirement = useMemo(
        () => resolveLittleTheaterWordRequirement(instruction, 'story'),
        [instruction],
    );

    useEffect(() => () => {
        generationAbortRef.current?.abort();
        if (longPressRef.current.timer !== null) clearTimeout(longPressRef.current.timer);
    }, []);

    const storyCastNames = (story: LittleTheaterStory): string[] => {
        const live = story.config.characterIds
            .map(id => characters.find(char => char.id === id)?.name)
            .filter((name): name is string => !!name);
        if (live.length) return Array.from(new Set(live));
        return Array.from(new Set(story.config.characterNames || []));
    };

    const toggleFavorite = (story: LittleTheaterStory) => {
        try {
            const next = upsertLittleTheaterStory({ ...story, favorite: !story.favorite });
            setStories(next);
        } catch (err: any) {
            console.warn('[LittleTheater] 收藏状态保存失败', err);
            addToast(err?.message || '收藏失败', 'error');
        }
    };

    const clearLongPressTimer = () => {
        if (longPressRef.current.timer !== null) {
            clearTimeout(longPressRef.current.timer);
            longPressRef.current.timer = null;
        }
    };

    const beginLongPress = (story: LittleTheaterStory, event: React.PointerEvent) => {
        if (generating || menuStoryId || editingTitleId) return;
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        clearLongPressTimer();
        longPressRef.current.triggered = false;
        longPressRef.current.timer = setTimeout(() => {
            longPressRef.current.timer = null;
            longPressRef.current.triggered = true;
            setMenuStoryId(story.id);
            setTimeout(() => { longPressRef.current.triggered = false; }, 700);
        }, 480);
    };

    const endLongPress = () => {
        clearLongPressTimer();
        if (longPressRef.current.triggered) {
            setTimeout(() => { longPressRef.current.triggered = false; }, 400);
        }
    };

    const consumeLongPress = () => {
        if (!longPressRef.current.triggered) return false;
        longPressRef.current.triggered = false;
        return true;
    };

    const openTitleEditor = (story: LittleTheaterStory) => {
        setMenuStoryId(null);
        setTitleDraft(story.title);
        setEditingTitleId(story.id);
    };

    const saveTitleEdit = () => {
        if (!editingTitleStory) {
            setEditingTitleId(null);
            return;
        }
        const title = titleDraft.trim().replace(/\s+/g, ' ').slice(0, 60);
        if (!title) {
            addToast('标题不能为空', 'error');
            return;
        }
        try {
            const next = upsertLittleTheaterStory({ ...editingTitleStory, title, updatedAt: Date.now() });
            setStories(next);
            setEditingTitleId(null);
            addToast('标题已修改', 'success');
        } catch (err: any) {
            console.warn('[LittleTheater] 修改标题失败', err);
            addToast(err?.message || '修改标题失败', 'error');
        }
    };

    const deleteStory = (story: LittleTheaterStory) => {
        if (!window.confirm(`删除《${story.title}》？删除后无法恢复。`)) return;
        try {
            setStories(removeLittleTheaterStory(story.id));
            if (activeStoryId === story.id) setActiveStoryId(null);
            if (menuStoryId === story.id) setMenuStoryId(null);
            if (editingTitleId === story.id) setEditingTitleId(null);
            addToast('已删除小剧场', 'info');
        } catch (err: any) {
            addToast(err?.message || '删除失败', 'error');
        }
    };

    const defaultPresetName = (): string => {
        const firstExisting = availableWorldbooks.find(book => selectedWorldbookIds.includes(book.id))?.title?.trim();
        const firstImported = importedWorldbooks.find(book => selectedImportedIds.includes(book.id))?.title?.trim();
        const total = selectedWorldbookIds.length + selectedImportedIds.length;
        const firstTitle = firstExisting || firstImported;
        if (firstTitle) return total > 1 ? `${firstTitle} 等${total}本` : firstTitle;
        const rule = customRules.trim();
        if (rule) return rule.slice(0, 12);
        return `预设组合 ${rulePresets.length + 1}`;
    };

    const beginSavePreset = () => {
        setSavingPreset(true);
        setPresetNameDraft(defaultPresetName());
    };

    const saveCurrentPreset = () => {
        if (!selectedWorldbookIds.length && !selectedImportedIds.length && !customRules.trim()) {
            addToast('请先勾选世界书或填写头部规则后再保存', 'info');
            return;
        }
        const name = presetNameDraft.trim() || defaultPresetName();
        try {
            const next = saveLittleTheaterRulePreset({
                name,
                worldbookIds: [...selectedWorldbookIds],
                importedWorldbooks: importedWorldbooks.filter(book => selectedImportedIds.includes(book.id)),
                customRules: customRules.trim(),
            });
            setRulePresets(next);
            setSavingPreset(false);
            setPresetNameDraft('');
            addToast(`已保存预设方案「${name}」`, 'success');
        } catch (err: any) {
            console.warn('[LittleTheater] 保存预设方案失败', err);
            addToast(err?.message || '保存预设方案失败', 'error');
        }
    };

    const applyRulePreset = (preset: LittleTheaterRulePreset) => {
        setSelectedWorldbookIds([...preset.worldbookIds]);
        const imported = preset.importedWorldbooks || [];
        if (imported.length) {
            setImportedWorldbooks(prev => {
                const existingIds = new Set(prev.map(book => book.id));
                const additions = imported.filter(book => !existingIds.has(book.id));
                return additions.length ? [...prev, ...additions] : prev;
            });
            setSelectedImportedIds(imported.map(book => book.id));
        } else {
            setSelectedImportedIds([]);
        }
        setCustomRules(preset.customRules || '');
        setError('');
        addToast(`已套用预设方案「${preset.name}」`, 'success');
    };

    const deleteRulePreset = (preset: LittleTheaterRulePreset) => {
        if (!window.confirm(`删除预设方案「${preset.name}」？`)) return;
        try {
            setRulePresets(removeLittleTheaterRulePreset(preset.id));
            addToast('已删除预设方案', 'info');
        } catch (err: any) {
            addToast(err?.message || '删除预设方案失败', 'error');
        }
    };

    const resetConfigState = (prefill?: LittleTheaterTemplate) => {
        setPersonaId(personaOptions[0]?.id || 'default');
        setSelectedCharIds([]);
        setSelectedWorldbookIds([]);
        setImportedWorldbooks([]);
        setSelectedImportedIds([]);
        setCustomRules('');
        setInstruction(prefill?.instruction || '');
        setActiveTemplateId(prefill?.id);
        setTemplateTitle(prefill?.title || '');
        setSavingPreset(false);
        setPresetNameDraft('');
        setError('');
    };

    const openConfig = (prefill?: LittleTheaterTemplate) => {
        resetConfigState(prefill);
        setView('config');
    };

    const openReader = (story: LittleTheaterStory) => {
        setActiveStoryId(story.id);
        setError('');
        setView('reader');
    };

    const toggleChar = (id: string) => {
        setSelectedCharIds(prev => prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]);
        setError('');
    };

    const applyTemplate = (template: LittleTheaterTemplate) => {
        setInstruction(template.instruction);
        setActiveTemplateId(template.id);
        setTemplateTitle(template.title);
        setError('');
    };

    const handleImportWorldbook = async (file: File) => {
        try {
            const raw = await file.text();
            const imported = parseImportedWorldbookText(file.name, raw);
            const ids = imported.map(book => book.id);
            setImportedWorldbooks(prev => [...prev, ...imported]);
            setSelectedImportedIds(prev => [...prev, ...ids]);
            addToast(`已导入 ${imported.length} 条世界书条目`, 'success');
        } catch (err: any) {
            console.warn('[LittleTheater] 世界书导入失败', err);
            addToast(err?.message || '世界书导入失败', 'error');
        }
    };

    const startNewStory = async () => {
        if (generating) return;
        if (!selectedCharIds.length) {
            setError('请至少选择一位登场角色。');
            return;
        }
        if (!instruction.trim()) {
            setError('请填写小剧场指令，或点选上方灵感片段自动填充。');
            return;
        }
        const selectedCharacters = characters.filter(char => selectedCharIds.includes(char.id));
        const config: LittleTheaterConfig = {
            personaId: activePersonaId,
            characterIds: [...selectedCharIds],
            characterNames: selectedCharacters.map(char => char.name),
            worldbookIds: [...selectedWorldbookIds],
            importedWorldbooks: importedWorldbooks.filter(book => selectedImportedIds.includes(book.id)),
            customRules: customRules.trim(),
            instruction: instruction.trim(),
            templateId: activeTemplateId,
            templateTitle: templateTitle.trim() || undefined,
        };
        const { system, user, wordRequirement } = buildLittleTheaterMessages({
            config,
            characters,
            worldbooks,
            userProfile,
            mode: 'new',
        });
        const controller = new AbortController();
        generationAbortRef.current = controller;
        setGenerating(true);
        setGenerationPhase('new');
        setGenerationHint(`单次生成 ${wordRequirement.label} 完整故事，请稍候`);
        setError('');
        try {
            const raw = await generateLittleTheaterStory({
                apiConfig,
                system,
                user,
                signal: controller.signal,
                maxTokens: wordRequirement.maxTokens,
            });
            const parsed = extractLittleTheaterTitle(raw);
            const content = parsed.content.trim() || raw;
            const now = Date.now();
            const wordCount = countLittleTheaterWords(content);
            const story: LittleTheaterStory = {
                id: createLittleTheaterId('lt'),
                title: parsed.title || buildLittleTheaterTitle(config, selectedCharacters),
                createdAt: now,
                updatedAt: now,
                config,
                content,
                favorite: false,
                wordCount,
                readingMinutes: estimateLittleTheaterReadingMinutes(wordCount),
            };
            const next = upsertLittleTheaterStory(story);
            setStories(next);
            setActiveStoryId(story.id);
            setView('reader');
            addToast('小剧场已生成', 'success');
        } catch (err: any) {
            if (controller.signal.aborted) {
                addToast('已取消生成', 'info');
                return;
            }
            console.warn('[LittleTheater] 生成小剧场失败', err);
            setError(err?.message || '生成失败，请检查主 API 设置后重试');
        } finally {
            setGenerating(false);
            setGenerationPhase(null);
            generationAbortRef.current = null;
        }
    };

    const handleContinue = async () => {
        if (!activeStory || generating) return;
        const selectedCharacters = characters.filter(char => activeStory.config.characterIds.includes(char.id));
        const { system, user, wordRequirement } = buildLittleTheaterMessages({
            config: activeStory.config,
            characters: selectedCharacters,
            worldbooks,
            userProfile,
            mode: 'continue',
            existingStory: activeStory.content,
        });
        const controller = new AbortController();
        generationAbortRef.current = controller;
        setGenerating(true);
        setGenerationPhase('continue');
        setGenerationHint(wordRequirement.specified ? `紧接前文续写 ${wordRequirement.label}，请稍候` : '紧接前文继续书写完整续章，请稍候');
        setError('');
        try {
            const addition = await generateLittleTheaterStory({
                apiConfig,
                system,
                user,
                signal: controller.signal,
                maxTokens: wordRequirement.maxTokens,
            });
            const content = `${activeStory.content.trim()}\n\n${addition.trim()}`;
            const wordCount = countLittleTheaterWords(content);
            const updated: LittleTheaterStory = {
                ...activeStory,
                content,
                wordCount,
                readingMinutes: estimateLittleTheaterReadingMinutes(wordCount),
                updatedAt: Date.now(),
                continuationCount: (activeStory.continuationCount || 0) + 1,
            };
            const next = upsertLittleTheaterStory(updated);
            setStories(next);
            addToast('续写完成', 'success');
            setTimeout(() => {
                const container = readerScrollRef.current;
                if (container) container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
            }, 120);
        } catch (err: any) {
            if (controller.signal.aborted) {
                addToast('已取消续写', 'info');
                return;
            }
            console.warn('[LittleTheater] 续写失败', err);
            setError(err?.message || '续写失败，请稍后重试');
        } finally {
            setGenerating(false);
            setGenerationPhase(null);
            generationAbortRef.current = null;
        }
    };

    const handleRegenerate = async (targetStory?: LittleTheaterStory) => {
        const story = targetStory || activeStory;
        if (!story || generating) return;
        const fromReader = view === 'reader' && activeStory?.id === story.id;
        const selectedCharacters = characters.filter(char => story.config.characterIds.includes(char.id));
        const { system, user, wordRequirement } = buildLittleTheaterMessages({
            config: story.config,
            characters: selectedCharacters,
            worldbooks,
            userProfile,
            mode: 'regenerate',
            existingStory: story.content,
        });
        const controller = new AbortController();
        generationAbortRef.current = controller;
        setGenerating(true);
        setGenerationPhase('regenerate');
        setGenerationHint(`一次性重写 ${wordRequirement.label} 完整番外，请稍候`);
        setError('');
        try {
            const raw = await generateLittleTheaterStory({
                apiConfig,
                system,
                user,
                signal: controller.signal,
                maxTokens: wordRequirement.maxTokens,
            });
            const parsed = extractLittleTheaterTitle(raw);
            const content = parsed.content.trim() || raw;
            const title = parsed.title || story.title;
            const wordCount = countLittleTheaterWords(content);
            const updated: LittleTheaterStory = {
                ...story,
                title,
                content,
                wordCount,
                readingMinutes: estimateLittleTheaterReadingMinutes(wordCount),
                updatedAt: Date.now(),
            };
            const next = upsertLittleTheaterStory(updated);
            setStories(next);
            addToast(parsed.title ? `已重新生成《${parsed.title}》` : '已重新生成完整故事', 'success');
            if (fromReader) {
                const container = readerScrollRef.current;
                if (container) container.scrollTo({ top: 0, behavior: 'smooth' });
            }
        } catch (err: any) {
            if (controller.signal.aborted) {
                addToast('已取消重新生成', 'info');
                return;
            }
            console.warn('[LittleTheater] 重新生成失败', err);
            const message = err?.message || '重新生成失败，请稍后重试';
            if (fromReader) setError(message);
            else addToast(message, 'error');
        } finally {
            setGenerating(false);
            setGenerationPhase(null);
            generationAbortRef.current = null;
        }
    };

    const renderGenerationOverlay = () => {
        if (!generating) return null;
        const copy = generationPhase === 'continue'
            ? { title: '正在续写下一章…', hint: generationHint || '紧接前文继续书写完整续章，请稍候' }
            : generationPhase === 'regenerate'
                ? { title: '正在重新生成完整故事…', hint: generationHint || '一次性重写完整番外，请稍候' }
                : { title: '正在书写完整长篇番外…', hint: generationHint || '单次生成完整故事，请稍候' };
        return (
            <div className="absolute inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-[#efe9f7]/90 px-8 text-center backdrop-blur-sm">
                <div className="flex h-16 w-16 items-center justify-center rounded-full bg-white/80 text-violet-500 shadow-lg shadow-violet-200/50">
                    <SpinnerGap size={30} className="animate-spin" />
                </div>
                <div>
                    <div className="font-serif text-lg font-semibold text-[#5b4a7d]">{copy.title}</div>
                    <p className="mt-2 text-xs leading-relaxed text-slate-500">{copy.hint}</p>
                </div>
                <button
                    type="button"
                    onClick={() => generationAbortRef.current?.abort()}
                    className="min-h-[42px] rounded-full bg-white/80 px-5 text-xs font-bold text-violet-600 ring-1 ring-violet-200 active:scale-95"
                >
                    取消生成
                </button>
            </div>
        );
    };

    if (view === 'config') {
        return (
            <div className="relative flex h-full w-full flex-col overflow-hidden bg-gradient-to-b from-[#efe9f7] via-[#f4eff9] to-[#f7f2fb] font-light text-slate-800">
                <header className="sully-side-bleed shrink-0 border-b border-white/70 bg-white/55 backdrop-blur" style={{ paddingTop: 'max(1.25rem, var(--chrome-top))' }}>
                    <div className="flex h-16 items-center gap-3 px-4">
                        <button
                            type="button"
                            onClick={() => { if (!generating) { setView('home'); setError(''); } }}
                            aria-label="返回小剧场"
                            className="grid h-9 w-9 place-items-center rounded-full bg-white/70 text-[#8f7bb5] active:scale-90"
                        >
                            <ArrowLeft size={20} />
                        </button>
                        <div className="min-w-0">
                            <div className="text-[10px] font-bold uppercase tracking-[.24em] text-violet-500">Little Theater</div>
                            <h1 className="truncate font-semibold text-[#6a5790]">新建故事</h1>
                        </div>
                        <span className="ml-auto rounded-full bg-white/75 px-3 py-1 text-[10px] font-bold text-violet-500 ring-1 ring-white/80">
                            {instructionRequirement.specified ? `指定字数 · ${instructionRequirement.label}` : `默认 ${instructionRequirement.label}`}
                        </span>
                    </div>
                </header>

                <main className="flex-1 overflow-y-auto px-4 py-4 pb-8 no-scrollbar">
                    <div className="mx-auto max-w-2xl space-y-4">
                        <section className={CARD_CLASS}>
                            <div className="flex items-end justify-between gap-3">
                                <div>
                                    <div className={SECTION_LABEL_CLASS}>Inspiration</div>
                                    <h2 className="mt-0.5 text-sm font-bold text-[#6a5790]">灵感片段</h2>
                                </div>
                                <span className="text-[10px] text-slate-400">点选自动填入小剧场指令</span>
                            </div>
                            <div className="no-scrollbar mt-3 flex snap-x gap-2.5 overflow-x-auto pb-1">
                                {LITTLE_THEATER_TEMPLATES.map(template => (
                                    <button
                                        key={template.id}
                                        type="button"
                                        onClick={() => applyTemplate(template)}
                                        className={`w-36 shrink-0 snap-start rounded-2xl p-3 text-left ring-1 transition active:scale-95 ${activeTemplateId === template.id ? 'ring-2 ring-violet-400 shadow-md' : 'ring-white/80'}`}
                                        style={{ background: template.gradient }}
                                    >
                                        <div className="text-[10px] font-bold text-violet-600/75">{template.subtitle}</div>
                                        <div className="mt-1 font-serif text-sm font-semibold text-[#564577]">{template.title}</div>
                                        <p className="mt-1.5 h-10 overflow-hidden text-[10px] leading-5 text-slate-500">{template.excerpt}</p>
                                    </button>
                                ))}
                            </div>
                        </section>

                        <section className={CARD_CLASS}>
                            <div className="flex items-center justify-between">
                                <div>
                                    <div className={SECTION_LABEL_CLASS}>My Persona</div>
                                    <h2 className="mt-0.5 text-sm font-bold text-[#6a5790]">我的人设</h2>
                                </div>
                                <span className="text-[10px] text-slate-400">单选</span>
                            </div>
                            <div className="mt-3 space-y-2">
                                {personaOptions.map(option => {
                                    const checked = activePersonaId === option.id;
                                    return (
                                        <button
                                            key={option.id}
                                            type="button"
                                            onClick={() => setPersonaId(option.id)}
                                            className={`flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left ring-1 transition active:scale-[0.99] ${checked ? 'bg-violet-50 ring-violet-300' : 'bg-white/70 ring-slate-200/70'}`}
                                        >
                                            <TokenImg value={option.avatar || ''} alt="" className="h-9 w-9 shrink-0 rounded-full bg-slate-100 object-cover" />
                                            <div className="min-w-0 flex-1">
                                                <div className="truncate text-xs font-bold text-slate-700">{option.title}</div>
                                                <div className="mt-0.5 truncate text-[10px] text-slate-400">{option.subtitle}</div>
                                            </div>
                                            <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border ${checked ? 'border-violet-500 bg-violet-500 text-white' : 'border-slate-300 bg-white text-transparent'}`}>
                                                <Check size={12} weight="bold" />
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                        </section>

                        <section className={CARD_CLASS}>
                            <div className="flex items-center justify-between">
                                <div>
                                    <div className={SECTION_LABEL_CLASS}>Characters</div>
                                    <h2 className="mt-0.5 text-sm font-bold text-[#6a5790]">已有角色</h2>
                                </div>
                                <span className="text-[10px] text-slate-400">多选 · 已选 {selectedCharIds.length} 位</span>
                            </div>
                            {characters.length === 0 ? (
                                <div className="mt-3 rounded-2xl bg-white/60 px-3 py-4 text-center text-xs text-slate-400">暂无角色，请先在「神经链接」里创建角色</div>
                            ) : (
                                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                                    {characters.map(char => {
                                        const checked = selectedCharIds.includes(char.id);
                                        return (
                                            <button
                                                key={char.id}
                                                type="button"
                                                onClick={() => toggleChar(char.id)}
                                                className={`flex items-center gap-3 rounded-2xl px-3 py-2.5 text-left ring-1 transition active:scale-[0.99] ${checked ? 'bg-violet-50 ring-violet-300' : 'bg-white/70 ring-slate-200/70'}`}
                                            >
                                                <TokenImg value={char.avatar} alt={char.name} className="h-10 w-10 shrink-0 rounded-xl bg-slate-100 object-cover" />
                                                <div className="min-w-0 flex-1">
                                                    <div className="truncate text-xs font-bold text-slate-700">{char.name}</div>
                                                    <div className="mt-0.5 truncate text-[10px] text-slate-400">{char.description || '点击选择登场'}</div>
                                                </div>
                                                <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-md border ${checked ? 'border-violet-500 bg-violet-500 text-white' : 'border-slate-300 bg-white text-transparent'}`}>
                                                    <Check size={12} weight="bold" />
                                                </span>
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                        </section>

                        <section className={CARD_CLASS}>
                            <div className="flex items-center justify-between gap-3">
                                <div>
                                    <div className={SECTION_LABEL_CLASS}>World & Rules</div>
                                    <h2 className="mt-0.5 text-sm font-bold text-[#6a5790]">世界书与头部规则</h2>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => importInputRef.current?.click()}
                                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl bg-white/80 px-3 text-[11px] font-bold text-violet-600 ring-1 ring-violet-200 active:scale-95"
                                >
                                    <UploadSimple size={14} /> 导入世界书
                                </button>
                                <input
                                    ref={importInputRef}
                                    type="file"
                                    accept=".json,.txt,.md,application/json,text/plain,text/markdown"
                                    className="hidden"
                                    onChange={event => {
                                        const file = event.target.files?.[0];
                                        event.currentTarget.value = '';
                                        if (file) void handleImportWorldbook(file);
                                    }}
                                />
                            </div>

                            <div className="mt-3 rounded-2xl bg-violet-50/70 p-3 ring-1 ring-violet-100">
                                <div className="flex items-center justify-between gap-2">
                                    <div className="min-w-0">
                                        <div className="text-[11px] font-bold text-violet-600">预设方案</div>
                                        <div className="mt-0.5 text-[10px] text-slate-400">保存当前勾选的世界书与头部规则，下次新建一键套用</div>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={beginSavePreset}
                                        className="inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-xl bg-white px-3 text-[11px] font-bold text-violet-600 ring-1 ring-violet-200 active:scale-95"
                                    >
                                        <FloppyDisk size={14} /> 保存当前组合
                                    </button>
                                </div>
                                {savingPreset && (
                                    <div className="mt-2.5 flex flex-col gap-2 rounded-2xl bg-white/85 p-2.5 ring-1 ring-white/80 sm:flex-row sm:items-center">
                                        <input
                                            value={presetNameDraft}
                                            onChange={event => setPresetNameDraft(event.target.value)}
                                            maxLength={40}
                                            placeholder="给这个组合起个名字"
                                            className="min-h-[36px] flex-1 rounded-xl border border-white/80 bg-white px-3 text-xs text-slate-700 outline-none focus:border-violet-300"
                                            onKeyDown={event => {
                                                if (event.key === 'Enter') saveCurrentPreset();
                                                if (event.key === 'Escape') { setSavingPreset(false); setPresetNameDraft(''); }
                                            }}
                                        />
                                        <div className="flex items-center gap-1.5">
                                            <button
                                                type="button"
                                                onClick={saveCurrentPreset}
                                                className="min-h-[36px] rounded-xl bg-violet-500 px-3 text-[11px] font-bold text-white active:scale-95"
                                            >
                                                保存
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => { setSavingPreset(false); setPresetNameDraft(''); }}
                                                className="min-h-[36px] rounded-xl bg-slate-100 px-3 text-[11px] font-bold text-slate-500 active:scale-95"
                                            >
                                                取消
                                            </button>
                                        </div>
                                    </div>
                                )}
                                {rulePresets.length > 0 ? (
                                    <div className="mt-2.5 space-y-1.5">
                                        {rulePresets.map(preset => (
                                            <div key={preset.id} className="flex items-center gap-2 rounded-xl bg-white/80 px-2.5 py-1.5 ring-1 ring-white/80">
                                                <button
                                                    type="button"
                                                    onClick={() => applyRulePreset(preset)}
                                                    className="min-w-0 flex-1 text-left active:opacity-70"
                                                >
                                                    <div className="truncate text-xs font-bold text-slate-700">{preset.name}</div>
                                                    <div className="mt-0.5 truncate text-[10px] text-slate-400">
                                                        {preset.worldbookIds.length + (preset.importedWorldbooks?.length || 0)} 本世界书 · {preset.customRules.trim() ? '含头部规则' : '无头部规则'}
                                                    </div>
                                                </button>
                                                <button
                                                    type="button"
                                                    aria-label={`套用预设方案 ${preset.name}`}
                                                    onClick={() => applyRulePreset(preset)}
                                                    className="min-h-[28px] shrink-0 rounded-lg bg-violet-50 px-2 text-[10px] font-bold text-violet-600 active:scale-95"
                                                >
                                                    套用
                                                </button>
                                                <button
                                                    type="button"
                                                    aria-label={`删除预设方案 ${preset.name}`}
                                                    onClick={() => deleteRulePreset(preset)}
                                                    className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-slate-400 active:bg-rose-50 active:text-rose-500"
                                                >
                                                    <X size={14} />
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <div className="mt-2 text-[10px] text-slate-400">还没有保存的预设方案，勾选世界书并填写头部规则后点「保存当前组合」。</div>
                                )}
                            </div>

                            <div className="mt-3 text-[11px] font-bold text-slate-500">已有世界书（勾选带入）</div>
                            {availableWorldbooks.length === 0 ? (
                                <div className="mt-2 rounded-2xl bg-white/60 px-3 py-3 text-[11px] text-slate-400">暂无已有世界书，可点右上角导入文件。</div>
                            ) : (
                                <div className="mt-2 max-h-52 divide-y divide-slate-100 overflow-y-auto rounded-2xl bg-white/65 px-3 ring-1 ring-white/80">
                                    {availableWorldbooks.map(book => {
                                        const checked = selectedWorldbookIds.includes(book.id);
                                        return (
                                            <label key={book.id} className="flex cursor-pointer items-start gap-2.5 py-2.5">
                                                <input
                                                    type="checkbox"
                                                    checked={checked}
                                                    onChange={() => setSelectedWorldbookIds(prev => prev.includes(book.id) ? prev.filter(id => id !== book.id) : [...prev, book.id])}
                                                    className="mt-0.5 h-4 w-4 shrink-0 accent-violet-500"
                                                />
                                                <span className="min-w-0 flex-1">
                                                    <span className="block truncate text-xs font-bold text-slate-600">{book.title || '未命名世界书'}</span>
                                                    <span className="mt-0.5 block truncate text-[10px] text-slate-400">{book.category || '未分类'} · {String(book.content || '').slice(0, 42)}</span>
                                                </span>
                                            </label>
                                        );
                                    })}
                                </div>
                            )}

                            {importedWorldbooks.length > 0 && (
                                <>
                                    <div className="mt-3 text-[11px] font-bold text-slate-500">已导入世界书</div>
                                    <div className="mt-2 divide-y divide-slate-100 rounded-2xl bg-white/65 px-3 ring-1 ring-white/80">
                                        {importedWorldbooks.map(book => {
                                            const checked = selectedImportedIds.includes(book.id);
                                            return (
                                                <div key={book.id} className="flex items-center gap-2 py-2.5">
                                                    <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-2.5">
                                                        <input
                                                            type="checkbox"
                                                            checked={checked}
                                                            onChange={() => setSelectedImportedIds(prev => prev.includes(book.id) ? prev.filter(id => id !== book.id) : [...prev, book.id])}
                                                            className="mt-0.5 h-4 w-4 shrink-0 accent-violet-500"
                                                        />
                                                        <span className="min-w-0 flex-1">
                                                            <span className="block truncate text-xs font-bold text-slate-600">{book.title}</span>
                                                            <span className="mt-0.5 block truncate text-[10px] text-slate-400">{book.content.slice(0, 48)}</span>
                                                        </span>
                                                    </label>
                                                    <button
                                                        type="button"
                                                        aria-label="移除导入的世界书"
                                                        onClick={() => {
                                                            setImportedWorldbooks(prev => prev.filter(item => item.id !== book.id));
                                                            setSelectedImportedIds(prev => prev.filter(id => id !== book.id));
                                                        }}
                                                        className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-slate-400 active:bg-slate-100"
                                                    >
                                                        <X size={15} />
                                                    </button>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </>
                            )}

                            <div className="mt-3">
                                <label className="block text-[11px] font-bold text-slate-500" htmlFor="little-theater-rules">自定义头部规则（可选）</label>
                                <textarea
                                    id="little-theater-rules"
                                    value={customRules}
                                    onChange={event => setCustomRules(event.target.value)}
                                    rows={3}
                                    className={`${INPUT_CLASS} mt-1.5 resize-y`}
                                    placeholder="例如：全员成年；禁止 OOC；结局必须是 HE；文风细腻克制；不要出现现代网络梗……"
                                />
                            </div>
                        </section>

                        <section className={CARD_CLASS}>
                            <div className="flex items-center justify-between">
                                <div>
                                    <div className={SECTION_LABEL_CLASS}>Instruction</div>
                                    <h2 className="mt-0.5 text-sm font-bold text-[#6a5790]">小剧场指令</h2>
                                </div>
                                <span className="text-[10px] text-slate-400">必填</span>
                            </div>
                            <textarea
                                id="little-theater-instruction"
                                value={instruction}
                                onChange={event => { setInstruction(event.target.value); setError(''); }}
                                rows={5}
                                className={`${INPUT_CLASS} mt-3 resize-y`}
                                placeholder="描述你想要的剧情走向、名场面、氛围与结局……也可以点选上方灵感片段自动填充。"
                            />
                            <p className="mt-1.5 text-[10px] leading-relaxed text-slate-400">
                                生成时会直接复用「设置 → API 配置」里的主 API，单次请求一次写完完整长篇番外（{instructionRequirement.specified ? `优先严格遵循指令中的字数要求：${instructionRequirement.label}` : `未指定字数时默认 ${instructionRequirement.label}`}）。
                            </p>
                        </section>

                        {error && (
                            <div className="rounded-2xl bg-rose-50 px-4 py-3 text-xs leading-relaxed text-rose-600">
                                {error}
                            </div>
                        )}
                    </div>
                </main>

                <div className="shrink-0 border-t border-white/70 bg-white/70 px-4 pt-3 backdrop-blur pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                    <div className="mx-auto max-w-2xl">
                        <button
                            type="button"
                            onClick={() => void startNewStory()}
                            disabled={generating}
                            className="min-h-[48px] w-full rounded-2xl bg-gradient-to-r from-[#8b73c7] via-[#9b7fd4] to-[#b08ad9] px-4 text-sm font-bold text-white shadow-lg shadow-violet-300/40 transition active:scale-[0.99] disabled:opacity-60"
                        >
                            {generating ? '正在生成完整小剧场…' : '开始创作 →'}
                        </button>
                    </div>
                </div>
                {renderGenerationOverlay()}
            </div>
        );
    }

    if (view === 'reader' && activeStory) {
        const paragraphs = activeStory.content
            .split(/\n+/)
            .map(paragraph => paragraph.trim())
            .filter(Boolean);
        const castNames = storyCastNames(activeStory);
        return (
            <div className="relative flex h-full w-full flex-col overflow-hidden bg-gradient-to-b from-[#efe9f7] via-[#f4eff9] to-[#f7f2fb] font-light text-slate-800">
                <header className="sully-side-bleed shrink-0 border-b border-white/70 bg-white/60 backdrop-blur" style={{ paddingTop: 'max(1.25rem, var(--chrome-top))' }}>
                    <div className="flex h-16 items-center gap-3 px-4">
                        <button
                            type="button"
                            onClick={() => { if (!generating) { setView('home'); setError(''); } }}
                            aria-label="返回我的剧场"
                            className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/75 text-[#8f7bb5] active:scale-90"
                        >
                            <ArrowLeft size={20} />
                        </button>
                        <div className="min-w-0 flex-1 text-center">
                            <div className="text-[10px] font-bold uppercase tracking-[.24em] text-violet-400">Little Theater</div>
                            <h1 className="truncate font-serif text-sm font-semibold text-[#5b4a7d]">{activeStory.title}</h1>
                        </div>
                        <button
                            type="button"
                            onClick={() => toggleFavorite(activeStory)}
                            aria-label="收藏"
                            aria-pressed={activeStory.favorite}
                            className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/75 active:scale-90"
                        >
                            <Star size={19} weight={activeStory.favorite ? 'fill' : 'regular'} className={activeStory.favorite ? 'text-amber-400' : 'text-violet-400'} />
                        </button>
                    </div>
                </header>

                <main ref={readerScrollRef} className="flex-1 overflow-y-auto px-4 py-5 pb-8">
                    <div className="mx-auto max-w-2xl space-y-3">
                        {error && (
                            <div className="rounded-2xl bg-rose-50 px-4 py-3 text-xs leading-relaxed text-rose-600">
                                {error}
                            </div>
                        )}
                        <article className="rounded-3xl bg-white/85 p-5 shadow-sm ring-1 ring-white/80 sm:p-7">
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
                                <span className="inline-flex items-center gap-1"><BookOpen size={13} /> 字数 {activeStory.wordCount}</span>
                                <span>·</span>
                                <span className="inline-flex items-center gap-1"><Clock size={13} /> 预计阅读时间 约 {activeStory.readingMinutes} 分钟</span>
                                <span>·</span>
                                <span>{formatStoryDate(activeStory.updatedAt)}</span>
                            </div>
                            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                                {castNames.map(name => (
                                    <span key={name} className="rounded-full bg-violet-50 px-2.5 py-1 text-[10px] font-bold text-violet-600">{name}</span>
                                ))}
                                {activeStory.config.templateTitle && (
                                    <span className="rounded-full bg-pink-50 px-2.5 py-1 text-[10px] font-bold text-pink-500">{activeStory.config.templateTitle}</span>
                                )}
                                {activeStory.favorite && (
                                    <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-bold text-amber-500">已收藏</span>
                                )}
                            </div>
                            <div className="my-5 h-px bg-gradient-to-r from-transparent via-violet-200 to-transparent" />
                            <div className="font-serif text-[15px] leading-8 text-slate-700">
                                {paragraphs.length === 0 ? (
                                    <p className="text-slate-400">（暂无正文）</p>
                                ) : paragraphs.map((paragraph, index) => (
                                    <p key={index} className="mb-4 indent-[2em] last:mb-0">{paragraph}</p>
                                ))}
                            </div>
                        </article>
                    </div>
                </main>

                <div className="shrink-0 border-t border-white/70 bg-white/80 px-4 pt-3 backdrop-blur pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                    <div className="mx-auto grid max-w-2xl grid-cols-3 gap-2">
                        <button
                            type="button"
                            onClick={() => toggleFavorite(activeStory)}
                            className={`inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-2xl px-2 text-xs font-bold ring-1 transition active:scale-95 ${activeStory.favorite ? 'bg-amber-50 text-amber-600 ring-amber-200' : 'bg-white text-slate-600 ring-slate-200'}`}
                        >
                            <Star size={16} weight={activeStory.favorite ? 'fill' : 'regular'} /> 收藏
                        </button>
                        <button
                            type="button"
                            onClick={() => void handleContinue()}
                            disabled={generating}
                            className="inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-2xl bg-white px-2 text-xs font-bold text-violet-600 ring-1 ring-violet-200 transition active:scale-95 disabled:opacity-50"
                        >
                            <Plus size={16} /> 续写
                        </button>
                        <button
                            type="button"
                            onClick={() => void handleRegenerate()}
                            disabled={generating}
                            className="inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-r from-[#8b73c7] to-[#b08ad9] px-2 text-xs font-bold text-white shadow-md shadow-violet-300/35 transition active:scale-95 disabled:opacity-50"
                        >
                            <ArrowsClockwise size={16} /> 重新生成
                        </button>
                    </div>
                </div>
                {renderGenerationOverlay()}
            </div>
        );
    }

    return (
        <div className="relative flex h-full w-full flex-col overflow-hidden bg-gradient-to-b from-[#efe9f7] via-[#f4eff9] to-[#f7f2fb] font-light text-slate-800">
            <header className="sully-side-bleed shrink-0 border-b border-white/70 bg-white/55 backdrop-blur" style={{ paddingTop: 'max(1.25rem, var(--chrome-top))' }}>
                <div className="flex h-16 items-center gap-3 px-4">
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="返回桌面"
                        className="grid h-9 w-9 place-items-center rounded-full bg-white/70 text-[#8f7bb5] active:scale-90"
                    >
                        <ArrowLeft size={20} />
                    </button>
                    <div>
                        <div className="text-[10px] font-bold uppercase tracking-[.24em] text-violet-500">Meet</div>
                        <h1 className="font-semibold text-[#6a5790]">见面</h1>
                    </div>
                    <div className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-white/70 px-3 py-1.5 text-[10px] font-bold text-violet-500 ring-1 ring-white/80">
                        <Sparkle size={13} weight="fill" /> 小剧场
                    </div>
                </div>
                <div className="mx-5 mb-4 grid grid-cols-3 rounded-xl bg-white/45 p-1 shadow-sm">
                    <button type="button" onClick={onSwitchCompanion} className="rounded-lg py-2 text-xs font-bold text-[#8f7bb5]">陪伴</button>
                    <button type="button" onClick={onSwitchStory} className="rounded-lg py-2 text-xs font-bold text-[#8f7bb5]">剧情</button>
                    <button type="button" className="rounded-lg bg-white py-2 text-xs font-bold text-[#715d99] shadow-sm">小剧场</button>
                </div>
            </header>

            <main className="no-scrollbar flex-1 overflow-y-auto px-5 pb-24 pt-5">
                <div className="mx-auto max-w-2xl space-y-7">
                    <section className="flex items-end justify-between gap-4">
                        <div>
                            <div className="text-[10px] font-bold uppercase tracking-[.24em] text-violet-400">Little Theater</div>
                            <h2 className="mt-1 font-serif text-[30px] leading-tight text-[#5d4a82]">小剧场</h2>
                            <p className="mt-2 text-xs leading-relaxed text-slate-500">把未说完的故事，写成一整篇只属于你们的长番外。</p>
                        </div>
                        <div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-white/70 text-violet-400 shadow-sm ring-1 ring-white/80">
                            <BookOpen size={26} />
                        </div>
                    </section>

                    <section>
                        <button
                            type="button"
                            onClick={() => openConfig()}
                            className="flex w-full items-center gap-4 rounded-3xl bg-gradient-to-r from-white/90 via-[#f8f1ff]/90 to-[#f4e9fb]/90 p-4 text-left shadow-sm ring-1 ring-white/80 transition active:scale-[0.99]"
                        >
                            <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-[#9b7fd4] to-[#c39be0] text-white shadow-md shadow-violet-300/40">
                                <Plus size={22} weight="bold" />
                            </div>
                            <div className="min-w-0 flex-1">
                                <div className="font-serif text-base font-semibold text-[#5b4a7d]">开始新故事</div>
                                <div className="mt-1 text-[11px] text-slate-400">选择人设、角色、世界书与灵感 · 一次写完完整长篇番外</div>
                            </div>
                            <span className="text-xl text-violet-300">›</span>
                        </button>
                    </section>

                    <section>
                        <div className="flex items-end justify-between gap-3">
                            <div>
                                <div className={SECTION_LABEL_CLASS}>Inspiration</div>
                                <h2 className="mt-0.5 text-base font-bold text-[#5b4a7d]">灵感片段</h2>
                            </div>
                            <span className="text-[10px] text-slate-400">左右滑动 · 点选即开写</span>
                        </div>
                        <div className="no-scrollbar -mx-5 mt-3 flex snap-x gap-3 overflow-x-auto px-5 pb-2">
                            {LITTLE_THEATER_TEMPLATES.map(template => (
                                <button
                                    key={template.id}
                                    type="button"
                                    onClick={() => openConfig(template)}
                                    className="w-44 shrink-0 snap-start rounded-3xl p-4 text-left shadow-sm ring-1 ring-white/80 transition active:scale-95"
                                    style={{ background: template.gradient }}
                                >
                                    <div className="text-[10px] font-bold text-violet-600/75">{template.subtitle}</div>
                                    <div className="mt-1 font-serif text-base font-semibold text-[#534170]">{template.title}</div>
                                    <p className="mt-2 h-10 overflow-hidden text-[10px] leading-5 text-slate-500">{template.excerpt}</p>
                                    <div className="mt-3 inline-flex items-center gap-1 text-[10px] font-bold text-violet-500">
                                        <Sparkle size={12} weight="fill" /> 用这个灵感
                                    </div>
                                </button>
                            ))}
                        </div>
                    </section>

                    <section>
                        <div className="flex items-end justify-between gap-3">
                            <div>
                                <div className={SECTION_LABEL_CLASS}>My Stories</div>
                                <h2 className="mt-0.5 text-base font-bold text-[#5b4a7d]">我的剧场</h2>
                            </div>
                            <span className="text-[10px] text-slate-400">共 {stories.length} 篇 · 长按卡片管理</span>
                        </div>
                        {stories.length === 0 ? (
                            <div className="mt-3 rounded-3xl border border-dashed border-violet-200/80 bg-white/55 px-4 py-9 text-center">
                                <div className="mx-auto grid h-11 w-11 place-items-center rounded-2xl bg-white/80 text-violet-300">
                                    <BookOpen size={22} />
                                </div>
                                <div className="mt-3 font-serif text-sm font-semibold text-[#6a5790]">还没有小剧场作品</div>
                                <p className="mt-1 text-[11px] text-slate-400">点上方「开始新故事」，让灵感变成一篇完整长篇番外。</p>
                            </div>
                        ) : (
                            <div className="mt-3 space-y-2.5">
                                {stories.map(story => {
                                    const castNames = storyCastNames(story);
                                    return (
                                        <div
                                            key={story.id}
                                            onPointerDown={event => beginLongPress(story, event)}
                                            onPointerUp={endLongPress}
                                            onPointerLeave={endLongPress}
                                            onPointerCancel={endLongPress}
                                            onContextMenu={event => {
                                                event.preventDefault();
                                                if (!generating) setMenuStoryId(story.id);
                                            }}
                                            className="flex select-none items-center gap-3 rounded-3xl bg-white/75 p-3 shadow-sm ring-1 ring-white/80 transition active:scale-[0.99]"
                                        >
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    if (menuStoryId || editingTitleId || consumeLongPress()) return;
                                                    openReader(story);
                                                }}
                                                className="flex min-w-0 flex-1 items-center gap-3 text-left"
                                            >
                                                <div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-[#e8dcfb] via-[#f4e6fa] to-[#fbeaf1] font-serif text-lg font-semibold text-[#6b5595]">
                                                    {story.title.replace(/^[^·]*·\s*/, '').slice(0, 1) || '剧'}
                                                </div>
                                                <div className="min-w-0 flex-1">
                                                    <div className="flex items-center gap-1.5">
                                                        <h3 className="truncate font-serif text-sm font-semibold text-[#564577]">{story.title}</h3>
                                                        {story.favorite && <Star size={13} weight="fill" className="shrink-0 text-amber-400" />}
                                                    </div>
                                                    <div className="mt-1 truncate text-[10px] text-slate-400">
                                                        {castNames.length ? castNames.slice(0, 3).join('、') : '小剧场'} · {story.wordCount} 字 · 预计阅读时间 约 {story.readingMinutes} 分钟
                                                    </div>
                                                    <div className="mt-0.5 text-[10px] text-slate-400">更新于 {formatStoryDate(story.updatedAt)}</div>
                                                </div>
                                            </button>
                                            <button
                                                type="button"
                                                aria-label={`收藏 ${story.title}`}
                                                aria-pressed={story.favorite}
                                                onPointerDown={event => event.stopPropagation()}
                                                onClick={() => toggleFavorite(story)}
                                                className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/80 text-violet-400 active:scale-90"
                                            >
                                                <Star size={16} weight={story.favorite ? 'fill' : 'regular'} className={story.favorite ? 'text-amber-400' : ''} />
                                            </button>
                                            <button
                                                type="button"
                                                aria-label={`删除 ${story.title}`}
                                                onPointerDown={event => event.stopPropagation()}
                                                onClick={() => deleteStory(story)}
                                                className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-slate-400 active:bg-rose-50 active:text-rose-500"
                                            >
                                                <Trash size={16} />
                                            </button>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </section>
                </div>
            </main>

            {menuStory && (
                <div
                    className="absolute inset-0 z-30 flex items-end justify-center bg-slate-900/25 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur-[2px]"
                    onClick={() => setMenuStoryId(null)}
                >
                    <div
                        className="w-full max-w-md rounded-3xl bg-white p-3 shadow-2xl ring-1 ring-white/80"
                        onClick={event => event.stopPropagation()}
                    >
                        <div className="px-3 pb-2 pt-1">
                            <div className="truncate font-serif text-sm font-semibold text-[#564577]">{menuStory.title}</div>
                            <div className="mt-0.5 text-[10px] text-slate-400">长按菜单</div>
                        </div>
                        <div className="divide-y divide-slate-100">
                            <button
                                type="button"
                                onClick={() => openTitleEditor(menuStory)}
                                className="flex min-h-[48px] w-full items-center gap-3 px-3 text-left text-sm font-bold text-slate-700 active:bg-slate-50"
                            >
                                <PencilSimple size={18} className="text-violet-400" /> 修改标题
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    setMenuStoryId(null);
                                    void handleRegenerate(menuStory);
                                }}
                                className="flex min-h-[48px] w-full items-center gap-3 px-3 text-left text-sm font-bold text-slate-700 active:bg-slate-50"
                            >
                                <ArrowsClockwise size={18} className="text-violet-400" /> 重新生成
                            </button>
                            <button
                                type="button"
                                onClick={() => deleteStory(menuStory)}
                                className="flex min-h-[48px] w-full items-center gap-3 px-3 text-left text-sm font-bold text-rose-500 active:bg-rose-50"
                            >
                                <Trash size={18} /> 删除
                            </button>
                        </div>
                        <button
                            type="button"
                            onClick={() => setMenuStoryId(null)}
                            className="mt-2 min-h-[44px] w-full rounded-2xl bg-slate-100 text-xs font-bold text-slate-500 active:scale-[0.99]"
                        >
                            取消
                        </button>
                    </div>
                </div>
            )}

            {editingTitleStory && (
                <div
                    className="absolute inset-0 z-40 flex items-center justify-center bg-slate-900/25 px-5 backdrop-blur-[2px]"
                    onClick={() => setEditingTitleId(null)}
                >
                    <div
                        className="w-full max-w-sm rounded-3xl bg-white p-5 shadow-2xl ring-1 ring-white/80"
                        onClick={event => event.stopPropagation()}
                    >
                        <div className="text-[10px] font-bold uppercase tracking-[.22em] text-violet-400">Title</div>
                        <h3 className="mt-0.5 font-serif text-base font-semibold text-[#5b4a7d]">修改标题</h3>
                        <input
                            autoFocus
                            value={titleDraft}
                            onChange={event => setTitleDraft(event.target.value)}
                            maxLength={60}
                            placeholder="输入新的故事标题"
                            className={`${INPUT_CLASS} mt-3`}
                            onKeyDown={event => {
                                if (event.key === 'Enter') saveTitleEdit();
                                if (event.key === 'Escape') setEditingTitleId(null);
                            }}
                        />
                        <div className="mt-4 grid grid-cols-2 gap-2">
                            <button
                                type="button"
                                onClick={() => setEditingTitleId(null)}
                                className="min-h-[44px] rounded-2xl bg-slate-100 text-xs font-bold text-slate-500 active:scale-95"
                            >
                                取消
                            </button>
                            <button
                                type="button"
                                onClick={saveTitleEdit}
                                className="min-h-[44px] rounded-2xl bg-gradient-to-r from-[#8b73c7] to-[#b08ad9] text-xs font-bold text-white shadow-md shadow-violet-300/35 active:scale-95"
                            >
                                保存
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {renderGenerationOverlay()}
        </div>
    );
};

export default LittleTheater;
