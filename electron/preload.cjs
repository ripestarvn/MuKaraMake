// Bridge between the renderer and the ffmpeg process that lives in the main process.
const { contextBridge, ipcRenderer } = require('electron');

// Karaoke player (PC): song library, media files, LAN phone remote and phone mic.
const playerEvent = (channel, callback) => {
  const handler = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
};
contextBridge.exposeInMainWorld('karaokePlayer', {
  library: () => ipcRenderer.invoke('player:library'),
  rescan: () => ipcRenderer.invoke('player:rescan'),
  addFolder: () => ipcRenderer.invoke('player:add-folder'),
  addFiles: () => ipcRenderer.invoke('player:add-files'),
  updateInfo: (folder, patch) => ipcRenderer.invoke('player:update-info', folder, patch),
  remove: (folder) => ipcRenderer.invoke('player:remove', folder),
  reveal: (folder) => ipcRenderer.invoke('player:reveal', folder),
  readLyrics: (folder) => ipcRenderer.invoke('player:read-lyrics', folder),
  saveLyrics: (folder, text, format) => ipcRenderer.invoke('player:save-lyrics', folder, text, format),
  ytAdd: (entry) => ipcRenderer.invoke('player:yt-add', entry),
  setMidi: (folder, settings) => ipcRenderer.invoke('player:set-midi', folder, settings),
  addMidi: (folder) => ipcRenderer.invoke('player:add-midi', folder),
  gameModels: () => ipcRenderer.invoke('player:game-models'),
  gameInstall: (id) => ipcRenderer.invoke('player:game-install', id),
  gameRemove: (id) => ipcRenderer.invoke('player:game-remove', id),
  gameUse: (id) => ipcRenderer.invoke('player:game-use', id),
  gameTranscribe: (folder, opts) => ipcRenderer.invoke('player:game-transcribe', folder, opts),
  server: () => ipcRenderer.invoke('player:server'),
  newCode: () => ipcRenderer.invoke('player:new-code'),
  setState: (state) => ipcRenderer.send('player:set-state', state),
  onPhones: (callback) => playerEvent('player:phones', callback),
  onLibraryChanged: (callback) => playerEvent('player:library-changed', callback),
  onServer: (callback) => playerEvent('player:server', callback),
  onCmd: (callback) => playerEvent('player:cmd', callback),
  onMicAudio: (callback) => playerEvent('player:mic-audio', callback),
  onMicState: (callback) => playerEvent('player:mic-state', callback),
  onGameProgress: (callback) => playerEvent('game:progress', callback),
});

contextBridge.exposeInMainWorld('karaokeRender', {
  probe: () => ipcRenderer.invoke('render:probe'),
  start: (options) => ipcRenderer.invoke('render:start', options),
  frame: (jobId, png) => ipcRenderer.invoke('render:frame', jobId, png),
  finish: (jobId) => ipcRenderer.invoke('render:finish', jobId),
  cancel: (jobId) => ipcRenderer.invoke('render:cancel', jobId),
});

// Discord Rich Presence: the main process owns the socket to the Discord client.
contextBridge.exposeInMainWorld('karaokePresence', {
  set: (activity) => ipcRenderer.send('presence:set', activity),
});

// Save files on disk: the autosave draft and one file per saved project.
contextBridge.exposeInMainWorld('karaokeDraft', {
  writeDraft: (text) => ipcRenderer.invoke('save:writeDraft', text),
  readDraft: () => ipcRenderer.invoke('save:readDraft'),
  clearDraft: () => ipcRenderer.invoke('save:clearDraft'),
  writeProject: (title, text) => ipcRenderer.invoke('save:writeProject', title, text),
  reveal: () => ipcRenderer.invoke('save:reveal'),
});

