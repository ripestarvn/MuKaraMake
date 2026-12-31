import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import '../../player.css';
import { AudioEngine } from '../../lib/audioEngine';
import { parseLyricsFile } from '../../lib/parsers';
import { drawFrame } from '../../lib/renderer';
import { DEFAULT_STYLE, type BackgroundMedia, type Line, type Project, type Style } from '../../types';
import {
  playerBridge,
  type GameModel,
  type GameProgress,
  type PlayerCommand,
  type PlayerMicChunk,
  type PlayerPhone,
  type PlayerServer,
  type PlayerSong,
  type YtSearchEntry,
} from '../../lib/playerBridge';
import { parseMidi, midiLyricsToLines, midiHasLyrics, type ParsedMidi } from '../../lib/midi';
import {
  PitchDetector,
  ScoreSession,
  guideNotesFromMidi,
  hzToMidi,
  type GuideNote,
  type LiveScore,
  type ScoreResult,
} from '../../lib/midiScore';
import { MicDelayPanel, MidiPanel, PitchGuide, ResultOverlay, ScoreHUD } from './ScoreUI';
import { ytdlpBridge } from '../../lib/ytdlp';
import { findLyrics, loadCandidateText, LYRICS_SOURCES } from '../../lib/lyricsSources';

type Screen = 'connect' | 'browse' | 'play';
type BrowseTab = 'device' | 'youtube';
type TrackKey = 'full' | 'inst' | 'vocals';
type MicMode = 'off' | 'pc' | 'phone';

const EMPTY_SERVER: PlayerServer = {
  running: false,
  error: '',
  port: 0,
  wsPort: 0,
  urls: [],
  url: '',
  wsUrls: [],
  code: '-----',
  deviceId: '',
  deviceName: '',
  phones: [],
  bt: { listening: false, name: '', channel: 0, error: '' },
  root: '',
};
const EMPTY_LIVE: LiveScore = {
  score: 0,
  combo: 0,
  bestCombo: 0,
  counts: { accurate: 0, close: 0, missed: 0, total: 0 },
  activeIndex: -1,
  activeTier: 'silent',
  micMidi: 0,
  singing: false,
};
const BEST_KEY = 'mukaramake.player.best.v1';
const MIC_DELAY_KEY = 'mukaramake.player.micDelay.v1';

function readMicDelay(): number {
  try {
    const v = Number(window.localStorage.getItem(MIC_DELAY_KEY));
    return Number.isFinite(v) && v > 0 ? Math.min(2.5, v) : 0;
  } catch {
    return 0;
  }
}

function writeMicDelay(seconds: number): void {
  try {
    if (seconds > 0) window.localStorage.setItem(MIC_DELAY_KEY, String(seconds));
    else window.localStorage.removeItem(MIC_DELAY_KEY);
  } catch {
    /* the delay still applies for this session */
  }
}

function readBestScores(): Record<string, number> {
  try {
    const data = JSON.parse(window.localStorage.getItem(BEST_KEY) || '{}');
    return data && typeof data === 'object' ? data : {};
  } catch {
    return {};
  }
}

function writeBestScores(map: Record<string, number>): void {
  try {
    window.localStorage.setItem(BEST_KEY, JSON.stringify(map));
  } catch {
    /* the score still shows for this song */
  }
}

/** Look of the player lyrics: two centred rows, white text, green sweep. */
const PLAYER_STYLE: Style = (() => {
  const base = DEFAULT_STYLE;
  return {
    ...base,
    rows: undefined,
    align: 'center',
    posX: 960,
    posY: 830,
    lineGap: 1.32,
    fontSize: 88,
    fontWeight: 800,
    fontFamily: 'Segoe UI',
    baseColor: '#f4f4f4',
    baseColor2: '#f4f4f4',
    highlightColor: '#3ed48a',
    highlightColor2: '#3ed48a',
    highlightMode: 'fill',
    baseFill: 'solid',
    highlightFill: 'solid',
    strokeEnabled: true,
    strokeColor: '#000000',
    strokeWidth: 5,
    shadowEnabled: true,
    shadowColor: '#000000',
    shadowBlur: 10,
    shadowOffsetX: 0,
    shadowOffsetY: 5,
    glowEnabled: false,
    karaokeMode: 'sweep',
    transition: 'fade',
    fadeEnabled: true,
    fadeIn: 120,
    fadeOut: 120,
    showNext: true,
    nextScale: 1,
    nextOpacity: 0.78,
    lineLeadIn: 0.2,
    holdTime: 0.25,
    bgDim: 0.06,
    bgColor: '#0d1016',
    delay: 0,
    tracking: 0,
    showMidiVisualizer: false,
    midiView: 'off',
  };
})();

