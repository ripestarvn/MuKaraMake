import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  base64ToFile,
  formatDuration,
  formatViews,
  ytdlpBridge,
  youtubeCoverUrl,
  type YtDone,
  type YtEntry,
  type YtProbe,
  type YtSource,
} from '../lib/ytdlp';
import {
  candidateToLines,
  findLyrics,
  loadCandidateText,
  LYRICS_SOURCES,
  videoMeta,
  type LyricsCandidate,
  type LyricsSourceId,
  type SourceReport,
} from '../lib/lyricsSources';
import type { Line } from '../types';
import { LyricsPreview, type PreviewLayout } from './LyricsPreview';

const AUDIO_FORMATS = ['mp3', 'm4a', 'wav', 'ogg', 'opus', 'flac'];
const VIDEO_FORMATS = ['mp4', 'mkv', 'webm'];
const QUALITIES: [string, number][] = [
  ['Highest', 2160],
  ['2160p (4K)', 2160],
  ['1440p', 1440],
  ['1080p', 1080],
  ['720p', 720],
  ['480p', 480],
  ['360p', 360],
];

const ALL_SOURCES: Record<LyricsSourceId, boolean> = {
  unison: true,
  betterlyrics: true,
  binilyrics: true,
  lrclib: true,
};

const coverOf = (entry: YtEntry): string => entry.thumbnail || youtubeCoverUrl(entry.id);

const sourceOf = (entry: YtEntry): YtSource => ({
  id: entry.id,
  title: entry.title,
  channel: entry.channel,
  thumbnail: entry.thumbnail || youtubeCoverUrl(entry.id),
  url: `https://www.youtube.com/watch?v=${entry.id}`,
});

interface PreviewState {
  candidate: LyricsCandidate;
  lines: Line[];
  loading: boolean;
  error: string;
}

/**
 * YouTube browser for the desktop build: search or paste a link, preview the
 * video, then download it as audio (for the karaoke track) or video (as the
 * background) with yt-dlp, and load it straight into the current project.
 * Community synced lyrics (Unison, Better Lyrics, BiniLyrics, LRCLIB) can be
 * searched, previewed against the playing video and imported as lyric lines.
 */
