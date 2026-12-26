import type { Line, Word } from '../types';

/**
 * AI lyric sync: a local speech engine (faster-whisper) listens to the song and
 * gives word-level times. Two ways to use it:
 *   - "sync": the user pastes lyrics; the heard words are matched to those
 *     lyrics and every syllable gets the time of the word it lines up with.
 *   - "transcribe": no lyrics yet; the heard words become timed lyric lines.
 *
 * The matching logic lives here, away from the Electron bridge, so it can be
 * checked on its own. Nothing is uploaded: the speech engine runs on this PC.
 */

/* ------------------------------------------------------------- engine bridge */

export interface WhisperWord {
  start: number;
  end: number;
  word: string;
  probability?: number;
}

export interface WhisperSegment {
  start: number;
  end: number;
  text: string;
  words?: WhisperWord[];
}

export interface WhisperResult {
  language?: string;
  text?: string;
  segments: WhisperSegment[];
}

export interface AutoSyncModel {
  id: string;
  label: string;
  /** Approximate download size, e.g. "~480 MB". */
  size: string;
  /** The model is already on this computer. */
  installed: boolean;
  /** "local" (next to the engine) or "cache" (Hugging Face cache). */
  source: string;
}

export interface AutoSyncProbe {
  ok: boolean;
  engine: string;
  engineName: string;
  models: AutoSyncModel[];
  error: string;
}

export interface AutoSyncProgress {
  jobId: string;
  percent: number;
  stage: string;
}

export interface AutoSyncDone {
  jobId: string;
  ok: boolean;
  canceled?: boolean;
  error?: string;
  model?: string;
  result?: WhisperResult;
}

interface AutoSyncBridge {
  probe: () => Promise<AutoSyncProbe>;
  choose: () => Promise<{ ok: boolean; canceled?: boolean; error?: string; probe?: AutoSyncProbe }>;
  start: (options: {
    audio: string;
    name: string;
    model: string;
    language?: string;
  }) => Promise<{ ok: boolean; jobId?: string; error?: string }>;
  cancel: (jobId: string) => Promise<{ ok: boolean }>;
  onProgress: (callback: (progress: AutoSyncProgress) => void) => () => void;
  onDone: (callback: (done: AutoSyncDone) => void) => () => void;
}

declare global {
  interface Window {
    karaokeAutoSync?: AutoSyncBridge;
  }
}

export function autoSyncBridge(): AutoSyncBridge | null {
  return typeof window !== 'undefined' ? window.karaokeAutoSync ?? null : null;
}

export const autoSyncAvailable = (): boolean => !!autoSyncBridge();

/* ------------------------------------------------------------ text matching */

export type AutoSyncMode = 'sync' | 'transcribe';

export interface AutoSyncStats {
  lines: number;
  words: number;
  /** Lyric words that were found in the heard audio (sync mode only). */
  matched: number;
  total: number;
}

export interface AutoSyncOutcome {
  lines: Line[];
  stats: AutoSyncStats;
}

const makeId = (): string =>
  Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);

const HAS_LETTER = /[\p{L}\p{N}]/u;

/** Lower-case letters and digits only; punctuation and spaces are dropped. */
export function normalizeWord(text: string): string {
  return text.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}

/**
 * Vietnamese tone marks are the first thing a speech model gets wrong
 * ("ngã" vs "ngả"), so a tone-less copy is compared as a near match.
 */
export function foldWord(text: string): string {
  return normalizeWord(text)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}

