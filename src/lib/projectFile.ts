/**
 * MuKaraMake project file (.mukara).
 *
 * A project is a JSON document with the audio/background embedded as data
 * URLs. The file on disk holds that JSON as plain-ASCII gibberish so a text
 * editor does not show readable words, but this is NOT encryption: every
 * UTF-8 byte is XORed with a short repeating key, then written with a shuffled
 * Base64 alphabet. The first line is the tag "KS1"; the rest is wrapped at
 * 120 characters.
 *
 * Old plain-JSON .karaoke.json files still decode, so earlier saves keep
 * working.
 */

export const PROJECT_EXT = 'mukara';

const TAG = 'KS1';
const KEY = new TextEncoder().encode('karaoke-studio-project');
const ALPHABET = 'BjxdJSyRW8w6V4bf7/nrFoDIChUeGa2vLKXcqplzt1sEH5mAP3NQYi09TMukOgZ+';
const LINE_LENGTH = 120;

const LOOKUP = (() => {
  const table = new Int16Array(128).fill(-1);
  for (let i = 0; i < ALPHABET.length; i++) table[ALPHABET.charCodeAt(i)] = i;
  return table;
})();

function lookup(code: number): number {
  return code >= 0 && code < 128 ? LOOKUP[code] : -1;
}

/** Turn project JSON into the gibberish text stored in a .mukara file. */
export function encodeProjectText(json: string): string {
  const bytes = new TextEncoder().encode(json);
  const keyLength = KEY.length;
  const lines: string[] = [TAG];
  let line = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const left = bytes.length - i;
    const b0 = bytes[i] ^ KEY[i % keyLength];
    const b1 = left > 1 ? bytes[i + 1] ^ KEY[(i + 1) % keyLength] : 0;
    const b2 = left > 2 ? bytes[i + 2] ^ KEY[(i + 2) % keyLength] : 0;
    const n = (b0 << 16) | (b1 << 8) | b2;
    let chunk = ALPHABET[(n >> 18) & 63] + ALPHABET[(n >> 12) & 63];
    if (left > 1) chunk += ALPHABET[(n >> 6) & 63];
    if (left > 2) chunk += ALPHABET[n & 63];
    line += chunk;
    if (line.length >= LINE_LENGTH) {
      lines.push(line);
      line = '';
    }
  }
  if (line) lines.push(line);
  return lines.join('\n') + '\n';
}

/** Read a .mukara file (or an old plain-JSON .karaoke.json) back to JSON. */
export function decodeProjectText(text: string): string {
  const raw = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
  if (!raw.startsWith(TAG)) {
    if (raw.startsWith('{')) return raw;
    throw new Error('Unrecognised project file');
  }
  const body = raw.slice(TAG.length).replace(/\s+/g, '');
  const remainder = body.length % 4;
  if (remainder === 1) throw new Error('Damaged project file');
  const bytes = new Uint8Array(
    Math.floor(body.length / 4) * 3 + (remainder === 3 ? 2 : remainder === 2 ? 1 : 0),
  );
  const keyLength = KEY.length;
  let pos = 0;
  for (let i = 0; i < body.length; i += 4) {
    const left = body.length - i;
    const c0 = lookup(body.charCodeAt(i));
    const c1 = lookup(body.charCodeAt(i + 1));
    const c2 = left > 2 ? lookup(body.charCodeAt(i + 2)) : 0;
    const c3 = left > 3 ? lookup(body.charCodeAt(i + 3)) : 0;
    if (c0 < 0 || c1 < 0 || c2 < 0 || c3 < 0) throw new Error('Damaged project file');
    const n = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    bytes[pos] = ((n >> 16) & 255) ^ KEY[pos % keyLength];
    pos += 1;
    if (left > 2) {
      bytes[pos] = ((n >> 8) & 255) ^ KEY[pos % keyLength];
      pos += 1;
    }
    if (left > 3) {
      bytes[pos] = (n & 255) ^ KEY[pos % keyLength];
      pos += 1;
    }
  }
  return new TextDecoder().decode(bytes);
}
