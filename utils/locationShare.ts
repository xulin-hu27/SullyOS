import type { Message } from '../types';

export interface LocationCardData {
    name: string;
    address: string;
}

/** 全局匹配 [[LOCATION: 地点名称|详细地址]]，兼容全角冒号与全角竖线。 */
const LOCATION_TAG_SOURCE = /\[\[LOCATION\s*[:：]\s*([\s\S]*?)\]\]/gi;

function parseLocationPayload(payload: string): LocationCardData | null {
    const raw = String(payload || '').trim();
    if (!raw) return null;
    const sepIndex = raw.search(/[|｜]/);
    let name = '';
    let address = '';
    if (sepIndex >= 0) {
        name = raw.slice(0, sepIndex).trim();
        address = raw.slice(sepIndex + 1).trim();
    } else {
        name = raw;
    }
    if (!name && address) {
        name = address;
        address = '';
    }
    if (!name) return null;
    return { name, address };
}

/** 从 AI 回复中提取所有位置标签，并返回去掉标签后的正文。 */
export function extractLocationCards(input: string): { locations: LocationCardData[]; cleanedContent: string } {
    const text = String(input || '');
    const locations: LocationCardData[] = [];
    if (!text.includes('[[')) return { locations, cleanedContent: text };
    const pattern = new RegExp(LOCATION_TAG_SOURCE.source, 'gi');
    const cleanedContent = text.replace(pattern, (_whole: string, payload: string) => {
        const parsed = parseLocationPayload(payload);
        if (parsed) locations.push(parsed);
        return ' ';
    }).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    return { locations, cleanedContent };
}

export function formatLocationMessageContent(name: string, address: string): string {
    const cleanName = String(name || '').trim();
    const cleanAddress = String(address || '').trim();
    return cleanAddress ? `${cleanName}\n${cleanAddress}` : cleanName;
}

export function buildLocationCardMetadata(
    name: string,
    address: string,
    source: 'user' | 'ai' = 'user',
): Record<string, any> {
    const cleanName = String(name || '').trim();
    const cleanAddress = String(address || '').trim();
    return {
        locationName: cleanName,
        locationAddress: cleanAddress,
        locationSource: source,
        locationRawTag: `[[LOCATION: ${cleanName}${cleanAddress ? `|${cleanAddress}` : ''}]]`,
    };
}

/** 读取位置卡片数据；优先 metadata，旧数据或缺失时回退解析正文。 */
export function getLocationCardData(message: Pick<Message, 'content' | 'metadata'> | null | undefined): LocationCardData {
    if (!message) return { name: '', address: '' };
    const meta = message.metadata || {};
    const metaName = typeof meta.locationName === 'string' ? meta.locationName.trim() : '';
    const metaAddress = typeof meta.locationAddress === 'string' ? meta.locationAddress.trim() : '';
    if (metaName || metaAddress) {
        return { name: metaName || metaAddress, address: metaName ? metaAddress : '' };
    }
    const rawContent = String(message.content || '').trim();
    const matched = rawContent.match(/\[\[LOCATION\s*[:：]\s*([\s\S]*?)\]\]/i);
    if (matched) {
        const parsed = parseLocationPayload(matched[1]);
        if (parsed) return parsed;
    }
    const lines = rawContent
        .replace(/^\[位置\]\s*/i, '')
        .split(/\r?\n/)
        .map(line => line.trim())
        .filter(Boolean);
    if (!lines.length) return { name: '未命名地点', address: '' };
    return { name: lines[0], address: lines.slice(1).join('\n') };
}

/** 供私聊/群聊 prompt 上下文使用的位置文本。 */
export function formatLocationCardForContext(message: Pick<Message, 'content' | 'metadata'>): string {
    const { name, address } = getLocationCardData(message);
    const who = message.metadata?.locationSource === 'ai' ? '对方' : '用户';
    return `[位置分享] ${who}分享了位置：地点名称：${name}${address ? `；详细位置：${address}` : ''}`;
}

/** 注入给模型的 [[LOCATION: ...]] 标签规则。 */
export function buildLocationTagPrompt(): string {
    return `# 位置分享卡片 [[LOCATION: 地点名称|详细地址]]
当你想向对方分享具体地点、约见地点或标记自己所在位置时，可以单独一行输出：
[[LOCATION: 地点名称|详细地址]]
- 地点名称与详细地址之间用英文竖线 | 分隔；必须写具体、自然的地点名称。
- 前端会把标签解析成位置卡片，位置内容也会进入后续对话上下文；不要在标签里写解释或其它标签。`;
}