function fmt(sec: number): string {
  const total = Math.max(0, Math.floor(Number(sec) || 0));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function msg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** The phone gets covers through the LAN server instead of karaoke-media://. */
function phoneSong(song: PlayerSong): Record<string, unknown> {
  return {
    id: song.id,
    folder: song.folder,
    title: song.title,
    artist: song.artist,
    cover: song.coverUrl ? `/cover/${encodeURIComponent(song.folder)}` : '',
  };
}

/* ---------------------------------------------------------------- stage */

function KaraokeStage({
  project,
  projectRef,
  bgRef,
  engine,
}: {
  project: Project | null;
  projectRef: { current: Project | null };
  bgRef: { current: BackgroundMedia };
  engine: AudioEngine;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hasProject = !!project;
  useEffect(() => {
    let raf = 0;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const loop = () => {
      const p = projectRef.current;
      if (ctx) {
        if (p) drawFrame(ctx, p, bgRef.current, engine.currentTime);
        else {
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.fillStyle = '#0d1016';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [engine, projectRef, bgRef, hasProject]);
  return <canvas ref={canvasRef} className="ps-canvas" width={1920} height={1080} />;
}

/* ------------------------------------------------------------- phone art */

function PhoneIcon({ connected, mic }: { connected?: boolean; mic?: boolean }) {
  return (
    <div className="ps-phone-art">
      <img className="ps-phone-img" src="./player/phone.png" alt="" draggable={false} />
      {connected && (
        <svg className="ps-wifi" viewBox="0 0 64 48" fill="none" stroke="#2fe07a" strokeWidth="5" strokeLinecap="round" aria-hidden="true">
          <path d="M6 18c14-13 38-13 52 0" />
          <path d="M16 29c9-8 23-8 32 0" />
          <circle cx="32" cy="40" r="4" fill="#2fe07a" stroke="none" />
        </svg>
      )}
      {mic && <span className="ps-mic-dot" title="Phone microphone is on" />}
    </div>
  );
}

/* ------------------------------------------------------------------ app */

export function PlayerApp({ onOpenEditor }: { onOpenEditor: () => void }) {
  const bridge = useMemo(() => playerBridge(), []);
  const engine = useMemo(() => new AudioEngine(), []);

  const [songs, setSongs] = useState<PlayerSong[]>([]);
  const [root, setRoot] = useState('');
  const [server, setServer] = useState<PlayerServer>(EMPTY_SERVER);
  const [screen, setScreen] = useState<Screen>('connect');
  const [tab, setTab] = useState<BrowseTab>('device');
  const [idInput, setIdInput] = useState('');
  const [queue, setQueue] = useState<string[]>([]);
  const [current, setCurrent] = useState<PlayerSong | null>(null);
  const [lyrics, setLyrics] = useState<{ text: string; format: string }>({ text: '', format: 'lrc' });
  const [bg, setBg] = useState<BackgroundMedia>({ kind: 'none', name: '' });
  const [track, setTrack] = useState<TrackKey>('full');
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [loading, setLoading] = useState(false);
  const [micMode, setMicMode] = useState<MicMode>('off');
  const [micVolume, setMicVolume] = useState(0.9);
  const [queueOpen, setQueueOpen] = useState(false);
  const [barVisible, setBarVisible] = useState(true);
  const [toast, setToast] = useState('');
  const [busyText, setBusyText] = useState('');
  const [addMenu, setAddMenu] = useState(false);

  // MIDI guide, GAME models and scoring
  const [midi, setMidi] = useState<ParsedMidi | null>(null);
  const [midiName, setMidiName] = useState('');
  const [midiChannel, setMidiChannel] = useState(-1);
  const [lyricsSource, setLyricsSource] = useState<'midi' | 'file'>('file');
  const [midiReload, setMidiReload] = useState(0);
  const [midiOpen, setMidiOpen] = useState(false);
  const [models, setModels] = useState<GameModel[]>([]);
  const [activeModel, setActiveModel] = useState('');
  const [gameJob, setGameJob] = useState<GameProgress | null>(null);
  const [liveScore, setLiveScore] = useState<LiveScore>(EMPTY_LIVE);
  const [result, setResult] = useState<ScoreResult | null>(null);
  const [bestScore, setBestScore] = useState(0);
  const [isNewBest, setIsNewBest] = useState(false);
  const [nextCountdown, setNextCountdown] = useState(0);
  const [micDelay, setMicDelay] = useState(readMicDelay);
  const [delayOpen, setDelayOpen] = useState(false);

  // YouTube tab
  const [ytQuery, setYtQuery] = useState('');
  const [ytItems, setYtItems] = useState<YtSearchEntry[]>([]);
  const [ytSearching, setYtSearching] = useState(false);
  const [ytError, setYtError] = useState('');
  const [ytReady, setYtReady] = useState<boolean | null>(null);
  const [ytTried, setYtTried] = useState(false);

  /* refs used by the interval, the phone commands and the canvas loop */
  const currentRef = useRef<PlayerSong | null>(null);
  const songsRef = useRef<PlayerSong[]>([]);
  const queueRef = useRef<string[]>([]);
  const playingRef = useRef(false);
  const volumeRef = useRef(1);
  const trackRef = useRef<TrackKey>('full');
  const micModeRef = useRef<MicMode>('off');
  const screenRef = useRef<Screen>('connect');
  const projectRef = useRef<Project | null>(null);
  const bgRef = useRef<BackgroundMedia>({ kind: 'none', name: '' });
  const loadToken = useRef(0);
  const toastTimer = useRef(0);
  const barTimer = useRef(0);
  const midiChannelRef = useRef(-1);
  const guideNotesRef = useRef<GuideNote[]>([]);
  const scorerRef = useRef<ScoreSession | null>(null);
  const liveScoreRef = useRef<LiveScore>(EMPTY_LIVE);
  const detectorRef = useRef<PitchDetector | null>(null);
  const micAnalyserRef = useRef<AnalyserNode | null>(null);
  const resultRef = useRef<ScoreResult | null>(null);
  const micDelayRef = useRef(micDelay);
  /** Plays a song the phone app just downloaded into the library. */
  const phonePlayRef = useRef<((folder: string, songs: PlayerSong[]) => void) | null>(null);

  currentRef.current = current;
  songsRef.current = songs;
  queueRef.current = queue;
  playingRef.current = playing;
  volumeRef.current = volume;
  trackRef.current = track;
  micModeRef.current = micMode;
  screenRef.current = screen;
  bgRef.current = bg;
  midiChannelRef.current = midiChannel;
  liveScoreRef.current = liveScore;
  micDelayRef.current = micDelay;

  const say = useCallback((text: string) => {
    setToast(text);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(''), 3200);
  }, []);

  /* ------------------------------------------------------------- library */

  const applySongs = useCallback((list: PlayerSong[], rootPath?: string) => {
    setSongs(list);
    if (rootPath) setRoot(rootPath);
  }, []);

  const loadLibrary = useCallback(async () => {
    if (!bridge) return;
    try {
      const res = await bridge.library();
      applySongs(res.songs || [], res.root);
    } catch (e) {
      say(`Cannot read the song library: ${msg(e)}`);
    }
  }, [bridge, applySongs, say]);

  useEffect(() => {
    if (!bridge) return;
    void loadLibrary();
    let cancelled = false;
    bridge
      .server()
      .then((info) => {
        if (!cancelled) setServer(info);
      })
      .catch(() => undefined);
    const offPhones = bridge.onPhones((phones) => setServer((prev) => ({ ...prev, phones })));
    const offServer = bridge.onServer((info) => setServer(info));
    const offLibrary = bridge.onLibraryChanged((payload) => {
      void (async () => {
        try {
          const res = await bridge.rescan();
          applySongs(res.songs || []);
          phonePlayRef.current?.(String((payload && payload.folder) || ''), res.songs || []);
        } catch {
          /* the song is still added; the next refresh shows it */
        }
      })();
    });
    return () => {
      cancelled = true;
      offPhones();
      offServer();
      offLibrary();
    };
  }, [bridge, loadLibrary, applySongs]);

  /* ------------------------------------------------------------ YouTube */

  useEffect(() => {
    if (tab !== 'youtube' || ytTried) return;
    setYtTried(true);
    const yt = ytdlpBridge();
    if (!yt) {
      setYtReady(false);
      setYtError('YouTube search works in the desktop app only.');
      return;
    }
    yt.probe()
      .then((p) => setYtReady(!!p.available))
      .catch(() => setYtReady(false));
  }, [tab, ytTried]);

  const searchYoutube = useCallback(async () => {
    const q = ytQuery.trim();
    if (!q) return;
    const yt = ytdlpBridge();
    if (!yt) {
      setYtError('YouTube search works in the desktop app only.');
      return;
    }
    setYtSearching(true);
    setYtError('');
    try {
      const res = await yt.search({ query: q, count: 18 });
      if (!res.ok) {
        setYtItems([]);
        setYtError(res.error || 'Search failed.');
      } else {
        setYtItems(res.items || []);
      }
    } catch (e) {
      setYtError(msg(e));
    } finally {
      setYtSearching(false);
    }
  }, [ytQuery]);

  const chooseYtdlp = useCallback(async () => {
    const yt = ytdlpBridge();
    if (!yt) return;
    const res = await yt.choose();
    if (res.ok) {
      setYtReady(true);
      setYtError('');
      say('yt-dlp is set. Press Search again.');
    }
  }, [say]);

  const addFromYoutube = useCallback(
    async (item: YtSearchEntry) => {
      if (!bridge) return;
      setBusyText(`Downloading “${item.title}” from YouTube…`);
      try {
        const res = await bridge.ytAdd(item);
        if (!res.ok) {
          say(res.error || 'Download failed.');
          return;
        }
        setBusyText('Looking for the lyrics…');
        try {
          const enabled = LYRICS_SOURCES.map((s) => s.id);
          const found = await findLyrics(
            { videoId: item.id, title: item.title, channel: item.channel, duration: item.duration },
            enabled,
          );
          const best = found.candidates.find((c) => c.format === 'lrc' || c.format === 'ttml');
          if (best) {
            const text = await loadCandidateText(best);
            if (text && text.trim()) {
              await bridge.saveLyrics(res.folder || '', text, best.format === 'ttml' ? 'ttml' : 'lrc');
            }
          }
        } catch {
          /* the song still plays without lyrics */
        }
        const list = await bridge.rescan();
        applySongs(list.songs || []);
        const song = (list.songs || []).find((s) => s.folder === res.folder);
        if (song) startSongRef.current?.(song);
        else say('Song was added to the library.');
      } catch (e) {
        say(`YouTube: ${msg(e)}`);
      } finally {
        setBusyText('');
      }
    },
    [bridge, applySongs, say],
  );

  /* ------------------------------------------------------------ playback */

  const loadAudio = useCallback(
    async (song: PlayerSong, key: TrackKey, autoplay: boolean) => {
      const ref = key === 'full' ? song.audioFull : key === 'inst' ? song.instrumental : song.vocals;
      const token = ++loadToken.current;
      if (!ref) {
        say(`“${song.title}” has no ${key === 'full' ? 'full song' : key === 'inst' ? 'instrumental' : 'vocals'} file.`);
        return;
      }
      setLoading(true);
      try {
        const res = await fetch(ref.url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const blob = await res.blob();
        const file = new File([blob], ref.name, { type: blob.type || 'audio/mpeg' });
        if (token !== loadToken.current) return;
        await engine.load(file);
        if (token !== loadToken.current) return;
        engine.setVolume(volumeRef.current);
        setDuration(engine.duration);
        setPosition(0);
        if (autoplay) engine.play();
        setPlaying(engine.playing);
      } catch (e) {
        if (token === loadToken.current) say(`Cannot load audio: ${msg(e)}`);
      } finally {
        if (token === loadToken.current) setLoading(false);
      }
    },
    [engine, say],
  );

  const startSong = useCallback(
    async (song: PlayerSong) => {
      const token = ++loadToken.current;
      setScreen('play');
      setQueueOpen(false);
      setBarVisible(true);
      setCurrent(song);
      setLyrics({ text: '', format: 'lrc' });
      setDuration(0);
      setPosition(0);
      setPlaying(false);
      setResult(null);
      resultRef.current = null;
      setNextCountdown(0);
      setLiveScore(EMPTY_LIVE);
      liveScoreRef.current = EMPTY_LIVE;
      scorerRef.current = new ScoreSession(guideNotesRef.current);
      setQueue((q) => q.filter((id) => id !== song.id));
      const key: TrackKey = song.audioFull ? 'full' : song.instrumental ? 'inst' : 'vocals';
      setTrack(key);
      if (bridge) {
        try {
          const lyr = await bridge.readLyrics(song.folder);
          if (token === loadToken.current && lyr.ok && lyr.text) {
            setLyrics({ text: lyr.text, format: lyr.format || 'lrc' });
          }
        } catch {
          /* audio only */
        }
      }
      if (token !== loadToken.current) return;
      await loadAudio(song, key, true);
    },
    [bridge, loadAudio],
  );
  const startSongRef = useRef(startSong);
  startSongRef.current = startSong;
  phonePlayRef.current = (folder, list) => {
    if (!folder) return;
    const song = list.find((s) => s.folder === folder);
    if (song) void startSong(song);
  };

  const playNext = useCallback(() => {
    const q = [...queueRef.current];
    while (q.length) {
      const id = q.shift() as string;
      const song = songsRef.current.find((s) => s.id === id);
      if (song) {
        setQueue(q);
        void startSongRef.current(song);
        return;
      }
    }
    setQueue(q);
    engine.pause();
    setPlaying(false);
  }, [engine]);

  const togglePlay = useCallback(() => {
    if (!engine.hasAudio) return;
    engine.toggle();
    setPlaying(engine.playing);
  }, [engine]);

  const seekTo = useCallback(
    (t: number) => {
      engine.seek(t);
      setPosition(engine.currentTime);
      scorerRef.current = new ScoreSession(guideNotesRef.current);
      liveScoreRef.current = EMPTY_LIVE;
      setLiveScore(EMPTY_LIVE);
    },
    [engine],
  );

  const changeVolume = useCallback(
    (v: number) => {
      const value = Math.max(0, Math.min(1, v));
      setVolume(value);
      engine.setVolume(value);
    },
    [engine],
  );

  const changeTrack = useCallback(
    (key: TrackKey) => {
      const song = currentRef.current;
      if (!song) return;
      setTrack(key);
      void loadAudio(song, key, true);
    },
    [loadAudio],
  );

  const playId = useCallback(
    (id: string, addToQueue: boolean) => {
      const song = songsRef.current.find((s) => s.id === id);
      if (!song) {
        say(`No song with ID ${id}.`);
        return;
      }
      if (addToQueue) {
        setQueue((q) => [...q, id]);
        say(`${id} added to the queue.`);
        return;
      }
      void startSong(song);
    },
    [say, startSong],
  );

  const removeFromQueue = useCallback((index: number) => {
    setQueue((q) => q.filter((_, i) => i !== index));
  }, []);

  const backToBrowse = useCallback(() => {
    engine.pause();
    setPlaying(false);
    setQueueOpen(false);
    setScreen('browse');
    setResult(null);
    resultRef.current = null;
    setNextCountdown(0);
    scorerRef.current = new ScoreSession(guideNotesRef.current);
    liveScoreRef.current = EMPTY_LIVE;
    setLiveScore(EMPTY_LIVE);
  }, [engine]);

  /** Finish the scoring session, save the best score and show the result card. */
  const finishScoring = useCallback((): boolean => {
    const session = scorerRef.current;
    if (!session || !guideNotesRef.current.length) return false;
    const res = session.finish();
    resultRef.current = res;
    setResult(res);
    const cur = currentRef.current;
    let best = 0;
    let fresh = false;
    if (cur) {
      const map = readBestScores();
      best = Number(map[cur.id]) || 0;
      if (res.score > best) {
        map[cur.id] = res.score;
        writeBestScores(map);
        best = res.score;
        fresh = true;
      }
    }
    setBestScore(best);
    setIsNewBest(fresh);
    return true;
  }, []);
  const finishScoringRef = useRef(finishScoring);
  finishScoringRef.current = finishScoring;

  const closeResult = useCallback(() => {
    setResult(null);
    resultRef.current = null;
    setNextCountdown(0);
  }, []);

  const resultNext = useCallback(() => {
    closeResult();
    playNext();
  }, [closeResult, playNext]);

  const resultAgain = useCallback(() => {
    const cur = currentRef.current;
    closeResult();
    if (cur) void startSongRef.current(cur);
  }, [closeResult]);

  // Song end -> result card (when scoring) or next in the queue.
  useEffect(() => {
    engine.onEnded = () => {
      if (finishScoringRef.current()) {
        setPlaying(false);
        if (queueRef.current.length) setNextCountdown(10);
        return;
      }
      if (queueRef.current.length) playNext();
      else setPlaying(false);
    };
    return () => {
      engine.onEnded = null;
    };
  }, [engine, playNext]);

  // Auto-advance to the next song after the result card has shown for a while.
  useEffect(() => {
    if (!result || nextCountdown <= 0) return;
    const timer = window.setTimeout(() => {
      if (nextCountdown <= 1) {
        setResult(null);
        resultRef.current = null;
        setNextCountdown(0);
        playNext();
      } else {
        setNextCountdown(nextCountdown - 1);
      }
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [result, nextCountdown, playNext]);

  // Position clock.
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (engine.hasAudio) {
        setPosition(engine.currentTime);
        if (engine.duration && Math.abs(engine.duration - duration) > 0.05) setDuration(engine.duration);
      }
    }, 200);
    return () => window.clearInterval(timer);
  }, [engine, duration]);

  /* ------------------------------------------------------ lyrics + bg */

  useEffect(() => {
    if (!current) return;
    const mine = current;
    let cancelled = false;
    let video: HTMLVideoElement | null = null;
    if (mine.bgVideoUrl) {
      video = document.createElement('video');
      video.src = mine.bgVideoUrl;
      video.muted = true;
      video.loop = true;
      video.playsInline = true;
      video.preload = 'auto';
      video.onloadeddata = () => {
        if (!cancelled) setBg({ kind: 'video', name: 'background', url: mine.bgVideoUrl, video });
      };
    } else if (mine.bgImageUrl) {
      const img = new Image();
      img.onload = () => {
        if (!cancelled) setBg({ kind: 'image', name: 'background', url: mine.bgImageUrl, image: img });
      };
      img.src = mine.bgImageUrl;
      setBg({ kind: 'none', name: '' });
    } else {
      setBg({ kind: 'none', name: '' });
    }
    return () => {
      cancelled = true;
      if (video) {
        try {
          video.pause();
          video.removeAttribute('src');
          video.load();
        } catch {
          /* ignore */
        }
      }
    };
  }, [current]);

  useEffect(() => {
    const video = bg.kind === 'video' ? bg.video : null;
    if (!video) return;
    if (playing) void video.play().catch(() => undefined);
    else video.pause();
  }, [bg, playing]);

  const midiLines = useMemo<Line[]>(() => {
    if (!midi || !midiHasLyrics(midi)) return [];
    try {
      return midiLyricsToLines(midi.lyrics, 42);
    } catch {
      return [];
    }
  }, [midi]);

  const project = useMemo<Project | null>(() => {
    if (!current) return null;
    let lines: Line[] = [];
    const useMidiLyrics = lyricsSource === 'midi' && midiLines.length > 0;
    if (useMidiLyrics) {
      lines = midiLines;
    } else if (lyrics.text.trim()) {
      try {
        lines = parseLyricsFile(`Lyrics.${lyrics.format || 'lrc'}`, lyrics.text);
      } catch {
        lines = [];
      }
    } else if (midiLines.length) {
      lines = midiLines;
    }
    lines = lines
      .filter((l) => !l.untimed)
      .sort((a, b) => a.start - b.start)
      .map((l, i) => ({ ...l, row: (i % 2) as 0 | 1 }));
    if (!lines.length) return null;
    return { version: 1, title: current.title, lines, style: PLAYER_STYLE };
  }, [current, lyrics, midiLines, lyricsSource]);
  projectRef.current = project;

  /* ------------------------------------------------ MIDI guide + scoring */

  const guideNotes = useMemo<GuideNote[]>(() => {
    if (!midi || midiChannel < 0) return [];
    return guideNotesFromMidi(midi, midiChannel);
  }, [midi, midiChannel]);
  guideNotesRef.current = guideNotes;

  const currentFolder = current?.folder || '';
  const currentMidiUrl = current?.midi?.url || '';

  // Read the guide MIDI of the song (channels, notes, karaoke lyrics).
  useEffect(() => {
    if (!currentFolder || !currentMidiUrl) {
      setMidi(null);
      setMidiName('');
      setMidiChannel(-1);
      return;
    }
    let cancelled = false;
    const song = currentRef.current;
    setMidi(null);
    setMidiName(song?.midi?.name || '');
    (async () => {
      try {
        const res = await fetch(currentMidiUrl);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const buf = await res.arrayBuffer();
        if (cancelled) return;
        const parsed = parseMidi(buf);
        const settings = currentRef.current;
        setMidi(parsed);
        const saved = settings?.midiChannel ?? -1;
        let ch = parsed.channels.some((c) => c.channel === saved) ? saved : parsed.defaultChannel;
        if (!parsed.channels.some((c) => c.channel === ch)) ch = -1;
        setMidiChannel(ch);
        const canMidi = midiHasLyrics(parsed);
        const hasFile = !!settings?.lyrics;
        const savedSrc = settings?.lyricsSource || '';
        let src: 'midi' | 'file' = hasFile ? 'file' : canMidi ? 'midi' : 'file';
        if (savedSrc === 'midi' && canMidi) src = 'midi';
        else if (savedSrc === 'file' && hasFile) src = 'file';
        else if (!hasFile && canMidi) src = 'midi';
        setLyricsSource(src);
      } catch (e) {
        if (!cancelled) {
          setMidi(null);
          setMidiChannel(-1);
          say(`Cannot read the MIDI file: ${msg(e)}`);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [currentFolder, currentMidiUrl, midiReload, say]);

  // A new guide (song, channel, MIDI file) starts a fresh scoring session.
  useEffect(() => {
    scorerRef.current = new ScoreSession(guideNotes);
    liveScoreRef.current = EMPTY_LIVE;
    setLiveScore(EMPTY_LIVE);
  }, [guideNotes, currentFolder]);

  const refreshModels = useCallback(async () => {
    if (!bridge) return;
    try {
      const res = await bridge.gameModels();
      if (res.ok) {
        setModels(res.models || []);
        setActiveModel(res.active || '');
      }
    } catch {
      /* the panel shows the bridge error when a button is pressed */
    }
  }, [bridge]);

  useEffect(() => {
    if (!bridge) return;
    void refreshModels();
    const off = bridge.onGameProgress((p) => setGameJob(p));
    return () => off();
  }, [bridge, refreshModels]);

  const saveMidiSettings = useCallback(
    async (folder: string, patch: { midiChannel?: number; lyricsSource?: '' | 'midi' | 'file' }) => {
      if (!bridge) return;
      try {
        const res = await bridge.setMidi(folder, patch);
        if (res.songs) applySongs(res.songs, root);
        setCurrent((cur) => {
          if (!cur || cur.folder !== folder) return cur;
          const next = { ...cur };
          if (patch.midiChannel != null) next.midiChannel = patch.midiChannel;
          if (typeof patch.lyricsSource === 'string') {
            next.lyricsSource = patch.lyricsSource === 'midi' || patch.lyricsSource === 'file' ? patch.lyricsSource : '';
          }
          return next;
        });
      } catch {
        /* the choice still holds for this song */
      }
    },
    [bridge, applySongs, root],
  );

  const changeMidiChannel = useCallback(
    (ch: number) => {
      setMidiChannel(ch);
      const song = currentRef.current;
      if (song) void saveMidiSettings(song.folder, { midiChannel: ch });
    },
    [saveMidiSettings],
  );

  const changeLyricsSource = useCallback(
    (src: 'midi' | 'file') => {
      setLyricsSource(src);
      const song = currentRef.current;
      if (song) void saveMidiSettings(song.folder, { lyricsSource: src });
    },
    [saveMidiSettings],
  );

  const installModel = useCallback(
    async (id: string) => {
      if (!bridge) return;
      setGameJob({ kind: 'install', id, percent: 0, stage: 'Starting the download…' });
      try {
        const res = await bridge.gameInstall(id);
        if (res.models && res.models.length) {
          setModels(res.models);
          setActiveModel(res.active || '');
        }
        if (!res.ok) say(res.error || 'Could not install the GAME model.');
        else say('GAME model installed and selected.');
      } catch (e) {
        say(`Install model: ${msg(e)}`);
      } finally {
        setGameJob(null);
      }
    },
    [bridge, say],
  );

  const removeModel = useCallback(
    async (id: string) => {
      if (!bridge) return;
      const model = models.find((m) => m.id === id);
      if (!window.confirm(`Remove ${model?.label || id} from this computer?`)) return;
      try {
        const res = await bridge.gameRemove(id);
        if (res.models && res.models.length) {
          setModels(res.models);
          setActiveModel(res.active || '');
        }
        if (!res.ok) say(res.error || 'Could not remove the model.');
      } catch (e) {
        say(`Remove model: ${msg(e)}`);
      }
    },
    [bridge, models, say],
  );

  const useModel = useCallback(
    async (id: string) => {
      if (!bridge) return;
      try {
        const res = await bridge.gameUse(id);
        if (res.models && res.models.length) {
          setModels(res.models);
          setActiveModel(res.active || '');
        }
        if (!res.ok) say(res.error || 'Could not select the model.');
      } catch (e) {
        say(`Select model: ${msg(e)}`);
      }
    },
    [bridge, say],
  );

  const transcribeVocals = useCallback(
    async (language: string) => {
      const song = currentRef.current;
      if (!bridge || !song) return;
      setGameJob({ kind: 'transcribe', percent: 0, stage: 'Starting…' });
      try {
        const res = await bridge.gameTranscribe(song.folder, { language });
        if (res.songs) applySongs(res.songs, root);
        if (!res.ok) {
          say(res.error || 'Could not create the MIDI from the vocals.');
          return;
        }
        const updated = (res.songs || []).find((s) => s.folder === song.folder);
        if (updated) {
          setCurrent(updated);
          setMidiName(updated.midi?.name || 'Midi.mid');
        }
        setMidiReload((n) => n + 1);
        say(`MIDI created: ${res.notes || 0} notes. Scoring is ready.`);
      } catch (e) {
        say(`Create MIDI: ${msg(e)}`);
      } finally {
        setGameJob(null);
      }
    },
    [bridge, applySongs, root, say],
  );

  const pickMidi = useCallback(async () => {
    const song = currentRef.current;
    if (!bridge || !song) return;
    try {
      const res = await bridge.addMidi(song.folder);
      if (res.canceled) return;
      if (res.songs) applySongs(res.songs, root);
      if (!res.ok) {
        say(res.error || 'Could not add the MIDI file.');
        return;
      }
      const updated = (res.songs || []).find((s) => s.folder === song.folder);
      if (updated) setCurrent(updated);
      setMidiReload((n) => n + 1);
      say('MIDI file added.');
    } catch (e) {
      say(`Add MIDI: ${msg(e)}`);
    }
  }, [bridge, applySongs, root, say]);

  /** Pitch class heard by the microphone now (for the delay test), or -1. */
  const getMicPc = useCallback((): number => {
    const analyser = micAnalyserRef.current;
    if (micModeRef.current === 'off' || !analyser) return -1;
    const detector = detectorRef.current || (detectorRef.current = new PitchDetector(2048));
    const buf = new Float32Array(2048);
    analyser.getFloatTimeDomainData(buf);
    const rate = micCtxRef.current?.sampleRate || 48000;
    const { hz, clarity, rms } = detector.detect(buf, rate);
    if (!(clarity > 0.82 && rms > 0.006 && hz >= 75 && hz <= 1200)) return -1;
    return ((Math.round(hzToMidi(hz)) % 12) + 12) % 12;
  }, []);

  const applyMicDelay = useCallback((seconds: number) => {
    const value = Math.max(0, Math.min(2.5, Math.round(seconds * 100) / 100));
    micDelayRef.current = value;
    setMicDelay(value);
    writeMicDelay(value);
    // A new delay moves the score clock, so start the scoring fresh.
    scorerRef.current = new ScoreSession(guideNotesRef.current);
    liveScoreRef.current = EMPTY_LIVE;
    setLiveScore(EMPTY_LIVE);
  }, []);

  // Microphone -> pitch -> score, about 20 times a second while a song plays.
  useEffect(() => {
    if (screen !== 'play') return;
    const detector = detectorRef.current || (detectorRef.current = new PitchDetector(2048));
    const buf = new Float32Array(2048);
    let raf = 0;
    let last = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      if (screenRef.current !== 'play') return;
      const session = scorerRef.current;
      if (!session) return;
      const nowMs = performance.now();
      if (nowMs - last < 45) return;
      last = nowMs;
      let live: LiveScore;
      const analyser = micAnalyserRef.current;
      // The microphone audio arrives late by micDelay seconds, so the frame
      // heard now belongs to an earlier moment of the song.
      const scoreTime = engine.currentTime - micDelayRef.current;
      if (micModeRef.current === 'off' || !analyser) {
        live = session.update(scoreTime, 0, false);
      } else {
        analyser.getFloatTimeDomainData(buf);
        const rate = micCtxRef.current?.sampleRate || 48000;
        const { hz, clarity, rms } = detector.detect(buf, rate);
        const singing = clarity > 0.82 && rms > 0.006 && hz >= 75 && hz <= 1200;
        live = session.update(scoreTime, singing ? hzToMidi(hz) : 0, singing);
      }
      liveScoreRef.current = live;
      setLiveScore(live);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [screen, engine]);

  const getPlayTime = useCallback(() => engine.currentTime, [engine]);
  const getLiveScore = useCallback(() => liveScoreRef.current, []);

  /* -------------------------------------------------------- phone state */

  const sendState = useCallback(() => {
    if (!bridge) return;
    const cur = currentRef.current;
    bridge.setState({
      playing: playingRef.current,
      position: engine.currentTime,
      duration: engine.duration,
      volume: volumeRef.current,
      track: trackRef.current,
      micMode: micModeRef.current,
      screen: screenRef.current,
      current: cur ? phoneSong(cur) : null,
      queue: queueRef.current
        .map((id) => songsRef.current.find((s) => s.id === id))
        .filter((s): s is PlayerSong => !!s)
        .map(phoneSong),
    });
  }, [bridge, engine]);

  useEffect(() => {
    sendState();
    const timer = window.setInterval(sendState, 500);
    return () => window.clearInterval(timer);
  }, [sendState, current, playing, queue, volume, track, micMode, screen, songs]);

  /* --------------------------------------------------------- mic audio */

  const micCtxRef = useRef<AudioContext | null>(null);
  const micGainRef = useRef<GainNode | null>(null);
  const micNextRef = useRef(0);
  const pcStreamRef = useRef<MediaStream | null>(null);
  const pcSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);

  const ensureMicCtx = useCallback((): AudioContext | null => {
    if (!micCtxRef.current) {
      try {
        const Ctor: typeof AudioContext =
          window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        micCtxRef.current = new Ctor();
        micGainRef.current = micCtxRef.current.createGain();
        micGainRef.current.gain.value = micVolume;
        micGainRef.current.connect(micCtxRef.current.destination);
        const analyser = micCtxRef.current.createAnalyser();
        analyser.fftSize = 2048;
        analyser.smoothingTimeConstant = 0;
        micAnalyserRef.current = analyser;
      } catch {
        return null;
      }
    }
    if (micCtxRef.current.state === 'suspended') void micCtxRef.current.resume().catch(() => undefined);
    return micCtxRef.current;
  }, [micVolume]);

  useEffect(() => {
    if (micGainRef.current) micGainRef.current.gain.value = micVolume;
  }, [micVolume]);

  const stopPcMic = useCallback(() => {
    if (pcSourceRef.current) {
      try {
        pcSourceRef.current.disconnect();
      } catch {
        /* ignore */
      }
      pcSourceRef.current = null;
    }
    if (pcStreamRef.current) {
      pcStreamRef.current.getTracks().forEach((t) => t.stop());
      pcStreamRef.current = null;
    }
  }, []);

  const changeMicMode = useCallback(
    async (mode: MicMode) => {
      stopPcMic();
      micNextRef.current = 0;
      setMicMode(mode);
      if (mode === 'off') return;
      const ctx = ensureMicCtx();
      if (!ctx || !micGainRef.current) {
        say('Audio output is not ready for the microphone.');
        setMicMode('off');
        return;
      }
      if (mode === 'pc') {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          });
          pcStreamRef.current = stream;
          const source = ctx.createMediaStreamSource(stream);
          source.connect(micGainRef.current);
          if (micAnalyserRef.current) source.connect(micAnalyserRef.current);
          pcSourceRef.current = source;
        } catch {
          say('The PC microphone is not available (permission or no device).');
          setMicMode('off');
        }
      }
    },
    [ensureMicCtx, stopPcMic, say],
  );

  useEffect(() => {
    if (!bridge) return;
    const off = bridge.onMicAudio((chunk: PlayerMicChunk) => {
      if (micModeRef.current !== 'phone') return;
      const ctx = ensureMicCtx();
      const gain = micGainRef.current;
      if (!ctx || !gain) return;
      const raw = chunk.data;
      const bytes = raw instanceof Uint8Array ? raw : Uint8Array.from((raw as { data: number[] }).data || []);
      const count = Math.floor(bytes.byteLength / 2);
      if (!count) return;
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const rate = Math.max(8000, Math.min(48000, chunk.rate || 16000));
      const buffer = ctx.createBuffer(1, count, rate);
      const out = buffer.getChannelData(0);
      for (let i = 0; i < count; i++) out[i] = view.getInt16(i * 2, true) / 32768;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(gain);
      if (micAnalyserRef.current) src.connect(micAnalyserRef.current);
      const now = ctx.currentTime;
      const at = Math.max(now + 0.06, micNextRef.current);
      src.start(at);
      micNextRef.current = at + buffer.duration;
    });
    return () => {
      off();
    };
  }, [bridge, ensureMicCtx]);

  useEffect(
    () => () => {
      stopPcMic();
      try {
        void micCtxRef.current?.close();
      } catch {
        /* ignore */
      }
      engine.dispose();
    },
    [engine, stopPcMic],
  );

  /* ------------------------------------------------------- phone commands */

  const actionsRef = useRef<Record<string, (...args: never[]) => unknown>>({});
  actionsRef.current = {
    toggle: togglePlay,
    play: () => {
      if (engine.hasAudio && !engine.playing) togglePlay();
    },
    pause: () => {
      if (engine.playing) togglePlay();
    },
    next: playNext,
    seek: (t: number) => seekTo(t),
    volume: (v: number) => changeVolume(v),
    playSong: (id: string) => playId(id, false),
    queue: (id: string) => playId(id, true),
    unqueue: (index: number) => removeFromQueue(index),
    track: (key: string) => {
      if (key === 'full' || key === 'inst' || key === 'vocals') changeTrack(key);
    },
  };

  useEffect(() => {
    if (!bridge) return;
    const off = bridge.onCmd((cmd: PlayerCommand) => {
      const actions = actionsRef.current as unknown as Record<string, (arg?: unknown) => unknown>;
      switch (cmd.cmd) {
        case 'toggle':
          actions.toggle();
          break;
        case 'play':
          actions.play();
          break;
        case 'pause':
          actions.pause();
          break;
        case 'next':
          actions.next();
          break;
        case 'seek':
          actions.seek(Number(cmd.position) || 0);
          break;
        case 'volume':
          actions.volume(Number(cmd.value));
          break;
        case 'playSong':
          actions.playSong(String(cmd.id || ''));
          break;
        case 'queue':
          actions.queue(String(cmd.id || ''));
          break;
        case 'unqueue':
          actions.unqueue(Number(cmd.index));
          break;
        case 'track':
          actions.track(String(cmd.value || ''));
          break;
        default:
          break;
      }
    });
    return () => off();
  }, [bridge]);

  /* ------------------------------------------------------------- add songs */

  const addFolder = useCallback(async () => {
    if (!bridge) return;
    setAddMenu(false);
    try {
      const res = await bridge.addFolder();
      if (res.canceled) return;
      if (res.songs) applySongs(res.songs);
      if (res.errors && res.errors.length) say(res.errors[0]);
      else if (res.added && res.added.length) say(`Added ${res.added.length} song${res.added.length > 1 ? 's' : ''}.`);
    } catch (e) {
      say(`Add song: ${msg(e)}`);
    }
  }, [bridge, applySongs, say]);

  const addFiles = useCallback(async () => {
    if (!bridge) return;
    setAddMenu(false);
    try {
      const res = await bridge.addFiles();
      if (res.canceled) return;
      if (res.songs) applySongs(res.songs);
      if (!res.ok) say(res.error || 'Could not add the files.');
      else say('Song added to the library.');
    } catch (e) {
      say(`Add song: ${msg(e)}`);
    }
  }, [bridge, applySongs, say]);

  const removeSong = useCallback(
    async (song: PlayerSong) => {
      if (!bridge) return;
      setAddMenu(false);
      if (!window.confirm(`Move “${song.title}” (${song.id}) to the Recycle Bin?`)) return;
      try {
        const res = await bridge.remove(song.folder);
        if (res.songs) applySongs(res.songs);
        setQueue((q) => q.filter((id) => id !== song.id));
        if (currentRef.current && currentRef.current.id === song.id) {
          engine.pause();
          setPlaying(false);
          setCurrent(null);
          setScreen('browse');
        }
        if (!res.ok) say(res.error || 'Could not remove the song.');
      } catch (e) {
        say(`Remove song: ${msg(e)}`);
      }
    },
    [bridge, applySongs, engine, say],
  );

  const editSong = useCallback(
    async (song: PlayerSong) => {
      if (!bridge) return;
      const title = window.prompt('Song title', song.title);
      if (title === null) return;
      const artist = window.prompt('Artist', song.artist);
      if (artist === null) return;
      try {
        const res = await bridge.updateInfo(song.folder, { title: title.trim() || song.title, artist: artist.trim() });
        if (res.songs) applySongs(res.songs);
        setCurrent((cur) => {
          if (!cur || cur.id !== song.id) return cur;
          return { ...cur, title: title.trim() || cur.title, artist: artist.trim() };
        });
        say('Song info saved.');
      } catch (e) {
        say(`Edit song: ${msg(e)}`);
      }
    },
    [bridge, applySongs, say],
  );

  /* ------------------------------------------------------------- keyboard */

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing = !!target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);
      if (typing) return;
      if (screenRef.current === 'browse' && tab === 'device') {
        if (/^[0-9]$/.test(e.key)) {
          setIdInput((v) => (v.length < 6 ? (v + e.key).slice(0, 6) : v));
          e.preventDefault();
          return;
        }
        if (e.key === 'Backspace') {
          setIdInput((v) => v.slice(0, -1));
          e.preventDefault();
          return;
        }
        if (e.key === 'Enter' && idInput.length === 6) {
          playId(idInput, false);
          if (songsRef.current.some((s) => s.id === idInput)) setIdInput('');
          e.preventDefault();
          return;
        }
        if (e.key === 'Escape') {
          setScreen('connect');
          return;
        }
      }
      if (screenRef.current === 'play') {
        if (e.key === 'Escape') backToBrowse();
        else if (e.key === ' ') {
          togglePlay();
          e.preventDefault();
        } else if (e.key === 'ArrowRight' && e.shiftKey) seekTo(engine.currentTime + 5);
        else if (e.key === 'ArrowLeft' && e.shiftKey) seekTo(engine.currentTime - 5);
      } else if (screenRef.current === 'connect' && e.key === 'Enter') {
        setScreen('browse');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tab, idInput, playId, backToBrowse, togglePlay, seekTo, engine]);

  /* ---------------------------------------------------------- play screen */

  const showBar = useCallback(() => {
    setBarVisible(true);
    window.clearTimeout(barTimer.current);
    barTimer.current = window.setTimeout(() => {
      if (playingRef.current) setBarVisible(false);
    }, 3500);
  }, []);

  useEffect(() => {
    if (screen !== 'play') return;
    showBar();
    return () => window.clearTimeout(barTimer.current);
  }, [screen, showBar]);

  const toggleFullscreen = useCallback(() => {
    try {
      if (document.fullscreenElement) void document.exitFullscreen();
      else void document.documentElement.requestFullscreen();
    } catch {
      /* ignore */
    }
  }, []);

  const phones = server.phones;
  const phoneList: PlayerPhone[] = phones;
  const queueSongs = queue
    .map((id) => songs.find((s) => s.id === id))
    .filter((s): s is PlayerSong => !!s);
  const noBridge = !bridge;

  /* --------------------------------------------------------------- render */

  return (
    <div className={`ps-app ps-screen-${screen}`}>
      {noBridge && (
        <div className="ps-nobridge">
          <div className="ps-nobridge-card">
            <h2>MuKaraMake Player</h2>
            <p>The player, the phone remote and the song library run in the desktop app (Windows).</p>
            <button type="button" onClick={onOpenEditor}>
              Open editor
            </button>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------- CONNECT */}
      {bridge && screen === 'connect' && (
        <div className="ps-connect" onClick={() => setScreen('browse')}>
          <h1 className="ps-connect-title">Connect to your device</h1>
          <div className="ps-glass">
            <div className="ps-phones">
              <div className="ps-devicename" onClick={(e) => e.stopPropagation()}>
                <b>{server.deviceId || 'PC'}</b>
                <small>This PC · same name in MuKaraMake Remote</small>
              </div>
              {phoneList.length === 0 ? (
                <div className="ps-phonecard is-idle">
                  <PhoneIcon />
                  <span>Waiting for phone</span>
                </div>
              ) : (
                phoneList.map((p) => (
                  <div className="ps-phonecard is-connected" key={p.id}>
                    <PhoneIcon connected mic={p.mic} />
                    <span>{p.label}</span>
                    <small className="ps-phone-transport">{p.transport === 'bluetooth' ? 'Bluetooth' : 'Wi-Fi'}</small>
                  </div>
                ))
              )}
            </div>
            <div className="ps-code-block" onClick={(e) => e.stopPropagation()}>
              <div className="ps-code-label">CODE</div>
              <div className={`ps-code${server.code.includes('-') ? ' is-empty' : ''}`}>
                {(server.code || '-----').split('').map((ch, i) => (
                  <span key={i}>
                    <b>{ch}</b>
                  </span>
                ))}
              </div>
              <div className="ps-code-hint">
                {server.running ? (
                  <>
                    On your phone open <b>MuKaraMake Remote</b>, pick <b>{server.deviceId || 'this PC'}</b> (same Wi-Fi or
                    Bluetooth) and enter this 5-digit code.
                    <br />
                    Phone browser (same Wi-Fi): <b>{server.url}</b>
                  </>
                ) : (
                  <>Starting the phone server… {server.error}</>
                )}
                <br />
                <span className="ps-bt-status">
                  {server.bt && server.bt.listening
                    ? `Bluetooth ready · name on this PC: ${server.bt.name || 'this PC'} (turn on Bluetooth and allow discovery in Windows)`
                    : `Bluetooth: ${(server.bt && server.bt.error) || 'starting…'}`}
                </span>
              </div>
              <div className="ps-code-actions">
                <button type="button" className="ps-ghost-btn" onClick={() => bridge.newCode().then(setServer)}>
                  New code
                </button>
                {phoneList.length > 0 && (
                  <span className="ps-connected-pill">
                    <i /> {phoneList.map((p) => `${p.label} (${p.transport === 'bluetooth' ? 'Bluetooth' : 'Wi-Fi'})`).join(', ')}
                  </span>
                )}
              </div>
            </div>
          </div>
          <div className="ps-connect-actions" onClick={(e) => e.stopPropagation()}>
            <button type="button" className="ps-primary-btn" onClick={() => setScreen('browse')}>
              Continue to songs →
            </button>
            <button type="button" className="ps-ghost-btn" onClick={onOpenEditor}>
              Editor
            </button>
          </div>
        </div>
      )}

      {/* -------------------------------------------------------- BROWSE */}
      {bridge && screen !== 'connect' && (
        <div className="ps-browse-shell" hidden={screen !== 'browse'}>
          <div className="ps-browsetop">
            <div className="ps-tabs">
              <button
                type="button"
                className={`ps-tab${tab === 'youtube' ? ' is-active' : ''}`}
                onClick={() => setTab('youtube')}
              >
                Search on YouTube
                {tab === 'youtube' && <small>(currently selecting)</small>}
              </button>
              <button
                type="button"
                className={`ps-tab${tab === 'device' ? ' is-active' : ''}`}
                onClick={() => setTab('device')}
              >
                device directory
                {tab === 'device' && <small>(currently selecting)</small>}
              </button>
              <div className="ps-addwrap">
                <button
                  type="button"
                  className="ps-tab ps-tab-add"
                  onClick={() => setAddMenu((v) => !v)}
                  aria-expanded={addMenu}
                >
                  + Add song
                </button>
                {addMenu && (
                  <div className="ps-addmenu" onMouseLeave={() => setAddMenu(false)}>
                    <button type="button" onClick={() => void addFolder()}>
                      From a folder…
                    </button>
                    <button type="button" onClick={() => void addFiles()}>
                      From song files…
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAddMenu(false);
                        void bridge.reveal();
                      }}
                    >
                      Open library folder
                    </button>
                  </div>
                )}
              </div>
            </div>

            {tab === 'device' ? (
              <div className="ps-identer">
                <div className="ps-identer-title">Enter song ID</div>
                <div className="ps-idslots">
                  {[0, 1, 2, 3, 4, 5].map((i) => (
                    <span key={i} className={i < idInput.length ? 'is-filled' : ''}>
                      {idInput[i] || '_'}
                    </span>
                  ))}
                </div>
                <div className="ps-identer-hint">Type 6 digits, then press Enter</div>
              </div>
            ) : (
              <form
                className="ps-ytsearch"
                onSubmit={(e) => {
                  e.preventDefault();
                  void searchYoutube();
                }}
              >
                <input
                  type="search"
                  value={ytQuery}
                  onChange={(e) => setYtQuery(e.target.value)}
                  placeholder="Search YouTube, or paste a link"
                  aria-label="Search YouTube"
                />
                <button type="submit" disabled={ytSearching}>
                  {ytSearching ? 'Searching…' : 'Search'}
                </button>
              </form>
            )}

            <div className={`ps-conncard${phoneList.length ? ' is-on' : ''}`}>
              <div className="ps-conncard-title">{phoneList.length ? 'The device is connected.' : 'No phone connected'}</div>
              <div className="ps-conncard-body">
                {phoneList.length === 0 ? (
                  <>
                    <div className="ps-conncard-phone is-idle">
                      <PhoneIcon />
                      <span>PHONE 1</span>
                    </div>
                    <div className="ps-conncard-hint">
                      Code <b>{server.code}</b>
                      <br />
                      {server.url}
                    </div>
                  </>
                ) : (
                  phoneList.map((p) => (
                    <div className="ps-conncard-phone is-connected" key={p.id}>
                      <PhoneIcon connected mic={p.mic} />
                      <span>
                        {p.label}
                        <small className="ps-phone-transport">{p.transport === 'bluetooth' ? 'Bluetooth' : 'Wi-Fi'}</small>
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          <div className="ps-browsemain">
            {tab === 'device' && (
              <>
                {songs.length === 0 ? (
                  <div className="ps-empty">
                    <h2>No songs in the library yet</h2>
                    <p>
                      Songs live in <b>{root || 'Documents\\MuKaraMake Player'}</b>. Add a song folder (with audio, lyrics and
                      cover) or pick song files; the player gives every song its own 6-digit ID.
                    </p>
                    <div className="ps-empty-actions">
                      <button type="button" className="ps-primary-btn" onClick={() => void addFolder()}>
                        Add song folder…
                      </button>
                      <button type="button" className="ps-ghost-btn" onClick={() => void addFiles()}>
                        Add song files…
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="ps-grid ps-grid-songs">
                    {songs.map((song) => (
                      <div className="ps-card" key={song.id} onClick={() => void startSong(song)} role="button" tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void startSong(song);
                        }}
                      >
                        <div className="ps-cover">
                          {song.coverUrl ? (
                            <img src={song.coverUrl} alt="" draggable={false} />
                          ) : (
                            <span>Song cover art</span>
                          )}
                          <span className="ps-idbadge">{song.id}</span>
                          <span className="ps-badges">
                            {song.audioFull || song.instrumental || song.vocals ? (
                              <img className="ps-badge-icon" src="./player/audio.png" alt="Audio" title="Audio" />
                            ) : null}
                            {song.hasMidi && <img className="ps-badge-icon is-wide" src="./player/midi.png" alt="MIDI" />}
                          </span>
                          {song.explicit && <span className="ps-explicit">18+</span>}
                          <div className="ps-card-actions" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              title="Add to queue"
                              onClick={() => playId(song.id, true)}
                            >
                              + Queue
                            </button>
                            <button type="button" title="Edit title and artist" onClick={() => void editSong(song)}>
                              Edit
                            </button>
                            <button type="button" title="Move to Recycle Bin" onClick={() => void removeSong(song)}>
                              Remove
                            </button>
                          </div>
                        </div>
                        <div className="ps-card-title">{song.title}</div>
                        <div className="ps-card-artist">{song.artist || '\u00a0'}</div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {tab === 'youtube' && (
              <div className="ps-ytpane">
                {ytReady === false && (
                  <div className="ps-ytwarn">
                    <span>yt-dlp was not found. It is needed to search and download from YouTube.</span>
                    <button type="button" className="ps-ghost-btn" onClick={() => void chooseYtdlp()}>
                      Choose yt-dlp.exe…
                    </button>
                  </div>
                )}
                {ytError && ytReady !== false && <div className="ps-ytwarn">{ytError}</div>}
                {ytSearching && <div className="ps-ytnote">Searching YouTube…</div>}
                {!ytSearching && ytItems.length === 0 && ytReady !== false && !ytError && (
                  <div className="ps-empty">
                    <h2>Search YouTube</h2>
                    <p>Type a song name above. Pick a result to download its audio into the library as a new song with its own ID.</p>
                  </div>
                )}
                {ytItems.length > 0 && (
                  <div className="ps-grid ps-grid-yt">
                    {ytItems.map((item) => (
                      <button type="button" className="ps-ytcard" key={item.id} onClick={() => void addFromYoutube(item)}>
                        <div className="ps-ytthumb">
                          <img src={item.thumbnail || `https://i.ytimg.com/vi/${item.id}/hq720.jpg`} alt="" loading="lazy" />
                          <span>{fmt(item.duration)}</span>
                        </div>
                        <div className="ps-yttitle">{item.title}</div>
                        <div className="ps-ytmeta">
                          {item.channel}
                          {item.views ? ` · ${Math.round(item.views / 1000)}K views` : ''}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="ps-browsefoot">
            <button
              type="button"
              className="ps-ghost-btn"
              onClick={() => {
                setTab('device');
                setScreen('connect');
              }}
            >
              ← Connect screen
            </button>
            <span className="ps-foot-note">
              {songs.length} song{songs.length === 1 ? '' : 's'} · library: {root}
            </span>
            <button type="button" className="ps-ghost-btn" onClick={onOpenEditor}>
              Editor
            </button>
          </div>
        </div>
      )}

      {/* ---------------------------------------------------------- PLAY */}
      {bridge && screen === 'play' && current && (
        <div className="ps-play" onMouseMove={showBar} onClick={showBar}>
          <KaraokeStage project={project} projectRef={projectRef} bgRef={bgRef} engine={engine} />
          <div className="ps-next">
            NEXT SONG: {queueSongs.length ? queueSongs.map((s) => s.id).join(' | ') : '—'}
          </div>
          <ScoreHUD
            live={liveScore}
            micOn={micMode !== 'off'}
            hasGuide={guideNotes.length > 0}
            onOpenPanel={() => setMidiOpen(true)}
          />
          {guideNotes.length > 0 && !result && (
            <PitchGuide notes={guideNotes} getTime={getPlayTime} getLive={getLiveScore} delay={micDelay} />
          )}
          {!project && !loading && (
            <div className="ps-nolyrics">No timed lyrics for this song — audio only</div>
          )}
          {loading && <div className="ps-loading">Loading “{current.title}”…</div>}

          {queueOpen && (
            <aside className="ps-queue" onClick={(e) => e.stopPropagation()}>
              <div className="ps-queue-head">
                <b>Up next</b>
                <button type="button" onClick={() => setQueueOpen(false)}>
                  ✕
                </button>
              </div>
              {queueSongs.length === 0 ? (
                <div className="ps-queue-empty">The queue is empty. Open the library and press “+ Queue”.</div>
              ) : (
                queueSongs.map((song, i) => (
                  <div className="ps-queue-row" key={`${song.id}-${i}`}>
                    <span className="ps-queue-id">{song.id}</span>
                    <span className="ps-queue-title">{song.title}</span>
                    <button type="button" onClick={() => removeFromQueue(i)} aria-label="Remove from queue">
                      ✕
                    </button>
                  </div>
                ))
              )}
            </aside>
          )}

          <div className={`ps-bar${barVisible ? '' : ' is-hidden'}`} onClick={(e) => e.stopPropagation()}>
            <button type="button" className="ps-bar-btn" onClick={backToBrowse} title="Back to the library (Esc)">
              ‹ Library
            </button>
            <button type="button" className="ps-bar-play" onClick={togglePlay} disabled={!engine.hasAudio} title="Play / Pause (Space)">
              {playing ? '❚❚' : '▶'}
            </button>
            <span className="ps-bar-time">{fmt(position)}</span>
            <input
              className="ps-bar-seek"
              type="range"
              min={0}
              max={Math.max(1, duration || 1)}
              step={0.05}
              value={Math.min(position, duration || 1)}
              onChange={(e) => seekTo(Number(e.target.value))}
              aria-label="Seek"
            />
            <span className="ps-bar-time">{fmt(duration)}</span>
            <select
              className="ps-bar-select"
              value={track}
              onChange={(e) => changeTrack(e.target.value as TrackKey)}
              title="Audio track"
              aria-label="Audio track"
            >
              <option value="full" disabled={!current.audioFull}>
                Full
              </option>
              <option value="inst" disabled={!current.instrumental}>
                Inst
              </option>
              <option value="vocals" disabled={!current.vocals}>
                Vocals
              </option>
            </select>
            <label className="ps-bar-field" title="Song volume">
              Vol
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={volume}
                onChange={(e) => changeVolume(Number(e.target.value))}
              />
            </label>
            <select
              className="ps-bar-select"
              value={micMode}
              onChange={(e) => void changeMicMode(e.target.value as MicMode)}
              title="Microphone"
              aria-label="Microphone"
            >
              <option value="off">Mic: off</option>
              <option value="pc">Mic: PC</option>
              <option value="phone" disabled={phoneList.length === 0}>
                Mic: phone
              </option>
            </select>
            {micMode !== 'off' && (
              <label className="ps-bar-field" title="Microphone volume">
                Mic vol
                <input
                  type="range"
                  min={0}
                  max={2}
                  step={0.01}
                  value={micVolume}
                  onChange={(e) => setMicVolume(Number(e.target.value))}
                />
              </label>
            )}
            {micMode !== 'off' && (
              <button
                type="button"
                className="ps-bar-btn ps-bar-delay"
                onClick={() => setDelayOpen(true)}
                title="Measure the microphone delay (time for the voice to reach the PC)"
              >
                Delay {micDelay.toFixed(2)}s
              </button>
            )}
            {midi && midi.channels.length > 0 && (
              <select
                className="ps-bar-select"
                value={midiChannel}
                onChange={(e) => changeMidiChannel(Number(e.target.value))}
                title="MIDI channel used as the scoring guide"
                aria-label="MIDI channel"
              >
                {midi.channels.map((ch) => (
                  <option key={ch.channel} value={ch.channel}>
                    MIDI ch {ch.channel + 1}: {ch.instrument || ch.name}
                  </option>
                ))}
                <option value={-1}>MIDI: none</option>
              </select>
            )}
            <button
              type="button"
              className="ps-bar-btn"
              onClick={() => setMidiOpen(true)}
              title="MIDI channel, lyrics source, GAME models"
            >
              MIDI &amp; score
            </button>
            <button type="button" className="ps-bar-btn" onClick={() => setQueueOpen((v) => !v)}>
              Queue ({queueSongs.length})
            </button>
            <button type="button" className="ps-bar-btn" onClick={toggleFullscreen} title="Full screen">
              ⛶
            </button>
          </div>

          {result && (
            <ResultOverlay
              result={result}
              title={current.title}
              best={bestScore}
              isBest={isNewBest}
              countdown={nextCountdown}
              canNext={queueSongs.length > 0}
              onNext={resultNext}
              onAgain={resultAgain}
              onBack={backToBrowse}
            />
          )}
        </div>
      )}

      {delayOpen && (
        <MicDelayPanel
          delay={micDelay}
          micOn={micMode !== 'off'}
          getMicPc={getMicPc}
          onApply={applyMicDelay}
          onClear={() => applyMicDelay(0)}
          onClose={() => setDelayOpen(false)}
        />
      )}

      {bridge && midiOpen && current && (
        <MidiPanel
          song={current}
          midiName={midiName}
          channels={midi?.channels || []}
          channel={midiChannel}
          lyricsSource={lyricsSource}
          hasMidiLyrics={midiLines.length > 0}
          hasFileLyrics={!!current.lyrics && !!lyrics.text.trim()}
          guideCount={guideNotes.length}
          models={models}
          activeModel={activeModel}
          gameJob={gameJob}
          onClose={() => setMidiOpen(false)}
          onChannel={changeMidiChannel}
          onLyricsSource={changeLyricsSource}
          onPickMidi={() => void pickMidi()}
          onTranscribe={(lang) => void transcribeVocals(lang)}
          onInstallModel={(id) => void installModel(id)}
          onUseModel={(id) => void useModel(id)}
          onRemoveModel={(id) => void removeModel(id)}
        />
      )}

      {/* overlays */}
      {busyText && (
        <div className="ps-busy">
          <div className="ps-busy-card">
            <div className="ps-spinner" />
            <div>{busyText}</div>
          </div>
        </div>
      )}
      {toast && <div className="ps-toast">{toast}</div>}
    </div>
  );
}
