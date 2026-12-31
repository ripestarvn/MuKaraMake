// Bluetooth bridge for the phone remote (Windows only).
// The actual RFCOMM server is a small C# helper (player-bt-helper.cs) that is
// compiled once with the .NET Framework csc.exe into the app data folder.
// The helper talks to this module over stdin/stdout; this module turns each
// phone connection into an object with the same interface as WsConn
// (on 'text' / 'binary' / 'close', sendText, sendJson, close).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFile } = require('child_process');
const { EventEmitter } = require('events');

/** Must match the UUID in player-bt-helper.cs and MuKaraLocalPlugin.java. */
const RFCOMM_UUID = '8f2b6c1e-4a7d-4e9b-9c3a-5d6e7f8a9b0c';

/**
 * One phone connection over RFCOMM.
 * Frames: 1 byte type (0 = JSON text, 1 = microphone PCM) + 4 byte big-endian length + payload.
 */
class BtConn extends EventEmitter {
  constructor(sendLine, id) {
    super();
    this.sendLine = sendLine;
    this.id = id;
    this.buffer = Buffer.alloc(0);
    this.closed = false;
  }

  push(b64) {
    if (this.closed) return;
    let chunk;
    try {
      chunk = Buffer.from(String(b64 || ''), 'base64');
    } catch {
      return;
    }
    if (!chunk.length) return;
    this.buffer = this.buffer.length ? Buffer.concat([this.buffer, chunk]) : chunk;
    this.parse();
  }

  parse() {
    while (this.buffer.length >= 5) {
      const type = this.buffer[0];
      const len = this.buffer.readUInt32BE(1);
      if (len > 4 * 1024 * 1024) {
        this.finish();
        return;
      }
      if (this.buffer.length < 5 + len) return;
      const payload = this.buffer.subarray(5, 5 + len);
      this.buffer = this.buffer.subarray(5 + len);
      if (type === 0) this.emit('text', payload.toString('utf8'));
      else if (type === 1) this.emit('binary', payload);
    }
  }

  frame(type, payload) {
    const buf = Buffer.allocUnsafe(5 + payload.length);
    buf[0] = type;
    buf.writeUInt32BE(payload.length, 1);
    payload.copy(buf, 5);
    return buf;
  }

  sendFrame(type, payload) {
    if (this.closed) return;
    this.sendLine(`SEND ${this.id} ${this.frame(type, payload).toString('base64')}`);
  }

  sendText(text) {
    this.sendFrame(0, Buffer.from(String(text), 'utf8'));
  }

  sendJson(value) {
    this.sendText(JSON.stringify(value));
  }

  sendBinary(payload) {
    this.sendFrame(1, Buffer.from(payload));
  }

  close() {
    this.finish();
  }

  finish() {
    if (this.closed) return;
    this.closed = true;
    this.emit('close');
  }
}

function helperCompiler() {
  const windir = process.env.WINDIR || 'C:\\Windows';
  const candidates = [
    path.join(windir, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'),
    path.join(windir, 'Microsoft.NET', 'Framework', 'v4.0.30319', 'csc.exe'),
  ];
  return candidates.find((p) => fs.existsSync(p)) || '';
}

function ensureHelper(helperDir, exe, source) {
  return new Promise((resolve) => {
    try {
      if (fs.existsSync(exe) && fs.statSync(exe).mtimeMs >= fs.statSync(source).mtimeMs) {
        resolve('');
        return;
      }
    } catch {
      /* compile below */
    }
    const csc = helperCompiler();
    if (!csc) {
      resolve('csc.exe (.NET Framework) was not found.');
      return;
    }
    try {
      fs.mkdirSync(helperDir, { recursive: true });
    } catch (e) {
      resolve(String(e && e.message ? e.message : e));
      return;
    }
    execFile(csc, ['-nologo', '-target:exe', `-out:${exe}`, source], { windowsHide: true, timeout: 40000 }, (err) => {
      if (err || !fs.existsSync(exe)) resolve('Could not build the Bluetooth helper.');
      else resolve('');
    });
  });
}

/**
 * Start the RFCOMM server.
 * options: { userData, onClient(conn), onInfo({channel,name}), onError(message) }
 * Returns { stop() } or null when Bluetooth cannot run.
 */
async function startBt(options) {
  if (process.platform !== 'win32') {
    if (options.onError) options.onError('Bluetooth is available on the Windows PC only.');
    return null;
  }
  const userData = options.userData || path.join(os.tmpdir(), 'mukaramake');
  const helperDir = path.join(userData, 'bt-helper');
  const exe = path.join(helperDir, 'MuKaraBt.exe');
  const source = path.join(__dirname, 'player-bt-helper.cs');
  const compileError = await ensureHelper(helperDir, exe, source);
  if (compileError) {
    if (options.onError) options.onError(compileError);
    return null;
  }

  let proc;
  try {
    proc = spawn(exe, [], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  } catch (e) {
    if (options.onError) options.onError(String(e && e.message ? e.message : e));
    return null;
  }

  const conns = new Map();
  let stoppedByUs = false;
  let reported = false;
  let buffered = '';

  const sendLine = (line) => {
    if (stoppedByUs && line !== 'STOP') return;
    try {
      if (proc.stdin && proc.stdin.writable) proc.stdin.write(`${line}\n`);
    } catch {
      /* ignore */
    }
  };
  const reportError = (message) => {
    if (reported) return;
    reported = true;
    if (options.onError) options.onError(message);
  };

  proc.stdout.on('data', (chunk) => {
    buffered += chunk.toString('utf8');
    let idx;
    while ((idx = buffered.indexOf('\n')) >= 0) {
      const line = buffered.slice(0, idx).trim();
      buffered = buffered.slice(idx + 1);
      if (!line) continue;
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        continue;
      }
      if (msg.t === 'info') {
        if (options.onInfo) options.onInfo({ channel: Number(msg.channel) || 0, name: String(msg.name || '') });
      } else if (msg.t === 'connect') {
        const conn = new BtConn(sendLine, msg.id);
        conns.set(msg.id, conn);
        if (options.onClient) options.onClient(conn);
      } else if (msg.t === 'data') {
        const conn = conns.get(msg.id);
        if (conn) conn.push(msg.b64 || '');
      } else if (msg.t === 'close') {
        const conn = conns.get(msg.id);
        conns.delete(msg.id);
        if (conn) conn.finish();
      } else if (msg.t === 'error') {
        reportError(String(msg.message || 'Bluetooth error.'));
      }
    }
  });
  proc.stderr.on('data', () => {});
  proc.on('error', (err) => reportError(String(err && err.message ? err.message : err)));
  proc.on('exit', () => {
    for (const conn of conns.values()) conn.finish();
    conns.clear();
    if (!stoppedByUs) reportError('The Bluetooth helper stopped.');
  });

  return {
    stop() {
      stoppedByUs = true;
      sendLine('STOP');
      setTimeout(() => {
        try {
          proc.kill();
        } catch {
          /* ignore */
        }
      }, 400);
      for (const conn of conns.values()) conn.finish();
      conns.clear();
    },
  };
}

module.exports = { startBt, BtConn, RFCOMM_UUID };
