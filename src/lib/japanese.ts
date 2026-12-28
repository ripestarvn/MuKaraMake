/**
 * Japanese karaoke helpers: furigana (ruby) markup and Hepburn romaji.
 *
 * Ruby is written inline in the lyric text, right after the kanji run:
 *   死(し)にたい           – kana reading in brackets
 *   死[し]にたい           – same with square brackets
 *   {死|し}にたい          – explicit base|reading form
 * A bracket group only counts as ruby when its content is kana only, so normal
 * text like "LOVE (live)" stays untouched. The base text (markup removed) is
 * what the app times, draws and exports.
 */

export interface RubySpan {
  /** First base character the reading covers (index in code points). */
  start: number;
  /** Number of base characters covered. */
  length: number;
  reading: string;
}

export interface ParsedRuby {
  /** Text with all ruby markup removed. */
  base: string;
  ruby: RubySpan[];
}

export interface KanaGlyph {
  ch: string;
  /** Index of the source character (code point) that produced this glyph. */
  src: number;
}

const KANJI_RE = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff々〆]/;
const KANA_ONLY_RE = /^[\u3041-\u3096\u30a1-\u30fa\u30fc\u309d\u309e]+$/;
const JAPANESE_RE = /[\u3041-\u3096\u30a1-\u30fa\u30fc\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/;
const RUBY_FORM_RE = /\{[^{}|]+\|[^{}|]+\}/;
const BRACKET_READING_RE = /^(?:\(([^()]+)\)|（([^（）]+)）|\[([^\[\]]+)\]|《([^《》]+)》)/;

/** True when the text carries kana, kanji or ruby markup. */
export function isJapaneseText(text: string): boolean {
  return JAPANESE_RE.test(text) || RUBY_FORM_RE.test(text);
}

/** One kana character (hiragana, katakana or the long vowel mark). */
export function isKanaChar(ch: string): boolean {
  if (!ch) return false;
  const c = ch.charCodeAt(0);
  if (c >= 0x3041 && c <= 0x3096) return true;
  if (c >= 0x30a1 && c <= 0x30fa) return true;
  // Half-width katakana (ｿﾝﾅ) and its voiced marks.
  if (c >= 0xff66 && c <= 0xff9f) return true;
  return c === 0x30fc;
}

/**
 * Split a lyric text into its base text and the furigana readings. Readings
 * accept `漢字(かんじ)`, `漢字[かんじ]`, `漢字（かんじ）`, `漢字《かんじ》` and
 * `{漢字|かんじ}`.
 */
export function parseRuby(input: string): ParsedRuby {
  const out: string[] = [];
  const ruby: RubySpan[] = [];
  const push = (text: string) => {
    for (const ch of Array.from(text)) out.push(ch);
  };
  const pushRuby = (base: string, reading: string) => {
    const start = out.length;
    push(base);
    ruby.push({ start, length: Array.from(base).length, reading: reading.trim() });
  };

  let i = 0;
  while (i < input.length) {
    const rest = input.slice(i);
    const form = /^\{([^{}|]+)\|([^{}|]+)\}/.exec(rest);
    if (form) {
      pushRuby(form[1], form[2]);
      i += form[0].length;
      continue;
    }
    const ch = input[i];
    if (KANJI_RE.test(ch)) {
      let j = i;
      while (j < input.length && KANJI_RE.test(input[j])) j++;
      const run = input.slice(i, j);
      const bracket = BRACKET_READING_RE.exec(input.slice(j));
      if (bracket) {
        const reading = (bracket[1] || bracket[2] || bracket[3] || bracket[4] || '').trim();
        if (reading && KANA_ONLY_RE.test(reading)) {
          pushRuby(run, reading);
          i = j + bracket[0].length;
          continue;
        }
      }
      push(run);
      i = j;
      continue;
    }
    const cp = input.codePointAt(i);
    if (cp == null) break;
    const glyph = String.fromCodePoint(cp);
    push(glyph);
    i += glyph.length;
  }
  return { base: out.join(''), ruby };
}

/** The text without its ruby markup. */
export function stripRuby(input: string): string {
  return parseRuby(input).base;
}

/* ------------------------------------------------------------------ romaji */

const SINGLE_TABLE: Record<string, string> = {};
const DIGRAPH_TABLE: Record<string, string> = {};

function addSingles(groups: string, values: string): void {
  const chars = Array.from(groups);
  const romaji = values.split(' ');
  romaji.forEach((value, i) => {
    if (chars[i] && value && !SINGLE_TABLE[chars[i]]) SINGLE_TABLE[chars[i]] = value;
  });
}

function addPairs(groups: string, values: string): void {
  const chars = Array.from(groups);
  const romaji = values.split(' ');
  romaji.forEach((value, i) => {
    const key = chars.slice(i * 2, i * 2 + 2).join('');
    if (key.length === 2 && value) DIGRAPH_TABLE[key] = value;
  });
}

addSingles('あいうえお', 'a i u e o');
addSingles('かきくけこ', 'ka ki ku ke ko');
addSingles('さしすせそ', 'sa shi su se so');
addSingles('たちつてと', 'ta chi tsu te to');
addSingles('なにぬねの', 'na ni nu ne no');
addSingles('はひふへほ', 'ha hi fu he ho');
addSingles('まみむめも', 'ma mi mu me mo');
addSingles('やゆよ', 'ya yu yo');
addSingles('らりるれろ', 'ra ri ru re ro');
addSingles('わをん', 'wa o n');
addSingles('がぎぐげご', 'ga gi gu ge go');
addSingles('ざじずぜぞ', 'za ji zu ze zo');
addSingles('だぢづでど', 'da ji zu de do');
addSingles('ばびぶべぼ', 'ba bi bu be bo');
addSingles('ぱぴぷぺぽ', 'pa pi pu pe po');
addSingles('ぁぃぅぇぉ', 'a i u e o');
addSingles('ゃゅょ', 'ya yu yo');
addSingles('ゎゕゖ', 'wa ka ke');
addSingles('ゔ', 'vu');
addSingles('ゐゑ', 'i e');

addPairs('きゃきゅきょ', 'kya kyu kyo');
addPairs('しゃしゅしょ', 'sha shu sho');
addPairs('ちゃちゅちょ', 'cha chu cho');
addPairs('にゃにゅにょ', 'nya nyu nyo');
addPairs('ひゃひゅひょ', 'hya hyu hyo');
addPairs('みゃみゅみょ', 'mya myu myo');
addPairs('りゃりゅりょ', 'rya ryu ryo');
addPairs('ぎゃぎゅぎょ', 'gya gyu gyo');
addPairs('じゃじゅじょ', 'ja ju jo');
addPairs('びゃびゅびょ', 'bya byu byo');
addPairs('ぴゃぴゅぴょ', 'pya pyu pyo');
addPairs('てぃ', 'ti');
addPairs('でぃ', 'di');
addPairs('てゅ', 'tyu');
addPairs('でゅ', 'dyu');
addPairs('とぅ', 'tu');
addPairs('どぅ', 'du');
addPairs('ふぁふぃふぇふぉ', 'fa fi fe fo');
addPairs('ふゅ', 'fyu');
addPairs('うぃうぇうぉ', 'wi we wo');
addPairs('ゔぁゔぃゔぇゔぉ', 'va vi ve vo');
addPairs('しぇ', 'she');
addPairs('じぇ', 'je');
addPairs('ちぇ', 'che');
addPairs('つぁつぃつぇつぉ', 'tsa tsi tse tso');

/** Katakana → hiragana, so one table covers both scripts. */
function toHiragana(ch: string): string {
  const c = ch.charCodeAt(0);
  if (c >= 0x30a1 && c <= 0x30f6) return String.fromCharCode(c - 0x60);
  return ch;
}

/** True for a half-width katakana glyph (including the ﾞ and ﾟ marks). */
function isHalfwidthKana(ch: string): boolean {
  const c = ch.charCodeAt(0);
  return c >= 0xff66 && c <= 0xff9f;
}

/** Full-width glyphs, one item per source glyph; half-width katakana is folded back. */
function kanaItems(text: string): { ch: string; src: number }[] {
  const raw = Array.from(text);
  const items: { ch: string; src: number }[] = [];
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (isHalfwidthKana(ch)) {
      let combo = ch;
      let span = 1;
      if (i + 1 < raw.length && (raw[i + 1] === 'ﾞ' || raw[i + 1] === 'ﾟ')) {
        combo += raw[i + 1];
        span = 2;
      }
      Array.from(combo.normalize('NFKC')).forEach((full, k) =>
        items.push({ ch: full, src: i + (k > 0 ? 1 : 0) }),
      );
      i += span - 1;
      continue;
    }
    items.push({ ch, src: i });
  }
  return items;
}

