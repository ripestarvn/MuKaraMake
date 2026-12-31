import './style.css';
import { BtTransport, WifiTransport, type Msg, type Transport } from './transport';
import { Local, isNative, type BtDevice, type LocalDevice } from './native';
import { startMic } from './mic';

interface YtItem {
  id: string;
  title: string;
  channel: string;
  duration: number;
  thumbnail: string;
}

interface Song {
  id: string;
  folder?: string;
  title: string;
  artist?: string;
}

interface PcState {
  playing?: boolean;
  position?: number;
  duration?: number;
  volume?: number;
  current?: Song | null;
  queue?: Song[];
  library?: Song[];
}

interface PcInfo {
  id: string;
  name: string;
}

interface Selected {
  kind: 'wifi' | 'bluetooth';
  name: string;
  address: string;
  wsPort: number;
  btAddress: string;
}

type Screen = 'devices' | 'code' | 'home' | 'playlist' | 'mic';

interface Store {
  deviceId: string;
  screen: Screen;
  connTab: 'wifi' | 'bluetooth';
  wifiDevices: LocalDevice[];
  wifiScanning: boolean;
  wifiError: string;
  manualIp: string;
  btDevices: BtDevice[];
  btScanning: boolean;
  btError: string;
  selected: Selected | null;
  pc: PcInfo | null;
  connState: 'idle' | 'connecting' | 'connected' | 'paired' | 'closed';
  connError: string;
  notice: string;
  reconnectCode: string;
  pendingCode: string;
  code: string;
  codeError: string;
  tab: 'yt' | 'id';
  idInput: string;
  ytQuery: string;
  ytItems: YtItem[];
  ytBusy: boolean;
  ytError: string;
  busy: string;
  state: PcState | null;
  stateAt: number;
  basePos: number;
  micOn: boolean;
  micBusy: boolean;
  micError: string;
}

const DEVICE_KEY = 'mk.remote.deviceId';
const SESSION_KEY = 'mk.remote.session';
const DEVICE_CHARS = '0123456789ABCDEFGHJKLMNPQRSTUVWXYZ';

function loadDeviceId(): string {
  try {
    const saved = localStorage.getItem(DEVICE_KEY);
    if (saved && /^MOBILE-[A-Z0-9]{6}$/.test(saved)) return saved;
  } catch {
    /* ignore */
  }
  let out = '';
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  for (let i = 0; i < 6; i++) out += DEVICE_CHARS[bytes[i] % DEVICE_CHARS.length];
  const id = `MOBILE-${out}`;
  try {
    localStorage.setItem(DEVICE_KEY, id);
  } catch {
    /* ignore */
  }
  return id;
}

const S: Store = {
  deviceId: loadDeviceId(),
  screen: 'devices',
  connTab: 'wifi',
  wifiDevices: [],
  wifiScanning: false,
  wifiError: '',
  manualIp: '',
  btDevices: [],
  btScanning: false,
  btError: '',
  selected: null,
  pc: null,
  connState: 'idle',
  connError: '',
  notice: '',
  reconnectCode: '',
  pendingCode: '',
  code: '',
  codeError: '',
  tab: 'yt',
  idInput: '',
  ytQuery: '',
  ytItems: [],
  ytBusy: false,
  ytError: '',
  busy: '',
  state: null,
  stateAt: 0,
  basePos: 0,
  micOn: false,
  micBusy: false,
  micError: '',
};

/* ------------------------------------------------------------- helpers */

function esc(value: unknown): string {
  return String(value == null ? '' : value).replace(/[&<>"']/g, (c) => {
    switch (c) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });
}

function fmt(sec: unknown): string {
  const total = Math.max(0, Math.floor(Number(sec) || 0));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

let toastTimer = 0;
function toast(text: string): void {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = text;
  el.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    el.hidden = true;
  }, 2800);
}

/* ---------------------------------------------------------- session */

function saveSession(): void {
  if (!S.selected || !S.code) return;
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify({ selected: S.selected, code: S.code, pc: S.pc }));
  } catch {
    /* ignore */
  }
}

function clearSession(): void {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    /* ignore */
  }
}

function loadSession(): { selected: Selected; code: string; pc: PcInfo | null } | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || !data.selected || !/^\d{5}$/.test(String(data.code || ''))) return null;
    return { selected: data.selected as Selected, code: String(data.code), pc: (data.pc as PcInfo) || null };
  } catch {
    return null;
  }
}

