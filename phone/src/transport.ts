// Two ways to talk to the PC player:
// - Wi-Fi: a WebSocket to the PC's plain LAN server (ws://<ip>:<port>/ws).
// - Bluetooth: the MuKaraLocal Android plugin (RFCOMM to the PC helper).
// Both carry the same JSON messages and the same microphone PCM frames.
import { Local, isNative } from './native';

export type Msg = Record<string, any>;

export interface Transport {
  readonly kind: 'wifi' | 'bluetooth';
  readonly label: string;
  readonly ready: boolean;
  onOpen(cb: () => void): void;
  onMessage(cb: (msg: Msg) => void): void;
  onClose(cb: (reason?: string) => void): void;
  send(msg: Msg): void;
  sendMic(data: ArrayBuffer): void;
  close(): void;
}

function utf8Encode(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

function utf8Decode(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes);
}

function toB64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    out += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 0x8000)) as unknown as number[]);
  }
  return btoa(out);
}

function fromB64(b64: string): Uint8Array {
  const raw = atob(b64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/** Bluetooth frame: 1 byte type (0 = JSON text, 1 = microphone PCM) + 4 byte big-endian length + payload. */
function frame(type: number, payload: Uint8Array): Uint8Array {
  const out = new Uint8Array(5 + payload.length);
  out[0] = type;
  new DataView(out.buffer).setUint32(1, payload.length, false);
  out.set(payload, 5);
  return out;
}

export class WifiTransport implements Transport {
  readonly kind = 'wifi' as const;
  readonly label = 'Wi-Fi';
  private ws: WebSocket | null = null;
  private openCb: () => void = () => undefined;
  private msgCb: (msg: Msg) => void = () => undefined;
  private closeCb: (reason?: string) => void = () => undefined;
  private closed = false;
  private opened = false;

  constructor(url: string) {
    try {
      const ws = new WebSocket(url);
      this.ws = ws;
      ws.binaryType = 'arraybuffer';
      ws.onopen = () => {
        this.opened = true;
        this.openCb();
      };
      ws.onmessage = (ev) => {
        if (typeof ev.data !== 'string') return;
        try {
          const msg = JSON.parse(ev.data) as Msg;
          this.msgCb(msg);
        } catch {
          /* ignore bad JSON */
        }
      };
      ws.onclose = () => {
        if (this.closed) return;
        this.closed = true;
        this.closeCb(this.opened ? 'Connection closed.' : 'Cannot reach the PC on this Wi-Fi.');
      };
      ws.onerror = () => undefined;
    } catch {
      setTimeout(() => {
        if (!this.closed) {
          this.closed = true;
          this.closeCb('Bad address.');
        }
      }, 0);
    }
  }

  get ready(): boolean {
    return !!this.ws && this.ws.readyState === 1;
  }

  onOpen(cb: () => void): void {
    this.openCb = cb;
  }

  onMessage(cb: (msg: Msg) => void): void {
    this.msgCb = cb;
  }

  onClose(cb: (reason?: string) => void): void {
    this.closeCb = cb;
  }

  send(msg: Msg): void {
    if (this.ready && this.ws) this.ws.send(JSON.stringify(msg));
  }

  sendMic(data: ArrayBuffer): void {
    if (this.ready && this.ws) this.ws.send(data);
  }

  close(): void {
    this.closed = true;
    if (this.ws) {
      this.ws.onclose = null;
      try {
        this.ws.close();
      } catch {
        /* ignore */
      }
    }
    this.ws = null;
  }
}

export class BtTransport implements Transport {
  readonly kind = 'bluetooth' as const;
  readonly label = 'Bluetooth';
  private opened = false;
  private closed = false;
  private openCb: () => void = () => undefined;
  private msgCb: (msg: Msg) => void = () => undefined;
  private closeCb: (reason?: string) => void = () => undefined;
  private buffer = new Uint8Array(0);
  private listeners: Array<{ remove: () => Promise<void> }> = [];

  constructor(address: string) {
    if (!isNative()) {
      setTimeout(() => this.closeCb('Bluetooth works in the Android app.'), 0);
      return;
    }
    void this.setup(address);
  }

  private async setup(address: string): Promise<void> {
    try {
      this.listeners.push(
        await Local.addListener('btData', (d: { b64?: string }) => this.onData(d && d.b64 ? d.b64 : '')),
      );
      this.listeners.push(
        await Local.addListener('btClosed', (d: { reason?: string }) => {
          if (this.closed) return;
          this.closed = true;
          this.closeCb((d && d.reason) || 'Bluetooth connection closed.');
        }),
      );
      const res = await Local.btConnect({ address });
      if (this.closed) return;
      if (res && res.ok) {
        this.opened = true;
        this.openCb();
      }
    } catch (e) {
      if (this.closed) return;
      this.closed = true;
      await this.removeListeners();
      const message = (e as { message?: string })?.message || 'Bluetooth connection failed.';
      this.closeCb(message);
    }
  }

  private async removeListeners(): Promise<void> {
    const list = this.listeners;
    this.listeners = [];
    for (const l of list) {
      try {
        await l.remove();
      } catch {
        /* ignore */
      }
    }
  }

  get ready(): boolean {
    return this.opened && !this.closed;
  }

  onOpen(cb: () => void): void {
    this.openCb = cb;
  }

  onMessage(cb: (msg: Msg) => void): void {
    this.msgCb = cb;
  }

  onClose(cb: (reason?: string) => void): void {
    this.closeCb = cb;
  }

  private onData(b64: string): void {
    if (this.closed || !b64) return;
    let chunk: Uint8Array;
    try {
      chunk = fromB64(b64);
    } catch {
      return;
    }
    const next = new Uint8Array(this.buffer.length + chunk.length);
    next.set(this.buffer, 0);
    next.set(chunk, this.buffer.length);
    this.buffer = next;
    while (this.buffer.length >= 5) {
      const type = this.buffer[0];
      const len = new DataView(this.buffer.buffer, this.buffer.byteOffset, 5).getUint32(1, false);
      if (len > 4 * 1024 * 1024) {
        this.closed = true;
        this.closeCb('Bluetooth frame was too large.');
        return;
      }
      if (this.buffer.length < 5 + len) return;
      const payload = this.buffer.slice(5, 5 + len);
      this.buffer = this.buffer.slice(5 + len);
      if (type === 0) {
        try {
          const msg = JSON.parse(utf8Decode(payload)) as Msg;
          this.msgCb(msg);
        } catch {
          /* ignore bad JSON */
        }
      }
    }
  }

  send(msg: Msg): void {
    if (!this.ready || !isNative()) return;
    void Local.btSend({ b64: toB64(frame(0, utf8Encode(JSON.stringify(msg)))) }).catch(() => undefined);
  }

  sendMic(data: ArrayBuffer): void {
    if (!this.ready || !isNative()) return;
    void Local.btSend({ b64: toB64(frame(1, new Uint8Array(data))) }).catch(() => undefined);
  }

  close(): void {
    this.closed = true;
    if (isNative()) void Local.btClose().catch(() => undefined);
    void this.removeListeners();
  }
}