function chunkRomaji(items: { ch: string }[], i: number): string {
  if (i < 0 || i >= items.length) return '';
  const h = toHiragana(items[i].ch);
  const nextH = i + 1 < items.length ? toHiragana(items[i + 1].ch) : '';
  const pair = DIGRAPH_TABLE[h + nextH];
  if (pair) return pair;
  return SINGLE_TABLE[h] || '';
}

/** Full-width punctuation that has a plain ASCII form in romaji. */
export function romajiPunctuation(ch: string): string {
  if (ch === '。') return '.';
  if (ch === '、') return ',';
  if (ch === '・' || ch === '　') return ' ';
  if (ch === '？') return '?';
  if (ch === '！') return '!';
  return ch;
}

/**
 * Turn kana (and punctuation) into Hepburn romaji. Every output glyph carries
 * the index of the source character that produced it, so the renderer can keep
 * the karaoke timing of the Japanese line.
 */
export function romanize(text: string): KanaGlyph[] {
  const items = kanaItems(text);
  const out: KanaGlyph[] = [];
  const emit = (s: string, src: number) => {
    for (const ch of s) out.push({ ch, src });
  };
  let lastVowel = '';

  for (let i = 0; i < items.length; i++) {
    const raw = items[i].ch;
    const src = items[i].src;
    const h = toHiragana(raw);
    if (h === 'ー') {
      emit(lastVowel || '-', src);
      continue;
    }
    if (h === 'っ') {
      const next = chunkRomaji(items, i + 1);
      const cons = /^[a-z]/i.exec(next)?.[0] ?? '';
      if (cons && !/[aeiou]/i.test(cons)) emit(cons.toLowerCase(), src);
      continue;
    }
    if (h === 'ん') {
      const next = chunkRomaji(items, i + 1);
      emit(/^[aeiouy]/i.test(next) ? "n'" : 'n', src);
      lastVowel = '';
      continue;
    }
    const nextH = i + 1 < items.length ? toHiragana(items[i + 1].ch) : '';
    const pair = DIGRAPH_TABLE[h + nextH];
    if (pair) {
      const letters = Array.from(pair);
      const last = letters.pop() || '';
      emit(letters.join(''), src);
      emit(last, items[i + 1].src);
      lastVowel = /[aeiou]/i.test(last) ? last : '';
      i++;
      continue;
    }
    const single = SINGLE_TABLE[h];
    if (single) {
      emit(single, src);
      lastVowel = single[single.length - 1];
      continue;
    }
    const mapped = romajiPunctuation(raw);
    emit(mapped, src);
    if (!/\s/.test(mapped)) lastVowel = '';
  }
  return out;
}

