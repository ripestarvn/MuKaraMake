/** Renderer-side types for the karaoke player backend in the desktop build. */

export interface PlayerFileRef {
  name: string;
  url: string;
}

export interface PlayerLyricsRef {
  name: string;
  url: string;
  format: string;
}

export interface PlayerSong {
  id: string;
  folder: string;
  title: string;
  artist: string;
  writer: string;
  language: string;
  explicit: boolean;
  source: string;
  fps: string;
  coverUrl: string;
  bgImageUrl: string;
  bgVideoUrl: string;
  audioFull: PlayerFileRef | null;
  instrumental: PlayerFileRef | null;
  vocals: PlayerFileRef | null;
  lyrics: PlayerLyricsRef | null;
  hasMidi: boolean;
}

export interface PlayerPhone {
  id: string;
  label: string;
  mic: boolean;
}

export interface PlayerServer {
  running: boolean;
  error: string;
  port: number;
  urls: string[];
  url: string;
  code: string;
  phones: PlayerPhone[];
  root: string;
}

export interface PlayerCommand {
  clientId: string;
  label: string;
  cmd: string;
  id?: string;
  position?: number;
  value?: number | string;
  index?: number;
}

export interface PlayerMicChunk {
  clientId: string;
  rate: number;
  data: Uint8Array | { type: 'Buffer'; data: number[] };
}

export interface PlayerMicState {
  clientId: string;
  label: string;
  on: boolean;
  rate?: number;
}

export interface YtSearchEntry {
  id: string;
  title: string;
  channel: string;
  duration: number;
  views: number;
  thumbnail: string;
}

export interface AddResult {
  ok: boolean;
  canceled?: boolean;
  added?: string[];
  errors?: string[];
  error?: string;
  folder?: string;
  songs?: PlayerSong[];
}

interface PlayerBridge {
  library: () => Promise<{ ok: boolean; root: string; songs: PlayerSong[]; error?: string }>;
  rescan: () => Promise<{ ok: boolean; root?: string; songs: PlayerSong[]; error?: string }>;
  addFolder: () => Promise<AddResult>;
  addFiles: () => Promise<AddResult>;
  updateInfo: (folder: string, patch: { title?: string; artist?: string; writer?: string }) => Promise<{ ok: boolean; songs: PlayerSong[]; error?: string }>;
  remove: (folder: string) => Promise<{ ok: boolean; songs: PlayerSong[]; error?: string }>;
  reveal: (folder?: string) => Promise<{ ok: boolean; error?: string }>;
  readLyrics: (folder: string) => Promise<{ ok: boolean; name?: string; text?: string; format?: string; error?: string }>;
  saveLyrics: (folder: string, text: string, format: string) => Promise<{ ok: boolean; songs?: PlayerSong[]; error?: string }>;
  ytAdd: (entry: YtSearchEntry) => Promise<AddResult>;
  server: () => Promise<PlayerServer>;
  newCode: () => Promise<PlayerServer>;
  setState: (state: Record<string, unknown>) => void;
  onPhones: (callback: (phones: PlayerPhone[]) => void) => () => void;
  onServer: (callback: (server: PlayerServer) => void) => () => void;
  onCmd: (callback: (command: PlayerCommand) => void) => () => void;
  onMicAudio: (callback: (chunk: PlayerMicChunk) => void) => () => void;
  onMicState: (callback: (state: PlayerMicState) => void) => () => void;
}

declare global {
  interface Window {
    karaokePlayer?: PlayerBridge;
  }
}

export function playerBridge(): PlayerBridge | null {
  return typeof window !== 'undefined' ? window.karaokePlayer ?? null : null;
}
