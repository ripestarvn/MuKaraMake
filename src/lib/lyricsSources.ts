/**
 * Community synced-lyrics sources for the YouTube browser: Unison (Better
 * Lyrics community database), Better Lyrics API, BiniLyrics and LRCLIB.
 * In the desktop app every request goes through the main process (no CORS and
 * a proper User-Agent); in a plain browser build the same URLs are fetched
 * directly when the service allows it.
 */
import { distributeWords, parseLRC, parsePlainText, parseTTML, withSyllableWords } from './parsers';
import type { Line } from '../types';

export type LyricsSourceId = 'unison' | 'betterlyrics' | 'binilyrics' | 'lrclib';
export type LyricsFormat = 'ttml' | 'lrc' | 'plain';

export const LYRICS_SOURCES: { id: LyricsSourceId; name: string; home: string }[] = [
  { id: 'unison', name: 'Unison', home: 'https://unison.betterlyrics.org' },
  { id: 'betterlyrics', name: 'Better Lyrics', home: 'https://betterlyrics.org' },
  { id: 'binilyrics', name: 'BiniLyrics', home: 'https://lyrics.binimum.org' },
  { id: 'lrclib', name: 'LRCLIB', home: 'https://lrclib.net' },
];

const sourceName = (id: LyricsSourceId): string =>
  LYRICS_SOURCES.find((s) => s.id === id)?.name || id;

interface FetchResult {
  ok: boolean;
  status: number;
  text: string;
  error?: string;
}

interface LyricsBridge {
  fetch: (url: string) => Promise<FetchResult>;
}

declare global {
  interface Window {
    karaokeLyrics?: LyricsBridge;
  }
}

async function getText(url: string): Promise<FetchResult> {
  const bridge = typeof window !== 'undefined' ? window.karaokeLyrics : undefined;
  if (bridge) return bridge.fetch(url);
  try {
    const res = await fetch(url);
    return { ok: res.ok, status: res.status, text: await res.text() };
  } catch (e) {
    return { ok: false, status: 0, text: '', error: e instanceof Error ? e.message : 'Network error' };
  }
}

async function getJson(
  url: string,
): Promise<{ ok: boolean; status: number; data: unknown; error?: string }> {
  const res = await getText(url);
  try {
    return { ok: res.ok, status: res.status, data: JSON.parse(res.text) };
  } catch {
    return {
      ok: false,
      status: res.status,
      data: null,
      error: res.error || (res.ok ? 'Unexpected response from the lyrics service.' : `HTTP ${res.status}`),
    };
  }
}

export interface LyricsSearchInput {
  videoId: string;
  title: string;
  channel: string;
  duration?: number;
  /** Optional text override typed by the user (song / artist). */
  query?: string;
}

export interface LyricsAttribution {
  /** Unison song page id (video id). */
  videoId: string;
  submitter?: string;
  submitterKey?: string;
}

export interface LyricsCandidate {
  key: string;
  source: LyricsSourceId;
  sourceName: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  format: LyricsFormat;
  syncLabel: string;
  confidence?: string;
  /** Full lyric body, when the source returned it with the search result. */
  text?: string;
  /** Lazy body loader for sources that only return links in search results. */
  load?: () => Promise<string>;
  attribution?: LyricsAttribution;
}

export interface SourceReport {
  id: LyricsSourceId;
  name: string;
  count: number;
  error?: string;
}

export interface FindLyricsResult {
  candidates: LyricsCandidate[];
  reports: SourceReport[];
}

/* ----------------------------------------------------------- video title */

const NOISE =
  /[\s\-–—|]*[\(\[\{（【]?\s*(?:official\s*(?:music\s*)?(?:video|audio|mv|m\/v|lyric\s*video|visuali[sz]er)|music\s*video|lyrics?\s*(?:video)?|lyric\s*video|audio(?:\s*only)?|visuali[sz]er|mv|m\/v|full\s*video|hd|4k|1080p|720p|color\s*coded|karaoke(?:\s*version)?|performance\s*video|remaster(?:ed)?(?:\s*\d{4})?)\s*[\)\]\}）】]?/gi;

