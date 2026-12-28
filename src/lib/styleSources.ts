/**
 * Guide looks: karaoke text styles taken from Vietnamese Kara Title Maker 2 /
 * Sayatoo + Corel Video Studio tutorials. The looks themselves are bundled, so
 * they work offline. "Sync" only reads the four guide pages (no upload) to check
 * that each one is still reachable and to notice when an article was rewritten.
 */
import type { Style } from '../types';

export type StyleSourceId = 'sayatoo-part2' | 'blogspot-2018' | 'ktm2-basic' | 'corel-part3';

export interface StyleSource {
  id: StyleSourceId;
  name: string;
  url: string;
  /** What the article teaches that the bundled look follows. */
  note: string;
}

export const STYLE_SOURCES: StyleSource[] = [
  {
    id: 'sayatoo-part2',
    name: 'Biên tập Karaoke cùng Sayatoo Kara Title Maker 2 và Corel Video Studio X10 – Phần 2',
    url: 'https://chiaseall.com/bien-tap-karaoke-cung-sayatoo-kara-title-maker-va-corel-video-studio-phan-2/',
    note: 'Song ca nam – nữ: đổi màu chữ và màu chạy theo ca sĩ, font VNI Meli Icon / VNI Franko Icon.',
  },
  {
    id: 'blogspot-2018',
    name: 'Hướng dẫn làm Karaoke chuyên nghiệp cùng KARA TITLE MAKER 2',
    url: 'https://chiasekinhnghiemdotcom.blogspot.com/2018/04/huong-dan-lam-karaoke-on-gian-va-chuyen.html',
    note: 'Hai hàng so le, chữ trắng viền đen, chữ chạy đổi màu; xuất .kax hoặc AVI nền trong suốt.',
  },
  {
    id: 'ktm2-basic',
    name: 'Hướng dẫn làm Karaoke chuyên nghiệp nhất cùng Kara Title Maker 2',
    url: 'https://chiaseall.com/lam-karaoke-don-gian-va-chuyen-nghiep-nhat-cung-kara-title-maker-2/',
    note: 'Kiểu cơ bản: chữ trắng, tô Solid, viền đen, chữ chạy karaoke; font UTM/UVN hoặc VNI.',
  },
  {
    id: 'corel-part3',
    name: 'Biên tập Karaoke cùng Sayatoo Kara Title Maker 2 và Corel Video Studio X10 – Phần 3',
    url: 'https://chiaseall.com/bien-tap-karaoke-cung-sayatoo-kara-title-maker-2-va-corel-video-studio-x10-phan-3/',
    note: 'Ghép chữ karaoke lên video nền trong Corel: chừa lề dưới cho tiêu đề và logo.',
  },
];

export interface GuideLook {
  id: string;
  source: StyleSourceId;
  label: string;
  hint: string;
  patch: (style: Style) => Partial<Style>;
}

/**
 * Preset patches checked against the installed KaraTitleMaker2 defaults and the
 * .kas samples written by it: Segoe UI 64, solid white fill, #2f7bff ->
 * #8fd0ff sung fill, black 3 px outline, 12 px shadow straight down, row 1 left
 * at 123/780 and row 2 right at 1797/924. The sample with a blue wipe and red
 * outline (Microsoft Sans Serif 64, 2 px outline, 45 degree shadow) is kept too.
 */