/* -------------------------------------------------------- connection */

let transport: Transport | null = null;
let ridSeq = 0;
const ytWaiters = new Map<number, (msg: Msg) => void>();
let micStop: (() => void) | null = null;
let wifiTimer = 0;

function disconnectTransport(): void {
  stopMic(false);
  ytWaiters.clear();
  if (transport) {
    const t = transport;
    transport = null;
    t.close();
  }
}

function attachTransport(t: Transport): void {
  transport = t;
  t.onOpen(() => {
    if (transport !== t) return;
    S.connState = S.connState === 'paired' ? 'paired' : 'connected';
    if (S.screen === 'code') render();
  });
  t.onMessage((msg) => {
    if (transport === t) handleMessage(msg);
  });
  t.onClose((reason) => {
    if (transport !== t) return;
    transport = null;
    stopMic(false);
    S.connState = 'closed';
    S.connError = reason || 'Disconnected from the PC.';
    ytWaiters.clear();
    S.busy = '';
    if (S.reconnectCode) {
      S.reconnectCode = '';
      S.screen = 'devices';
      S.notice = `${S.connError} Pick the device again.`;
      S.pc = null;
      S.selected = null;
    } else if (S.screen === 'code') {
      S.codeError = S.connError;
    }
    render();
  });
}

function connectWifi(dev: { address: string; wsPort: number; deviceId?: string; name?: string }): void {
  disconnectTransport();
  S.selected = {
    kind: 'wifi',
    name: dev.deviceId || dev.name || dev.address,
    address: dev.address,
    wsPort: Number(dev.wsPort) || 8080,
    btAddress: '',
  };
  S.pc = dev.deviceId ? { id: dev.deviceId, name: dev.name || dev.deviceId } : null;
  S.connState = 'connecting';
  S.connError = '';
  S.code = '';
  S.codeError = '';
  S.reconnectCode = '';
  S.pendingCode = '';
  S.notice = '';
  S.screen = 'code';
  render();
  attachTransport(new WifiTransport(`ws://${S.selected.address}:${S.selected.wsPort}/ws`));
}

function connectBt(dev: BtDevice): void {
  disconnectTransport();
  S.selected = {
    kind: 'bluetooth',
    name: dev.name || dev.address,
    address: dev.address,
    wsPort: 0,
    btAddress: dev.address,
  };
  S.pc = null;
  S.connState = 'connecting';
  S.connError = '';
  S.code = '';
  S.codeError = '';
  S.reconnectCode = '';
  S.pendingCode = '';
  S.notice = '';
  S.screen = 'code';
  render();
  attachTransport(new BtTransport(dev.address));
}

function reconnect(): void {
  const sel = S.selected;
  if (!sel) {
    S.screen = 'devices';
    render();
    return;
  }
  S.connState = 'connecting';
  S.connError = '';
  render();
  if (sel.kind === 'wifi') attachTransport(new WifiTransport(`ws://${sel.address}:${sel.wsPort}/ws`));
  else attachTransport(new BtTransport(sel.btAddress));
}

function sendPair(code: string): void {
  if (!transport || !transport.ready) {
    S.pendingCode = code;
    S.codeError = 'Still connecting to the PC…';
    render();
    return;
  }
  S.codeError = '';
  S.pendingCode = '';
  transport.send({ t: 'pair', code, deviceId: S.deviceId, name: S.deviceId });
  render();
}

function submitCode(): void {
  if (S.code.length !== 5) {
    S.codeError = 'The code has 5 digits.';
    render();
    return;
  }
  sendPair(S.code);
}

function sendCmd(cmd: string, extra?: Record<string, unknown>): void {
  if (!transport || !transport.ready) {
    toast('Not connected to the PC.');
    return;
  }
  transport.send({ t: 'cmd', cmd, ...(extra || {}) });
}

function pcLabel(): string {
  if (S.pc) return S.pc.id;
  if (S.selected) return S.selected.name;
  return 'PC';
}

function transportLabel(): string {
  if (transport) return transport.label;
  if (S.selected) return S.selected.kind === 'bluetooth' ? 'Bluetooth' : 'Wi-Fi';
  return '';
}

/* ---------------------------------------------------------- messages */