function editDistance(a: string, b: string): number {
  const n = a.length;
  const m = b.length;
  if (!n) return m;
  if (!m) return n;
  let prev = new Array<number>(m + 1);
  let cur = new Array<number>(m + 1);
  for (let j = 0; j <= m; j++) prev[j] = j;
  for (let i = 1; i <= n; i++) {
    cur[0] = i;
    for (let j = 1; j <= m; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    const swap = prev;
    prev = cur;
    cur = swap;
  }
  return prev[m];
}

/** 0..1: how likely two tokens are the same sung word. */
export function tokenSimilarity(a: string, b: string): number {
  const na = normalizeWord(a);
  const nb = normalizeWord(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  const fa = foldWord(a);
  const fb = foldWord(b);
  if (fa === fb) return 0.92;
  const longest = Math.max(fa.length, fb.length);
  if (longest < 3 || Math.abs(fa.length - fb.length) > 1) return 0;
  const sim = 1 - editDistance(fa, fb) / longest;
  return sim >= 0.66 ? sim * 0.85 : 0;
}

/**
 * Global alignment (Needleman-Wunsch) of lyric tokens against heard words.
 * Returns, for every lyric token, the index of the heard word it matches, or -1.
 */
export function alignRefToHyp(ref: string[], hyp: string[]): number[] {
  const n = ref.length;
  const m = hyp.length;
  const out = new Array<number>(n).fill(-1);
  if (!n || !m) return out;
  const width = m + 1;
  const score = new Float32Array((n + 1) * width);
  const dir = new Uint8Array((n + 1) * width); // 0 = pair, 1 = skip lyric token, 2 = skip heard word
  const GAP = -0.6;
  for (let i = 1; i <= n; i++) {
    score[i * width] = i * GAP;
    dir[i * width] = 1;
  }
  for (let j = 1; j <= m; j++) {
    score[j] = j * GAP;
    dir[j] = 2;
  }
  for (let i = 1; i <= n; i++) {
    const row = i * width;
    const upRow = (i - 1) * width;
    for (let j = 1; j <= m; j++) {
      const sim = tokenSimilarity(ref[i - 1], hyp[j - 1]);
      const pair = score[upRow + j - 1] + (sim >= 0.5 ? 0.3 + 1.5 * sim : -0.8);
      const up = score[upRow + j] + GAP;
      const left = score[row + j - 1] + GAP;
      let best = pair;
      let d = 0;
      if (up > best) {
        best = up;
        d = 1;
      }
      if (left > best) {
        best = left;
        d = 2;
      }
      score[row + j] = best;
      dir[row + j] = d;
    }
  }
  let i = n;
  let j = m;
  while (i > 0 && j > 0) {
    const d = dir[i * width + j];
    if (d === 0) {
      if (tokenSimilarity(ref[i - 1], hyp[j - 1]) >= 0.5) out[i - 1] = j - 1;
      i -= 1;
      j -= 1;
    } else if (d === 1) {
      i -= 1;
    } else {
      j -= 1;
    }
  }
  return out;
}

/* ------------------------------------------------------------ heard words */

interface TimedWord {
  text: string;
  start: number;
  end: number;
  /** Index of the engine segment the word came from. */
  segment: number;
}

function evenWords(text: string, start: number, end: number, segment: number): TimedWord[] {
  const tokens = text.trim().split(/\s+/).filter(Boolean);
  if (!tokens.length) return [];
  const weights = tokens.map((t) => Math.max(1, normalizeWord(t).length));
  const total = weights.reduce((a, b) => a + b, 0);
  const span = Math.max(0.05, end - start);
  let cursor = start;
  return tokens.map((token, i) => {
    const d = (span * weights[i]) / total;
    const w = { text: token, start: cursor, end: cursor + d, segment };
    cursor += d;
    return w;
  });
}

/**
 * Turn the engine result into one flat list of timed words. Segments without
 * word times get their words spread over the segment; zero-length words get a
 * small duration so the karaoke sweep has something to paint.
 */
function flattenHeard(whisper: WhisperResult): TimedWord[] {
  const words: TimedWord[] = [];
  const segments = Array.isArray(whisper?.segments) ? whisper.segments : [];
  for (let si = 0; si < segments.length; si++) {
    const seg = segments[si];
    const segStart = Math.max(0, Number(seg.start) || 0);
    const segEnd = Math.max(segStart + 0.05, Number(seg.end) || segStart + 0.05);
    const raw: TimedWord[] =
      Array.isArray(seg.words) && seg.words.length
        ? seg.words.map((w) => ({
            text: String(w.word ?? '').trim(),
            start: Number.isFinite(Number(w.start)) ? Math.max(0, Number(w.start)) : segStart,
            end: Number.isFinite(Number(w.end)) ? Math.max(0, Number(w.end)) : segStart,
            segment: si,
          }))
        : evenWords(String(seg.text ?? ''), segStart, segEnd, si);
    for (const w of raw) {
      if (!w.text) continue;
      words.push(w);
    }
  }
  words.sort((a, b) => a.start - b.start || a.end - b.end);
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const next = words[i + 1];
    if (w.end < w.start + 0.06) {
      const cap = next && next.start > w.start + 0.06 ? next.start : w.start + 0.6;
      w.end = Math.max(w.start + 0.06, Math.min(cap, w.start + 0.6));
      if (w.end < w.start + 0.06) w.end = w.start + 0.06;
    }
    if (next && w.end > next.start && next.start > w.start + 0.04) w.end = next.start;
  }
  return words;
}

/** Fill the words the engine did not hear: proportional in each gap. */
function interpolate(tokens: string[], matches: (TimedWord | null)[], duration: number): { start: number; end: number }[] {
  const n = tokens.length;
  const out: { start: number; end: number }[] = tokens.map(() => ({ start: NaN, end: NaN }));
  const anchors: { index: number; start: number; end: number }[] = [];
  for (let i = 0; i < n; i++) {
    const m = matches[i];
    if (!m) continue;
    const start = Math.max(0, m.start);
    const end = Math.max(start + 0.05, m.end);
    out[i] = { start, end };
    anchors.push({ index: i, start, end });
  }
  const weight = (i: number) => Math.max(1, normalizeWord(tokens[i]).length) + 1;
  const avg = (() => {
    const durs = anchors.map((a) => a.end - a.start).filter((d) => d > 0.05);
    if (!durs.length) return 0.35;
    return Math.min(1.4, Math.max(0.14, durs.reduce((s, d) => s + d, 0) / durs.length));
  })();

  const distribute = (indexes: number[], from: number, to: number) => {
    if (!indexes.length) return;
    const totalW = indexes.reduce((s, i) => s + weight(i), 0);
    const lo = Math.max(0, from);
    const hi = Math.max(lo, to);
    let cursor = lo;
    for (const i of indexes) {
      const d = totalW > 0 ? ((hi - lo) * weight(i)) / totalW : 0;
      out[i] = { start: cursor, end: cursor + d };
      cursor += d;
    }
  };

  if (!anchors.length) {
    distribute(
      tokens.map((_, i) => i),
      0,
      duration > 0 ? duration : n * avg,
    );
    return out;
  }

  const first = anchors[0];
  if (first.index > 0) {
    const idx: number[] = [];
    for (let i = 0; i < first.index; i++) idx.push(i);
    distribute(idx, Math.max(0, first.start - idx.length * avg * 1.05), first.start);
  }
  for (let k = 0; k + 1 < anchors.length; k++) {
    const a = anchors[k];
    const b = anchors[k + 1];
    if (b.index <= a.index + 1) continue;
    const idx: number[] = [];
    for (let i = a.index + 1; i < b.index; i++) idx.push(i);
    distribute(idx, a.end, Math.max(a.end, b.start));
  }
  const last = anchors[anchors.length - 1];
  if (last.index < n - 1) {
    const idx: number[] = [];
    for (let i = last.index + 1; i < n; i++) idx.push(i);
    let to = last.end + idx.length * avg * 1.05;
    if (duration > last.end) to = Math.min(to, duration);
    distribute(idx, last.end, to);
  }
  return out;
}

/** Keep word times ordered inside one line and give every word a duration. */
function tidyWords(words: Word[]): Word[] {
  const out = words.map((w) => ({ ...w }));
  for (let i = 0; i < out.length; i++) {
    const w = out[i];
    if (!Number.isFinite(w.start) || w.start < 0) w.start = i ? out[i - 1].start + 0.05 : 0;
    if (i > 0 && w.start < out[i - 1].start + 0.02) w.start = out[i - 1].start + 0.02;
    if (!Number.isFinite(w.end)) w.end = w.start + 0.2;
    if (w.end < w.start + 0.05) w.end = w.start + 0.05;
  }
  // A word never runs past the next word's start, or the karaoke sweep jumps back.
  for (let i = 0; i + 1 < out.length; i++) {
    const w = out[i];
    const next = out[i + 1];
    if (next.start > w.start + 0.05 && w.end > next.start) w.end = next.start;
  }
  return out;
}

const ANNOTATION_ROW = /^[\[(].*[\])]$/;

/** Section markers such as "[Verse 1]" or "(Chorus)" are not sung. */
function isAnnotationRow(row: string): boolean {
  if (ANNOTATION_ROW.test(row)) return true;
  return !HAS_LETTER.test(row);
}

function makeLine(words: Word[], text: string): Line {
  const first = words[0];
  const last = words[words.length - 1];
  const start = Math.max(0, first.start);
  const end = Math.max(start + 0.3, last.end);
  return {
    id: makeId(),
    start,
    end,
    text,
    words: words.length > 1 ? words : [],
  };
}

/* ---------------------------------------------------------------- flow A */

/**
 * Flow A: the user already has the lyrics. The engine heard words with times;
 * match them to the lyric tokens and time every syllable. Lyric words the
 * engine missed get a time spread between the words around them.
 */
export function syncLyricsToAudio(lyricsText: string, whisper: WhisperResult, duration = 0): AutoSyncOutcome {
  const rows = lyricsText
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((r) => r.replace(/\s+/g, ' ').trim())
    .filter((r) => r.length > 0 && !isAnnotationRow(r));
  const lineTokens = rows.map((row) => row.split(/\s+/).filter(Boolean));

  const ref: string[] = [];
  const flat: { line: number; token: number; text: string }[] = [];
  lineTokens.forEach((tokens, li) => {
    tokens.forEach((text, ti) => {
      flat.push({ line: li, token: ti, text });
      ref.push(text);
    });
  });

  const heard = flattenHeard(whisper);
  const mapping = alignRefToHyp(
    ref,
    heard.map((w) => w.text),
  );
  const matches: (TimedWord | null)[] = mapping.map((h) => (h >= 0 ? heard[h] : null));
  const heardEnd = heard.reduce((max, w) => Math.max(max, w.end), 0);
  const timings = interpolate(ref, matches, duration > 0 ? duration : heardEnd);

  const lines: Line[] = [];
  lineTokens.forEach((tokens, li) => {
    if (!tokens.length) return;
    const items: Word[] = [];
    flat.forEach((f, i) => {
      if (f.line !== li) return;
      items.push({ text: f.text, start: timings[i].start, end: timings[i].end });
    });
    lines.push(makeLine(tidyWords(items), tokens.join(' ')));
  });

  const matched = mapping.reduce((count, h) => count + (h >= 0 ? 1 : 0), 0);
  lines.sort((a, b) => a.start - b.start);
  return {
    lines,
    stats: { lines: lines.length, words: flat.length, matched, total: flat.length },
  };
}

/* ---------------------------------------------------------------- flow B */

/** Words that are solo punctuation / music signs / bracketed notes are not sung. */
function keepHeardWord(text: string): boolean {
  if (!normalizeWord(text)) return false;
  if (ANNOTATION_ROW.test(text)) return false;
  return true;
}

/**
 * Flow B: the user has no lyrics. Split the heard words into readable lines:
 * a new line starts with every engine phrase, and inside a phrase on a long
 * pause, after a sentence end, or when the line gets too long for the karaoke rows.
 */
export function transcribeToLines(
  whisper: WhisperResult,
  options: { maxChars?: number; maxWords?: number; maxGap?: number } = {},
): AutoSyncOutcome {
  const maxChars = options.maxChars ?? 42;
  const maxWords = options.maxWords ?? 10;
  const maxGap = options.maxGap ?? 0.9;
  const heard = flattenHeard(whisper).filter((w) => keepHeardWord(w.text));

  const groups: TimedWord[][] = [];
  let current: TimedWord[] = [];
  let chars = 0;
  const flush = () => {
    if (current.length) groups.push(current);
    current = [];
    chars = 0;
  };
  for (const w of heard) {
    const prev = current[current.length - 1];
    if (prev) {
      const gap = w.start - prev.end;
      const sentenceEnd = /[.!?…]["'”’)\]]*$/.test(prev.text);
      const tooLong = chars + 1 + w.text.length > maxChars && current.length >= 2;
      const newPhrase = w.segment !== prev.segment;
      if (newPhrase || gap > maxGap || current.length >= maxWords || tooLong || (sentenceEnd && current.length >= 4)) flush();
    }
    current.push(w);
    chars += (chars ? 1 : 0) + w.text.length;
  }
  flush();

  const lines: Line[] = [];
  for (const group of groups) {
    const words = tidyWords(group.map((w) => ({ text: w.text, start: w.start, end: w.end })));
    const text = words
      .map((w) => w.text)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!text || !HAS_LETTER.test(text)) continue;
    lines.push(makeLine(words, text));
  }
  lines.sort((a, b) => a.start - b.start);
  return {
    lines,
    stats: { lines: lines.length, words: heard.length, matched: heard.length, total: heard.length },
  };
}

/** Run the selected mode on the engine result. */
export function buildAutoSync(
  mode: AutoSyncMode,
  lyricsText: string,
  whisper: WhisperResult,
  duration = 0,
): AutoSyncOutcome {
  return mode === 'sync' ? syncLyricsToAudio(lyricsText, whisper, duration) : transcribeToLines(whisper);
}