export const GUIDE_LOOKS: GuideLook[] = [
  {
    id: 'ktm-default',
    source: 'ktm2-basic',
    label: 'Kara Title Maker default',
    hint: 'Segoe UI 64, white fill, blue wipe #2f7bff → #8fd0ff, black 3 px outline, shadow 12 px down, row 1 left and row 2 right.',
    patch: (s) => {
      const k = s.width / 1920;
      return {
        fontFamily: 'Segoe UI',
        fontWeight: 700,
        italic: false,
        fontSize: Math.max(14, Math.round(64 * k)),
        baseColor: '#ffffff',
        baseColor2: '#7fb2ff',
        baseFill: 'solid',
        highlightColor: '#2f7bff',
        highlightColor2: '#8fd0ff',
        highlightFill: 'solid',
        highlightMode: 'fill',
        furigana: false,
        showRomaji: false,
        strokeEnabled: true,
        strokeColor: '#000000',
        strokeWidth: Math.max(1, Math.round(3 * k * 2) / 2),
        shadowEnabled: true,
        shadowColor: '#000000',
        shadowBlur: 0,
        shadowOffsetX: 0,
        shadowOffsetY: Math.round(12 * k),
        glowEnabled: false,
        karaokeMode: 'sweep',
        showNext: true,
        rows: [
          { align: 'left', x: Math.round(s.width * (123 / 1920)), y: Math.round(s.height * 0.722) },
          { align: 'right', x: Math.round(s.width * (1797 / 1920)), y: Math.round(s.height * 0.856) },
        ],
      };
    },
  },
  {
    id: 'ktm-duet',
    source: 'sayatoo-part2',
    label: 'Duet: male · female',
    hint: 'Row 1 blue wipe, row 2 red wipe (running colours of the app), white fill, black outline. Row 1 left, row 2 right.',
    patch: (s) => {
      const k = s.width / 1920;
      return {
        fontFamily: 'Segoe UI',
        fontWeight: 700,
        italic: false,
        fontSize: Math.max(14, Math.round(64 * k)),
        baseColor: '#ffffff',
        baseFill: 'solid',
        highlightColor: '#0000ff',
        highlightFill: 'solid',
        highlightMode: 'fill',
        furigana: false,
        showRomaji: false,
        strokeEnabled: true,
        strokeColor: '#000000',
        strokeWidth: Math.max(1, Math.round(3 * k * 2) / 2),
        shadowEnabled: true,
        shadowColor: '#000000',
        shadowBlur: 0,
        shadowOffsetX: 0,
        shadowOffsetY: Math.round(12 * k),
        glowEnabled: false,
        karaokeMode: 'sweep',
        showNext: true,
        rows: [
          {
            align: 'left',
            x: Math.round(s.width * (123 / 1920)),
            y: Math.round(s.height * 0.722),
            label: 'Male',
            highlightColor: '#0000ff',
          },
          {
            align: 'right',
            x: Math.round(s.width * (1797 / 1920)),
            y: Math.round(s.height * 0.856),
            label: 'Female',
            highlightColor: '#ff0000',
          },
        ],
      };
    },
  },
  {
    id: 'blogspot-rows',
    source: 'blogspot-2018',
    label: 'Blue wipe, red outline (sample)',
    hint: 'From the original app sample: Microsoft Sans Serif 64, blue wipe, red 2 px outline, 45° shadow, rows at 128 / 1792.',
    patch: (s) => {
      const k = s.width / 1920;
      const shadow = Math.round(8 * k);
      const diagonal = Math.round(shadow * Math.SQRT1_2);
      return {
        fontFamily: 'Microsoft Sans Serif',
        fontWeight: 700,
        italic: false,
        fontSize: Math.max(14, Math.round(64 * k)),
        baseColor: '#ffffff',
        baseColor2: '#ffffff',
        baseFill: 'solid',
        highlightColor: '#0000ff',
        highlightColor2: '#ffffff',
        highlightFill: 'solid',
        highlightMode: 'fill',
        furigana: false,
        showRomaji: false,
        strokeEnabled: true,
        strokeColor: '#ff0000',
        strokeWidth: Math.max(1, Math.round(2 * k * 2) / 2),
        shadowEnabled: true,
        shadowColor: '#000000',
        shadowBlur: 0,
        shadowOffsetX: diagonal,
        shadowOffsetY: diagonal,
        glowEnabled: false,
        karaokeMode: 'sweep',
        showNext: true,
        rows: [
          { align: 'left', x: Math.round(s.width * (128 / 1920)), y: Math.round(s.height * 0.722) },
          { align: 'right', x: Math.round(s.width * (1792 / 1920)), y: Math.round(s.height * 0.856) },
        ],
      };
    },
  },
  {
    id: 'corel-safe',
    source: 'corel-part3',
    label: 'Corel safe area',
    hint: 'Original colours, rows lifted above the lower fifth to leave room for the Corel title and logo.',
    patch: (s) => {
      const k = s.width / 1920;
      return {
        fontFamily: 'Segoe UI',
        fontWeight: 700,
        italic: false,
        fontSize: Math.max(14, Math.round(64 * k)),
        baseColor: '#ffffff',
        baseColor2: '#7fb2ff',
        baseFill: 'solid',
        highlightColor: '#2f7bff',
        highlightColor2: '#8fd0ff',
        highlightFill: 'solid',
        highlightMode: 'fill',
        furigana: false,
        showRomaji: false,
        strokeEnabled: true,
        strokeColor: '#000000',
        strokeWidth: Math.max(1, Math.round(3 * k * 2) / 2),
        shadowEnabled: true,
        shadowColor: '#000000',
        shadowBlur: 0,
        shadowOffsetX: 0,
        shadowOffsetY: Math.round(12 * k),
        glowEnabled: false,
        karaokeMode: 'sweep',
        showNext: true,
        rows: [
          { align: 'left', x: Math.round(s.width * (123 / 1920)), y: Math.round(s.height * 0.66) },
          { align: 'left', x: Math.round(s.width * (123 / 1920)), y: Math.round(s.height * 0.78) },
        ],
      };
    },
  },
];

