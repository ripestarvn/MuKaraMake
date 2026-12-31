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
  midi: PlayerFileRef | null;
  /** Saved MIDI channel for scoring (-1 when not chosen yet). */
  midiChannel: number;
  /** Saved lyric source: 'midi', 'file' or '' for automatic. */
  lyricsSource: '' | 'midi' | 'file';
  hasMidi: boolean;
}

export interface GameModel {
  id: string;
  label: string;
  sizeMB: number;
  note: string;
  url: string;
  installed: boolean;
  active: boolean;
  languages: Record<string, number>;
}

export interface GameModelsState {
  ok: boolean;
  models: GameModel[];
  active: string;
  root?: string;
  error?: string;
}

export interface GameProgress {
  kind: 'install' | 'transcribe';
  id?: string;
  label?: string;
  percent: number;
  stage: string;
}

export interface PlayerPhone {
  id: string;
  label: string;
  /** 'wifi' (same network) or 'bluetooth'. */
  transport?: string;
  mic: boolean;
}

export interface PlayerBtInfo {
  listening: boolean;
  name: string;
  channel: number;
  error: string;
}

export interface PlayerServer {
  running: boolean;
  error: string;
  port: number;
  /** Plain HTTP + WebSocket port for the MuKaraMake Remote phone app. */
  wsPort: number;
  urls: string[];
  url: string;
  wsUrls: string[];
  code: string;
  /** Stable name of this PC, for example PC-7K2Q9F. */
  deviceId: string;
  deviceName: string;
  phones: PlayerPhone[];
  bt: PlayerBtInfo;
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
  setMidi: (folder: string, settings: { midiChannel?: number; lyricsSource?: '' | 'midi' | 'file' }) => Promise<{ ok: boolean; songs: PlayerSong[]; error?: string }>;
  addMidi: (folder: string) => Promise<{ ok: boolean; canceled?: boolean; midi?: string; songs?: PlayerSong[]; error?: string }>;
  gameModels: () => Promise<GameModelsState>;
  gameInstall: (id: string) => Promise<GameModelsState>;
  gameRemove: (id: string) => Promise<GameModelsState>;
  gameUse: (id: string) => Promise<GameModelsState>;
  gameTranscribe: (folder: string, opts?: { language?: string }) => Promise<{ ok: boolean; midi?: string; notes?: number; songs?: PlayerSong[]; error?: string }>;
  server: () => Promise<PlayerServer>;
  newCode: () => Promise<PlayerServer>;
  setState: (state: Record<string, unknown>) => void;
  onPhones: (callback: (phones: PlayerPhone[]) => void) => () => void;
  onLibraryChanged: (callback: (payload: { folder?: string }) => void) => () => void;
  onServer: (callback: (server: PlayerServer) => void) => () => void;
  onCmd: (callback: (command: PlayerCommand) => void) => () => void;
  onMicAudio: (callback: (chunk: PlayerMicChunk) => void) => () => void;
  onMicState: (callback: (state: PlayerMicState) => void) => () => void;
  onGameProgress: (callback: (progress: GameProgress) => void) => () => void;
}

declare global {
  interface Window {
    karaokePlayer?: PlayerBridge;
  }
}

export function playerBridge(): PlayerBridge | null {
  return typeof window !== 'undefined' ? window.karaokePlayer ?? null : null;
}
