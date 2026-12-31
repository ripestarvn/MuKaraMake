// GAME (openvpi/GAME) singing-voice to MIDI on this computer.
// - Model manager: download / remove / pick one of the GAME v1.0.3 ONNX models
// - Transcription: vocals audio -> MIDI guide notes with onnxruntime-node
// The models are not bundled: the user installs the size they want (small,
// medium or large) from the GitHub releases of openvpi/GAME.
'use strict';

const fs = require('fs');
const path = require('path');
const https = require('https');
const zlib = require('zlib');
const { spawn } = require('child_process');

const RELEASE = 'https://github.com/openvpi/GAME/releases/download/v1.0.3';
const MODELS = [
  {
    id: 'small',
    label: 'GAME Small',
    sizeMB: 46,
    file: 'GAME-1.0.3-small-onnx.zip',
    note: 'Fast. Good for quick tests and older PCs.',
  },
  {
    id: 'medium',
    label: 'GAME Medium',
    sizeMB: 180,
    file: 'GAME-1.0.3-medium-onnx.zip',
    note: 'Better pitch accuracy. Slower than Small.',
  },
  {
    id: 'large',
    label: 'GAME Large',
    sizeMB: 362,
    file: 'GAME-1.0.3-large-onnx.zip',
    note: 'Best accuracy. Slowest; needs a strong CPU.',
  },
];

const NEEDED = ['encoder.onnx', 'segmenter.onnx', 'estimator.onnx', 'config.json'];

function loadOrt() {
  const inAsar = path.join(__dirname, '..', 'node_modules', 'onnxruntime-node');
  const unpacked = inAsar.replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);
  if (unpacked !== inAsar && fs.existsSync(unpacked)) return require(unpacked);
  return require('onnxruntime-node');
}

/* ---------------------------------------------------------------- zip */

/** Read a file range from a zip archive. */
function readAt(fd, position, length) {
  const buf = Buffer.alloc(length);
  let done = 0;
  while (done < length) {
    const n = fs.readSync(fd, buf, done, length - done, position + done);
    if (n <= 0) break;
    done += n;
  }
  return done === length ? buf : buf.subarray(0, done);
}

/** Extract a .zip (stored or deflated entries) without extra dependencies. */
function unzipFile(zipFile, destDir) {
  const fd = fs.openSync(zipFile, 'r');
  try {
    const size = fs.fstatSync(fd).size;
    const tailLen = Math.min(size, 66 * 1024);
    const tail = readAt(fd, size - tailLen, tailLen);
    let eocd = -1;
    for (let i = tail.length - 22; i >= 0; i--) {
      if (tail.readUInt32LE(i) === 0x06054b50) {
        eocd = i;
        break;
      }
    }
    if (eocd < 0) throw new Error('The downloaded file is not a zip archive.');
    const count = tail.readUInt16LE(eocd + 10);
    const cdSize = tail.readUInt32LE(eocd + 12);
    const cdOffset = tail.readUInt32LE(eocd + 16);
    const cd = readAt(fd, cdOffset, cdSize);
    const root = path.resolve(destDir);
    fs.mkdirSync(root, { recursive: true });
    let at = 0;
    for (let n = 0; n < count; n++) {
      if (at + 46 > cd.length || cd.readUInt32LE(at) !== 0x02014b50) break;
      const method = cd.readUInt16LE(at + 10);
      const compSize = cd.readUInt32LE(at + 20);
      const nameLen = cd.readUInt16LE(at + 28);
      const extraLen = cd.readUInt16LE(at + 30);
      const commentLen = cd.readUInt16LE(at + 32);
      const localOffset = cd.readUInt32LE(at + 42);
      const name = cd.toString('utf8', at + 46, at + 46 + nameLen);
      at += 46 + nameLen + extraLen + commentLen;
      if (!name || name.endsWith('/') || name.startsWith('__MACOSX/')) continue;
      const parts = name.split(/[\\/]/);
      if (path.isAbsolute(name) || parts.includes('..')) continue;
      const outFile = path.join(root, ...parts);
      if (!outFile.startsWith(root + path.sep)) continue;
      const local = readAt(fd, localOffset, 30);
      if (local.length < 30 || local.readUInt32LE(0) !== 0x04034b50) continue;
      const localNameLen = local.readUInt16LE(26);
      const localExtraLen = local.readUInt16LE(28);
      const dataStart = localOffset + 30 + localNameLen + localExtraLen;
      const compressed = readAt(fd, dataStart, compSize);
      let data;
      if (method === 0) data = compressed;
      else if (method === 8) data = zlib.inflateRawSync(compressed);
      else throw new Error(`Unsupported zip compression (${method}).`);
      fs.mkdirSync(path.dirname(outFile), { recursive: true });
      fs.writeFileSync(outFile, data);
    }
  } finally {
    fs.closeSync(fd);
  }
}