/* ------------------------------------------------------------------- sync */

export interface SourceStatus {
  id: StyleSourceId;
  ok: boolean;
  /** Page title read from the article. */
  title?: string;
  /** Publish or last-modified date written in the page metadata. */
  modified?: string;
  /** Fingerprint of the page text, kept to notice later rewrites. */
  fingerprint?: string;
  /** The page text differs from the previous sync. */
  changed?: boolean;
  error?: string;
}

export interface StyleSyncState {
  syncedAt: number;
  sources: SourceStatus[];
}

interface FetchResult {
  ok: boolean;
  status: number;
  text: string;
  error?: string;
}

interface SourcesBridge {
  fetch: (url: string) => Promise<FetchResult>;
}

declare global {
  interface Window {
    karaokeSources?: SourcesBridge;
  }
}

const STORAGE_KEY = 'karaoke-studio.style-sync';

async function getText(url: string): Promise<FetchResult> {
  const bridge = typeof window !== 'undefined' ? window.karaokeSources : undefined;
  if (bridge) return bridge.fetch(url);
  try {
    const res = await fetch(url, { cache: 'no-store' });
    return { ok: res.ok, status: res.status, text: await res.text() };
  } catch (e) {
    return { ok: false, status: 0, text: '', error: e instanceof Error ? e.message : 'Network error' };
  }
}

function decodeEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)));
}

function extractTitle(html: string): string {
  const m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  return m ? decodeEntities(m[1].replace(/\s+/g, ' ').trim()) : '';
}

function extractModified(html: string): string {
  const patterns = [
    /<meta[^>]+property=["']article:modified_time["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']article:modified_time["']/i,
    /<meta[^>]+property=["']article:published_time["'][^>]+content=["']([^"']+)["']/i,
    /<time[^>]+datetime=["']([^"']+)["']/i,
  ];
  for (const re of patterns) {
    const m = re.exec(html);
    if (m) return m[1];
  }
  return '';
}

/** FNV-1a over the visible text; enough to notice that an article changed. */
function fingerprint(text: string): string {
  const plain = text
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  let hash = 0x811c9dc5;
  for (let i = 0; i < plain.length; i++) {
    hash ^= plain.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `${hash.toString(16)}-${plain.length}`;
}

/** Read the four guide pages and report which ones answered. Nothing is sent. */
export async function syncStyleSources(previous?: StyleSyncState | null): Promise<StyleSyncState> {
  const before = new Map((previous?.sources ?? []).map((s) => [s.id, s]));
  const sources = await Promise.all(
    STYLE_SOURCES.map(async (source): Promise<SourceStatus> => {
      const res = await getText(source.url);
      if (!res.ok || !res.text.trim()) {
        return {
          id: source.id,
          ok: false,
          error: res.error || `HTTP ${res.status}`,
        };
      }
      const print = fingerprint(res.text);
      const old = before.get(source.id);
      return {
        id: source.id,
        ok: true,
        title: extractTitle(res.text) || source.name,
        modified: extractModified(res.text) || undefined,
        fingerprint: print,
        changed: !!old?.fingerprint && old.fingerprint !== print,
      };
    }),
  );
  return { syncedAt: Date.now(), sources };
}

/** Last sync result saved on this computer, or null before the first sync. */
export function loadStyleSync(): StyleSyncState | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as Partial<StyleSyncState>;
    if (!saved || typeof saved.syncedAt !== 'number' || !Array.isArray(saved.sources)) return null;
    return { syncedAt: saved.syncedAt, sources: saved.sources };
  } catch {
    return null;
  }
}

export function saveStyleSync(state: StyleSyncState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // The sync result still shows for this session.
  }
}