/* ------------------------------------------------------ automatic readings */

export interface ReadingToken {
  /** Surface form of one word. */
  s: string;
  /** Kana reading (katakana, as the analyzer gives it); empty when unknown. */
  r: string;
}

interface ReadingBridge {
  readings(texts: string[]): Promise<{ ok: boolean; items: ReadingToken[][]; error?: string }>;
}

declare global {
  interface Window {
    karaokeJapanese?: ReadingBridge;
  }
}

const KANJI_CHAR_RE = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff々〆]/;
/** Analyzer tokens per text sent to the desktop shell (whitespace removed). */
const tokenCache = new Map<string, ReadingToken[]>();
/** Auto readings per drawn base text, in base-glyph coordinates. */
const readingCache = new Map<string, RubySpan[]>();
const readingPending = new Set<string>();
const readingFailed = new Set<string>();
let readingTimer: ReturnType<typeof setTimeout> | null = null;

function readingBridge(): ReadingBridge | undefined {
  return typeof window !== 'undefined' ? window.karaokeJapanese : undefined;
}

/** True when the desktop shell can supply kana readings for kanji. */
export function readingBridgeAvailable(): boolean {
  return !!readingBridge();
}

function toHiraganaString(text: string): string {
  return Array.from(text)
    .map((ch) => toHiragana(ch))
    .join('');
}

/**
 * Write one analyzer word as `漢字(かな)` ruby. Okurigana stays outside the
 * brackets (遥か → 遥(はる)か), so furigana sits over the kanji only. Words the
 * alignment cannot split use the explicit `{word|reading}` form instead.
 */
