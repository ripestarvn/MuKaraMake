// Karaoke player backend for the desktop app (PC only).
// - Song library in Documents\MuKaraMake Player (one folder per song, 6-digit ID)
// - karaoke-media:// protocol so the page can read song files (audio, cover, lyrics)
// - Small HTTPS + WebSocket server on the local network for the phone remote / mic
// The module receives the Electron objects from main.cjs so it can also be
// loaded in a plain Node test with stand-ins.
const fs = require('fs');
const path = require('path');
const os = require('os');
const https = require('https');
const http = require('http');
const dgram = require('dgram');
const crypto = require('crypto');
const { EventEmitter } = require('events');
const btBridge = require('./player-bt.cjs');

const MEDIA_SCHEME = 'karaoke-media';
const AUDIO_EXT = new Set(['.mp3', '.wav', '.flac', '.m4a', '.ogg', '.opus']);
const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.gif']);
const VIDEO_EXT = new Set(['.mp4', '.webm', '.mkv', '.mov']);
const LYRIC_EXT = new Set(['.lrc', '.srt', '.krc', '.ttml', '.txt', '.xml']);
const MIDI_EXT = new Set(['.mid', '.kar', '.midi']);
const DEVICE_CHARS = '0123456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const DISCOVERY_PORT = 47832;

/* ------------------------------------------------------------ small helpers */

function pad6(n) {
  return String(n).padStart(6, '0');
}

function extOf(name) {
  return path.extname(name || '').toLowerCase();
}

function isDir(p) {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
}