function handleMessage(msg: Msg): void {
  if (msg.t === 'hello') {
    if (msg.pc && msg.pc.id) S.pc = { id: String(msg.pc.id), name: String(msg.pc.name || msg.pc.id) };
    if (S.connState !== 'paired') S.connState = 'connected';
    if (S.reconnectCode) {
      const code = S.reconnectCode;
      S.code = code;
      sendPair(code);
      return;
    }
    if (S.pendingCode) {
      const code = S.pendingCode;
      S.pendingCode = '';
      sendPair(code);
      return;
    }
    if (S.screen === 'code') render();
    return;
  }
  if (msg.t === 'paired') {
    if (msg.pc && msg.pc.id) S.pc = { id: String(msg.pc.id), name: String(msg.pc.name || msg.pc.id) };
    S.connState = 'paired';
    S.connError = '';
    S.codeError = '';
    S.reconnectCode = '';
    S.pendingCode = '';
    S.notice = '';
    S.screen = 'home';
    saveSession();
    render();
    toast(`Connected to ${pcLabel()}`);
    return;
  }
  if (msg.t === 'denied') {
    const reason = String(msg.reason || 'Wrong code.');
    S.reconnectCode = '';
    S.codeError = reason;
    if (S.screen !== 'code') {
      S.screen = 'code';
      S.code = '';
      S.codeError = reason;
      clearSession();
    }
    S.pendingCode = '';
    render();
    return;
  }
  if (msg.t === 'unpaired') {
    S.connState = 'connected';
    S.reconnectCode = '';
    S.codeError = 'The PC made a new code. Enter the new code.';
    S.code = '';
    S.pc = null;
    S.screen = 'code';
    clearSession();
    render();
    return;
  }
  if (msg.t === 'state' && msg.state) {
    S.state = msg.state as PcState;
    S.stateAt = Date.now();
    S.basePos = Number(S.state.position) || 0;
    if (S.screen === 'playlist') updatePlaylist();
    return;
  }
  if (msg.t === 'ytSearchResult' || msg.t === 'ytAddResult') {
    const waiter = ytWaiters.get(Number(msg.rid));
    if (waiter) {
      ytWaiters.delete(Number(msg.rid));
      waiter(msg);
    }
  }
}

/* -------------------------------------------------------------- Wi-Fi */

async function findWifi(): Promise<void> {
  if (S.wifiScanning) return;
  if (!isNative()) {
    S.wifiError = 'Wi-Fi discovery works in the Android app. Enter the PC address below.';
    fillDeviceList();
    return;
  }
  S.wifiScanning = true;
  fillDeviceList();
  try {
    const res = await Local.discover({ timeout: 1600 });
    S.wifiDevices = res.devices || [];
    S.wifiError = S.wifiDevices.length
      ? ''
      : 'No PC found on this Wi-Fi. Check that both devices use the same network and the PC app is running.';
  } catch {
    S.wifiError = 'Wi-Fi discovery failed.';
  }
  S.wifiScanning = false;
  fillDeviceList();
}

/* ---------------------------------------------------------- Bluetooth */

async function scanBt(): Promise<void> {
  if (S.btScanning) return;
  if (!isNative()) {
    S.btError = 'Bluetooth works in the Android app.';
    fillDeviceList();
    return;
  }
  S.btScanning = true;
  S.btError = '';
  fillDeviceList();
  try {
    // The plugin asks for the Nearby devices permission itself when needed.
    const res = await Local.btDevices({ timeout: 6000 });
    S.btDevices = res.devices || [];
    if (res.enabled === false) S.btError = 'Bluetooth is off. Turn on Bluetooth on this phone.';
    else if (!S.btDevices.length) S.btError = 'No Bluetooth device found. Turn on Bluetooth on the PC and allow discovery in Windows.';
  } catch (e) {
    S.btError = (e as { message?: string })?.message || 'Bluetooth scan failed.';
  }
  S.btScanning = false;
  fillDeviceList();
}

/* ---------------------------------------------------------------- mic */

function stopMic(sendOff: boolean): void {
  if (micStop) {
    try {
      micStop();
    } catch {
      /* ignore */
    }
    micStop = null;
  }
  if (S.micOn && sendOff && transport && transport.ready) transport.send({ t: 'mic', on: false });
  S.micOn = false;
  S.micBusy = false;
  const meter = document.getElementById('micMeter');
  if (meter) meter.style.width = '0%';
}