/** Find the folder that holds config.json inside an extracted model. */
function findModelDir(dir, depth = 0) {
  if (!dir || !fs.existsSync(dir) || depth > 4) return '';
  const hasAll = () => NEEDED.every((name) => fs.existsSync(path.join(dir, name)));
  if (hasAll()) return dir;
  let entries = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return '';
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const found = findModelDir(path.join(dir, entry.name), depth + 1);
    if (found) return found;
  }
  return '';
}

/* ------------------------------------------------------------ download */

function download(url, dest, onProgress, redirects = 5) {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      { headers: { 'User-Agent': 'MuKaraMake', Accept: 'application/octet-stream' } },
      (res) => {
        const status = res.statusCode || 0;
        const location = res.headers.location;
        if (status >= 300 && status < 400 && location && redirects > 0) {
          res.resume();
          resolve(download(new URL(location, url).toString(), dest, onProgress, redirects - 1));
          return;
        }
        if (status !== 200) {
          res.resume();
          reject(new Error(`Download failed (HTTP ${status}).`));
          return;
        }
        const total = Number(res.headers['content-length']) || 0;
        let got = 0;
        let lastTick = 0;
        const out = fs.createWriteStream(dest);
        res.on('data', (chunk) => {
          got += chunk.length;
          const now = Date.now();
          if (now - lastTick > 150 || got >= total) {
            lastTick = now;
            if (onProgress) onProgress(total ? Math.min(1, got / total) : -1, got, total);
          }
        });
        res.on('error', (err) => {
          out.destroy();
          reject(err);
        });
        out.on('error', reject);
        out.on('finish', () => out.close(() => resolve(dest)));
        res.pipe(out);
      },
    );
    req.setTimeout(30000, () => {
      req.destroy(new Error('The model download timed out.'));
    });
    req.on('error', reject);
  });
}

/* ------------------------------------------------------------ audio */

/** Decode any audio file to mono 44.1 kHz float samples with ffmpeg. */
function decodeMono(ffmpeg, file) {
  return new Promise((resolve, reject) => {
    if (!ffmpeg) {
      reject(new Error('ffmpeg is not available in this build.'));
      return;
    }
    const proc = spawn(
      ffmpeg,
      ['-v', 'error', '-i', file, '-f', 'f32le', '-ac', '1', '-ar', '44100', 'pipe:1'],
      { windowsHide: true },
    );
    const chunks = [];
    let stderr = '';
    proc.stdout.on('data', (chunk) => chunks.push(chunk));
    proc.stderr.on('data', (chunk) => {
      stderr = (stderr + chunk.toString()).slice(-4000);
    });
    proc.on('error', (err) => reject(new Error(err.message)));
    proc.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(stderr.trim() || `ffmpeg exited with code ${code}.`));
        return;
      }
      const raw = Buffer.concat(chunks);
      resolve(new Float32Array(raw.buffer, raw.byteOffset, Math.floor(raw.length / 4)));
    });
  });
}

