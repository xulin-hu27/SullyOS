import type { APIConfig, CharacterProfile, UserProfile, Worldbook } from '../types';
import { extractContent, safeFetchJson, type SafeFetchInit } from './safeApi';
import { withReasoningEffort } from './reasoningEffort';
import { parseStandardWorldbook } from './worldbook';

export const LITTLE_THEATER_STORAGE_KEY = 'os_little_theater_stories';
export const LITTLE_THEATER_RULE_PRESET_STORAGE_KEY = 'os_little_theater_rule_presets';
export const LITTLE_THEATER_READING_SPEED = 400;

export interface LittleTheaterImportedWorldbook {
    id: string;
    title: string;
    content: string;
}

export interface LittleTheaterConfig {
    personaId: string;
    characterIds: string[];
    characterNames?: string[];
    worldbookIds: string[];
    importedWorldbooks?: LittleTheaterImportedWorldbook[];
    customRules: string;
    instruction: string;
    templateId?: string;
    templateTitle?: string;
}

export interface LittleTheaterStory {
    id: string;
    title: string;
    createdAt: number;
    updatedAt: number;
    config: LittleTheaterConfig;
    content: string;
    favorite: boolean;
    wordCount: number;
    readingMinutes: number;
    continuationCount?: number;
}

export interface LittleTheaterTemplate {
    id: string;
    title: string;
    subtitle: string;
    excerpt: string;
    gradient: string;
    instruction: string;
}

export interface LittleTheaterRulePreset {
    id: string;
    name: string;
    worldbookIds: string[];
    importedWorldbooks?: LittleTheaterImportedWorldbook[];
    customRules: string;
    createdAt: number;
    updatedAt: number;
}

export interface LittleTheaterWordRequirement {
    specified: boolean;
    min: number;
    max: number;
    target?: number;
    label: string;
    prompt: string;
    maxTokens: number;
}

export interface LittleTheaterParsedOutput {
    title: string;
    content: string;
}

export const LITTLE_THEATER_TEMPLATES: LittleTheaterTemplate[] = [
    {
        id: 'reunion',
        title: '破镜重圆',
        subtitle: '现代 · 重逢',
        excerpt: '多年后的雨夜，你们在同一家便利店门口同时伸手去推门。',
        gradient: 'linear-gradient(135deg,#e9dcff 0%,#f7e4f3 55%,#fff1e6 100%)',
        instruction: '写一个现代都市破镜重圆的长篇番外：多年后一场偶然的重逢，把当年没说出口的误会、遗憾与思念重新翻出来。从重逢的尴尬、试探、靠近，到情绪爆发和最终坦诚相待，写完整的情感起承转合，结局温柔而有余韵。',
    },
    {
        id: 'palace',
        title: '宫墙春雪',
        subtitle: '古风 · 宫廷',
        excerpt: '宫宴散后，御花园的雪落满长廊，他提灯等在你回殿的必经之路上。',
        gradient: 'linear-gradient(135deg,#e6e0f7 0%,#f3e8fa 55%,#fceef1 100%)',
        instruction: '写一个古风宫廷背景的长篇番外：一场宫宴之后的雪夜，两个身份悬殊、各有顾虑的人暂时放下规矩与试探，在御花园长廊里共同度过一段暗流涌动的时光。要有细腻的古风场景、含蓄克制的对白、身份压力与真心之间的拉扯，最后落在彼此确认心意的温柔时刻。',
    },
    {
        id: 'campus',
        title: '雨后天台',
        subtitle: '校园 · 青春',
        excerpt: '放学后的天台积着水，你推开门，看见他正把校服外套搭在你的椅背上。',
        gradient: 'linear-gradient(135deg,#dceaff 0%,#e9e1fb 55%,#fbeaf3 100%)',
        instruction: '写一个校园青春题材的长篇番外：放学后的雨后天台，一段没说破的暗恋被突如其来的雨天困在一起。写清少年少女的试探、玩笑、心跳和笨拙的坦白，有校园生活细节与干净清爽的画面感，结尾停在勇敢靠近的那一刻。',
    },
    {
        id: 'fantasy',
        title: '龙与骑士',
        subtitle: '奇幻 · 冒险',
        excerpt: '古堡的钟声敲响十二下，龙焰照亮长夜，一场只属于你们的誓约正在苏醒。',
        gradient: 'linear-gradient(135deg,#ddd7fb 0%,#e8e3fa 55%,#e1f0fb 100%)',
        instruction: '写一个西幻冒险题材的长篇番外：在一座被遗忘的边境古堡中，龙焰、预言与古老的誓约重新苏醒。两位主角在危机中并肩作战，有紧张的战斗场面、奇幻世界细节、彼此托付后背的信任感，以及危机解除后略带宿命感的安静收束。',
    },
    {
        id: 'scifi',
        title: '末日信号',
        subtitle: '科幻 · 末日',
        excerpt: '荒芜的监测站收到一段不该存在的讯号——讯号里念着你的名字。',
        gradient: 'linear-gradient(135deg,#d9e2fb 0%,#e4dcfb 55%,#f3e6f8 100%)',
        instruction: '写一个科幻末日题材的长篇番外：在资源枯竭的荒原监测站，两人收到一段神秘的旧日讯号，并决定沿着信号源出发。途中要穿过废弃城市、沙尘暴与旧时代遗迹，写出孤独世界里的相依为命、悬念推进与最终真相揭晓后的温暖余韵。',
    },
    {
        id: 'mystery',
        title: '雨夜来客',
        subtitle: '悬疑 · 雨夜',
        excerpt: '凌晨两点，门铃响了。他站在门外，衣角沾着雨水，说只借住一晚。',
        gradient: 'linear-gradient(135deg,#dfe0f5 0%,#ebe4fa 55%,#f7edf5 100%)',
        instruction: '写一个悬疑氛围的都市长篇番外：暴雨夜，一位熟悉又神秘的来客敲开了门，请求只借住一晚。随着停电、旧照片和一段被隐瞒的往事逐渐浮出水面，两人的关系在猜疑与关心之间反复摇摆，直到天亮前谜底揭开，留下温柔又意难平的结尾。',
    },
    {
        id: 'slice',
        title: '猫与便利店',
        subtitle: '日常 · 治愈',
        excerpt: '深夜便利店的热牛奶、打盹的橘猫，还有一起躲雨的你们。',
        gradient: 'linear-gradient(135deg,#f9e6da 0%,#f6e8f4 55%,#e8e2fb 100%)',
        instruction: '写一个治愈日常向的长篇番外：一个普通的深夜，两人在便利店躲雨，陆续遇到流浪猫、热饮、旧唱片等小事件。没有激烈冲突，重在生活细节、轻松自然的对话和彼此心照不宣的温柔，让平凡的一晚成为值得珍藏的长久回忆。',
    },
    {
        id: 'republic',
        title: '旧梦阑珊',
        subtitle: '民国 · 旧时光',
        excerpt: '留声机里的歌停了，梧桐叶落进他风衣口袋，也落进你的掌心。',
        gradient: 'linear-gradient(135deg,#efe1d6 0%,#f1e6ee 55%,#e6dff7 100%)',
        instruction: '写一个民国背景的长篇番外：战乱将至的旧城里，两位主角在舞会、报社与梧桐街道之间重逢。要写出时代风雨欲来的压抑、克制的书信与对白、不得不分别的隐痛，以及他们最终在乱世中为彼此做出的选择，结尾含蓄而有力量。',
    },
];