async function toggleMic(): Promise<void> {
  if (S.micOn) {
    stopMic(true);
    render();
    return;
  }
  if (!transport || !transport.ready) {
    toast('Not connected to the PC.');
    return;
  }
  S.micBusy = true;
  S.micError = '';
  render();
  if (isNative()) {
    try {
      await Local.requestPermissions({ permissions: ['mic'] });
    } catch {
      /* getUserMedia will show the error below */
    }
  }
  try {
    const handle = await startMic(
      (pcm) => {
        if (transport && transport.ready) transport.sendMic(pcm.buffer as ArrayBuffer);
      },
      (level) => {
        const meter = document.getElementById('micMeter');
        if (meter) meter.style.width = `${Math.round(level * 100)}%`;
      },
    );
    micStop = () => handle.stop();
    S.micOn = true;
    S.micBusy = false;
    if (transport && transport.ready) transport.send({ t: 'mic', on: true, rate: 16000 });
    render();
  } catch (e) {
    S.micBusy = false;
    S.micError = 'Microphone permission was refused or this phone has no microphone.';
    render();
  }
}

/* -------------------------------------------------------- song picker */

function submitSongId(): void {
  const id = S.idInput;
  if (id.length !== 6) {
    toast('Type 6 digits');
    return;
  }
  const lib = (S.state && S.state.library) || [];
  const song = lib.find((s) => String(s.id) === id);
  if (!song) {
    toast(`No song with ID ${id}`);
    return;
  }
  sendCmd('playSong', { id });
  S.idInput = '';
  render();
  toast(`Playing ${id}: ${song.title}`);
}

function ytSearch(): void {
  const q = S.ytQuery.trim();
  if (!q) return;
  if (!transport || !transport.ready) {
    toast('Not connected to the PC.');
    return;
  }
  S.ytBusy = true;
  S.ytError = '';
  S.ytItems = [];
  render();
  const rid = ++ridSeq;
  ytWaiters.set(rid, (msg) => {
    S.ytBusy = false;
    if (msg.ok) {
      S.ytItems = (msg.items || []) as YtItem[];
      S.ytError = String(msg.error || '');
    } else {
      S.ytItems = [];
      S.ytError = String(msg.error || 'Search failed.');
    }
    render();
  });
  transport.send({ t: 'cmd', cmd: 'ytSearch', rid, q, count: 12 });
  window.setTimeout(() => {
    if (ytWaiters.has(rid)) {
      ytWaiters.delete(rid);
      S.ytBusy = false;
      S.ytError = 'Search timed out.';
      render();
    }
  }, 30000);
}

function ytPick(index: number): void {
  const item = S.ytItems[index];
  if (!item) return;
  if (!transport || !transport.ready) {
    toast('Not connected to the PC.');
    return;
  }
  S.busy = `Downloading “${item.title}” on the PC…`;
  render();
  const rid = ++ridSeq;
  ytWaiters.set(rid, (msg) => {
    S.busy = '';
    if (msg.ok) toast('Added to the PC library. It plays now.');
    else toast(String(msg.error || 'Download failed.'));
    render();
  });
  transport.send({
    t: 'cmd',
    cmd: 'ytAdd',
    rid,
    id: item.id,
    title: item.title,
    channel: item.channel,
    duration: item.duration,
  });
  window.setTimeout(() => {
    if (ytWaiters.has(rid)) {
      ytWaiters.delete(rid);
      S.busy = '';
      toast('Download timed out.');
      render();
    }
  }, 180000);
}

/* -------------------------------------------------------------- render */

function keypadHtml(): string {
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
  const cell = (k: string) => `<button type="button" data-act="key" data-key="${k}">${k}</button>`;
  return `<div class="keys">
    ${cell(keys[0])}${cell(keys[1])}${cell(keys[2])}<button type="button" class="fn" data-act="backspace">backspace</button>
    ${cell(keys[3])}${cell(keys[4])}${cell(keys[5])}<button type="button" class="fn" data-act="enter">enter</button>
    ${cell(keys[6])}${cell(keys[7])}${cell(keys[8])}${cell(keys[9])}
  </div>`;
}

function navHtml(active: Screen): string {
  return `<nav class="bottomnav">
    <button type="button" class="${active === 'home' ? 'on' : ''}" data-act="nav-home">Songs</button>
    <button type="button" class="${active === 'playlist' ? 'on' : ''}" data-act="nav-playlist">Playlist</button>
    <button type="button" class="${active === 'mic' ? 'on' : ''}" data-act="nav-mic">Microphone</button>
  </nav>`;
}