/**
 * Split a long vocal track into parts of about 30 seconds. Cuts are placed on
 * the quietest 20 ms frame found between 30 and 35 seconds, so notes rarely
 * cross a cut. Short files stay in one part.
 */
function planChunks(waveform, sampleRate = 44100) {
  const hopMs = 20;
  const cutMs = 30000;
  const scanMs = 5000;
  const hop = Math.round((sampleRate * hopMs) / 1000);
  const totalFrames = Math.floor(waveform.length / hop);
  const chunks = [];
  let startFrame = 0;
  while ((totalFrames - startFrame) * hopMs > cutMs + scanMs + 1000) {
    const from = startFrame + Math.round(cutMs / hopMs);
    const to = Math.min(totalFrames, from + Math.round(scanMs / hopMs));
    let bestFrame = from;
    let bestRms = Infinity;
    for (let f = from; f < to; f++) {
      const at = f * hop;
      let sum = 0;
      for (let i = at; i < at + hop; i++) {
        const v = waveform[i];
        sum += v * v;
      }
      const rms = Math.sqrt(sum / hop);
      if (rms < bestRms) {
        bestRms = rms;
        bestFrame = f;
      }
    }
    chunks.push({ start: startFrame * hop, end: bestFrame * hop });
    startFrame = bestFrame;
  }
  if (startFrame < totalFrames) chunks.push({ start: startFrame * hop, end: waveform.length });
  return chunks.filter((c) => c.end - c.start > 0);
}

/* ------------------------------------------------------------ GAME run */

/**
 * Run the GAME ONNX model on a mono 44.1 kHz waveform and return MIDI notes.
 * Mirrors openvpi/GAME inference: encoder -> 8 step D3PM segmenter ->
 * estimator, boundary threshold 0.2, radius 2 frames, presence threshold 0.2.
 */