function isFile(p) {
  try {
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

/** 5 digits: the phone app has a numeric keypad for the pairing code. */
function newCode() {
  let out = '';
  const bytes = crypto.randomBytes(5);
  for (let i = 0; i < 5; i++) out += String(bytes[i] % 10);
  return out;
}

function randomDeviceCode(prefix, count) {
  let out = '';
  const bytes = crypto.randomBytes(count);
  for (let i = 0; i < count; i++) out += DEVICE_CHARS[bytes[i] % DEVICE_CHARS.length];
  return `${prefix}-${out}`;
}

function lanAddresses() {
  const out = [];
  const ifaces = os.networkInterfaces();
  for (const key of Object.keys(ifaces)) {
    for (const item of ifaces[key] || []) {
      if (!item || item.internal) continue;
      if (item.family !== 'IPv4' && item.family !== 4) continue;
      if (/^169\.254\./.test(item.address)) continue;
      out.push(item.address);
    }
  }
  const rank = (ip) => (/^192\.168\./.test(ip) ? 0 : /^10\./.test(ip) ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ? 2 : 3);
  return out.sort((a, b) => rank(a) - rank(b));
}

/* ------------------------------------------------------- minimal WebSocket */

function wsAccept(key) {
  return crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
}

function wsFrame(opcode, payload) {
  const len = payload.length;
  let head;
  if (len < 126) {
    head = Buffer.from([0x80 | opcode, len]);
  } else if (len < 65536) {
    head = Buffer.alloc(4);
    head[0] = 0x80 | opcode;
    head[1] = 126;
    head.writeUInt16BE(len, 2);
  } else {
    head = Buffer.alloc(10);
    head[0] = 0x80 | opcode;
    head[1] = 127;
    head.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([head, payload]);
}

/** One accepted WebSocket connection: text JSON messages and binary mic chunks. */
class WsConn extends EventEmitter {
  constructor(socket) {
    super();
    this.socket = socket;
    this.buffer = Buffer.alloc(0);
    this.closed = false;
    this.fragments = [];
    this.fragmentOpcode = 0;
    socket.on('data', (chunk) => this.onData(chunk));
    socket.on('close', () => this.finish());
    socket.on('error', () => this.finish());
  }

  finish() {
    if (this.closed) return;
    this.closed = true;
    this.emit('close');
  }

  sendText(text) {
    this.sendFrame(0x1, Buffer.from(String(text), 'utf8'));
  }

  sendJson(value) {
    this.sendText(JSON.stringify(value));
  }

  sendFrame(opcode, payload) {
    if (this.closed || this.socket.destroyed) return;
    try {
      this.socket.write(wsFrame(opcode, payload));
    } catch {
      this.finish();
    }
  }

  close(code) {
    if (this.closed) return;
    try {
      this.sendFrame(0x8, Buffer.from([code >> 8, code & 0xff]));
    } catch {
      /* ignore */
    }
    try {
      this.socket.end();
    } catch {
      /* ignore */
    }
    this.finish();
  }

  onData(chunk) {
    this.buffer = this.buffer.length ? Buffer.concat([this.buffer, chunk]) : chunk;
    while (this.buffer.length >= 2) {
      const b0 = this.buffer[0];
      const b1 = this.buffer[1];
      const fin = (b0 & 0x80) !== 0;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let len = b1 & 0x7f;
      let offset = 2;
      if (len === 126) {
        if (this.buffer.length < 4) return;
        len = this.buffer.readUInt16BE(2);
        offset = 4;
      } else if (len === 127) {
        if (this.buffer.length < 10) return;
        len = Number(this.buffer.readBigUInt64BE(2));
        offset = 10;
      }
      const maskLen = masked ? 4 : 0;
      if (this.buffer.length < offset + maskLen + len) return;
      let payload = this.buffer.subarray(offset + maskLen, offset + maskLen + len);
      if (masked) {
        const mask = this.buffer.subarray(offset, offset + 4);
        const copy = Buffer.allocUnsafe(len);
        for (let i = 0; i < len; i++) copy[i] = payload[i] ^ mask[i & 3];
        payload = copy;
      }
      this.buffer = this.buffer.subarray(offset + maskLen + len);
      if (opcode === 0x8) {
        this.close(1000);
        return;
      }
      if (opcode === 0x9) {
        this.sendFrame(0xa, payload);
        continue;
      }
      if (opcode === 0xa) continue;
      if (opcode === 0x0) {
        this.fragments.push(payload);
        if (!fin) continue;
        payload = Buffer.concat(this.fragments);
        this.fragments = [];
        this.emitMessage(this.fragmentOpcode, payload);
        continue;
      }
      if (!fin) {
        this.fragmentOpcode = opcode;
        this.fragments = [payload];
        continue;
      }
      this.emitMessage(opcode, payload);
    }
  }

  emitMessage(opcode, payload) {
    if (opcode === 0x1) {
      this.emit('text', payload.toString('utf8'));
    } else if (opcode === 0x2) {
      this.emit('binary', payload);
    }
  }
}

/* --------------------------------------------------------------- Infosong */

function parseInfoText(text) {
  const info = {};
  for (const raw of String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const at = line.indexOf(':');
    if (at < 0) continue;
    info[line.slice(0, at).trim().toLowerCase()] = line.slice(at + 1).trim();
  }
  return info;
}

/**
 * parseInfoText keeps the labels as keys ("main language", "fps video"…),
 * while buildInfoText reads short names. Copy the value across so saving a
 * song never wipes fields the user set earlier.
 */
function aliasInfo(info) {
  const out = { ...info };
  const move = (from, to) => {
    if (info[from] != null && out[to] == null) out[to] = info[from];
  };
  move('main language', 'language');
  move('background image', 'bgimage');
  move('background video', 'bgvideo');
  move('fps video', 'fps');
  move('midi channel', 'midichannel');
  move('lyrics source', 'lyricssource');
  return out;
}

function buildInfoText(fields, id) {
  const f = (key) => (fields[key] || '').trim();
  const none = (key) => f(key) || 'N/A';
  return [
    `Title: ${f('title') || 'Untitled'}`,
    `Artist: ${none('artist')}`,
    `Write: ${none('write')}`,
    `Main language: ${none('language')}`,
    `Structure: ${none('structure')}`,
    `Explicit: ${fields.explicit === true || /^yes|true|1$/i.test(f('explicit')) ? 'Yes' : 'No'}`,
    `Source: ${none('source')}`,
    '',
    `Audiofull: ${none('audiofull')}`,
    `Instrumental: ${f('instrumental') || 'N/A'}`,
    `Vocals: ${f('vocals') || 'N/A'}`,
    `Background image: ${f('bgimage') || 'N/A'}`,
    `Background video: ${none('bgvideo')}`,
    `Fps video: ${f('fps') || 'N/A'}`,
    `CoverArt: ${none('coverart')}`,
    `Lyrics: ${none('lyrics')}`,
    `Midi: ${f('midi') || 'N/A'}`,
    `Midi channel: ${f('midichannel') || 'N/A'}`,
    `Lyrics source: ${f('lyricssource') || 'N/A'}`,
    '',
    `Id song: ${pad6(id)}`,
    '',
  ].join('\r\n');
}

/* --------------------------------------------------------------- register */

function registerPlayer(ctx) {
  const { app, ipcMain, dialog, shell, protocol } = ctx;
  const send = (channel, payload) => {
    if (typeof ctx.sendToRenderer === 'function') ctx.sendToRenderer(channel, payload);
  };

  const libraryRoot = path.join(app.getPath('documents'), 'MuKaraMake Player');
  const indexFile = path.join(libraryRoot, 'index.json');

  function ensureRoot() {
    try {
      fs.mkdirSync(libraryRoot, { recursive: true });
    } catch {
      /* ignore */
    }
  }

  function readIndex() {
    try {
      const data = JSON.parse(fs.readFileSync(indexFile, 'utf8'));
      if (data && typeof data === 'object' && data.folders && typeof data.folders === 'object') return data;
    } catch {
      /* first run */
    }
    return { folders: {} };
  }

  function writeIndex(index) {
    ensureRoot();
    try {
      fs.writeFileSync(indexFile, JSON.stringify(index, null, 2), 'utf8');
    } catch {
      /* ignore */
    }
  }

  function listDirs() {
    ensureRoot();
    let entries = [];
    try {
      entries = fs.readdirSync(libraryRoot, { withFileTypes: true });
    } catch {
      return [];
    }
    return entries
      .filter((e) => e.isDirectory() && !e.name.startsWith('.') && e.name !== 'Trash')
      .map((e) => e.name);
  }

  function usedIds(index, dirs) {
    const used = new Set();
    for (const d of dirs) {
      if (/^\d{6}$/.test(d)) used.add(Number(d));
      const mapped = index.folders[d];
      if (mapped && /^\d{6}$/.test(mapped)) used.add(Number(mapped));
    }
    return used;
  }

  function allocateId(index) {
    const dirs = listDirs();
    const used = usedIds(index, dirs);
    let n = 1;
    while (used.has(n)) n += 1;
    index.next = n;
    return n;
  }

  function mediaUrl(folder, file) {
    if (!file) return '';
    return `${MEDIA_SCHEME}://songs/${encodeURIComponent(folder)}/${encodeURIComponent(file)}`;
  }

  function findFileCI(dir, name) {
    if (!name) return '';
    if (isFile(path.join(dir, name))) return name;
    let entries = [];
    try {
      entries = fs.readdirSync(dir);
    } catch {
      return '';
    }
    const low = name.toLowerCase();
    return entries.find((e) => e.toLowerCase() === low) || '';
  }

  function listFiles(dir) {
    try {
      return fs.readdirSync(dir).filter((n) => isFile(path.join(dir, n)));
    } catch {
      return [];
    }
  }

  /** Detect the usual karaoke file names when a folder has no Infosong.txt. */
  function detectFields(dir) {
    const files = listFiles(dir);
    const pick = (test) => files.find(test) || '';
    const audio = files.filter((n) => AUDIO_EXT.has(extOf(n)));
    const images = files.filter((n) => IMAGE_EXT.has(extOf(n)));
    const full =
      pick((n) => /^(full|audio|song|test)\.(mp3|wav|flac|m4a|ogg|opus)$/i.test(n)) ||
      pick((n) => /full|audio|song/i.test(n) && AUDIO_EXT.has(extOf(n))) ||
      audio.find((n) => !/inst|vocal/i.test(n)) ||
      audio[0] ||
      '';
    const instrumental = pick((n) => /inst/i.test(n) && AUDIO_EXT.has(extOf(n)));
    const vocals = pick((n) => /vocal/i.test(n) && AUDIO_EXT.has(extOf(n)));
    const cover =
      pick((n) => /cover/i.test(n) && IMAGE_EXT.has(extOf(n))) || images.find((n) => n !== full) || images[0] || '';
    const bgImage =
      pick((n) => /(bg|back|background)/i.test(n) && IMAGE_EXT.has(extOf(n))) ||
      images.find((n) => n !== cover) ||
      '';
    const bgVideo = pick((n) => VIDEO_EXT.has(extOf(n)));
    const lyrics =
      pick((n) => /lyric/i.test(n) && LYRIC_EXT.has(extOf(n))) ||
      pick((n) => /\.(lrc|srt|krc|ttml)$/i.test(n)) ||
      pick((n) => extOf(n) === '.txt' && n.toLowerCase() !== 'infosong.txt') ||
      '';
    const midi =
      pick((n) => /^(midi|guide|melody)/i.test(n) && MIDI_EXT.has(extOf(n))) ||
      pick((n) => MIDI_EXT.has(extOf(n))) ||
      '';
    return {
      title: '',
      artist: '',
      audiofull: full,
      instrumental,
      vocals,
      coverart: cover,
      bgimage: bgImage,
      bgvideo: bgVideo,
      lyrics,
      midi,
    };
  }

  function buildSong(folder, info, files) {
    const dir = path.join(libraryRoot, folder);
    const file = (name) => findFileCI(dir, info[name] && info[name] !== 'N/A' ? info[name] : '');
    // Fill missing fields from the files in the folder.
    const guess = detectFields(dir);
    const audiofull = file('audiofull') || guess.audiofull;
    const instrumental = file('instrumental') || (info.instrumental && info.instrumental !== 'N/A' ? '' : guess.instrumental);
    const vocals = file('vocals') || (info.vocals && info.vocals !== 'N/A' ? '' : guess.vocals);
    const coverart = file('coverart') || guess.coverart;
    const bgimage = (info.bgimage && info.bgimage !== 'N/A' && file('bgimage')) || guess.bgimage;
    const bgvideo = (info.bgvideo && info.bgvideo !== 'N/A' && file('bgvideo')) || guess.bgvideo;
    const lyrics = file('lyrics') || guess.lyrics;
    const midi = (info.midi && info.midi !== 'N/A' && file('midi')) || guess.midi;
    const channelText = String(info['midi channel'] || '').trim();
    const midiChannel = /^\d{1,2}$/.test(channelText) ? Number(channelText) : -1;
    const lyricSourceRaw = String(info['lyrics source'] || info.lyricssource || '').trim();
    const lyricsSource = /^midi$/i.test(lyricSourceRaw) ? 'midi' : /^file$/i.test(lyricSourceRaw) ? 'file' : '';
    const id = pad6(Number(info.idnum) || 0);
    const title = (info.title || '').trim() || folder.replace(/^\d{6}[-_\s]*/, '') || 'Untitled';
    const artist = (info.artist || '').trim().replace(/^N\/A$/i, '');
    return {
      id,
      folder,
      title,
      artist,
      writer: (info.write || '').replace(/^N\/A$/i, ''),
      language: (info.language || '').replace(/^N\/A$/i, ''),
      explicit: /^yes|true|1$/i.test(String(info.explicit || '')),
      source: info.source || '',
      fps: info.fps || '',
      coverUrl: coverart ? mediaUrl(folder, coverart) : '',
      bgImageUrl: bgimage ? mediaUrl(folder, bgimage) : '',
      bgVideoUrl: bgvideo ? mediaUrl(folder, bgvideo) : '',
      audioFull: audiofull ? { name: audiofull, url: mediaUrl(folder, audiofull) } : null,
      instrumental: instrumental ? { name: instrumental, url: mediaUrl(folder, instrumental) } : null,
      vocals: vocals ? { name: vocals, url: mediaUrl(folder, vocals) } : null,
      lyrics: lyrics ? { name: lyrics, url: mediaUrl(folder, lyrics), format: extOf(lyrics).slice(1) } : null,
      midi: midi ? { name: midi, url: mediaUrl(folder, midi) } : null,
      midiChannel,
      lyricsSource,
      hasMidi: !!midi,
      files: { audiofull, instrumental, vocals, coverart, bgimage, bgvideo, lyrics, midi },
    };
  }

  /** Read every song folder, assign IDs where missing and persist them. */
  function scanSongs() {
    const index = readIndex();
    const dirs = listDirs();
    const used = usedIds(index, dirs);
    let dirty = false;
    const songs = [];
    for (const folder of dirs) {
      const dir = path.join(libraryRoot, folder);
      const infoName = findFileCI(dir, 'Infosong.txt');
      let info = {};
      if (infoName) {
        try {
          info = parseInfoText(fs.readFileSync(path.join(dir, infoName), 'utf8'));
        } catch {
          info = {};
        }
      }
      let num;
      const infoId = Number(String(info['id song'] || '').replace(/\D/g, ''));
      if (/^\d{6}$/.test(folder)) {
        num = Number(folder);
      } else if (index.folders[folder] && /^\d{6}$/.test(index.folders[folder])) {
        num = Number(index.folders[folder]);
      } else if (infoId > 0 && !used.has(infoId)) {
        num = infoId;
      } else {
        let n = 1;
        while (used.has(n)) n += 1;
        num = n;
      }
      if (!used.has(num)) used.add(num);
      if (index.folders[folder] !== pad6(num)) {
        index.folders[folder] = pad6(num);
        dirty = true;
      }
      info.idnum = num;
      const song = buildSong(folder, info, null);
      songs.push(song);
      // Write the ID back into Infosong.txt (and create the file when missing).
      const wantedId = pad6(num);
      if (!infoName || String(info['id song'] || '') !== wantedId) {
        try {
          if (!infoName) {
            const guess = detectFields(dir);
            const merged = { ...guess, ...aliasInfo(info), title: info.title || guess.title || folder, idnum: num };
            fs.writeFileSync(path.join(dir, 'Infosong.txt'), buildInfoText(merged, num), 'utf8');
          } else {
            const file = path.join(dir, infoName);
            const text = fs.readFileSync(file, 'utf8');
            const next = /^Id song:/im.test(text)
              ? text.replace(/^Id song:.*$/im, `Id song: ${wantedId}`)
              : `${text.replace(/\s*$/, '')}\r\n\r\nId song: ${wantedId}\r\n`;
            fs.writeFileSync(file, next, 'utf8');
          }
        } catch {
          /* a read-only folder keeps its ID from index.json */
        }
      }
    }
    if (dirty) writeIndex(index);
    songs.sort((a, b) => a.id.localeCompare(b.id));
    return songs;
  }

  function folderOfSong(key) {
    // key may be an ID (000001) or a folder name.
    const songs = scanSongs();
    return songs.find((s) => s.id === key || s.folder === key) || null;
  }

  /** Copy a user folder into the library under a fresh ID. */
  function importFolder(srcDir) {
    const index = readIndex();
    const num = allocateId(index);
    const folder = pad6(num);
    const dest = path.join(libraryRoot, folder);
    fs.mkdirSync(dest, { recursive: true });
    const base = path.basename(srcDir);
    const copyTree = (from, to) => {
      for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
        const src = path.join(from, entry.name);
        const dst = path.join(to, entry.name);
        if (entry.isDirectory()) {
          fs.mkdirSync(dst, { recursive: true });
          copyTree(src, dst);
        } else if (entry.isFile()) {
          fs.copyFileSync(src, dst);
        }
      }
    };
    copyTree(srcDir, dest);
    index.folders[folder] = folder;
    writeIndex(index);
    const infoName = findFileCI(dest, 'Infosong.txt');
    const info = infoName ? parseInfoText(fs.readFileSync(path.join(dest, infoName), 'utf8')) : {};
    if (!info.title) info.title = base.replace(/^\d{6}[-_\s]*/, '');
    const merged = { ...detectFields(dest), ...aliasInfo(info), idnum: num };
    fs.writeFileSync(path.join(dest, 'Infosong.txt'), buildInfoText(merged, num), 'utf8');
    return folder;
  }

  function importFiles(filePaths) {
    const index = readIndex();
    const num = allocateId(index);
    const folder = pad6(num);
    const dest = path.join(libraryRoot, folder);
    fs.mkdirSync(dest, { recursive: true });
    const names = filePaths.map((p) => path.basename(p));
    const audio = names.filter((n) => AUDIO_EXT.has(extOf(n)));
    const images = names.filter((n) => IMAGE_EXT.has(extOf(n)));
    const videos = names.filter((n) => VIDEO_EXT.has(extOf(n)));
    const lyric = names.find((n) => LYRIC_EXT.has(extOf(n)) && n.toLowerCase() !== 'infosong.txt');
    const midi = names.find((n) => MIDI_EXT.has(extOf(n)));
    const copyAs = (name, target) => {
      fs.copyFileSync(path.join(path.dirname(filePaths[names.indexOf(name)]), name), path.join(dest, target));
    };
    const full = audio.find((n) => !/inst|vocal/i.test(n)) || audio[0];
    const fields = { title: '', artist: '' };
    if (full) {
      fields.audiofull = `Audio${extOf(full)}`;
      copyAs(full, fields.audiofull);
      fields.title = full.replace(/\.[^.]+$/, '');
    }
    const inst = audio.find((n) => n !== full && /inst/i.test(n));
    if (inst) {
      fields.instrumental = `Instrumental${extOf(inst)}`;
      copyAs(inst, fields.instrumental);
    }
    const voc = audio.find((n) => n !== full && n !== inst && /vocal/i.test(n));
    if (voc) {
      fields.vocals = `Vocals${extOf(voc)}`;
      copyAs(voc, fields.vocals);
    }
    if (images[0]) {
      fields.coverart = `Cover${extOf(images[0])}`;
      copyAs(images[0], fields.coverart);
    }
    if (images[1]) {
      fields.bgimage = `Background${extOf(images[1])}`;
      copyAs(images[1], fields.bgimage);
    }
    if (videos[0]) {
      fields.bgvideo = `Background${extOf(videos[0])}`;
      copyAs(videos[0], fields.bgvideo);
    }
    if (lyric) {
      fields.lyrics = `Lyrics${extOf(lyric)}`;
      copyAs(lyric, fields.lyrics);
    }
    if (midi) {
      fields.midi = `Midi${extOf(midi)}`;
      copyAs(midi, fields.midi);
    }
    fields.idnum = num;
    fs.writeFileSync(path.join(dest, 'Infosong.txt'), buildInfoText(fields, num), 'utf8');
    index.folders[folder] = folder;
    writeIndex(index);
    return folder;
  }

  function updateInfo(folder, patch) {
    const dir = path.join(libraryRoot, folder);
    if (!isDir(dir)) return false;
    const infoName = findFileCI(dir, 'Infosong.txt');
    const info = infoName ? parseInfoText(fs.readFileSync(path.join(dir, infoName), 'utf8')) : {};
    if (typeof patch.title === 'string') info.title = patch.title;
    if (typeof patch.artist === 'string') info.artist = patch.artist;
    if (typeof patch.writer === 'string') info.write = patch.writer;
    if (typeof patch.midi === 'string') info.midi = patch.midi;
    if (patch.midiChannel != null && Number.isInteger(Number(patch.midiChannel))) {
      const ch = Number(patch.midiChannel);
      info.midichannel = ch >= 0 && ch <= 15 ? String(ch) : '';
    }
    if (typeof patch.lyricsSource === 'string') {
      info.lyricssource = /^(midi|file)$/i.test(patch.lyricsSource) ? patch.lyricsSource.toLowerCase() : '';
    }
    const num = Number(String(info['id song'] || '').replace(/\D/g, '')) || Number(folder) || 0;
    info.idnum = num;
    const merged = { ...detectFields(dir), ...aliasInfo(info) };
    fs.writeFileSync(path.join(dir, 'Infosong.txt'), buildInfoText(merged, num), 'utf8');
    return true;
  }

  /* -------------------------------------------------------- media protocol */

  function mediaHandler(request) {
    try {
      const url = new URL(request.url);
      if (url.hostname !== 'songs') return new Response('Not found', { status: 404 });
      const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
      const folder = parts[0];
      const file = parts.slice(1).join('/');
      if (!folder || !file) return new Response('Bad request', { status: 400 });
      const dir = path.resolve(libraryRoot, folder);
      const target = path.resolve(dir, file);
      if (!target.startsWith(path.resolve(libraryRoot) + path.sep)) {
        return new Response('Forbidden', { status: 403 });
      }
      if (!isFile(target)) return new Response('Not found', { status: 404 });
      const ext = extOf(target);
      const type =
        ext === '.mp3'
          ? 'audio/mpeg'
          : ext === '.wav'
            ? 'audio/wav'
            : ext === '.flac'
              ? 'audio/flac'
              : ext === '.m4a'
                ? 'audio/mp4'
                : ext === '.ogg' || ext === '.opus'
                  ? 'audio/ogg'
                  : ext === '.png'
                    ? 'image/png'
                    : ext === '.jpg' || ext === '.jpeg'
                      ? 'image/jpeg'
                      : ext === '.webp'
                        ? 'image/webp'
                        : ext === '.gif'
                          ? 'image/gif'
                          : ext === '.mp4'
                            ? 'video/mp4'
                            : ext === '.webm'
                              ? 'video/webm'
                              : ext === '.lrc' || ext === '.txt' || ext === '.srt' || ext === '.ttml' || ext === '.xml'
                                ? 'text/plain; charset=utf-8'
                                : MIDI_EXT.has(ext)
                                  ? 'audio/midi'
                                  : 'application/octet-stream';
      const stat = fs.statSync(target);
      const range = request.headers.get('range');
      if (range) {
        const m = /bytes=(\d*)-(\d*)/.exec(range);
        if (m) {
          const start = m[1] ? Number(m[1]) : 0;
          const end = m[2] ? Math.min(Number(m[2]), stat.size - 1) : stat.size - 1;
          if (start <= end && start < stat.size) {
            const stream = fs.createReadStream(target, { start, end });
            return new Response(streamToWeb(stream), {
              status: 206,
              headers: {
                'Content-Type': type,
                'Content-Length': String(end - start + 1),
                'Content-Range': `bytes ${start}-${end}/${stat.size}`,
                'Accept-Ranges': 'bytes',
              },
            });
          }
        }
      }
      return new Response(streamToWeb(fs.createReadStream(target)), {
        status: 200,
        headers: { 'Content-Type': type, 'Content-Length': String(stat.size), 'Accept-Ranges': 'bytes' },
      });
    } catch {
      return new Response('Error', { status: 500 });
    }
  }

  function streamToWeb(stream) {
    return new ReadableStream({
      start(controller) {
        stream.on('data', (chunk) => controller.enqueue(new Uint8Array(chunk)));
        stream.on('end', () => controller.close());
        stream.on('error', (err) => controller.error(err));
      },
      cancel() {
        stream.destroy();
      },
    });
  }

  /* --------------------------------------------------------- phone server */

  let phoneHtml = '';
  try {
    phoneHtml = fs.readFileSync(path.join(__dirname, 'player-phone.html'), 'utf8');
  } catch {
    phoneHtml = '<!doctype html><meta charset="utf-8"><body style="background:#111;color:#fff;font-family:sans-serif;padding:24px">Phone remote page is missing (player-phone.html).</body>';
  }

  /** Stable name of this PC for the phone app (for example PC-7K2Q9F). */
  function loadDeviceId() {
    const dir = ctx.userData || (app && typeof app.getPath === 'function' ? app.getPath('userData') : '');
    if (dir) {
      const file = path.join(dir, 'player-device.json');
      try {
        const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
        if (saved && /^PC-[A-Z0-9]{6}$/.test(saved.deviceId || '')) return saved.deviceId;
      } catch {
        /* no saved name yet */
      }
      const id = randomDeviceCode('PC', 6);
      try {
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(file, JSON.stringify({ deviceId: id }, null, 2), 'utf8');
      } catch {
        /* keep the name for this run */
      }
      return id;
    }
    return randomDeviceCode('PC', 6);
  }
  const deviceId = loadDeviceId();

  const serverState = {
    code: newCode(),
    port: 0,
    addresses: [],
    listening: false,
    error: '',
  };
  const httpState = { port: 0, listening: false };
  const btState = { listening: false, name: '', channel: 0, error: '' };
  let httpsServer = null;
  let httpServer = null;
  let discoverySocket = null;
  let btServer = null;
  let btStarting = false;
  let serverReady = null;
  const clients = new Map(); // clientId -> { id, label, deviceId, paired, transport, ws, micOn, micRate }
  let clientSeq = 0;
  let phoneSeq = 0;
  let lastState = null;

  function phoneList() {
    return [...clients.values()]
      .filter((c) => c.paired)
      .map((c) => ({ id: c.id, label: c.label, transport: c.transport, mic: !!c.micOn }));
  }

  function cleanDeviceName(value, max = 28) {
    return String(value || '')
      .replace(/[\u0000-\u001f\u007f]/g, '')
      .trim()
      .slice(0, max);
  }

  function notifyPhones() {
    send('player:phones', phoneList());
  }

  function broadcast(message, onlyPaired = true) {
    const text = JSON.stringify(message);
    for (const c of clients.values()) {
      if (onlyPaired && !c.paired) continue;
      c.ws.sendText(text);
    }
  }

  function phoneLibrary() {
    return scanSongs().map((s) => ({
      id: s.id,
      folder: s.folder,
      title: s.title,
      artist: s.artist,
      explicit: s.explicit,
      cover: s.coverUrl ? `/cover/${encodeURIComponent(s.folder)}` : '',
      hasAudio: !!s.audioFull,
    }));
  }

  function stateForPhones() {
    return { ...(lastState || {}), library: phoneLibrary(), phones: phoneList() };
  }

  /** YouTube search for the phone app (yt-dlp runs on this PC). */
  async function phoneYtSearch(client, msg) {
    const rid = msg.rid;
    const q = String(msg.q || '').trim();
    const fail = (error) => client.ws.sendJson({ t: 'ytSearchResult', rid, ok: false, items: [], error });
    const ytdlp = ctx.ytdlp || {};
    if (!q) return fail('Type what to search.');
    if (!ytdlp.detect || !ytdlp.detect()) return fail('yt-dlp was not found on this computer.');
    if (!ytdlp.run) return fail('YouTube search is not available in this build.');
    const count = Math.max(1, Math.min(20, Number(msg.count) || 12));
    const target = /^https?:\/\//i.test(q) ? q : `ytsearch${count}:${q}`;
    const result = await ytdlp.run([
      '--ignore-config',
      '--no-warnings',
      '--flat-playlist',
      '--skip-download',
      '--socket-timeout',
      '20',
      '--dump-json',
      target,
    ]);
    if (!result || result.code !== 0) {
      return fail(ytdlp.error ? ytdlp.error(result && result.stderr) : 'Search failed.');
    }
    const items = [];
    for (const line of String(result.stdout || '').split(/\r?\n/)) {
      if (!line.startsWith('{')) continue;
      try {
        const entry = JSON.parse(line);
        const id = String(entry.id || '');
        if (!/^[A-Za-z0-9_-]{11}$/.test(id)) continue;
        items.push({
          id,
          title: String(entry.title || id),
          channel: String(entry.channel || entry.uploader || ''),
          duration: Number(entry.duration) || 0,
          thumbnail: `https://i.ytimg.com/vi/${id}/hq720.jpg`,
        });
      } catch {
        /* a non-JSON banner line */
      }
    }
    client.ws.sendJson({ t: 'ytSearchResult', rid, ok: true, items, error: items.length ? '' : 'No results.' });
  }

  /** Download a YouTube song requested by the phone into the PC library. */
  async function phoneYtAdd(client, msg) {
    const rid = msg.rid;
    const entry = {
      id: String(msg.id || ''),
      title: String(msg.title || ''),
      channel: String(msg.channel || ''),
      duration: Number(msg.duration) || 0,
    };
    const res = await ytAddEntry(entry);
    if (res.ok) {
      client.ws.sendJson({ t: 'ytAddResult', rid, ok: true, folder: res.folder || '', error: '' });
      send('player:library-changed', { folder: res.folder || '', songs: res.songs || [] });
      broadcast({ t: 'state', state: stateForPhones() });
    } else {
      client.ws.sendJson({ t: 'ytAddResult', rid, ok: false, error: res.error || 'Download failed.' });
    }
  }

  function handlePhoneMessage(client, text) {
    let msg;
    try {
      msg = JSON.parse(text);
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object') return;
    if (msg.t === 'pair') {
      const code = String(msg.code || '').trim().toUpperCase();
      if (code !== serverState.code) {
        client.ws.sendJson({ t: 'denied', reason: 'Wrong code. Check the code on the PC.' });
        return;
      }
      if (!client.paired) {
        client.paired = true;
        client.deviceId = cleanDeviceName(msg.deviceId || '');
        client.label = cleanDeviceName(msg.name || '') || client.deviceId || `PHONE ${++phoneSeq}`;
      }
      client.ws.sendJson({
        t: 'paired',
        client: { id: client.id, label: client.label, transport: client.transport },
        pc: { id: deviceId, name: deviceId },
      });
      client.ws.sendJson({ t: 'state', state: stateForPhones() });
      notifyPhones();
      broadcast({ t: 'phones', phones: phoneList() });
      return;
    }
    if (!client.paired) return;
    if (msg.t === 'cmd' && typeof msg.cmd === 'string') {
      if (msg.cmd === 'ytSearch') {
        void phoneYtSearch(client, msg);
        return;
      }
      if (msg.cmd === 'ytAdd') {
        void phoneYtAdd(client, msg);
        return;
      }
      send('player:cmd', { clientId: client.id, label: client.label, ...msg });
      return;
    }
    if (msg.t === 'mic') {
      client.micOn = msg.on !== false;
      client.micRate = Math.max(8000, Math.min(48000, Number(msg.rate) || 16000));
      send('player:mic-state', { clientId: client.id, label: client.label, on: client.micOn, rate: client.micRate });
      notifyPhones();
      broadcast({ t: 'phones', phones: phoneList() });
      return;
    }
    if (msg.t === 'unpair') {
      client.paired = false;
      client.micOn = false;
      client.ws.sendJson({ t: 'unpaired' });
      notifyPhones();
      broadcast({ t: 'phones', phones: phoneList() });
    }
  }

  /** Register one phone connection (WebSocket over Wi-Fi, or RFCOMM over Bluetooth). */
  function addClient(conn, transport) {
    const id = `c${++clientSeq}`;
    const client = {
      id,
      label: '',
      deviceId: '',
      paired: false,
      transport: transport === 'bluetooth' ? 'bluetooth' : 'wifi',
      ws: conn,
      micOn: false,
      micRate: 16000,
    };
    clients.set(id, client);
    conn.on('text', (text) => handlePhoneMessage(client, text));
    conn.on('binary', (payload) => {
      if (!client.paired || !client.micOn) return;
      if (payload.length > 32 * 1024) return;
      send('player:mic-audio', { clientId: client.id, rate: client.micRate || 16000, data: payload });
    });
    conn.on('close', () => {
      clients.delete(id);
      if (client.paired) {
        send('player:mic-state', { clientId: id, label: client.label, on: false });
        notifyPhones();
        broadcast({ t: 'phones', phones: phoneList() });
      }
    });
    conn.sendJson({ t: 'hello', pc: { id: deviceId, name: deviceId }, transport: client.transport });
    return client;
  }

  function onUpgrade(req, socket) {
    try {
      const key = req.headers['sec-websocket-key'];
      if (!key) {
        socket.destroy();
        return;
      }
      const accept = wsAccept(key);
      socket.write(
        'HTTP/1.1 101 Switching Protocols\r\n' +
          'Upgrade: websocket\r\n' +
          'Connection: Upgrade\r\n' +
          `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
      );
      addClient(new WsConn(socket), 'wifi');
    } catch {
      try {
        socket.destroy();
      } catch {
        /* ignore */
      }
    }
  }

  function onRequest(req, res) {
    try {
      const url = new URL(req.url, 'https://localhost');
      const pathname = decodeURIComponent(url.pathname);
      if (pathname === '/' || pathname === '/index.html') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(phoneHtml);
        return;
      }
      if (pathname === '/favicon.ico') {
        res.writeHead(204);
        res.end();
        return;
      }
      const cover = /^\/cover\/(.+)$/.exec(pathname);
      if (cover) {
        const song = folderOfSong(cover[1]);
        const file = song && song.files.coverart;
        if (!file) {
          res.writeHead(404);
          res.end('No cover');
          return;
        }
        const target = path.join(libraryRoot, song.folder, file);
        if (!isFile(target)) {
          res.writeHead(404);
          res.end('No cover');
          return;
        }
        const ext = extOf(file);
        const type = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : ext === '.gif' ? 'image/gif' : 'image/jpeg';
        res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' });
        fs.createReadStream(target).pipe(res);
        return;
      }
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not found');
    } catch {
      try {
        res.writeHead(500);
        res.end('Error');
      } catch {
        /* ignore */
      }
    }
  }

  /** Listen on the first free port of the list. */
  function listenOn(create, ports, label) {
    return new Promise((resolve) => {
      let attempt = 0;
      const tryPort = () => {
        if (attempt >= ports.length) {
          resolve({ server: null, port: 0, error: `${label}: no free port` });
          return;
        }
        const port = ports[attempt++];
        const server = create();
        server.once('error', (err) => {
          try {
            server.close();
          } catch {
            /* ignore */
          }
          if (err && err.code === 'EADDRINUSE') {
            tryPort();
            return;
          }
          resolve({ server: null, port: 0, error: String(err && err.message ? err.message : err) });
        });
        server.listen(port, '0.0.0.0', () => resolve({ server, port, error: '' }));
      };
      tryPort();
    });
  }

  /** UDP discovery: the phone app broadcasts "mk-discover" and gets this PC back. */
  function startDiscovery() {
    if (discoverySocket) return;
    try {
      const sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
      sock.on('error', () => {
        /* discovery is optional; the phone also accepts a typed address */
      });
      sock.on('message', (buf, rinfo) => {
        try {
          const msg = JSON.parse(buf.toString('utf8'));
          if (!msg || msg.t !== 'mk-discover') return;
          const reply = Buffer.from(
            JSON.stringify({
              t: 'mk-device',
              v: 1,
              app: 'MuKaraMake',
              deviceId,
              name: deviceId,
              port: serverState.port,
              wsPort: httpState.port,
              tls: true,
            }),
            'utf8',
          );
          sock.send(reply, rinfo.port, rinfo.address, () => {});
        } catch {
          /* ignore malformed packets */
        }
      });
      sock.bind(DISCOVERY_PORT, '0.0.0.0', () => {
        try {
          sock.setBroadcast(true);
        } catch {
          /* ignore */
        }
      });
      discoverySocket = sock;
    } catch {
      /* ignore */
    }
  }

  function startBtServer() {
    if (btServer || btStarting) return;
    btStarting = true;
    const dir = ctx.userData || (app && typeof app.getPath === 'function' ? app.getPath('userData') : '');
    btBridge
      .startBt({
        userData: dir,
        onClient: (conn) => addClient(conn, 'bluetooth'),
        onInfo: (info) => {
          btState.listening = true;
          btState.name = info.name || '';
          btState.channel = info.channel || 0;
          btState.error = '';
          send('player:server', serverInfo());
        },
        onError: (message) => {
          btState.listening = false;
          btState.error = message || 'Bluetooth is not available.';
          send('player:server', serverInfo());
        },
      })
      .then((server) => {
        btServer = server;
        btStarting = false;
        if (!server && !btState.error) btState.error = 'Bluetooth is not available.';
      });
  }

  function startServer() {
    if (serverReady) return serverReady;
    const tls = require('./player-tls.cjs');
    const upgrade = (req, socket) => {
      const url = String(req.url || '');
      if (!url.startsWith('/ws')) {
        socket.destroy();
        return;
      }
      onUpgrade(req, socket);
    };
    serverReady = (async () => {
      const httpsResult = await listenOn(
        () => {
          const server = https.createServer({ key: tls.key, cert: tls.cert }, onRequest);
          server.on('upgrade', upgrade);
          return server;
        },
        [8443, 8444, 8445, 8446, 8447, 8448],
        'HTTPS',
      );
      if (httpsResult.server) {
        httpsServer = httpsResult.server;
        serverState.port = httpsResult.port;
        serverState.addresses = lanAddresses();
        serverState.listening = true;
        serverState.error = '';
      } else {
        serverState.error = httpsResult.error;
      }
      // Plain HTTP + WebSocket for the MuKaraMake Remote phone app (no certificate warning).
      const httpResult = await listenOn(
        () => {
          const server = http.createServer(onRequest);
          server.on('upgrade', upgrade);
          return server;
        },
        [8080, 8081, 8082, 8083, 8084, 8085],
        'HTTP',
      );
      if (httpResult.server) {
        httpServer = httpResult.server;
        httpState.port = httpResult.port;
        httpState.listening = true;
      }
      startDiscovery();
      startBtServer();
      send('player:server', serverInfo());
      return !!httpsResult.server;
    })();
    return serverReady;
  }

  function serverInfo() {
    const urls = serverState.addresses.map((ip) => `https://${ip}:${serverState.port}`);
    const wsUrls = serverState.addresses.map((ip) => `ws://${ip}:${httpState.port}/ws`);
    return {
      running: serverState.listening,
      error: serverState.error,
      port: serverState.port,
      wsPort: httpState.port,
      urls,
      url: urls[0] || (serverState.listening ? `https://127.0.0.1:${serverState.port}` : ''),
      wsUrls,
      code: serverState.code,
      deviceId,
      deviceName: deviceId,
      phones: phoneList(),
      bt: { listening: btState.listening, name: btState.name, channel: btState.channel, error: btState.error },
      root: libraryRoot,
    };
  }

  function stopServer() {
    for (const c of [...clients.values()]) c.ws.close(1001);
    clients.clear();
    if (httpsServer) {
      try {
        httpsServer.close();
      } catch {
        /* ignore */
      }
      httpsServer = null;
    }
    if (httpServer) {
      try {
        httpServer.close();
      } catch {
        /* ignore */
      }
      httpServer = null;
    }
    if (discoverySocket) {
      try {
        discoverySocket.close();
      } catch {
        /* ignore */
      }
      discoverySocket = null;
    }
    if (btServer) {
      try {
        btServer.stop();
      } catch {
        /* ignore */
      }
      btServer = null;
    }
    serverState.listening = false;
    httpState.listening = false;
    httpState.port = 0;
    serverReady = null;
  }

  /* ---------------------------------------------------------------- IPC */

  ipcMain.handle('player:library', () => {
    let songs = [];
    try {
      songs = scanSongs();
    } catch (e) {
      return { ok: false, error: String(e && e.message ? e.message : e), root: libraryRoot, songs: [] };
    }
    return { ok: true, root: libraryRoot, songs };
  });

  ipcMain.handle('player:rescan', () => {
    try {
      return { ok: true, root: libraryRoot, songs: scanSongs() };
    } catch (e) {
      return { ok: false, error: String(e && e.message ? e.message : e), songs: [] };
    }
  });

  ipcMain.handle('player:add-folder', async (event) => {
    const win = ctx.window ? ctx.window() : null;
    const { canceled, filePaths } = await dialog.showOpenDialog(win, {
      title: 'Choose song folders to add',
      properties: ['openDirectory', 'multiSelections'],
    });
    if (canceled || !filePaths || !filePaths.length) return { ok: false, canceled: true };
    const added = [];
    const errors = [];
    for (const src of filePaths) {
      try {
        added.push(importFolder(src));
      } catch (e) {
        errors.push(`${path.basename(src)}: ${e.message}`);
      }
    }
    return { ok: true, added, errors, songs: scanSongs() };
  });

  ipcMain.handle('player:add-files', async (event) => {
    const win = ctx.window ? ctx.window() : null;
    const { canceled, filePaths } = await dialog.showOpenDialog(win, {
      title: 'Choose song files (audio, lyrics, cover)',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'Song files', extensions: ['mp3', 'wav', 'flac', 'm4a', 'ogg', 'opus', 'lrc', 'srt', 'krc', 'ttml', 'txt', 'mid', 'kar', 'png', 'jpg', 'jpeg', 'webp', 'mp4', 'webm', 'mkv'] },
        { name: 'All files', extensions: ['*'] },
      ],
    });
    if (canceled || !filePaths || !filePaths.length) return { ok: false, canceled: true };
    try {
      const folder = importFiles(filePaths);
      return { ok: true, added: [folder], errors: [], songs: scanSongs() };
    } catch (e) {
      return { ok: false, error: String(e && e.message ? e.message : e), songs: scanSongs() };
    }
  });

  ipcMain.handle('player:update-info', (_event, folder, patch) => {
    try {
      const song = folderOfSong(String(folder || ''));
      const ok = song ? updateInfo(song.folder, patch || {}) : false;
      return { ok, songs: scanSongs() };
    } catch (e) {
      return { ok: false, error: String(e && e.message ? e.message : e), songs: scanSongs() };
    }
  });

  ipcMain.handle('player:remove', async (_event, folder) => {
    try {
      const song = folderOfSong(String(folder || ''));
      if (!song) return { ok: false, error: 'Song not found.' };
      const dir = path.join(libraryRoot, song.folder);
      if (shell && typeof shell.trashItem === 'function') {
        await shell.trashItem(dir);
      } else {
        fs.rmSync(dir, { recursive: true, force: true });
      }
      const index = readIndex();
      delete index.folders[song.folder];
      writeIndex(index);
      return { ok: true, songs: scanSongs() };
    } catch (e) {
      return { ok: false, error: String(e && e.message ? e.message : e), songs: scanSongs() };
    }
  });

  ipcMain.handle('player:reveal', async (_event, folder) => {
    try {
      ensureRoot();
      if (folder) {
        const song = folderOfSong(String(folder));
        if (song) {
          shell.showItemInFolder(path.join(libraryRoot, song.folder, 'Infosong.txt'));
          return { ok: true };
        }
      }
      await shell.openPath(libraryRoot);
      return { ok: true };
    } catch (e) {
      return { ok: false, error: String(e && e.message ? e.message : e) };
    }
  });

  ipcMain.handle('player:read-lyrics', (_event, folder) => {
    try {
      const song = folderOfSong(String(folder || ''));
      if (!song || !song.files.lyrics) return { ok: false, error: 'No lyrics file.' };
      const text = fs.readFileSync(path.join(libraryRoot, song.folder, song.files.lyrics), 'utf8');
      return { ok: true, name: song.files.lyrics, text, format: extOf(song.files.lyrics).slice(1) };
    } catch (e) {
      return { ok: false, error: String(e && e.message ? e.message : e) };
    }
  });

  ipcMain.handle('player:save-lyrics', (_event, folder, text, format) => {
    try {
      const song = folderOfSong(String(folder || ''));
      if (!song) return { ok: false, error: 'Song not found.' };
      const ext = /^(lrc|srt|ttml|krc|txt)$/i.test(String(format || '')) ? String(format).toLowerCase() : 'lrc';
      const dir = path.join(libraryRoot, song.folder);
      const name = `Lyrics.${ext}`;
      fs.writeFileSync(path.join(dir, name), String(text || ''), 'utf8');
      const infoName = findFileCI(dir, 'Infosong.txt');
      const info = infoName ? parseInfoText(fs.readFileSync(path.join(dir, infoName), 'utf8')) : {};
      info.lyrics = name;
      info.idnum = Number(song.id) || 0;
      fs.writeFileSync(path.join(dir, 'Infosong.txt'), buildInfoText({ ...detectFields(dir), ...aliasInfo(info) }, info.idnum), 'utf8');
      return { ok: true, songs: scanSongs() };
    } catch (e) {
      return { ok: false, error: String(e && e.message ? e.message : e) };
    }
  });

  /** Download a YouTube video as a new library song (audio mp3 + cover). */
  async function ytAddEntry(entry) {
    try {
      const videoId = String(entry && entry.id ? entry.id : '');
      if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) return { ok: false, error: 'Bad video id.' };
      const ytdlp = ctx.ytdlp || {};
      const binary = ytdlp.detect ? ytdlp.detect() : null;
      if (!binary) return { ok: false, error: 'yt-dlp was not found on this computer.' };
      const ffmpeg = ytdlp.ffmpeg ? ytdlp.ffmpeg() : '';
      const index = readIndex();
      const num = allocateId(index);
      const folder = pad6(num);
      const dest = path.join(libraryRoot, folder);
      fs.mkdirSync(dest, { recursive: true });
      const args = [
        '--ignore-config',
        '--no-warnings',
        '--no-playlist',
        '--windows-filenames',
        '-f',
        'bestaudio/best',
        '-x',
        '--audio-format',
        'mp3',
        '--audio-quality',
        '0',
        '-o',
        path.join(dest, 'Audio.%(ext)s'),
      ];
      if (ffmpeg) args.push('--ffmpeg-location', ffmpeg);
      args.push(`https://www.youtube.com/watch?v=${videoId}`);
      let result;
      if (ytdlp.run) {
        result = await ytdlp.run(args);
      } else {
        result = { code: -1, stderr: 'yt-dlp runner is missing' };
      }
      const audioName = listFiles(dest).find((n) => AUDIO_EXT.has(extOf(n)));
      if (!audioName) {
        try {
          fs.rmSync(dest, { recursive: true, force: true });
        } catch {
          /* ignore */
        }
        const err = ytdlp.error ? ytdlp.error(result && result.stderr) : 'Download failed.';
        return { ok: false, error: err || 'Download failed.' };
      }
      // Cover from YouTube thumbnails (fallback through the usual sizes).
      let coverName = '';
      for (const size of ['hq720', 'maxresdefault', 'sddefault', 'hqdefault']) {
        try {
          const res = await fetch(`https://i.ytimg.com/vi/${videoId}/${size}.jpg`);
          if (!res.ok) continue;
          const buf = Buffer.from(await res.arrayBuffer());
          if (buf.length < 1000) continue;
          coverName = 'Cover.jpg';
          fs.writeFileSync(path.join(dest, coverName), buf);
          break;
        } catch {
          /* try the next size */
        }
      }
      const rawTitle = String(entry.title || videoId);
      const title = rawTitle
        .replace(/\s*[\(\[][^\)\]]*(official|lyrics?|audio|video|mv|visuali[sz]er|karaoke|hd|4k|1080p|720p)[^\)\]]*[\)\]]/gi, '')
        .replace(/\s{2,}/g, ' ')
        .trim() || rawTitle;
      const fields = {
        title,
        artist: String(entry.channel || ''),
        source: 'YouTube',
        audiofull: audioName,
        coverart: coverName,
        idnum: num,
      };
      // Keep the video link in Infosong.txt (Source line) for the editor.
      const text = buildInfoText(fields, num).replace(/^Source:.*$/m, `Source: https://www.youtube.com/watch?v=${videoId}`);
      fs.writeFileSync(path.join(dest, 'Infosong.txt'), text, 'utf8');
      index.folders[folder] = folder;
      writeIndex(index);
      return { ok: true, folder, songs: scanSongs() };
    } catch (e) {
      return { ok: false, error: String(e && e.message ? e.message : e) };
    }
  }

  ipcMain.handle('player:yt-add', (_event, entry) => ytAddEntry(entry));

  /** Save the chosen guide MIDI channel and lyric source for a song. */
  ipcMain.handle('player:set-midi', (_event, folder, settings) => {
    try {
      const song = folderOfSong(String(folder || ''));
      if (!song) return { ok: false, error: 'Song not found.', songs: scanSongs() };
      const patch = {};
      if (settings && settings.midiChannel != null) patch.midiChannel = Number(settings.midiChannel);
      if (settings && typeof settings.lyricsSource === 'string') patch.lyricsSource = settings.lyricsSource;
      const ok = updateInfo(song.folder, patch);
      return { ok, songs: scanSongs() };
    } catch (e) {
      return { ok: false, error: String(e && e.message ? e.message : e), songs: scanSongs() };
    }
  });

  /** Copy a user-picked .mid / .kar file into the song folder and use it. */
  ipcMain.handle('player:add-midi', async (_event, folder) => {
    try {
      const song = folderOfSong(String(folder || ''));
      if (!song) return { ok: false, error: 'Song not found.' };
      const win = ctx.window ? ctx.window() : null;
      const { canceled, filePaths } = await dialog.showOpenDialog(win, {
        title: 'Choose a MIDI file (.mid or .kar)',
        properties: ['openFile'],
        filters: [
          { name: 'MIDI', extensions: ['mid', 'midi', 'kar'] },
          { name: 'All files', extensions: ['*'] },
        ],
      });
      if (canceled || !filePaths || !filePaths[0]) return { ok: false, canceled: true };
      const src = filePaths[0];
      const base = path.basename(src).replace(/[\\/:*?"<>|]/g, '_') || 'Midi.mid';
      const dir = path.join(libraryRoot, song.folder);
      const name = MIDI_EXT.has(extOf(base)) ? base : `${base}.mid`;
      fs.copyFileSync(src, path.join(dir, name));
      updateInfo(song.folder, { midi: name, midiChannel: null, lyricsSource: '' });
      return { ok: true, midi: name, songs: scanSongs() };
    } catch (e) {
      return { ok: false, error: String(e && e.message ? e.message : e), songs: scanSongs() };
    }
  });

  /* ---------------------------------------------------- GAME / scoring */

  ipcMain.handle('player:game-models', () => {
    if (!ctx.game) return { ok: false, error: 'The GAME model runner is not available in this build.', models: [], active: '' };
    try {
      return { ok: true, ...ctx.game.listModels() };
    } catch (e) {
      return { ok: false, error: String(e && e.message ? e.message : e), models: [], active: '' };
    }
  });

  ipcMain.handle('player:game-install', async (_event, id) => {
    if (!ctx.game) return { ok: false, error: 'The GAME model runner is not available in this build.' };
    try {
      const state = await ctx.game.installModel(String(id || ''));
      return { ok: true, ...state };
    } catch (e) {
      let state = { models: [], active: '' };
      try {
        state = ctx.game.listModels();
      } catch {
        /* keep empty */
      }
      return { ok: false, error: String(e && e.message ? e.message : e), ...state };
    }
  });

  ipcMain.handle('player:game-remove', (_event, id) => {
    if (!ctx.game) return { ok: false, error: 'The GAME model runner is not available in this build.' };
    try {
      return { ok: true, ...ctx.game.removeModel(String(id || '')) };
    } catch (e) {
      return { ok: false, error: String(e && e.message ? e.message : e) };
    }
  });

  ipcMain.handle('player:game-use', (_event, id) => {
    if (!ctx.game) return { ok: false, error: 'The GAME model runner is not available in this build.' };
    try {
      return { ok: true, ...ctx.game.useModel(String(id || '')) };
    } catch (e) {
      return { ok: false, error: String(e && e.message ? e.message : e) };
    }
  });

  /** Turn the song's Vocals file into a MIDI guide (Midi.mid) with GAME. */
  ipcMain.handle('player:game-transcribe', async (_event, folder, opts) => {
    try {
      const song = folderOfSong(String(folder || ''));
      if (!song) return { ok: false, error: 'Song not found.', songs: scanSongs() };
      if (!ctx.game) return { ok: false, error: 'The GAME model runner is not available in this build.', songs: scanSongs() };
      const vocals = song.files.vocals;
      if (!vocals) {
        return {
          ok: false,
          error: 'This song has no Vocals file. Add the vocals track first (Infosong.txt: Vocals: …).',
          songs: scanSongs(),
        };
      }
      const dir = path.join(libraryRoot, song.folder);
      const outFile = path.join(dir, 'Midi.mid');
      const result = await ctx.game.transcribe({
        audioFile: path.join(dir, vocals),
        outFile,
        language: opts && opts.language ? String(opts.language) : '',
        label: song.id,
      });
      if (!result.ok) return { ok: false, error: result.error || 'Transcription failed.', songs: scanSongs() };
      updateInfo(song.folder, { midi: 'Midi.mid', midiChannel: null });
      return { ok: true, midi: 'Midi.mid', notes: result.notes || 0, songs: scanSongs() };
    } catch (e) {
      return { ok: false, error: String(e && e.message ? e.message : e), songs: scanSongs() };
    }
  });

  ipcMain.handle('player:server', async () => {
    await startServer();
    return serverInfo();
  });

  ipcMain.handle('player:new-code', () => {
    serverState.code = newCode();
    phoneSeq = 0;
    for (const c of [...clients.values()]) {
      c.paired = false;
      c.micOn = false;
      c.ws.sendJson({ t: 'unpaired' });
    }
    notifyPhones();
    broadcast({ t: 'phones', phones: phoneList() });
    return serverInfo();
  });

  ipcMain.on('player:set-state', (_event, state) => {
    lastState = state && typeof state === 'object' ? state : null;
    if (lastState) broadcast({ t: 'state', state: stateForPhones() });
  });

  // Start the phone server as soon as the app is ready; the renderer asks for
  // the address with player:server.
  const boot = () => {
    ensureRoot();
    try {
      scanSongs();
    } catch {
      /* ignore */
    }
    if (protocol && typeof protocol.handle === 'function') {
      try {
        protocol.handle(MEDIA_SCHEME, mediaHandler);
      } catch {
        /* already registered */
      }
    }
    void startServer();
  };
  if (app && typeof app.whenReady === 'function') {
    app.whenReady().then(boot);
  } else {
    boot();
  }

  return { stopServer, serverInfo, scanSongs, libraryRoot, _clients: clients };
}

module.exports = {
  MEDIA_SCHEME,
  registerPlayer,
  parseInfoText,
  buildInfoText,
};