function topbarHtml(): string {
  const connected = S.connState === 'paired';
  const sub = connected ? transportLabel() : S.connState === 'closed' ? 'disconnected' : `connecting via ${transportLabel()}`;
  const action =
    S.connState === 'closed'
      ? '<button type="button" class="ghost" data-act="reconnect">Reconnect</button>'
      : '<button type="button" class="ghost" data-act="leave">Leave</button>';
  return `<header class="topbar">
    <span class="dot ${connected ? '' : 'off'}"></span>
    <div class="who"><b>${esc(pcLabel())}</b><small>${esc(sub)}</small></div>
    ${action}
  </header>`;
}

function devicesHtml(): string {
  return `<section class="screen devices">
    <h1 class="big-title">Existing equipment</h1>
    <div class="seg">
      <button type="button" class="${S.connTab === 'wifi' ? 'on' : ''}" data-act="tab-wifi">Wi-Fi</button>
      <button type="button" class="${S.connTab === 'bluetooth' ? 'on' : ''}" data-act="tab-bt">Bluetooth</button>
    </div>
    ${S.notice ? `<div class="err">${esc(S.notice)}</div>` : ''}
    <div class="card">
      <div id="devList"></div>
      ${
        S.connTab === 'wifi'
          ? `<div class="manual">
              <input id="manualIp" inputmode="url" autocomplete="off" spellcheck="false" placeholder="PC address, e.g. 192.168.1.20" value="${esc(S.manualIp)}" />
              <button type="button" class="ghost" data-act="manual-wifi">Connect</button>
            </div>`
          : ''
      }
    </div>
    <div class="me">This phone: <b>${esc(S.deviceId)}</b></div>
  </section>`;
}

function fillDeviceList(): void {
  const box = document.getElementById('devList');
  if (!box || S.screen !== 'devices') return;
  if (S.connTab === 'wifi') {
    const items = S.wifiDevices
      .map(
        (d, i) =>
          `<button type="button" class="dev-btn" data-act="pick-wifi" data-idx="${i}">${esc(d.deviceId || d.name)}</button>`,
      )
      .join('');
    box.innerHTML = `
      ${items || `<div class="hint">${S.wifiScanning ? 'Looking for PCs on this Wi-Fi…' : 'No PC yet.'}</div>`}
      ${S.wifiError ? `<div class="err">${esc(S.wifiError)}</div>` : ''}
      <button type="button" class="link-btn" data-act="refresh-wifi" ${S.wifiScanning ? 'disabled' : ''}>${
        S.wifiScanning ? 'Searching…' : 'Find PCs on this Wi-Fi'
      }</button>
      <div class="hint">Both devices must be on the same Wi-Fi network. On the PC, allow the app in Windows Firewall (private network).</div>`;
  } else {
    const items = S.btDevices
      .map(
        (d) =>
          `<button type="button" class="dev-btn" data-act="pick-bt" data-addr="${esc(d.address)}">
            <b>${esc(d.name || d.address)}</b><small>${d.bonded ? 'paired · ' : ''}${esc(d.address)}</small>
          </button>`,
      )
      .join('');
    box.innerHTML = `
      ${items || `<div class="hint">${S.btScanning ? 'Looking for Bluetooth devices…' : 'No Bluetooth device yet.'}</div>`}
      ${S.btError ? `<div class="err">${esc(S.btError)}</div>` : ''}
      <button type="button" class="link-btn" data-act="scan-bt" ${S.btScanning ? 'disabled' : ''}>${
        S.btScanning ? 'Searching…' : 'Find Bluetooth devices'
      }</button>
      <div class="hint">Turn on Bluetooth on this phone and on the PC. In Windows, open Bluetooth settings and allow this PC to be found. The first connection asks to pair both devices.</div>`;
  }
}