async function transcribeWaveform(waveform, modelDir, options = {}) {
  const ort = loadOrt();
  const onProgress = options.onProgress || (() => undefined);
  const config = JSON.parse(fs.readFileSync(path.join(modelDir, 'config.json'), 'utf8'));
  const sampleRate = Number(config.samplerate) || 44100;
  const timestep = Number(config.timestep) || 0.01;
  const steps = Math.max(1, Math.min(64, Number(options.steps) || 8));
  const langCode = String(options.language || '').toLowerCase();
  const languageId = langCode && config.languages && config.languages[langCode] ? Number(config.languages[langCode]) : 0;
  const boundaryThreshold = 0.2;
  const boundaryRadius = 2;
  const presenceThreshold = 0.2;

  const sessions = {};
  for (const name of ['encoder', 'segmenter', 'estimator']) {
    sessions[name] = await ort.InferenceSession.create(path.join(modelDir, `${name}.onnx`));
  }

  const chunks = planChunks(waveform, sampleRate);
  const notes = [];
  const duration = waveform.length / sampleRate;

  for (let ci = 0; ci < chunks.length; ci++) {
    const chunk = chunks[ci];
    const base = 0.1 + (ci / chunks.length) * 0.82;
    const span = 0.82 / chunks.length;
    const offset = chunk.start / sampleRate;
    onProgress({ percent: Math.round(base * 100), stage: `Analysing part ${ci + 1} of ${chunks.length}…` });

    let wav = waveform.subarray(chunk.start, chunk.end);
    if (chunk.end - chunk.start < 1600) continue;
    const chunkDuration = wav.length / sampleRate;
    const encOut = await sessions.encoder.run({
      waveform: new ort.Tensor('float32', wav, [1, wav.length]),
      duration: new ort.Tensor('float32', Float32Array.from([chunkDuration]), [1]),
    });
    const xSeg = encOut.x_seg;
    const xEst = encOut.x_est;
    const maskT = encOut.maskT;
    const T = xSeg.dims[1];
    onProgress({ percent: Math.round((base + span * 0.2) * 100), stage: 'Finding notes…' });

    const known = new ort.Tensor('bool', new Uint8Array(T), [1, T]);
    let prev = known;
    let boundaries = known;
    for (let si = 0; si < steps; si++) {
      const t = si * (1 / steps);
      const out = await sessions.segmenter.run({
        x_seg: xSeg,
        language: new ort.Tensor('int64', BigInt64Array.from([BigInt(languageId)]), [1]),
        known_boundaries: known,
        prev_boundaries: prev,
        t: new ort.Tensor('float32', Float32Array.from([t]), [1]),
        maskT,
        threshold: new ort.Tensor('float32', Float32Array.from([boundaryThreshold]), []),
        radius: new ort.Tensor('int64', BigInt64Array.from([BigInt(boundaryRadius)]), []),
      });
      boundaries = out.boundaries;
      prev = boundaries;
      onProgress({
        percent: Math.round((base + span * (0.2 + 0.5 * ((si + 1) / steps))) * 100),
        stage: 'Finding note boundaries…',
      });
    }

    const bd = boundaries.data;
    const regions = new Int32Array(T);
    let count = 0;
    for (let i = 0; i < T; i++) {
      if (bd[i]) count++;
      regions[i] = count + 1;
    }
    const N = count + 1;
    const est = await sessions.estimator.run({
      x_est: xEst,
      boundaries,
      maskT,
      maskN: new ort.Tensor('bool', new Uint8Array(N).fill(1), [1, N]),
      threshold: new ort.Tensor('float32', Float32Array.from([presenceThreshold]), []),
    });
    onProgress({ percent: Math.round((base + span * 0.95) * 100), stage: 'Reading pitches…' });

    const durations = new Float32Array(N);
    for (let i = 0; i < T; i++) durations[regions[i] - 1] += timestep;
    let onset = offset;
    for (let i = 0; i < N; i++) {
      const present = !!est.presence.data[i];
      const score = Number(est.scores.data[i]);
      const end = onset + durations[i];
      if (present && Number.isFinite(score) && end - onset > 0.02) {
        notes.push({ start: onset, end, pitch: Math.max(21, Math.min(108, score)) });
      }
      onset = end;
    }
    wav = null;
  }

  // Notes stay in order and never overlap (same rule as GAME's own MIDI export).
  notes.sort((a, b) => a.start - b.start || a.end - b.end || a.pitch - b.pitch);
  const cleaned = [];
  let lastTime = 0;
  for (const note of notes) {
    const start = Math.max(note.start, lastTime);
    const end = Math.max(note.end, start);
    if (end - start <= 0.001) continue;
    cleaned.push({ start, end, pitch: note.pitch });
    lastTime = end;
  }
  // Join same-pitch notes split by a chunk cut.
  const merged = [];
  for (const note of cleaned) {
    const prevNote = merged[merged.length - 1];
    if (
      prevNote &&
      Math.round(prevNote.pitch) === Math.round(note.pitch) &&
      note.start - prevNote.end < 0.03
    ) {
      prevNote.end = Math.max(prevNote.end, note.end);
    } else {
      merged.push({ ...note });
    }
  }
  onProgress({ percent: 96, stage: 'Writing MIDI…' });
  return { notes: merged, duration, sampleRate };
}

/* ------------------------------------------------------------ MIDI file */

function vlq(value) {
  let v = Math.max(0, Math.round(value));
  const bytes = [v & 0x7f];
  v >>= 7;
  while (v > 0) {
    bytes.unshift((v & 0x7f) | 0x80);
    v >>= 7;
  }
  return bytes;
}