function normName(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Turn a YouTube title + channel into `{ song, artist, query }`. Titles look
 * like "Artist - Song (Official Video)" or "Song | Artist", and lyric APIs
 * match much better once the noise words are gone.
 */
export function videoMeta(entry: { title: string; channel?: string }): {
  song: string;
  artist: string;
  album: string;
  query: string;
} {
  const original = (entry.title || '').trim();
  let cleaned = original
    .replace(NOISE, ' ')
    .replace(/[\(\[\{（【]\s*[\)\]\}）】]/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s\-–—|]+|[\s\-–—|]+$/g, '')
    .trim();
  if (!cleaned) cleaned = original;
  const channel = (entry.channel || '')
    .replace(/\s*-\s*Topic\s*$/i, '')
    .replace(/\s*VEVO\s*$/i, '')
    .trim();

  let song = cleaned;
  let artist = channel;

  const parts = cleaned.split(/\s+[-–—]\s+/);
  if (parts.length >= 2) {
    const a = parts[0].trim();
    const b = parts.slice(1).join(' - ').trim();
    const nc = normName(channel);
    const na = normName(a);
    const nb = normName(b);
    if (nc && na && (na.includes(nc) || nc.includes(na))) {
      artist = channel || a;
      song = b;
    } else if (nc && nb && (nb.includes(nc) || nc.includes(nb))) {
      artist = channel || b;
      song = a;
    } else if (!channel) {
      artist = a;
      song = b;
    } else if (na && nb) {
      // Unknown layout with a channel name present: keep the first part as the
      // song and let the free-text lookup find the rest.
      song = a;
      artist = channel;
    }
  } else if (/\s+[|｜]\s+/.test(cleaned)) {
    const p = cleaned
      .split(/\s+[|｜]\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (p.length >= 2 && channel && normName(p[0]) === normName(channel)) {
      artist = p[0];
      song = p.slice(1).join(' ');
    }
  }

  const finalSong = song || original;
  const finalArtist = artist || '';
  return {
    song: finalSong,
    artist: finalArtist,
    album: '',
    query: [finalSong, finalArtist].filter(Boolean).join(' '),
  };
}

/* -------------------------------------------------------------- helpers */

function syncLabelOf(kind: string | undefined, format: LyricsFormat): string {
  const k = (kind || '').toLowerCase();
  if (k.includes('rich') || k.includes('syllab')) return 'Syllable sync';
  if (k.includes('word')) return 'Word sync';
  if (k.includes('line')) return 'Line sync';
  if (format === 'plain') return 'Plain text';
  return format === 'ttml' ? 'Syllable sync' : 'Line sync';
}

function formatOf(value: unknown): LyricsFormat {
  const v = String(value || '').toLowerCase();
  if (v === 'ttml' || v === 'xml') return 'ttml';
  if (v === 'lrc') return 'lrc';
  return 'plain';
}

/* ---------------------------------------------------------------- Unison */

function unisonCandidate(raw: Record<string, unknown>, videoId: string, lazy: boolean): LyricsCandidate | null {
  if (!raw || raw.id == null) return null;
  const format = formatOf(raw.format);
  const sub = raw.submitter && typeof raw.submitter === 'object' ? (raw.submitter as Record<string, unknown>) : undefined;
  const candidate: LyricsCandidate = {
    key: `unison:${String(raw.id)}`,
    source: 'unison',
    sourceName: 'Unison',
    title: String(raw.song || ''),
    artist: String(raw.artist || ''),
    album: String(raw.album || ''),
    duration: Number(raw.duration) || 0,
    format,
    syncLabel: syncLabelOf(typeof raw.syncType === 'string' ? raw.syncType : undefined, format),
    confidence: raw.confidence ? String(raw.confidence) : undefined,
    attribution: {
      videoId: String(raw.videoId || videoId || ''),
      submitter: sub?.displayName ? String(sub.displayName) : undefined,
      submitterKey: sub?.keyId ? String(sub.keyId) : undefined,
    },
  };
  if (!lazy && typeof raw.lyrics === 'string' && raw.lyrics.trim()) {
    candidate.text = raw.lyrics;
  } else {
    candidate.load = async () => {
      const one = await getJson(`https://unison.betterlyrics.org/lyrics/${Number(raw.id)}`);
      const body = one.data as { success?: boolean; data?: { lyrics?: unknown } } | null;
      if (one.ok && body?.success && body.data && typeof body.data.lyrics === 'string') return body.data.lyrics;
      const byVideo = await getJson(`https://unison.betterlyrics.org/lyrics?v=${encodeURIComponent(videoId)}`);
      const vbody = byVideo.data as { success?: boolean; data?: { lyrics?: unknown } } | null;
      return vbody?.success && vbody.data && typeof vbody.data.lyrics === 'string' ? vbody.data.lyrics : '';
    };
  }
  return candidate;
}

async function fromUnison(
  input: LyricsSearchInput,
  meta: { song: string; artist: string; query: string },
): Promise<LyricsCandidate[]> {
  const out: LyricsCandidate[] = [];
  const seen = new Set<string>();
  const add = (c: LyricsCandidate | null) => {
    if (c && !seen.has(c.key)) {
      seen.add(c.key);
      out.push(c);
    }
  };

  const byVideo = await getJson(`https://unison.betterlyrics.org/lyrics?v=${encodeURIComponent(input.videoId)}`);
  const body = byVideo.data as { success?: boolean; data?: Record<string, unknown> } | null;
  if (byVideo.ok && body?.success && body.data) {
    add(unisonCandidate(body.data, input.videoId, false));
  }

  const q = meta.query || input.title;
  if (q) {
    const search = await getJson(
      `https://unison.betterlyrics.org/lyrics/search?q=${encodeURIComponent(q)}&limit=8`,
    );
    const sbody = search.data as { success?: boolean; data?: unknown } | null;
    if (search.ok && sbody?.success && Array.isArray(sbody.data)) {
      for (const item of sbody.data) {
        if (item && typeof item === 'object') add(unisonCandidate(item as Record<string, unknown>, input.videoId, true));
      }
    }
  }
  return out.slice(0, 8);
}

/* --------------------------------------------------------- Better Lyrics */

async function fromBetterLyrics(
  input: LyricsSearchInput,
  meta: { song: string; artist: string; query: string },
): Promise<LyricsCandidate[]> {
  const song = meta.song || input.title;
  const artist = meta.artist || input.channel;
  if (!song && !artist) return [];
  const params = new URLSearchParams();
  params.set('s', song);
  params.set('a', artist);
  if (input.duration && input.duration > 0) params.set('d', String(Math.round(input.duration)));
  params.set('v', input.videoId);
  const res = await getJson(`https://api.betterlyrics.org/getLyrics?${params.toString()}`);
  const body = res.data as { ttml?: unknown; lyrics?: unknown } | null;
  if (!res.ok || !body) return [];
  const ttml =
    typeof body.ttml === 'string' && body.ttml.trim()
      ? body.ttml
      : typeof body.lyrics === 'string' && /<tt[\s>]/.test(body.lyrics.slice(0, 2000))
        ? body.lyrics
        : '';
  if (!ttml) return [];
  return [
    {
      key: `betterlyrics:${input.videoId}`,
      source: 'betterlyrics',
      sourceName: 'Better Lyrics',
      title: song,
      artist,
      album: '',
      duration: input.duration || 0,
      format: 'ttml',
      syncLabel: 'Syllable sync',
      text: ttml,
    },
  ];
}

/* ------------------------------------------------------------- BiniLyrics */

async function fromBiniLyrics(
  input: LyricsSearchInput,
  meta: { song: string; artist: string; query: string },
): Promise<LyricsCandidate[]> {
  const out: LyricsCandidate[] = [];
  const seen = new Set<string>();
  const urls: string[] = [];
  if (meta.song && meta.artist) {
    const p = new URLSearchParams({ track: meta.song, artist: meta.artist });
    if (input.duration && input.duration > 0) p.set('duration', String(Math.round(input.duration)));
    urls.push(`https://lyrics-api.binimum.org/?${p.toString()}`);
  }
  if (meta.query) urls.push(`https://lyrics-api.binimum.org/?q=${encodeURIComponent(meta.query)}`);

  for (const url of urls) {
    if (out.length >= 6) break;
    const res = await getJson(url);
    const body = res.data as { results?: unknown } | null;
    if (!res.ok || !body || !Array.isArray(body.results)) continue;
    for (const item of body.results) {
      if (out.length >= 6) break;
      if (!item || typeof item !== 'object') continue;
      const row = item as Record<string, unknown>;
      const fileUrl = String(row.lyricsUrl || '');
      const safe = /^https:\/\/(?:lrc\.red|lyrics-storage\.binimum\.org)\//.test(fileUrl);
      if (!safe) continue;
      const key = `binilyrics:${String(row.id || row.isrc || fileUrl)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const timing = String(row.timing_type || '').toLowerCase();
      out.push({
        key,
        source: 'binilyrics',
        sourceName: 'BiniLyrics',
        title: String(row.track_name || meta.song || ''),
        artist: String(row.artist_name || meta.artist || ''),
        album: String(row.album_name || ''),
        duration: Number(row.duration) || 0,
        format: 'ttml',
        syncLabel: timing === 'line' ? 'Line sync' : 'Word sync',
        load: async () => {
          const file = await getText(fileUrl);
          return file.ok ? file.text : '';
        },
      });
    }
  }
  return out;
}

/* ----------------------------------------------------------------- LRCLIB */

async function fromLrclib(
  input: LyricsSearchInput,
  meta: { song: string; artist: string; query: string },
): Promise<LyricsCandidate[]> {
  const q = meta.query || input.title;
  if (!q) return [];
  const res = await getJson(`https://lrclib.net/api/search?q=${encodeURIComponent(q)}`);
  if (!res.ok || !Array.isArray(res.data)) return [];
  const out: LyricsCandidate[] = [];
  for (const item of res.data) {
    if (out.length >= 8) break;
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    if (row.instrumental) continue;
    const synced = typeof row.syncedLyrics === 'string' && row.syncedLyrics.trim().length > 0;
    const plain = typeof row.plainLyrics === 'string' && row.plainLyrics.trim().length > 0;
    if (!synced && !plain) continue;
    out.push({
      key: `lrclib:${String(row.id)}`,
      source: 'lrclib',
      sourceName: 'LRCLIB',
      title: String(row.trackName || row.name || ''),
      artist: String(row.artistName || ''),
      album: String(row.albumName || ''),
      duration: Number(row.duration) || 0,
      format: synced ? 'lrc' : 'plain',
      syncLabel: row.hasWordSync ? 'Word sync' : synced ? 'Line sync' : 'Plain text',
      text: synced ? String(row.syncedLyrics) : String(row.plainLyrics),
    });
  }
  return out;
}

/* ------------------------------------------------------------------ entry */

/** Resolve one custom "song - artist" query, or fall back to the video title. */
function metaFor(input: LyricsSearchInput): { song: string; artist: string; query: string } {
  const base = videoMeta(input);
  const custom = (input.query || '').trim();
  if (!custom || custom === base.query) return { song: base.song, artist: base.artist, query: base.query || custom };
  const parts = custom.split(/\s+[-–—]\s+/);
  if (parts.length >= 2) {
    return {
      song: parts[0].trim(),
      artist: parts.slice(1).join(' - ').trim(),
      query: custom,
    };
  }
  return { song: custom, artist: base.artist, query: custom };
}

/** Ask the enabled sources at the same time and merge the ranked results. */
export async function findLyrics(input: LyricsSearchInput, enabled: LyricsSourceId[]): Promise<FindLyricsResult> {
  const meta = metaFor(input);
  const runners: Record<LyricsSourceId, () => Promise<LyricsCandidate[]>> = {
    unison: () => fromUnison(input, meta),
    betterlyrics: () => fromBetterLyrics(input, meta),
    binilyrics: () => fromBiniLyrics(input, meta),
    lrclib: () => fromLrclib(input, meta),
  };
  const active = LYRICS_SOURCES.filter((s) => enabled.includes(s.id));
  const settled = await Promise.all(
    active.map(async (s) => {
      try {
        const found = await runners[s.id]();
        const report: SourceReport = {
          id: s.id,
          name: s.name,
          count: found.length,
          error: found.length ? undefined : 'No match',
        };
        return { found, report };
      } catch (e) {
        const report: SourceReport = {
          id: s.id,
          name: s.name,
          count: 0,
          error: e instanceof Error ? e.message : 'Failed',
        };
        return { found: [] as LyricsCandidate[], report };
      }
    }),
  );
  const candidates: LyricsCandidate[] = [];
  const reports: SourceReport[] = [];
  for (const item of settled) {
    candidates.push(...item.found);
    reports.push(item.report);
  }
  return { candidates, reports };
}

/** Get the lyric body of a candidate (inline text or lazy loader). */
export async function loadCandidateText(candidate: LyricsCandidate): Promise<string> {
  if (typeof candidate.text === 'string' && candidate.text.trim()) return candidate.text;
  if (candidate.load) return candidate.load();
  return '';
}

/** Parse a candidate's body into editor lines. Plain lyrics get 3-second slots. */
export function candidateToLines(candidate: LyricsCandidate, text: string): Line[] {
  if (candidate.format === 'ttml') return withSyllableWords(parseTTML(text));
  if (candidate.format === 'lrc') return withSyllableWords(parseLRC(text));
  return parsePlainText(text).map((line, i) => {
    const start = i * 3;
    const end = start + 2.6;
    return { ...line, start, end, words: distributeWords(line.text, start, end) };
  });
}
