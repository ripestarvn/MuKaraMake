// Discord Rich Presence over the local Discord IPC socket.
// Nothing is sent over the internet: the app talks to the Discord client on this computer.
'use strict';

const net = require('net');
const os = require('os');
const path = require('path');
const { randomUUID } = require('crypto');

/** Application ID of MuKaraMake in the Discord Developer Portal. */
const CLIENT_ID = '1586338211242704908';

const OP_HANDSHAKE = 0;
const OP_FRAME = 1;
const OP_PING = 3;
const OP_PONG = 4;

/** Discord may start after the app; try again this often. */
const RETRY_MS = 15000;

/** Named pipes on Windows, unix sockets on Linux and macOS. */
function socketPaths() {
  const paths = [];
  if (process.platform === 'win32') {
    for (let i = 0; i < 10; i += 1) paths.push(`\\\\?\\pipe\\discord-ipc-${i}`);
    return paths;
  }
  const base = process.env.XDG_RUNTIME_DIR || process.env.TMPDIR || os.tmpdir();
  const dirs = [base, path.join(base, 'app', 'com.discordapp.Discord'), path.join(base, 'snap.discord')];
  for (const dir of dirs) {
    for (let i = 0; i < 10; i += 1) paths.push(path.join(dir, `discord-ipc-${i}`));
  }
  return paths;
}

function frame(op, payload) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  const head = Buffer.alloc(8);
  head.writeInt32LE(op, 0);
  head.writeInt32LE(body.length, 4);
  return Buffer.concat([head, body]);
}

function text(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

/** Keep only the fields Discord accepts, so one bad value cannot break the activity. */
function cleanActivity(input) {
  if (!input || typeof input !== 'object') return null;
  const activity = {};
  const details = text(input.details, 128);
  const state = text(input.state, 128);
  if (details.length >= 2) activity.details = details;
  if (state.length >= 2) activity.state = state;
  const start = Number(input.startTimestamp);
  const end = Number(input.endTimestamp);
  if (Number.isFinite(start) && start > 0) activity.startTimestamp = Math.round(start);
  if (Number.isFinite(end) && end > 0) activity.endTimestamp = Math.round(end);
  const largeKey = text(input.largeImageKey, 256);
  if (largeKey) activity.largeImageKey = largeKey;
  const largeText = text(input.largeImageText, 128);
  if (largeText) activity.largeImageText = largeText;
  if (Array.isArray(input.buttons)) {
    const buttons = input.buttons
      .filter((b) => b && typeof b.label === 'string' && typeof b.url === 'string' && /^https?:\/\//i.test(b.url))
      .slice(0, 2)
      .map((b) => ({ label: text(b.label, 32) || 'Link', url: b.url }));
    if (buttons.length) activity.buttons = buttons;
  }
  return Object.keys(activity).length ? activity : null;
}

function createDiscordPresence() {
  const paths = socketPaths();
  let socket = null;
  let ready = false;
  let stopped = false;
  let pending = null;
  let retry = null;
  let incoming = Buffer.alloc(0);

  function write(op, payload) {
    if (!socket) return;
    try {
      socket.write(frame(op, payload));
    } catch {
      /* socket closed between checks */
    }
  }

  function sendActivity(activity) {
    write(OP_FRAME, {
      cmd: 'SET_ACTIVITY',
      args: { pid: process.pid, activity },
      nonce: randomUUID(),
    });
  }

  function flush() {
    if (!ready || !pending) return;
    sendActivity(pending);
    pending = null;
  }

  function scheduleRetry() {
    if (stopped || retry) return;
    retry = setTimeout(() => {
      retry = null;
      connect(0);
    }, RETRY_MS);
    if (typeof retry.unref === 'function') retry.unref();
  }

  function connect(index) {
    if (stopped) return;
    if (index >= paths.length) {
      scheduleRetry();
      return;
    }
    const sock = net.connect(paths[index]);
    socket = sock;
    let opened = false;

    sock.on('connect', () => {
      opened = true;
      sock.write(frame(OP_HANDSHAKE, { v: 1, client_id: CLIENT_ID }));
    });

    sock.on('data', (chunk) => {
      incoming = Buffer.concat([incoming, chunk]);
      while (incoming.length >= 8) {
        const op = incoming.readInt32LE(0);
        const length = incoming.readInt32LE(4);
        if (incoming.length < 8 + length) break;
        const body = incoming.subarray(8, 8 + length).toString('utf8');
        incoming = incoming.subarray(8 + length);
        let message = null;
        try {
          message = JSON.parse(body);
        } catch {
          continue;
        }
        if (op === OP_PING) write(OP_PONG, message);
        else if (op === OP_FRAME && message && message.evt === 'READY') {
          ready = true;
          flush();
        }
      }
    });

    const failed = () => {
      if (socket !== sock) return;
      socket = null;
      ready = false;
      incoming = Buffer.alloc(0);
      if (opened) scheduleRetry();
      else connect(index + 1);
    };
    sock.on('error', failed);
    sock.on('close', failed);
    sock.on('end', failed);
  }

  /** Show `activity` on the Discord profile; call with null to hide it. */
  function set(activity) {
    if (stopped) return;
    const next = cleanActivity(activity);
    if (!next) {
      pending = null;
      if (ready) sendActivity(null);
      return;
    }
    pending = next;
    if (ready) flush();
    else if (!socket) {
      if (retry) {
        clearTimeout(retry);
        retry = null;
      }
      connect(0);
    }
  }

  /** Remove the activity and close the socket (app is quitting). */
  function clear() {
    pending = null;
    if (ready) sendActivity(null);
    ready = false;
    if (socket) {
      try {
        socket.end();
      } catch {
        /* already closed */
      }
      socket = null;
    }
  }

  function destroy() {
    stopped = true;
    if (retry) {
      clearTimeout(retry);
      retry = null;
    }
    if (socket) socket.destroy();
    socket = null;
    ready = false;
  }

  return { set, clear, destroy };
}

module.exports = { createDiscordPresence, CLIENT_ID };