/** Write one-channel guide notes as a type 0 Standard MIDI File (120 BPM). */
function writeMidi(file, notes, channel = 0) {
  const ticksPerSecond = 960; // 480 ticks per quarter note at 120 BPM
  const events = [];
  events.push({ tick: 0, order: 0, data: [0xff, 0x51, 0x03, 0x07, 0xa1, 0x20] }); // 500000 us/qn
  const name = Buffer.from('Melody', 'utf8');
  events.push({ tick: 0, order: 0, data: [0xff, 0x03, name.length, ...name] });
  const ch = Math.max(0, Math.min(15, Number(channel) || 0));
  events.push({ tick: 0, order: 1, data: [0xc0 | ch, 0x00] });
  for (const note of notes) {
    const pitch = Math.max(0, Math.min(127, Math.round(note.pitch)));
    const on = Math.max(0, Math.round(note.start * ticksPerSecond));
    const off = Math.max(on + 1, Math.round(note.end * ticksPerSecond));
    events.push({ tick: off, order: 2, data: [0x80 | ch, pitch, 0] });
    events.push({ tick: on, order: 3, data: [0x90 | ch, pitch, 100] });
  }
  events.sort((a, b) => a.tick - b.tick || a.order - b.order);
  const track = [];
  let last = 0;
  for (const ev of events) {
    for (const b of vlq(ev.tick - last)) track.push(b);
    for (const b of ev.data) track.push(b);
    last = ev.tick;
  }
  for (const b of [0x00, 0xff, 0x2f, 0x00]) track.push(b);
  const header = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0x01, 0xe0];
  const len = track.length;
  const trackHead = [0x4d, 0x54, 0x72, 0x6b, (len >>> 24) & 0xff, (len >>> 16) & 0xff, (len >>> 8) & 0xff, len & 0xff];
  fs.writeFileSync(file, Buffer.from([...header, ...trackHead, ...track]));
}

/* ------------------------------------------------------------ register */

