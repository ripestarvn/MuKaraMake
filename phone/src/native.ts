// Bridge to the small Android plugin MuKaraLocalPlugin.java:
// LAN discovery (UDP broadcast) and Bluetooth RFCOMM (classic Bluetooth).
import { Capacitor, registerPlugin } from '@capacitor/core';

export interface LocalDevice {
  t?: string;
  deviceId: string;
  name: string;
  address: string;
  port: number;
  wsPort: number;
}

export interface BtDevice {
  name: string;
  address: string;
  bonded: boolean;
}

export interface MuKaraLocalPlugin {
  discover(options?: { timeout?: number }): Promise<{ devices: LocalDevice[] }>;
  btDevices(options?: { timeout?: number }): Promise<{ devices: BtDevice[]; enabled: boolean }>;
  btConnect(options: { address: string }): Promise<{ ok: boolean; name?: string }>;
  btSend(options: { b64: string }): Promise<void>;
  btClose(): Promise<void>;
  checkPermissions(): Promise<Record<string, string>>;
  requestPermissions(options?: { permissions?: string[] }): Promise<Record<string, string>>;
  addListener(eventName: string, listenerFunc: (data: any) => void): Promise<{ remove: () => Promise<void> }>;
}

export const Local = registerPlugin<MuKaraLocalPlugin>('MuKaraLocal');

export function isNative(): boolean {
  return Capacitor.isNativePlatform();
}