export function createLittleTheaterId(prefix = 'lt'): string {
    return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function countLittleTheaterWords(text: string): number {
    const raw = String(text || '');
    if (!raw.trim()) return 0;
    const cjk = (raw.match(/[\u3400-\u9fff]/g) || []).length;
    const latin = (raw.replace(/[\u3400-\u9fff]/g, ' ').match(/[A-Za-z0-9]+/g) || []).length;
    return cjk + latin;
}

export function estimateLittleTheaterReadingMinutes(wordCount: number): number {
    if (!Number.isFinite(wordCount) || wordCount <= 0) return 0;
    return Math.max(1, Math.ceil(wordCount / LITTLE_THEATER_READING_SPEED));
}

const LITTLE_THEATER_CN_DIGITS: Record<string, number> = {
    零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9,
};

function parseChineseNumber(raw: string): number | null {
    const text = String(raw || '').trim();
    if (!text) return null;
    if (/^\d+(?:\.\d+)?$/.test(text)) return Number(text);
    if (!/^[零〇一二两三四五六七八九十百千万]+$/.test(text)) return null;
    let total = 0;
    let section = 0;
    let number = 0;
    let lastUnit = 0;
    let sawZero = false;
    for (const ch of text) {
        const digit = LITTLE_THEATER_CN_DIGITS[ch];
        if (digit !== undefined) {
            if (digit === 0) sawZero = true;
            number = digit;
            continue;
        }
        const unit = ch === '十' ? 10 : ch === '百' ? 100 : ch === '千' ? 1000 : ch === '万' ? 10000 : 0;
        if (!unit) continue;
        if (unit === 10000) {
            section = (section + number) || 1;
            total += section * 10000;
            section = 0;
            number = 0;
            lastUnit = 10000;
            sawZero = false;
        } else {
            section += (number || 1) * unit;
            number = 0;
            lastUnit = unit;
            sawZero = false;
        }
    }
    if (number > 0) {
        if (!sawZero && lastUnit >= 100 && total + section >= lastUnit) {
            total += section + number * (lastUnit / 10);
        } else {
            total += section + number;
        }
    } else {
        total += section;
    }
    return total > 0 ? Math.round(total) : null;
}

function parseWordCountValue(token: string, multiplier?: string): number | null {
    const base = parseChineseNumber(token);
    if (base == null) return null;
    const unit = String(multiplier || '').toLowerCase();
    let value = base;
    if (unit === '万' || unit === 'w') value *= 10000;
    else if (unit === '千' || unit === 'k') value *= 1000;
    value = Math.round(value);
    if (!Number.isFinite(value) || value <= 0 || value > 500000) return null;
    return value;
}

function maxTokensForWordCount(maxWords: number): number {
    return Math.max(4096, Math.min(64000, Math.round(maxWords * 2.4)));
}

/**
 * 动态字数要求：
 * - 指令中明确写了字数/区间/以上/以内时，优先严格遵循用户要求；
 * - 未指定时，整篇故事默认 3000-5000 字，续写默认 1800-2800 字。
 */
export function resolveLittleTheaterWordRequirement(
    instruction: string,
    mode: 'story' | 'continue' = 'story',
): LittleTheaterWordRequirement {
    const text = String(instruction || '');
    const scope = mode === 'continue' ? '本次续写' : '整篇故事';
    const defaultRequirement: LittleTheaterWordRequirement = mode === 'continue'
        ? {
            specified: false,
            min: 1800,
            max: 2800,
            label: '1800-2800 字',
            prompt: '本次续写目标 1800~2800 个汉字，请充分展开场景、对话、动作、心理与感官细节，避免流水账和总结式提纲。',
            maxTokens: 8000,
        }
        : {
            specified: false,
            min: 3000,
            max: 5000,
            label: '3000-5000 字',
            prompt: '整篇故事默认目标字数为 3000~5000 个汉字，请充分展开场景、对话、动作、心理与感官细节，避免流水账和总结式提纲。',
            maxTokens: 12000,
        };

    const numberPattern = '(\\d+(?:\\.\\d+)?|[零〇一二两三四五六七八九十百千万]+)';
    const multiplierPattern = '\\s*(万|w|W|千|k|K)?';
    const rangePattern = new RegExp(`${numberPattern}${multiplierPattern}\\s*字?\\s*(?:到|至|-|~|～|—|–)\\s*${numberPattern}${multiplierPattern}\\s*(?:字|(?=$|[，。；;、\\s]))`);
    const rangeMatch = rangePattern.exec(text);
    if (rangeMatch) {
        const first = parseWordCountValue(rangeMatch[1], rangeMatch[2]);
        const second = parseWordCountValue(rangeMatch[3], rangeMatch[4]);
        if (first && second) {
            const min = Math.min(first, second);
            const max = Math.max(first, second);
            return {
                specified: true,
                min,
                max,
                label: `${min}-${max} 字`,
                prompt: `用户在小剧场指令中已明确指定字数：${min}~${max} 字。必须严格按用户指定字数完成${scope}，控制在 ${min}~${max} 字之间，不要套用默认字数。`,
                maxTokens: maxTokensForWordCount(max),
            };
        }
    }

    const unitPattern = new RegExp(`${numberPattern}${multiplierPattern}\\s*字\\s*(左右|上下|以内|以上|内|整|的)?`, 'g');
    const labelPattern = new RegExp(`字数\\s*(?:[:：]|要求|目标|控制在|约|大约|在)?\\s*${numberPattern}${multiplierPattern}\\s*(?:字)?\\s*(左右|上下|以内|以上|内|整)?`, 'g');
    const matches: Array<{ value: number; index: number; end: number; qualifier: string; header: string }> = [];
    for (const re of [unitPattern, labelPattern]) {
        re.lastIndex = 0;
        let match: RegExpExecArray | null;
        while ((match = re.exec(text)) !== null) {
            const value = parseWordCountValue(match[1], match[2]);
            if (value) {
                matches.push({
                    value,
                    index: match.index,
                    end: match.index + match[0].length,
                    qualifier: (match[3] || '').trim(),
                    header: match[0],
                });
            }
        }
    }
    matches.sort((a, b) => a.index - b.index);
    const picked = matches[0];
    if (!picked) return defaultRequirement;

    const target = picked.value;
    const before = text.slice(Math.max(0, picked.index - 12), picked.index);
    const after = text.slice(picked.end, picked.end + 8);
    const qualifier = picked.qualifier || after.slice(0, 4);
    const isMin = /(?:不少于|至少|不低于|起码|最少)/.test(before) || /以上/.test(qualifier);
    const isMax = /(?:不超过|不多于|最多|至多|别超过|不要超过)/.test(before) || /以内|以下/.test(qualifier);
    if (isMax && !isMin) {
        const min = Math.max(100, Math.round(target * 0.75));
        const max = target;
        return {
            specified: true,
            min,
            max,
            target,
            label: `不超过 ${target} 字`,
            prompt: `用户在小剧场指令中明确要求不超过 ${target} 字，请将${scope}控制在 ${min}~${max} 字之间，不要超出 ${target} 字。`,
            maxTokens: maxTokensForWordCount(max),
        };
    }
    if (isMin) {
        const min = target;
        const max = Math.round(target * 1.25);
        return {
            specified: true,
            min,
            max,
            target,
            label: `不少于 ${target} 字`,
            prompt: `用户在小剧场指令中明确要求不少于 ${target} 字，请将${scope}写到 ${min}~${max} 字之间，不得少于 ${target} 字。`,
            maxTokens: maxTokensForWordCount(max),
        };
    }
    const approximate = /左右|上下|大约|大概|约|近/.test(`${before}${picked.header}${qualifier}`);
    const min = Math.max(100, Math.round(target * 0.9));
    const max = Math.round(target * 1.1);
    return {
        specified: true,
        min,
        max,
        target,
        label: approximate ? `约 ${target} 字` : `${target} 字`,
        prompt: `用户在小剧场指令中已明确指定字数：约 ${target} 字（请控制在 ${min}~${max} 字之间）。必须优先严格遵循用户指定字数完成${scope}，不要套用默认字数。`,
        maxTokens: maxTokensForWordCount(max),
    };
}

const LITTLE_THEATER_TITLE_LABEL_PATTERN = '(?:(?:小剧场)?(?:故事)?(?:标题|题目|篇名|名称)|小剧场指令|指令|要求|番外)';

function cleanLittleTheaterTitle(raw: string): string {
    let title = String(raw || '').trim();
    if (!title) return '';
    title = title.replace(/[$＄￥¥]/g, '').trim();
    title = title.replace(/^#{1,6}\s*/, '').replace(/^[>*\-•]\s+/, '');
    title = title.replace(/\*\*|\*|__|~~|`/g, '');
    title = title.replace(/^(?:好的|以下是|这是)[，,：:\s]+/, '');
    title = title.replace(/^[【\[]\s*(?:小剧场|番外|故事|标题|题目|篇名|名称)\s*[】\]]\s*[:：]?\s*/, '');
    for (let i = 0; i < 3; i++) {
        const next = title.replace(new RegExp(`^${LITTLE_THEATER_TITLE_LABEL_PATTERN}\\s*[:：]\\s*`), '');
        if (next === title) break;
        title = next.trim();
    }
    for (let i = 0; i < 3; i++) {
        const next = title
            .replace(/^[《「『“"'【\[]+/, '')
            .replace(/[》」』”"'】\]]+(?=\s*$)/, '')
            .trim();
        if (next === title) break;
        title = next;
    }
    title = title
        .replace(/[\u0000-\u001f\u007f]/g, ' ')
        .replace(/[#$＃￥¥*_~`^&|\\<>@%+={}\[\]]/g, '')
        .replace(/\s+/g, ' ')
        .replace(/^[：:、，,。.\-—\s]+|[：:、，,。.\-—\s”’」』】》"'`]+$/g, '')
        .trim();
    if (!title) return '';
    if (title.length > 48) return '';
    if (/^(?:标题|题目|篇名|名称|故事标题|小剧场|未命名|无标题|正文|故事正文)$/.test(title)) return '';
    if (/^(?:请|帮我|麻烦|用户|根据|按照|写一|创作|生成|小剧场指令|指令)/.test(title)) return '';
    if (/。/.test(title) && title.length > 12) return '';
    return title;
}

/**
 * 从模型输出中提取第一行标题并分离正文。
 * 支持《标题》、"标题：《标题》"、带 $ 等特殊符号或指令前缀的写法；
 * 提取不到干净标题时返回空 title，由调用方保留默认命名。
 */
export function extractLittleTheaterTitle(raw: string): LittleTheaterParsedOutput {
    const text = String(raw || '').replace(/\r\n/g, '\n').trim();
    if (!text) return { title: '', content: '' };
    const lines = text.split('\n');
    const firstIndex = lines.findIndex(line => line.trim());
    if (firstIndex < 0) return { title: '', content: '' };
    const firstLine = lines[firstIndex].trim();
    const restLines = lines.slice(firstIndex + 1);
    const restContent = restLines.join('\n').trim();

    const inlineWrapped = /^(?:#{1,6}\s*)?(?:[【\[]?\s*(?:故事)?(?:标题|题目|篇名|名称)\s*[】\]]?\s*[:：]?\s*)?[《「『]([^》」』]{1,48})[》」』]\s*(.*)$/.exec(firstLine);
    if (inlineWrapped) {
        const title = cleanLittleTheaterTitle(inlineWrapped[1]);
        const trailingRaw = inlineWrapped[2].trim();
        const trailing = /^[。.!！?？:：、，,\s]*$/.test(trailingRaw) ? '' : trailingRaw;
        const content = [trailing, restContent].filter(Boolean).join('\n').trim();
        if (title && content) return { title, content };
    }

    const cleanFirst = cleanLittleTheaterTitle(firstLine);
    const isPlausible = !!cleanFirst
        && cleanFirst.length <= 40
        && firstLine.length <= 60
        && !/[。；;]/.test(cleanFirst)
        && !(/,|，/.test(cleanFirst) && cleanFirst.length > 30)
        && cleanFirst.split(/\s+/).length <= 8;
    if (isPlausible && restContent) {
        return { title: cleanFirst, content: restContent };
    }
    if (/^(?:#{1,6}\s*)?(?:[【\[]?\s*(?:故事)?(?:标题|题目|篇名|名称)\s*[】\]]?\s*[:：]?)\s*$/.test(firstLine)) {
        return { title: '', content: restContent };
    }
    return { title: '', content: text };
}

function storageOf(): Storage | null {
    try {
        return typeof localStorage !== 'undefined' ? localStorage : null;
    } catch {
        return null;
    }
}

function normalizeStoredStory(raw: any): LittleTheaterStory | null {
    if (!raw || typeof raw !== 'object') return null;
    const configRaw = raw.config && typeof raw.config === 'object' ? raw.config : {};
    const content = typeof raw.content === 'string' ? raw.content : '';
    const wordCount = typeof raw.wordCount === 'number' && raw.wordCount > 0
        ? raw.wordCount
        : countLittleTheaterWords(content);
    const config: LittleTheaterConfig = {
        personaId: typeof configRaw.personaId === 'string' && configRaw.personaId ? configRaw.personaId : 'default',
        characterIds: Array.isArray(configRaw.characterIds) ? configRaw.characterIds.filter((id: unknown): id is string => typeof id === 'string') : [],
        characterNames: Array.isArray(configRaw.characterNames) ? configRaw.characterNames.filter((name: unknown): name is string => typeof name === 'string') : undefined,
        worldbookIds: Array.isArray(configRaw.worldbookIds) ? configRaw.worldbookIds.filter((id: unknown): id is string => typeof id === 'string') : [],
        importedWorldbooks: Array.isArray(configRaw.importedWorldbooks)
            ? configRaw.importedWorldbooks
                .filter((book: any) => book && typeof book.title === 'string' && typeof book.content === 'string')
                .map((book: any) => ({ id: String(book.id || createLittleTheaterId('lt-wb')), title: book.title, content: book.content }))
            : [],
        customRules: typeof configRaw.customRules === 'string' ? configRaw.customRules : '',
        instruction: typeof configRaw.instruction === 'string' ? configRaw.instruction : '',
        templateId: typeof configRaw.templateId === 'string' ? configRaw.templateId : undefined,
        templateTitle: typeof configRaw.templateTitle === 'string' ? configRaw.templateTitle : undefined,
    };
    return {
        id: typeof raw.id === 'string' && raw.id ? raw.id : createLittleTheaterId(),
        title: typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim() : '未命名小剧场',
        createdAt: Number.isFinite(Number(raw.createdAt)) ? Number(raw.createdAt) : Date.now(),
        updatedAt: Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : Date.now(),
        config,
        content,
        favorite: raw.favorite === true,
        wordCount,
        readingMinutes: estimateLittleTheaterReadingMinutes(wordCount),
        continuationCount: Number.isFinite(Number(raw.continuationCount)) ? Number(raw.continuationCount) : undefined,
    };
}

export function loadLittleTheaterStories(): LittleTheaterStory[] {
    const storage = storageOf();
    if (!storage) return [];
    try {
        const raw = storage.getItem(LITTLE_THEATER_STORAGE_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.stories) ? parsed.stories : [];
        return (list as any[])
            .map(normalizeStoredStory)
            .filter((story): story is LittleTheaterStory => !!story)
            .sort((a, b) => b.updatedAt - a.updatedAt);
    } catch (err) {
        console.warn('[LittleTheater] 读取我的剧场失败', err);
        return [];
    }
}

export function persistLittleTheaterStories(stories: LittleTheaterStory[]): void {
    const storage = storageOf();
    if (!storage) return;
    try {
        storage.setItem(LITTLE_THEATER_STORAGE_KEY, JSON.stringify(stories));
    } catch (err) {
        console.warn('[LittleTheater] 保存我的剧场失败', err);
        throw new Error('保存小剧场失败：本地存储空间不足或被禁用');
    }
}

export function upsertLittleTheaterStory(story: LittleTheaterStory): LittleTheaterStory[] {
    const list = loadLittleTheaterStories();
    const index = list.findIndex(item => item.id === story.id);
    const normalized = normalizeStoredStory(story);
    if (!normalized) throw new Error('无效的小剧场作品');
    const next = index >= 0
        ? list.map((item, i) => (i === index ? normalized : item))
        : [normalized, ...list];
    next.sort((a, b) => b.updatedAt - a.updatedAt);
    persistLittleTheaterStories(next);
    return next;
}

export function removeLittleTheaterStory(id: string): LittleTheaterStory[] {
    const next = loadLittleTheaterStories().filter(story => story.id !== id);
    persistLittleTheaterStories(next);
    return next;
}

function normalizeRulePreset(raw: any): LittleTheaterRulePreset | null {
    if (!raw || typeof raw !== 'object') return null;
    const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 40) : '';
    const customRules = typeof raw.customRules === 'string' ? raw.customRules : '';
    const worldbookIds = Array.isArray(raw.worldbookIds)
        ? raw.worldbookIds.filter((id: unknown): id is string => typeof id === 'string')
        : [];
    const importedWorldbooks = Array.isArray(raw.importedWorldbooks)
        ? raw.importedWorldbooks
            .filter((book: any) => book && typeof book.title === 'string' && typeof book.content === 'string')
            .map((book: any) => ({
                id: String(book.id || createLittleTheaterId('lt-wb')),
                title: book.title,
                content: book.content,
            }))
        : [];
    if (!name && !worldbookIds.length && !importedWorldbooks.length && !customRules.trim()) return null;
    const now = Date.now();
    return {
        id: typeof raw.id === 'string' && raw.id ? raw.id : createLittleTheaterId('lt-rule'),
        name: name || `预设方案 ${now.toString(36).slice(-4)}`,
        worldbookIds,
        importedWorldbooks: importedWorldbooks.length ? importedWorldbooks : undefined,
        customRules,
        createdAt: Number.isFinite(Number(raw.createdAt)) ? Number(raw.createdAt) : now,
        updatedAt: Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : now,
    };
}

export function loadLittleTheaterRulePresets(): LittleTheaterRulePreset[] {
    const storage = storageOf();
    if (!storage) return [];
    try {
        const raw = storage.getItem(LITTLE_THEATER_RULE_PRESET_STORAGE_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.presets) ? parsed.presets : [];
        return (list as any[])
            .map(normalizeRulePreset)
            .filter((preset): preset is LittleTheaterRulePreset => !!preset)
            .sort((a, b) => b.updatedAt - a.updatedAt);
    } catch (err) {
        console.warn('[LittleTheater] 读取预设方案失败', err);
        return [];
    }
}

export function persistLittleTheaterRulePresets(presets: LittleTheaterRulePreset[]): void {
    const storage = storageOf();
    if (!storage) return;
    try {
        storage.setItem(LITTLE_THEATER_RULE_PRESET_STORAGE_KEY, JSON.stringify(presets));
    } catch (err) {
        console.warn('[LittleTheater] 保存预设方案失败', err);
        throw new Error('保存预设方案失败：本地存储空间不足或被禁用');
    }
}

export function saveLittleTheaterRulePreset(input: {
    name: string;
    worldbookIds: string[];
    importedWorldbooks?: LittleTheaterImportedWorldbook[];
    customRules: string;
}): LittleTheaterRulePreset[] {
    const list = loadLittleTheaterRulePresets();
    const now = Date.now();
    const preset = normalizeRulePreset({
        id: createLittleTheaterId('lt-rule'),
        name: input.name.trim() || `预设方案 ${list.length + 1}`,
        worldbookIds: input.worldbookIds,
        importedWorldbooks: input.importedWorldbooks,
        customRules: input.customRules,
        createdAt: now,
        updatedAt: now,
    });
    if (!preset) throw new Error('当前没有可保存的世界书或头部规则');
    const next = [preset, ...list].sort((a, b) => b.updatedAt - a.updatedAt);
    persistLittleTheaterRulePresets(next);
    return next;
}

export function removeLittleTheaterRulePreset(id: string): LittleTheaterRulePreset[] {
    const next = loadLittleTheaterRulePresets().filter(preset => preset.id !== id);
    persistLittleTheaterRulePresets(next);
    return next;
}

export function buildLittleTheaterTitle(config: LittleTheaterConfig, characters: CharacterProfile[]): string {
    const names = characters.length
        ? characters.map(char => char.name).filter(Boolean)
        : (config.characterNames || []).filter(Boolean);
    const cast = names.slice(0, 2).join('×') || '小剧场';
    const theme = config.templateTitle?.trim() || config.instruction.trim().slice(0, 12) || '长篇番外';
    return `${cast} · ${theme}`;
}

export function parseImportedWorldbookText(fileName: string, rawText: string): LittleTheaterImportedWorldbook[] {
    const text = String(rawText || '').trim();
    if (!text) throw new Error('文件内容为空');
    const stamp = Date.now();
    const baseTitle = fileName.replace(/\.[^.]+$/, '').trim() || '导入的世界书';

    try {
        const books = parseStandardWorldbook(text, '小剧场');
        const usable = books.filter(book => !book.disable && book.content.trim());
        if (usable.length) {
            return usable.map((book, index) => ({
                id: `lt-wb-${stamp}-${index}-${Math.random().toString(36).slice(2, 6)}`,
                title: String(book.title || `${baseTitle} ${index + 1}`).trim(),
                content: book.content.trim(),
            }));
        }
    } catch { /* 不是标准世界书 JSON，继续尝试通用格式 */ }

    try {
        const parsed = JSON.parse(text);
        const rawList = Array.isArray(parsed)
            ? parsed
            : Array.isArray(parsed?.entries)
                ? parsed.entries
                : Array.isArray(parsed?.worldbook?.entries)
                    ? parsed.worldbook.entries
                    : [parsed];
        const list = (rawList as any[])
            .filter(item => item && typeof item.content === 'string' && item.content.trim())
            .map((item, index) => ({
                id: `lt-wb-${stamp}-${index}-${Math.random().toString(36).slice(2, 6)}`,
                title: String(item.title || item.comment || item.name || `${baseTitle} ${index + 1}`).trim(),
                content: String(item.content).trim(),
            }));
        if (list.length) return list;
    } catch { /* 当纯文本导入 */ }

    return [{
        id: `lt-wb-${stamp}-0-${Math.random().toString(36).slice(2, 6)}`,
        title: baseTitle,
        content: text.slice(0, 30000),
    }];
}

export interface LittleTheaterPersonaOption {
    id: string;
    title: string;
    subtitle: string;
    avatar?: string;
}

export function collectLittleTheaterPersonas(
    userProfile: UserProfile | null | undefined,
    characters: CharacterProfile[],
): LittleTheaterPersonaOption[] {
    const options: LittleTheaterPersonaOption[] = [{
        id: 'default',
        title: userProfile?.name?.trim() || '我的档案',
        subtitle: userProfile?.bio?.trim() || '使用主用户档案进入故事',
        avatar: userProfile?.avatar,
    }];
    for (const char of characters) {
        const persona = char.userPersona;
        const detail = [persona?.name, persona?.appearance, persona?.supplement].map(value => String(value || '').trim()).filter(Boolean).join(' · ');
        if (!detail) continue;
        options.push({
            id: `char:${char.id}`,
            title: persona?.name?.trim() || `在${char.name}面前的我`,
            subtitle: detail,
            avatar: userProfile?.perCharAvatars?.[char.id] || userProfile?.avatar,
        });
    }
    return options;
}

function resolvePersonaContext(userProfile: UserProfile | null | undefined, characters: CharacterProfile[], personaId: string): string {
    if (personaId.startsWith('char:')) {
        const charId = personaId.slice('char:'.length);
        const owner = characters.find(char => char.id === charId);
        const persona = owner?.userPersona;
        if (persona) {
            const lines = [
                persona.name ? `名字：${persona.name}` : '',
                persona.appearance ? `外貌：${persona.appearance}` : '',
                persona.supplement ? `补充设定：${persona.supplement}` : '',
            ].filter(Boolean);
            if (lines.length) return lines.join('\n');
        }
    }
    if (!userProfile) return '';
    const lines = [
        userProfile.name ? `名字：${userProfile.name}` : '',
        userProfile.bio ? `简介：${userProfile.bio}` : '',
    ].filter(Boolean);
    return lines.join('\n');
}

function buildCharacterContext(char: CharacterProfile): string {
    const lines = [`姓名：${char.name}`];
    if (char.description?.trim()) lines.push(`简介：${char.description.trim().slice(0, 400)}`);
    if (char.appearancePrompt?.trim()) lines.push(`外貌：${char.appearancePrompt.trim().slice(0, 500)}`);
    if (char.systemPrompt?.trim()) lines.push(`核心设定：${char.systemPrompt.trim().slice(0, 1200)}`);
    if (char.worldview?.trim()) lines.push(`世界观补充：${char.worldview.trim().slice(0, 600)}`);
    return lines.join('\n');
}

export function buildLittleTheaterMessages(input: {
    config: LittleTheaterConfig;
    characters: CharacterProfile[];
    worldbooks: Worldbook[];
    userProfile: UserProfile | null | undefined;
    mode?: 'new' | 'continue' | 'regenerate';
    existingStory?: string;
}): { system: string; user: string; wordRequirement: LittleTheaterWordRequirement } {
    const mode = input.mode || 'new';
    const config = input.config;
    const selectedCharacters = input.characters.filter(char => config.characterIds.includes(char.id));
    const selectedBooks = input.worldbooks.filter(book => config.worldbookIds.includes(book.id) && !book.disable && !book.bookDisabled);
    const importedBooks = config.importedWorldbooks || [];

    const personaText = resolvePersonaContext(input.userProfile, input.characters, config.personaId);
    const characterText = selectedCharacters.length
        ? selectedCharacters.map(buildCharacterContext).join('\n\n')
        : (config.characterNames?.length ? `登场角色：${config.characterNames.join('、')}（角色档案暂不可用，请按名字与已有正文保持人设）` : '');
    const worldbookText = [
        ...selectedBooks.map(book => `【世界书 · ${book.title || '未命名'}】\n${String(book.content || '').trim().slice(0, 1800)}`),
        ...importedBooks.map(book => `【导入世界书 · ${book.title || '未命名'}】\n${String(book.content || '').trim().slice(0, 2200)}`),
    ].filter(Boolean).join('\n\n');
    const instruction = String(config.instruction || '').trim();
    const customRules = String(config.customRules || '').trim();
    const existingStory = String(input.existingStory || '').trim();
    const wordRequirement = resolveLittleTheaterWordRequirement(instruction, mode === 'continue' ? 'continue' : 'story');

    const castNames = selectedCharacters.length
        ? selectedCharacters.map(char => char.name).join('、')
        : (config.characterNames || []).join('、') || '登场角色';

    const sharedContext = [
        personaText ? `【我的人设】\n${personaText}` : '',
        characterText ? `【登场角色】\n${characterText}` : '',
        worldbookText ? `【世界书设定】\n${worldbookText}` : '',
        customRules ? `【自定义头部规则】\n${customRules}` : '',
        instruction ? `【小剧场指令】\n${instruction}` : '',
    ].filter(Boolean).join('\n\n');

    if (mode === 'continue') {
        const storyTail = existingStory.length > 12000 ? existingStory.slice(-12000) : existingStory;
        return {
            system: [
                '你是一位擅长中文长篇叙事的小说家，正在续写一篇小剧场长篇番外。',
                '',
                '【必须遵守】',
                '1. 紧接已有正文的结尾继续往下写，只输出新续写的剧情，不要重复、改写或总结上文，也不要再输出标题。',
                `2. 一次性写完这一段完整续章，${wordRequirement.prompt}要有新的推进、冲突或情感发展与自然收束，不要只写一小节就停下。`,
                '3. 直接输出故事正文，不要输出标题、章节标题、大纲、解释、字数统计，也不要用 Markdown 标题、代码块或分割线。',
                '4. 严格保持与前文一致的角色姓名、外貌、性格、说话口吻、人物关系和世界观，尊重我的人设、世界书与头部规则。',
                '5. 不要提及 AI、模型、提示词或“根据要求”等元话语。',
            ].join('\n'),
            user: [
                sharedContext,
                `【已有正文${existingStory.length > 12000 ? '（节选最近部分）' : ''}】\n${storyTail || '（暂无正文）'}`,
                `【续写任务】\n请紧接上文结尾，继续写一段完整、自然收束的续章；字数要求：${wordRequirement.label}。保持第三人称或原文叙事视角，重点写 ${castNames} 的新经历与情感推进。`,
            ].filter(Boolean).join('\n\n'),
            wordRequirement,
        };
    }

    const isRegenerate = mode === 'regenerate';
    return {
        system: [
            '你是一位擅长中文长篇叙事的小说家，正在为用户创作一篇完整的小剧场长篇番外。',
            '',
            '【必须遵守】',
            '1. 第一行必须单独输出故事标题，用《》包裹（例如：《雨夜重逢》），标题简洁贴合剧情，不要带“标题：”等指令前缀或 $ 等特殊符号；从第二行开始空一行后直接输出正文。',
            `2. 必须一次性写完整个完整故事：从开场、发展、转折、高潮到自然收束全部写全，不要只写开头、大纲或一两个小节就停下。${wordRequirement.prompt}`,
            '3. 直接输出故事正文，不要输出章节大纲、不要解释创作过程、不要写“字数：X”，正文中不要重复标题，不要使用 Markdown 标题、代码块或分割线；段落之间正常换行即可。',
            '4. 严格保持角色姓名、外貌、性格、说话口吻和人物关系一致，尊重我的人设、世界书设定与自定义头部规则，不要 OOC。',
            '5. 不要提及 AI、模型、提示词或“根据你的要求”等元话语；故事要有完整结局和余韵。',
            ...(isRegenerate ? ['6. 请重新创作一篇全新的完整故事，不要照搬旧稿的情节、句子或结构。'] : []),
        ].join('\n'),
        user: [
            sharedContext,
            `【创作任务】\n请围绕 ${castNames} 写一篇完整的小剧场长篇番外。字数要求：${wordRequirement.prompt}请在第一行用《》单独写出故事标题，然后另起一行写正文；一次性写完包含开头、发展、高潮和结尾的完整故事，不要只写片段。${isRegenerate ? '（重新生成：请写出与旧稿不同的全新版本）' : ''}`,
        ].filter(Boolean).join('\n\n'),
        wordRequirement,
    };
}

function cleanLittleTheaterOutput(raw: string): string {
    let text = String(raw || '').trim();
    const fence = /^```[a-zA-Z0-9_-]*\n([\s\S]*?)\n```$/.exec(text);
    if (fence) text = fence[1].trim();
    text = text
        .replace(/^#+\s*/gm, '')
        .replace(/\*\*(.+?)\*\*/g, '$1')
        .replace(/^\s*字数[:：].*$/gm, '')
        .trim();
    return text;
}

export async function generateLittleTheaterStory(params: {
    apiConfig: APIConfig;
    system: string;
    user: string;
    signal?: AbortSignal;
    temperature?: number;
    maxTokens?: number;
}): Promise<string> {
    const api = params.apiConfig;
    if (!api?.baseUrl?.trim() || !api?.model?.trim()) {
        throw new Error('请先在「设置 → API 配置」里配置主 API 的 Base URL、API Key 与模型');
    }
    const endpoint = `${api.baseUrl.trim().replace(/\/+$/, '')}/chat/completions`;
    const payload = withReasoningEffort({
        model: api.model,
        messages: [
            { role: 'system', content: params.system },
            { role: 'user', content: params.user },
        ],
        stream: false,
        temperature: params.temperature ?? 0.85,
        max_tokens: params.maxTokens ?? 12000,
    }, api);
    const data = await safeFetchJson(endpoint, {
        method: 'POST',
        signal: params.signal,
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${api.apiKey}`,
        },
        body: JSON.stringify(payload),
        __sullyShownInPlace: true,
        __sullyFixedOutputLimit: true,
        __sullyMeta: { appId: 'date', appName: '见面', purpose: '小剧场' },
    } as SafeFetchInit, 2, 0, { appId: 'date', appName: '见面', purpose: '小剧场' });
    const content = cleanLittleTheaterOutput(extractContent(data));
    if (!content) throw new Error('模型没有返回故事正文，请检查 API 设置后重试');
    return content;
}