function codeHtml(): string {
  const via = S.selected ? (S.selected.kind === 'bluetooth' ? 'Bluetooth' : 'Wi-Fi') : 'Wi-Fi';
  const badge = S.connState === 'connected' || S.connState === 'paired' ? `connected via ${via}` : `connecting via ${via}`;
  return `<section class="screen pair">
    <h1 class="big-title">Enter connection code</h1>
    <div class="card pair-card">
      <div class="pair-head">
        <b>${esc(pcLabel())}</b>
        <span class="badge ${S.connState === 'connected' || S.connState === 'paired' ? 'ok' : ''}">${badge}</span>
      </div>
      <div class="slots">${[0, 1, 2, 3, 4].map((i) => `<span class="${i < S.code.length ? 'fill' : ''}">${S.code[i] || ''}</span>`).join('')}</div>
      ${S.codeError ? `<div class="err">${esc(S.codeError)}</div>` : ''}
      ${keypadHtml()}
      <button type="button" class="link-btn" data-act="change-device">← choose another device</button>
    </div>
  </section>`;
}

function idPadHtml(): string {
  return `<div class="pad-wrap">
    <h2 class="pad-title">Enter song ID</h2>
    <div class="slots">${[0, 1, 2, 3, 4, 5].map((i) => `<span class="${i < S.idInput.length ? 'fill' : ''}">${S.idInput[i] || ''}</span>`).join('')}</div>
    ${keypadHtml()}
  </div>`;
}

function ytHtml(): string {
  const items = S.ytItems
    .map(
      (item, i) => `<button type="button" class="yt-item" data-act="yt-pick" data-idx="${i}">
        <span class="thumb"><img src="${esc(item.thumbnail)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'" /></span>
        <span class="yt-meta">
          <b>${esc(item.title)}</b>
          <small>${esc(item.channel || '')}${item.duration ? ` · ${fmt(item.duration)}` : ''}</small>
        </span>
        <span class="yt-add">Add</span>
      </button>`,
    )
    .join('');
  return `<form id="ytForm" class="yt-form" autocomplete="off">
      <input id="ytQuery" type="search" inputmode="search" placeholder="Search YouTube or paste a link" value="${esc(S.ytQuery)}" />
      <button type="submit" class="primary" ${S.ytBusy ? 'disabled' : ''}>${S.ytBusy ? '…' : 'Search'}</button>
    </form>
    ${S.ytError ? `<div class="err">${esc(S.ytError)}</div>` : ''}
    ${S.ytBusy ? '<div class="hint">Searching YouTube on the PC…</div>' : ''}
    <div class="yt-list">${items}</div>`;
}

function homeHtml(): string {
  return `<section class="screen home">
    ${topbarHtml()}
    <div class="tabs">
      <button type="button" class="tab ${S.tab === 'yt' ? 'on' : ''}" data-act="tab-yt">Search on YouTube${
        S.tab === 'yt' ? '<small>(currently selecting)</small>' : ''
      }</button>
      <button type="button" class="tab ${S.tab === 'id' ? 'on' : ''}" data-act="tab-id">device directory${
        S.tab === 'id' ? '<small>(currently selecting)</small>' : ''
      }</button>
    </div>
    ${S.tab === 'id' ? idPadHtml() : ytHtml()}
    ${S.busy ? `<div class="busy">${esc(S.busy)}</div>` : ''}
    ${navHtml('home')}
  </section>`;
}

function playlistHtml(): string {
  const vol = S.state && S.state.volume != null ? Number(S.state.volume) : 1;
  return `<section class="screen playlist">
    ${topbarHtml()}
    <h2 class="mid-title">Playlist</h2>
    <div id="plBody" class="pl-card">
      <div class="pl-label">--- Now Play ---</div>
      <div id="plNow"></div>
      <div class="pl-controls">
        <button type="button" data-act="restart" aria-label="Restart">⏮</button>
        <button type="button" id="plToggle" class="big" data-act="toggle" aria-label="Play or pause">▶</button>
        <button type="button" data-act="next" aria-label="Next">⏭</button>
      </div>
      <div class="pl-time" id="plTime">0:00 / 0:00</div>
      <div class="vol-row">
        <label for="vol">Volume</label>
        <input id="vol" type="range" min="0" max="1" step="0.01" value="${vol}" />
      </div>
      <div class="pl-label">--- Next ---</div>
      <div id="plNext"></div>
    </div>
    <button type="button" class="wide-btn" data-act="back-to-id">go back to enter the song code</button>
    ${navHtml('playlist')}
  </section>`;
}