export function YouTubeDialog({
  onClose,
  onUseAudio,
  onUseVideo,
  onUseLyrics,
}: {
  onClose: () => void;
  onUseAudio: (file: File, source?: YtSource) => void;
  onUseVideo: (file: File, source?: YtSource) => void;
  onUseLyrics: (
    lines: Line[],
    meta: { title: string; artist: string; source: string; cover?: string },
  ) => void;
}) {
  const bridge = ytdlpBridge();
  const [probe, setProbe] = useState<YtProbe | null>(null);
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<YtEntry[]>([]);
  const [selected, setSelected] = useState<YtEntry | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState('');
  const [mode, setMode] = useState<'audio' | 'video'>('audio');
  const [audioFormat, setAudioFormat] = useState('mp3');
  const [videoFormat, setVideoFormat] = useState('mp4');
  const [quality, setQuality] = useState(1080);
  const [job, setJob] = useState<{ id: string; percent: number; status: string } | null>(null);
  const [done, setDone] = useState<YtDone | null>(null);
  const [using, setUsing] = useState(false);
  const [embedOrigin, setEmbedOrigin] = useState('');

  const [enabledSources, setEnabledSources] = useState<Record<LyricsSourceId, boolean>>({ ...ALL_SOURCES });
  const [lyricsText, setLyricsText] = useState('');
  const [finding, setFinding] = useState(false);
  const [candidates, setCandidates] = useState<LyricsCandidate[]>([]);
  const [reports, setReports] = useState<SourceReport[]>([]);
  const [lyricsError, setLyricsError] = useState('');
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const [yt, setYt] = useState({ time: 0, duration: 0, state: -1 });
  const [layout, setLayout] = useState<PreviewLayout>('video');
  const [backdrop, setBackdrop] = useState('');
  const [vq, setVq] = useState('auto');
  const [resumeAt, setResumeAt] = useState<{ time: number; play: boolean } | null>(null);
  const [stageEl, setStageEl] = useState<HTMLDivElement | null>(null);
  const [stageRect, setStageRect] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);

  const jobRef = useRef<string>('');
  const searchInput = useRef<HTMLInputElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const selectedIdRef = useRef('');
  const previewToken = useRef(0);

  useEffect(() => {
    selectedIdRef.current = selected?.id || '';
  }, [selected]);

  useEffect(() => {
    searchInput.current?.focus();
    if (!bridge) return;
    void bridge.probe().then(setProbe);
    void bridge.embedOrigin().then((result) => {
      if (result.ok && result.origin) setEmbedOrigin(result.origin);
    });
    const offProgress = bridge.onProgress((payload) => {
      if (payload.jobId !== jobRef.current) return;
      setJob({ id: payload.jobId, percent: payload.percent, status: payload.status });
    });
    const offDone = bridge.onDone((payload) => {
      if (payload.jobId !== jobRef.current) return;
      jobRef.current = '';
      setJob(null);
      setDone(payload);
      if (!payload.ok) setError(payload.error || 'Download failed.');
    });
    return () => {
      offProgress();
      offDone();
    };
  }, [bridge]);

  // The YouTube player reports its clock (and accepts commands) through
  // postMessage: either our loopback wrapper page or the direct embed.
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const fromWrapper = !!embedOrigin && event.origin === embedOrigin;
      const fromYouTube = !embedOrigin && event.origin === 'https://www.youtube.com';
      if (!fromWrapper && !fromYouTube) return;
      let data: unknown = event.data;
      if (typeof data === 'string') {
        try {
          data = JSON.parse(data);
        } catch {
          return;
        }
      }
      if (!data || typeof data !== 'object') return;
      const msg = data as Record<string, unknown>;
      if (msg.source === 'karaoke-yt') {
        if (msg.videoId && selectedIdRef.current && msg.videoId !== selectedIdRef.current) return;
        if (msg.type === 'time') {
          setYt((prev) => ({
            time: Number(msg.time) || 0,
            duration: Number(msg.duration) || prev.duration,
            state: typeof msg.state === 'number' && msg.state >= 0 ? msg.state : prev.state,
          }));
        } else if (msg.type === 'state' && typeof msg.state === 'number') {
          setYt((prev) => ({ ...prev, state: msg.state as number }));
        }
        return;
      }
      const info = msg.info as Record<string, unknown> | undefined;
      if ((msg.event === 'infoDelivery' || msg.event === 'initialDelivery') && info && typeof info === 'object') {
        setYt((prev) => ({
          time: info.currentTime != null ? Number(info.currentTime) || 0 : prev.time,
          duration: info.duration != null ? Number(info.duration) || prev.duration : prev.duration,
          state: info.playerState != null ? Number(info.playerState) : prev.state,
        }));
      } else if (msg.event === 'onStateChange' && typeof msg.info === 'number') {
        setYt((prev) => ({ ...prev, state: msg.info as number }));
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [embedOrigin]);

  // New video: clear the old lyrics results and prefill the lookup text.
  useEffect(() => {
    if (!selected) {
      setLyricsText('');
      setCandidates([]);
      setReports([]);
      setLyricsError('');
      setPreview(null);
      setYt({ time: 0, duration: 0, state: -1 });
      return;
    }
    setLyricsText(videoMeta({ title: selected.title, channel: selected.channel }).query);
    setCandidates([]);
    setReports([]);
    setLyricsError('');
    setPreview(null);
    setBackdrop('');
    previewToken.current++;
    setYt({ time: 0, duration: selected.duration || 0, state: -1 });
  }, [selected]);

  // A new video starts again at the default playback quality.
  useEffect(() => {
    setVq('auto');
    setResumeAt(null);
  }, [selected]);

  // While the preview shows the video (not the audio layout), the mounted
  // player is moved over the slot the preview reserves for it.
  const docked = !!preview && layout !== 'audio';

  useLayoutEffect(() => {
    if (!docked || !stageEl) {
      setStageRect(null);
      return;
    }
    const update = () => {
      const r = stageEl.getBoundingClientRect();
      const next = {
        left: Math.round(r.left),
        top: Math.round(r.top),
        width: Math.round(r.width),
        height: Math.round(r.height),
      };
      setStageRect((prev) =>
        prev &&
        prev.left === next.left &&
        prev.top === next.top &&
        prev.width === next.width &&
        prev.height === next.height
          ? prev
          : next,
      );
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(stageEl);
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [docked, stageEl, layout]);

  // The preview background follows the video: while it plays in the video
  // layout, grab a tiny frame of the player box every so often. The CSS blurs
  // it; the cover stays underneath as the fallback while paused or loading.
  const captureRect = layout === 'video' && preview && stageRect ? stageRect : null;
  const capturing = !!captureRect && yt.state === 1;
  useEffect(() => {
    if (!preview || layout !== 'video') setBackdrop('');
  }, [preview, layout]);
  useEffect(() => {
    if (!capturing || !bridge || !captureRect) return;
    let alive = true;
    let busy = false;
    const grab = async () => {
      if (busy) return;
      busy = true;
      try {
        const frame = await bridge.capture({
          x: captureRect.left,
          y: captureRect.top,
          width: captureRect.width,
          height: captureRect.height,
        });
        if (alive && frame?.ok && frame.data) setBackdrop(frame.data);
      } catch {
        /* keep the last frame */
      } finally {
        busy = false;
      }
    };
    void grab();
    const timer = window.setInterval(() => void grab(), 650);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bridge, capturing, captureRect?.left, captureRect?.top, captureRect?.width, captureRect?.height]);

  const pingPlayer = useCallback(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    if (embedOrigin) {
      win.postMessage({ source: 'karaoke-host', type: 'refresh' }, embedOrigin);
    } else {
      try {
        win.postMessage(
          JSON.stringify({ event: 'listening', id: 'karaoke', channel: 'widget' }),
          'https://www.youtube.com',
        );
      } catch {
        /* iframe not ready */
      }
    }
  }, [embedOrigin]);

  const playerCommand = useCallback(
    (func: 'playVideo' | 'pauseVideo' | 'seekTo', time?: number) => {
      const win = iframeRef.current?.contentWindow;
      if (!win) return;
      if (embedOrigin) {
        win.postMessage({ source: 'karaoke-host', type: 'command', func, time }, embedOrigin);
      } else {
        try {
          win.postMessage(
            JSON.stringify({
              event: 'command',
              func,
              args: func === 'seekTo' ? [Number(time) || 0, true] : [],
              id: 'karaoke',
              channel: 'widget',
            }),
            'https://www.youtube.com',
          );
        } catch {
          /* iframe not ready */
        }
      }
    },
    [embedOrigin],
  );

  const seekPlayer = useCallback(
    (time: number) => {
      const next = Math.max(0, time);
      playerCommand('seekTo', next);
      setYt((prev) => ({ ...prev, time: next }));
    },
    [playerCommand],
  );

  const togglePlay = useCallback(() => {
    const playing = yt.state === 1;
    playerCommand(playing ? 'pauseVideo' : 'playVideo');
  }, [playerCommand, yt.state]);

  const changeQuality = useCallback(
    (next: string) => {
      if (next === vq) return;
      // Reload the player at the new quality, starting again where it was.
      setResumeAt({ time: Math.max(0, yt.time), play: yt.state === 1 });
      setVq(next);
    },
    [vq, yt.time, yt.state],
  );

  const search = useCallback(async () => {
    const text = query.trim();
    if (!text || !bridge) return;
    setSearching(true);
    setError('');
    setItems([]);
    setSelected(null);
    setDone(null);
    try {
      const result = await bridge.search({ query: text, count: 15 });
      if (!result.ok || !result.items) setError(result.error || 'No results.');
      else {
        setItems(result.items);
        setSelected(result.items[0]);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Search failed.');
    } finally {
      setSearching(false);
    }
  }, [bridge, query]);

  const startDownload = useCallback(async () => {
    if (!bridge || !selected || job) return;
    setError('');
    setDone(null);
    const format = mode === 'audio' ? audioFormat : videoFormat;
    try {
      const result = await bridge.download({
        url: `https://www.youtube.com/watch?v=${selected.id}`,
        mode,
        format,
        height: quality,
        source: sourceOf(selected),
      });
      if (!result.ok || !result.jobId) {
        setError(result.error || 'Could not start the download.');
        return;
      }
      jobRef.current = result.jobId;
      setJob({ id: result.jobId, percent: 0, status: 'Starting…' });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start the download.');
    }
  }, [bridge, selected, job, mode, audioFormat, videoFormat, quality]);

  const cancelDownload = useCallback(() => {
    if (bridge && job) void bridge.cancel(job.id);
  }, [bridge, job]);

  const loadIntoProject = useCallback(
    async (kind: 'audio' | 'video') => {
      if (!bridge || !done?.path) return;
      setUsing(true);
      setError('');
      try {
        const result = await bridge.readFile(done.path);
        if (!result.ok || !result.data || !result.name) {
          setError(result.error || 'Could not read the downloaded file.');
          return;
        }
        const file = base64ToFile(result.data, result.name, result.mime || 'application/octet-stream');
        // Use the link saved with this download (the user may have clicked
        // another search result while it was downloading).
        const source = done.source ?? (selected ? sourceOf(selected) : undefined);
        if (kind === 'audio') onUseAudio(file, source);
        else onUseVideo(file, source);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not read the downloaded file.');
      } finally {
        setUsing(false);
      }
    },
    [bridge, done, selected, onUseAudio, onUseVideo],
  );

  /* ------------------------------------------------------------- lyrics */

  const findLyricsNow = useCallback(async () => {
    if (!selected || finding) return;
    const sources = LYRICS_SOURCES.map((s) => s.id).filter((id) => enabledSources[id]);
    if (!sources.length) {
      setLyricsError('Pick at least one lyrics source.');
      return;
    }
    setFinding(true);
    setLyricsError('');
    setCandidates([]);
    setReports([]);
    try {
      const result = await findLyrics(
        {
          videoId: selected.id,
          title: selected.title,
          channel: selected.channel,
          duration: selected.duration,
          query: lyricsText,
        },
        sources,
      );
      setCandidates(result.candidates);
      setReports(result.reports);
      if (!result.candidates.length) setLyricsError('No lyrics found. Edit the song / artist text and try again.');
    } catch (e) {
      setLyricsError(e instanceof Error ? e.message : 'Lyrics search failed.');
    } finally {
      setFinding(false);
    }
  }, [selected, finding, enabledSources, lyricsText]);

  const openCandidate = useCallback(
    async (candidate: LyricsCandidate) => {
    const token = ++previewToken.current;
    // Distributor / topic tracks have no real video: start in the music layout.
    const channel = selected?.channel || '';
    const audioOnly =
      /(?:^|[\s\-–—])topic$/i.test(channel) || /\bart\s*track\b/i.test(selected?.title || '');
    setLayout(audioOnly ? 'audio' : 'video');
    setPreview({ candidate, lines: [], loading: true, error: '' });
    try {
      const text = await loadCandidateText(candidate);
      if (token !== previewToken.current) return;
      if (!text.trim()) throw new Error('That source did not return lyrics text.');
      const lines = candidateToLines(candidate, text);
      if (!lines.length) throw new Error('Could not read the lyrics in that result.');
      setPreview({ candidate, lines, loading: false, error: '' });
    } catch (e) {
      if (token !== previewToken.current) return;
      setPreview({
        candidate,
        lines: [],
        loading: false,
        error: e instanceof Error ? e.message : 'Could not load those lyrics.',
      });
    }
    },
    [selected],
  );

  const closePreview = useCallback(() => {
    previewToken.current++;
    setPreview(null);
    setBackdrop('');
  }, []);

  const importPreview = useCallback(() => {
    if (!preview || !preview.lines.length) return;
    const c = preview.candidate;
    onUseLyrics(preview.lines, {
      title: c.title || selected?.title || '',
      artist: c.artist || selected?.channel || '',
      source: c.sourceName,
      cover: selected ? selected.thumbnail || youtubeCoverUrl(selected.id) : '',
    });
  }, [preview, selected, onUseLyrics]);

  const isAudio = mode === 'audio';
  const playerParams: string[] = [];
  if (vq !== 'auto') playerParams.push(`vq=${vq}`);
  const startAt = resumeAt ? Math.floor(resumeAt.time) : 0;
  if (startAt > 0) playerParams.push(`start=${startAt}`);
  if (resumeAt?.play) playerParams.push('autoplay=1');
  const playerSrc = selected
    ? embedOrigin
      ? `${embedOrigin}/youtube/${selected.id}${playerParams.length ? `?${playerParams.join('&')}` : ''}`
      : `https://www.youtube.com/embed/${selected.id}?rel=0&enablejsapi=1&playsinline=1${
          window.location.origin && window.location.origin !== 'null'
            ? `&origin=${encodeURIComponent(window.location.origin)}`
            : ''
        }${playerParams.map((p) => `&${p}`).join('')}`
    : '';

  return (
    <div
      className="overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="dialog yt-dialog">
        <h2>Browse YouTube</h2>

        <div className="yt-body">
          <div className="yt-search">
            <input
              ref={searchInput}
              value={query}
              placeholder="Search YouTube, or paste a video / playlist link…"
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void search();
              }}
            />
            <button className="primary" disabled={searching || !bridge} onClick={() => void search()}>
              {searching ? 'Searching…' : 'Search'}
            </button>
          </div>

          {!bridge && (
            <div className="yt-note">
              Browsing YouTube works in the desktop app, where it can download with yt-dlp. In the browser
              build, use <b>Import audio</b> / <b>Import video</b> with a file you already have.
            </div>
          )}

          {bridge && probe && !probe.available && (
            <div className="yt-note warn">
              <div>
                yt-dlp was not found on this computer. Install it with{' '}
                <code>pip install -U yt-dlp</code> (or download yt-dlp.exe), then pick it here.
              </div>
              <button
                onClick={async () => {
                  const result = await bridge.choose();
                  if (result.ok) setProbe(await bridge.probe());
                }}
              >
                Choose yt-dlp.exe…
              </button>
            </div>
          )}

          <div className="yt-grid">
            <div className="yt-results">
              {items.map((entry) => (
                <button
                  key={entry.id}
                  className={`yt-row ${selected?.id === entry.id ? 'on' : ''}`}
                  onClick={() => {
                    setSelected(entry);
                    setDone(null);
                  }}
                  onDoubleClick={() => {
                    setSelected(entry);
                    void startDownload();
                  }}
                >
                  <img src={entry.thumbnail} alt="" loading="lazy" />
                  <span className="yt-row-text">
                    <b>{entry.title}</b>
                    <small>
                      {entry.channel}
                      {entry.duration ? ` · ${formatDuration(entry.duration)}` : ''}
                      {entry.views ? ` · ${formatViews(entry.views)}` : ''}
                    </small>
                  </span>
                </button>
              ))}
              {!items.length && !searching && (
                <div className="yt-empty">
                  Search for a song, or paste a link. Double-click a result to download with the current
                  settings.
                </div>
              )}
            </div>

            <div className="yt-side">
              {selected ? (
                <>
                  <div
                    className={`yt-player${docked ? ` lp-docked lp-dock-${layout}` : ''}`}
                    style={docked && stageRect ? stageRect : undefined}
                  >
                    <iframe
                      ref={iframeRef}
                      key={selected.id}
                      title={selected.title}
                      src={playerSrc}
                      allow="accelerometer; autoplay; encrypted-media; picture-in-picture"
                      referrerPolicy="strict-origin-when-cross-origin"
                      allowFullScreen
                      onLoad={() => {
                        pingPlayer();
                        window.setTimeout(pingPlayer, 700);
                        window.setTimeout(pingPlayer, 2200);
                      }}
                    />
                  </div>
                  <div className="yt-title">{selected.title}</div>
                  <div className="yt-meta">
                    {selected.channel}
                    {selected.duration ? ` · ${formatDuration(selected.duration)}` : ''}
                  </div>

                  <div className="yt-options">
                    <label className="chk">
                      <input
                        type="radio"
                        name="yt-mode"
                        checked={isAudio}
                        onChange={() => setMode('audio')}
                      />
                      Audio (karaoke track)
                    </label>
                    <label className="chk">
                      <input
                        type="radio"
                        name="yt-mode"
                        checked={!isAudio}
                        onChange={() => setMode('video')}
                      />
                      Video (background)
                    </label>
                    <label className="yt-field">
                      <span>Format</span>
                      <select
                        value={isAudio ? audioFormat : videoFormat}
                        onChange={(e) =>
                          isAudio ? setAudioFormat(e.target.value) : setVideoFormat(e.target.value)
                        }
                      >
                        {(isAudio ? AUDIO_FORMATS : VIDEO_FORMATS).map((f) => (
                          <option key={f} value={f}>
                            {f.toUpperCase()}
                          </option>
                        ))}
                      </select>
                    </label>
                    {!isAudio && (
                      <label className="yt-field">
                        <span>Quality</span>
                        <select value={quality} onChange={(e) => setQuality(Number(e.target.value))}>
                          {QUALITIES.map(([label, value]) => (
                            <option key={label} value={value}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </div>

                  {job ? (
                    <div className="yt-download">
                      <div className="progress">
                        <div style={{ width: `${Math.max(0, Math.min(100, job.percent))}%` }} />
                      </div>
                      <div className="yt-download-line">
                        <span className="muted">
                          {job.status} {job.percent >= 0 ? `${job.percent}%` : ''}
                        </span>
                        <button onClick={cancelDownload}>Cancel</button>
                      </div>
                    </div>
                  ) : (
                    <button className="primary yt-dl" onClick={() => void startDownload()}>
                      ⬇ Download {isAudio ? audioFormat.toUpperCase() : `${videoFormat.toUpperCase()} · ${quality}p`}
                    </button>
                  )}

                  {done?.ok && (
                    <div className="yt-done">
                      <div className="yt-saved">
                        Saved to Downloads: <b>{done.name}</b>
                      </div>
                      <div className="row">
                        <button disabled={using} onClick={() => void loadIntoProject('audio')}>
                          {using ? 'Loading…' : 'Use as audio'}
                        </button>
                        <button disabled={using} onClick={() => void loadIntoProject('video')}>
                          {using ? 'Loading…' : 'Use as background video'}
                        </button>
                        <button className="ghost" onClick={() => done.path && void bridge?.reveal(done.path)}>
                          Open folder
                        </button>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="yt-empty side">Pick a result to preview and download it.</div>
              )}
            </div>
          </div>

          {selected && (
            <div className="yt-lyrics">
              <div className="yt-lyrics-head">
                <b>Community synced lyrics</b>
                <div className="yt-src-chips">
                  {LYRICS_SOURCES.map((s) => (
                    <button
                      key={s.id}
                      className={`yt-chip ${enabledSources[s.id] ? 'on' : ''}`}
                      aria-pressed={enabledSources[s.id]}
                      onClick={() =>
                        setEnabledSources((prev) => ({ ...prev, [s.id]: !prev[s.id] }))
                      }
                    >
                      {s.name}
                    </button>
                  ))}
                </div>
              </div>
              <div className="yt-lyrics-search">
                <input
                  value={lyricsText}
                  placeholder="Song or artist to look up…"
                  onChange={(e) => setLyricsText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void findLyricsNow();
                  }}
                />
                <button className="primary" disabled={finding} onClick={() => void findLyricsNow()}>
                  {finding ? 'Searching lyrics…' : 'Find lyrics'}
                </button>
              </div>

              {reports.length > 0 && (
                <div className="yt-lyrics-reports">
                  {reports.map((r) => (
                    <span key={r.id} className={`yt-report ${r.count ? 'ok' : 'miss'}`}>
                      {`${r.name}: ${r.count ? `${r.count} result${r.count === 1 ? '' : 's'}` : r.error || 'No match'}`}
                    </span>
                  ))}
                </div>
              )}

              {candidates.length > 0 && (
                <div className="yt-lyrics-list">
                  {candidates.map((c) => (
                    <button key={c.key} className="yt-lyr-row" onClick={() => void openCandidate(c)}>
                      <span className={`yt-badge src-${c.source}`}>{c.sourceName}</span>
                      <span className="yt-lyr-text">
                        <b>{c.title || '(untitled)'}</b>
                        <small>
                          {[c.artist, c.album, c.duration ? formatDuration(c.duration) : '']
                            .filter(Boolean)
                            .join(' · ')}
                        </small>
                      </span>
                      <span className="yt-badge sync">{c.syncLabel}</span>
                      {c.confidence && <span className="yt-badge conf">{c.confidence}</span>}
                      <span className="yt-lyr-go">Preview ▸</span>
                    </button>
                  ))}
                </div>
              )}

              {lyricsError && <div className="yt-error">{lyricsError}</div>}

              {!candidates.length && !reports.length && !finding && !lyricsError && (
                <div className="yt-lyrics-hint">
                  Optional: get community synced lyrics for this video from Unison, Better Lyrics,
                  BiniLyrics or LRCLIB, preview them over the YouTube player and import them into the
                  project.
                </div>
              )}
            </div>
          )}

          {error && <div className="yt-error">{error}</div>}
        </div>

        <div className="foot">
          <button onClick={onClose}>Close</button>
        </div>
      </div>

      {preview && selected && (
        <LyricsPreview
          candidate={preview.candidate}
          fallbackTitle={selected.title}
          fallbackArtist={selected.channel}
          coverUrl={coverOf(selected)}
          lines={preview.lines}
          loading={preview.loading}
          error={preview.error}
          time={yt.time}
          duration={yt.duration || selected.duration || 0}
          playing={yt.state === 1}
          onSeek={seekPlayer}
          onTogglePlay={togglePlay}
          onImport={importPreview}
          onClose={closePreview}
          layout={layout}
          onLayout={setLayout}
          quality={vq}
          onQuality={changeQuality}
          playerAnchor={setStageEl}
          wordSync={
            preview.candidate.syncLabel === 'Word sync' ||
            preview.candidate.syncLabel === 'Syllable sync'
          }
          backdrop={backdrop}
        />
      )}
    </div>
  );
}