// The MIDI soundfont used for rendering: a .sf2 / .dls bank the user picked,
// or the General MIDI bank that ships with Windows.
contextBridge.exposeInMainWorld('karaokeSoundfont', {
  load: () => ipcRenderer.invoke('soundfont:load'),
  info: () => ipcRenderer.invoke('soundfont:info'),
  choose: () => ipcRenderer.invoke('soundfont:choose'),
  reset: () => ipcRenderer.invoke('soundfont:reset'),
});

// Font families installed on this computer, for the font picker.
contextBridge.exposeInMainWorld('karaokeFonts', {
  list: () => ipcRenderer.invoke('fonts:list'),
});

// Kana readings for kanji (offline Kuromoji analyzer in the main process).
contextBridge.exposeInMainWorld('karaokeJapanese', {
  readings: (texts) => ipcRenderer.invoke('japanese:readings', texts),
});

// YouTube: search / browse and download audio or video with yt-dlp.
contextBridge.exposeInMainWorld('karaokeYtdlp', {
  probe: () => ipcRenderer.invoke('ytdlp:probe'),
  embedOrigin: () => ipcRenderer.invoke('embed:origin'),
  capture: (rect) => ipcRenderer.invoke('embed:capture', rect),
  choose: () => ipcRenderer.invoke('ytdlp:choose'),
  search: (options) => ipcRenderer.invoke('ytdlp:search', options),
  download: (options) => ipcRenderer.invoke('ytdlp:download', options),
  cancel: (jobId) => ipcRenderer.invoke('ytdlp:cancel', jobId),
  readFile: (file) => ipcRenderer.invoke('ytdlp:read', file),
  reveal: (file) => ipcRenderer.invoke('ytdlp:reveal', file),
  onProgress: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('ytdlp:progress', handler);
    return () => ipcRenderer.removeListener('ytdlp:progress', handler);
  },
  onDone: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('ytdlp:done', handler);
    return () => ipcRenderer.removeListener('ytdlp:done', handler);
  },
});

// Community lyrics sources (Unison, Better Lyrics, BiniLyrics, LRCLIB): fetched
// by the main process so the renderer can call them without CORS limits.
contextBridge.exposeInMainWorld('karaokeLyrics', {
  fetch: (url) => ipcRenderer.invoke('lyrics:fetch', url),
});

// Guide looks sync: the main process reads the four karaoke tutorial pages.
contextBridge.exposeInMainWorld('karaokeSources', {
  fetch: (url) => ipcRenderer.invoke('sources:fetch', url),
});

// Stem separation: MDX-Net models installed by Ultimate Vocal Remover.
contextBridge.exposeInMainWorld('karaokeStems', {
  probe: () => ipcRenderer.invoke('stems:probe'),
  choose: () => ipcRenderer.invoke('stems:choose'),
  chooseCli: () => ipcRenderer.invoke('stems:choose-cli'),
  start: (options) => ipcRenderer.invoke('stems:start', options),
  cancel: (jobId) => ipcRenderer.invoke('stems:cancel', jobId),
  reveal: (file) => ipcRenderer.invoke('ytdlp:reveal', file),
  onProgress: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('stems:progress', handler);
    return () => ipcRenderer.removeListener('stems:progress', handler);
  },
  onDone: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('stems:done', handler);
    return () => ipcRenderer.removeListener('stems:done', handler);
  },
});

// AI lyric sync: the faster-whisper speech engine runs on this computer and
// returns word-level times for the lyrics.
contextBridge.exposeInMainWorld('karaokeAutoSync', {
  probe: () => ipcRenderer.invoke('autosync:probe'),
  choose: () => ipcRenderer.invoke('autosync:choose'),
  start: (options) => ipcRenderer.invoke('autosync:start', options),
  cancel: (jobId) => ipcRenderer.invoke('autosync:cancel', jobId),
  onProgress: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('autosync:progress', handler);
    return () => ipcRenderer.removeListener('autosync:progress', handler);
  },
  onDone: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('autosync:done', handler);
    return () => ipcRenderer.removeListener('autosync:done', handler);
  },
});