function micHtml(): string {
  return `<section class="screen mic">
    ${topbarHtml()}
    <h2 class="mid-title">connect microphone</h2>
    <div class="mic-card">
      <button type="button" class="mic-orb ${S.micOn ? 'on' : ''}" data-act="mic-toggle" aria-label="Microphone">
        <img src="./mic.png" alt="" onerror="this.replaceWith(document.createTextNode('🎤'))" />
      </button>
      <div class="mic-status">${
        S.micOn ? 'Microphone is ON — your voice goes to the PC' : S.micBusy ? 'Starting microphone…' : 'Tap the microphone to sing'
      }</div>
      <div class="meter"><i id="micMeter" style="width:0%"></i></div>
      ${S.micError ? `<div class="err">${esc(S.micError)}</div>` : ''}
    </div>
    <button type="button" class="wide-btn" data-act="back-to-id">go back to enter the song code</button>
    <div class="mic-note">(The mic connection will continue)</div>
    ${navHtml('mic')}
  </section>`;
}

function render(): void {
  const app = document.getElementById('app');
  if (!app) return;
  if (S.screen === 'devices') app.innerHTML = devicesHtml();
  else if (S.screen === 'code') app.innerHTML = codeHtml();
  else if (S.screen === 'home') app.innerHTML = homeHtml();
  else if (S.screen === 'playlist') app.innerHTML = playlistHtml();
  else app.innerHTML = micHtml();
  if (S.screen === 'devices') fillDeviceList();
  if (S.screen === 'playlist') updatePlaylist();
}

function updatePlaylist(): void {
  const st = S.state;
  if (!st) return;
  const now = document.getElementById('plNow');
  const next = document.getElementById('plNext');
  const cur = st.current;
  if (now) {
    now.innerHTML = cur
      ? `<div class="pl-item now"><b>${esc(cur.id)}: ${esc(cur.title)}</b><span>${esc(cur.artist || '')}</span></div>`
      : '<div class="pl-empty">Nothing is playing</div>';
  }
  if (next) {
    const queue = Array.isArray(st.queue) ? st.queue : [];
    next.innerHTML = queue.length
      ? queue
          .map(
            (song) =>
              `<div class="pl-item"><b>${esc(song.id)}: ${esc(song.title)}</b><span>${esc(song.artist || '')}</span></div>`,
          )
          .join('')
      : '<div class="pl-empty">The queue is empty</div>';
  }
  const toggle = document.getElementById('plToggle');
  if (toggle) toggle.textContent = st.playing ? '❚❚' : '▶';
  const vol = document.getElementById('vol') as HTMLInputElement | null;
  if (vol && document.activeElement !== vol && st.volume != null) vol.value = String(st.volume);
  updateTime();
}

function updateTime(): void {
  const el = document.getElementById('plTime');
  const st = S.state;
  if (!el || !st) return;
  const dur = Number(st.duration) || 0;
  let pos = S.basePos;
  if (st.playing) pos = Math.min(dur || pos, S.basePos + (Date.now() - S.stateAt) / 1000);
  el.textContent = `${fmt(pos)} / ${fmt(dur)}`;
}

/* -------------------------------------------------------------- events */

function onKey(key: string): void {
  if (S.screen === 'code') {
    if (S.code.length < 5) S.code = S.code + key;
    S.codeError = '';
    render();
    return;
  }
  if (S.screen === 'home' && S.tab === 'id') {
    if (S.idInput.length < 6) S.idInput = S.idInput + key;
    render();
  }
}

function onBackspace(): void {
  if (S.screen === 'code') {
    S.code = S.code.slice(0, -1);
    S.codeError = '';
    render();
  } else if (S.screen === 'home' && S.tab === 'id') {
    S.idInput = S.idInput.slice(0, -1);
    render();
  }
}

function onEnter(): void {
  if (S.screen === 'code') submitCode();
  else if (S.screen === 'home' && S.tab === 'id') submitSongId();
}

function leave(): void {
  if (transport && transport.ready && S.connState === 'paired') transport.send({ t: 'unpair' });
  disconnectTransport();
  clearSession();
  S.connState = 'idle';
  S.pc = null;
  S.selected = null;
  S.code = '';
  S.state = null;
  S.screen = 'devices';
  S.connTab = 'wifi';
  render();
  void findWifi();
}