function annotateToken(surface: string, readingRaw: string): string {
  if (!surface || !readingRaw || !KANJI_CHAR_RE.test(surface)) return surface;
  const reading = toHiraganaString(readingRaw.trim());
  if (!reading || !KANA_ONLY_RE.test(reading)) return surface;
  const explicit = `{${surface}|${reading}}`;
  const runs: { kanji: boolean; text: string }[] = [];
  for (const ch of Array.from(surface)) {
    const kanji = KANJI_CHAR_RE.test(ch);
    const kana = isKanaChar(ch);
    if (!kanji && !kana) return explicit;
    const last = runs[runs.length - 1];
    if (last && last.kanji === kanji) last.text += ch;
    else runs.push({ kanji, text: ch });
  }

  let out = '';
  let rest = reading;
  let i = 0;
  if (runs[0] && !runs[0].kanji) {
    const kana = runs[0].text;
    if (rest.startsWith(kana)) rest = rest.slice(kana.length);
    out += kana;
    i = 1;
  }
  while (i < runs.length) {
    const run = runs[i];
    if (!run.kanji) {
      out += run.text;
      i++;
      continue;
    }
    const next = runs[i + 1];
    const after = runs[i + 2];
    if (next && !next.kanji && after && after.kanji) {
      // Kana between two kanji runs (食べ物 → 食(た)べ物(もの)).
      const at = rest.indexOf(next.text, 1);
      if (at > 0) {
        out += `${run.text}(${rest.slice(0, at)})${next.text}`;
        rest = rest.slice(at + next.text.length);
        i += 2;
        continue;
      }
      return explicit;
    }
    if (next && !next.kanji) {
      const kana = next.text;
      if (rest.endsWith(kana) && rest.length > kana.length) {
        out += `${run.text}(${rest.slice(0, -kana.length)})${kana}`;
        rest = '';
      } else {
        return explicit;
      }
      i += 2;
      continue;
    }
    if (!rest) return explicit;
    out += `${run.text}(${rest})`;
    rest = '';
    i++;
  }
  return rest ? explicit : out;
}

/** Auto readings (base-glyph spans) for one analyzer text with no whitespace. */
function spansFromTokens(tokens: ReadingToken[]): RubySpan[] {
  const annotated = tokens.map((t) => annotateToken(t.s, t.r)).join('');
  const { ruby } = parseRuby(annotated);
  return ruby.filter((r) => KANA_ONLY_RE.test(r.reading));
}

function queueReadingRequest(text: string): void {
  if (!readingBridge() || readingPending.has(text) || readingFailed.has(text)) return;
  readingPending.add(text);
  if (readingTimer == null) readingTimer = setTimeout(flushReadingRequests, 0);
}

function flushReadingRequests(): void {
  readingTimer = null;
  const bridge = readingBridge();
  if (!bridge) {
    readingPending.clear();
    return;
  }
  const batch = Array.from(readingPending).slice(0, 100);
  batch.forEach((text) => readingPending.delete(text));
  bridge
    .readings(batch)
    .then((res) => {
      if (!res?.ok || !Array.isArray(res.items)) {
        batch.forEach((text) => readingFailed.add(text));
        return;
      }
      batch.forEach((text, idx) => {
        const tokens = res.items[idx];
        if (Array.isArray(tokens)) tokenCache.set(text, tokens);
        else readingFailed.add(text);
      });
    })
    .catch(() => {
      batch.forEach((text) => readingFailed.add(text));
    });
  if (readingPending.size && readingTimer == null) readingTimer = setTimeout(flushReadingRequests, 0);
}

function autoSpansForText(text: string): RubySpan[] {
  const cached = readingCache.get(text);
  if (cached) return cached;
  const chars = Array.from(text);
  const positions: number[] = [];
  let stripped = '';
  chars.forEach((ch, idx) => {
    if (/\s/.test(ch)) return;
    positions.push(idx);
    stripped += ch;
  });
  if (!KANJI_CHAR_RE.test(stripped) || readingFailed.has(stripped)) {
    const none: RubySpan[] = [];
    readingCache.set(text, none);
    return none;
  }
  const tokens = tokenCache.get(stripped);
  if (!tokens) {
    queueReadingRequest(stripped);
    return [];
  }
  const mapped: RubySpan[] = [];
  for (const span of spansFromTokens(tokens)) {
    const startPos = positions[span.start];
    const endPos = positions[span.start + span.length - 1];
    if (startPos == null || endPos == null) continue;
    mapped.push({ start: startPos, length: endPos - startPos + 1, reading: span.reading });
  }
  readingCache.set(text, mapped);
  return mapped;
}

/**
 * Kana readings for the kanji runs of a drawn base text (user ruby removed).
 * The desktop shell analyzes the text offline with Kuromoji in the main
 * process; until the answer is cached the kanji simply stay as typed, and the
 * preview redraws on the next frame once the readings arrive.
 */
export function autoRubySpans(text: string): RubySpan[] {
  if (!text || !KANJI_CHAR_RE.test(text)) return [];
  return autoSpansForText(text);
}

/** Ask for readings early, so the first frames of a project already have romaji. */
export function warmJapaneseReadings(texts: string[]): void {
  for (const text of texts) {
    if (!text || !KANJI_CHAR_RE.test(text)) continue;
    autoSpansForText(text);
  }
}