function registerGame(ctx) {
  const root = path.join((ctx && ctx.userData) || '', 'game-models');
  const settingsFile = path.join((ctx && ctx.userData) || '', 'game.json');
  let busy = false;

  const send = (payload) => {
    if (ctx && typeof ctx.sendToRenderer === 'function') ctx.sendToRenderer('game:progress', payload);
  };

  function readSettings() {
    try {
      return JSON.parse(fs.readFileSync(settingsFile, 'utf8')) || {};
    } catch {
      return {};
    }
  }

  function writeSettings(patch) {
    try {
      fs.mkdirSync(path.dirname(settingsFile), { recursive: true });
      fs.writeFileSync(settingsFile, JSON.stringify({ ...readSettings(), ...patch }, null, 2), 'utf8');
    } catch {
      /* the choice can be made again */
    }
  }

  function modelDir(id) {
    return findModelDir(path.join(root, String(id || '')));
  }

  function listModels() {
    const settings = readSettings();
    const installed = MODELS.filter((m) => !!modelDir(m.id)).map((m) => m.id);
    let active = installed.includes(settings.model) ? settings.model : installed[0] || '';
    const models = MODELS.map((m) => {
      const dir = modelDir(m.id);
      let languages = {};
      let ok = false;
      if (dir) {
        try {
          const cfg = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'));
          languages = cfg.languages || {};
          ok = true;
        } catch {
          ok = false;
        }
      }
      return {
        id: m.id,
        label: m.label,
        sizeMB: m.sizeMB,
        note: m.note,
        url: `${RELEASE}/${m.file}`,
        installed: ok,
        active: ok && active === m.id,
        languages,
      };
    });
    return { models, active, root };
  }

  async function installModel(id) {
    const model = MODELS.find((m) => m.id === String(id || ''));
    if (!model) throw new Error('Unknown model.');
    if (busy) throw new Error('Another model job is running.');
    busy = true;
    const part = path.join(root, `${model.id}.zip.part`);
    const destDir = path.join(root, model.id);
    try {
      fs.mkdirSync(root, { recursive: true });
      send({ kind: 'install', id: model.id, percent: 0, stage: `Downloading ${model.label} (${model.sizeMB} MB)…` });
      await download(`${RELEASE}/${model.file}`, part, (ratio, got, total) => {
        const mb = (got / (1024 * 1024)).toFixed(1);
        send({
          kind: 'install',
          id: model.id,
          percent: ratio >= 0 ? Math.round(ratio * 78) : -1,
          stage: `Downloading ${model.label}… ${mb} MB${total ? ` / ${(total / (1024 * 1024)).toFixed(0)} MB` : ''}`,
        });
      });
      send({ kind: 'install', id: model.id, percent: 80, stage: `Unpacking ${model.label}…` });
      try {
        fs.rmSync(destDir, { recursive: true, force: true });
      } catch {
        /* no old copy */
      }
      await new Promise((resolve) => setImmediate(resolve));
      unzipFile(part, destDir);
      try {
        fs.rmSync(part, { force: true });
      } catch {
        /* ignore */
      }
      const dir = modelDir(model.id);
      if (!dir) throw new Error('The downloaded model is incomplete.');
      // Keep only the folder that has the model files.
      if (path.resolve(dir) !== path.resolve(destDir)) {
        const temp = path.join(root, `.${model.id}-flat`);
        fs.rmSync(temp, { recursive: true, force: true });
        fs.mkdirSync(temp, { recursive: true });
        for (const name of fs.readdirSync(dir)) {
          fs.renameSync(path.join(dir, name), path.join(temp, name));
        }
        fs.rmSync(destDir, { recursive: true, force: true });
        fs.renameSync(temp, destDir);
      }
      writeSettings({ model: model.id });
      send({ kind: 'install', id: model.id, percent: 100, stage: `${model.label} is ready.` });
      return listModels();
    } catch (e) {
      try {
        fs.rmSync(part, { force: true });
      } catch {
        /* ignore */
      }
      throw e;
    } finally {
      busy = false;
    }
  }

  function removeModel(id) {
    const model = MODELS.find((m) => m.id === String(id || ''));
    if (!model) throw new Error('Unknown model.');
    fs.rmSync(path.join(root, model.id), { recursive: true, force: true });
    const settings = readSettings();
    if (settings.model === model.id) writeSettings({ model: '' });
    return listModels();
  }

  function useModel(id) {
    const model = MODELS.find((m) => m.id === String(id || ''));
    if (!model) throw new Error('Unknown model.');
    if (!modelDir(model.id)) throw new Error('Install that model first.');
    writeSettings({ model: model.id });
    return listModels();
  }

  async function transcribe({ audioFile, outFile, language, label }) {
    if (busy) return { ok: false, error: 'Another model job is running. Wait for it to finish.' };
    const state = listModels();
    if (!state.active) {
      return { ok: false, error: 'No GAME model is installed yet. Open Score & MIDI and install one.' };
    }
    const dir = modelDir(state.active);
    busy = true;
    try {
      send({ kind: 'transcribe', percent: 2, stage: 'Reading the vocal track…', label: label || '' });
      const ffmpeg = ctx && typeof ctx.ffmpegPath === 'function' ? ctx.ffmpegPath() : '';
      const waveform = await decodeMono(ffmpeg, audioFile);
      if (!waveform.length) throw new Error('The vocal file is empty.');
      if (waveform.length < 8000) throw new Error('The vocal file is too short.');
      const result = await transcribeWaveform(waveform, dir, {
        language: language || '',
        onProgress: (p) => send({ kind: 'transcribe', percent: p.percent, stage: p.stage, label: label || '' }),
      });
      if (!result.notes.length) throw new Error('No singing voice was found in that file.');
      writeMidi(outFile, result.notes);
      send({ kind: 'transcribe', percent: 100, stage: 'MIDI ready.', label: label || '' });
      return { ok: true, file: outFile, notes: result.notes.length, duration: result.duration };
    } catch (e) {
      return { ok: false, error: String(e && e.message ? e.message : e) };
    } finally {
      busy = false;
    }
  }

  return {
    root,
    listModels,
    installModel,
    removeModel,
    useModel,
    transcribe,
    modelDir,
    isBusy: () => busy,
  };
}

module.exports = {
  MODELS,
  registerGame,
  transcribeWaveform,
  writeMidi,
  planChunks,
  unzipFile,
  findModelDir,
};