function handleClick(el: HTMLElement): void {
  const act = el.dataset.act || '';
  switch (act) {
    case 'tab-wifi':
      S.connTab = 'wifi';
      S.notice = '';
      render();
      void findWifi();
      break;
    case 'tab-bt':
      S.connTab = 'bluetooth';
      S.notice = '';
      render();
      if (!S.btDevices.length) void scanBt();
      break;
    case 'refresh-wifi':
      void findWifi();
      break;
    case 'scan-bt':
      void scanBt();
      break;
    case 'pick-wifi': {
      const dev = S.wifiDevices[Number(el.dataset.idx)];
      if (dev) connectWifi(dev);
      break;
    }
    case 'pick-bt': {
      const addr = el.dataset.addr || '';
      const dev = S.btDevices.find((d) => d.address === addr);
      if (dev) connectBt(dev);
      break;
    }
    case 'manual-wifi': {
      const raw = S.manualIp.trim();
      if (!raw) {
        toast('Type the PC address');
        break;
      }
      const match = /^([^:]+?)(?::(\d+))?$/.exec(raw);
      const host = match ? match[1] : raw;
      const port = match && match[2] ? Number(match[2]) : 8080;
      connectWifi({ address: host, wsPort: port });
      break;
    }
    case 'key':
      onKey(el.dataset.key || '');
      break;
    case 'backspace':
      onBackspace();
      break;
    case 'enter':
      onEnter();
      break;
    case 'change-device':
      disconnectTransport();
      clearSession();
      S.connState = 'idle';
      S.pc = null;
      S.selected = null;
      S.code = '';
      S.screen = 'devices';
      render();
      break;
    case 'tab-yt':
      S.tab = 'yt';
      render();
      break;
    case 'tab-id':
      S.tab = 'id';
      render();
      break;
    case 'nav-home':
      S.screen = 'home';
      render();
      break;
    case 'nav-playlist':
      S.screen = 'playlist';
      render();
      break;
    case 'nav-mic':
      S.screen = 'mic';
      render();
      updateMic();
      break;
    case 'back-to-id':
      S.screen = 'home';
      S.tab = 'id';
      render();
      break;
    case 'leave':
      leave();
      break;
    case 'reconnect':
      reconnect();
      break;
    case 'yt-pick':
      ytPick(Number(el.dataset.idx));
      break;
    case 'toggle':
      sendCmd('toggle');
      break;
    case 'next':
      sendCmd('next');
      break;
    case 'restart':
      sendCmd('seek', { position: 0 });
      break;
    case 'mic-toggle':
      void toggleMic();
      break;
    default:
      break;
  }
}

function updateMic(): void {
  const meter = document.getElementById('micMeter');
  if (meter && !S.micOn) meter.style.width = '0%';
}

/* ---------------------------------------------------------------- boot */

document.addEventListener('click', (event) => {
  const target = event.target as HTMLElement | null;
  const el = target ? target.closest<HTMLElement>('[data-act]') : null;
  if (el) handleClick(el);
});

document.addEventListener('submit', (event) => {
  const form = event.target as HTMLFormElement | null;
  if (form && form.id === 'ytForm') {
    event.preventDefault();
    ytSearch();
  }
});

document.addEventListener('input', (event) => {
  const el = event.target as HTMLInputElement | null;
  if (!el) return;
  if (el.id === 'ytQuery') S.ytQuery = el.value;
  else if (el.id === 'manualIp') S.manualIp = el.value;
  else if (el.id === 'vol') sendCmd('volume', { value: Number(el.value) });
});

window.addEventListener('beforeunload', () => {
  stopMic(true);
});

if (isNative()) {
  void Local.addListener('btDevices', (data: { devices?: BtDevice[] }) => {
    if (!data || !Array.isArray(data.devices)) return;
    S.btDevices = data.devices;
    if (S.screen === 'devices' && S.connTab === 'bluetooth') fillDeviceList();
  }).catch(() => undefined);
}

function boot(): void {
  const saved = loadSession();
  if (saved) {
    S.selected = saved.selected;
    S.pc = saved.pc;
    S.reconnectCode = saved.code;
    S.code = saved.code;
    S.connState = 'connecting';
    S.screen = 'home';
    render();
    reconnect();
  } else {
    render();
    void findWifi();
  }
  window.setInterval(() => {
    if (S.screen === 'playlist') updateTime();
  }, 300);
  wifiTimer = window.setInterval(() => {
    if (S.screen === 'devices' && S.connTab === 'wifi' && !S.wifiScanning) void findWifi();
  }, 5000);
  void wifiTimer;
}

boot();
