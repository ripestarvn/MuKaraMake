import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { Line } from '../types';
import { alignWords } from '../lib/parsers';
import { stripRuby } from '../lib/japanese';
import { LYRICS_SOURCES, type LyricsCandidate } from '../lib/lyricsSources';
import { formatDuration, youtubeCoverCandidates } from '../lib/ytdlp';

/** How the lyrics sit around the playing YouTube video. */
export type PreviewLayout = 'video' | 'subtitle' | 'audio';

/** Playback quality of the embedded YouTube player (maps to the `vq` parameter). */
export const PREVIEW_QUALITIES: { value: string; label: string }[] = [
  { value: 'auto', label: 'Auto' },
  { value: 'hd1080', label: '1080p' },
  { value: 'hd720', label: '720p' },
  { value: 'large', label: '480p' },
  { value: 'medium', label: '360p' },
];

const LAYOUTS: { id: PreviewLayout; label: string }[] = [
  { id: 'video', label: 'Video + lyrics' },
  { id: 'subtitle', label: 'Subtitles' },
  { id: 'audio', label: 'Music player' },
];

export interface LyricsPreviewProps {
  candidate: LyricsCandidate | null;
  fallbackTitle: string;
  fallbackArtist: string;
  coverUrl: string;
  lines: Line[];
  loading: boolean;
  error: string;
  /** Current YouTube player time in seconds. */
  time: number;
  /** YouTube player duration in seconds. */
  duration: number;
  playing: boolean;
  onSeek: (time: number) => void;
  onTogglePlay: () => void;
  onImport: () => void;
  onClose: () => void;
  importing?: boolean;
  layout: PreviewLayout;
  onLayout: (layout: PreviewLayout) => void;
  quality: string;
  onQuality: (quality: string) => void;
  /** Anchor that the mounted YouTube player is moved over while the preview is open. */
  playerAnchor: (el: HTMLDivElement | null) => void;
  /** True when the words carry their own timing, so the text can fill like karaoke. */
  wordSync?: boolean;
  /** Latest small frame of the playing video (data URL), blurred into the background. */
  backdrop?: string;
}

/**
 * One lyric line. On the active line of a word-synced result, each syllable is
 * painted from left to right (white fill clipped by its own timing). Line-sync
 * results simply light the whole line through the CSS class.
 */
function LineText({
  line,
  active,
  clock,
  wordSync,
}: {
  line: Line;
  active: boolean;
  clock: number;
  wordSync: boolean;
}) {
  const base = stripRuby(line.text);
  if (!active || !wordSync || line.words.length < 2) return <>{base}</>;
  const aligned = alignWords(
    base,
    line.words.map((w) => stripRuby(w.text)),
  );
  if (!aligned) return <>{base}</>;
  const parts: ReactNode[] = [];
  const words = line.words;
  words.forEach((w, wi) => {
    if (aligned.gaps[wi]) parts.push(<span key={`g${wi}`}>{aligned.gaps[wi]}</span>);
    const nextStart = wi + 1 < words.length ? words[wi + 1].start : line.end;
    const from = Number.isFinite(w.start) ? w.start : line.start;
    const to = Math.max(from + 0.05, Number.isFinite(w.end) ? w.end : nextStart);
    const paint = Math.max(0, Math.min(1, (clock - from) / (to - from)));
    parts.push(
      <span key={`w${wi}`} className="lp-w" style={{ '--p': paint } as CSSProperties}>
        <span className="lp-w-base">{stripRuby(w.text)}</span>
        <span className="lp-w-fill" aria-hidden>
          {stripRuby(w.text)}
        </span>
      </span>,
    );
  });
  if (aligned.tail) parts.push(<span key="tail">{aligned.tail}</span>);
  return <>{parts}</>;
}

/**
 * Full-window lyric preview for the YouTube browser. It follows three
 * playback styles:
 *  - video:    the YouTube video on the left, title and scrolling lyrics on the right;
 *  - subtitle: the YouTube video fills the window, three lyric lines sit at the bottom;
 *  - audio:    blurred cover background, cover and progress on the left, lyrics on the right.
 * The clock and the sound come from the YouTube player already mounted in the
 * dialog behind this overlay; the player is moved over the anchor slot.
 */
export function LyricsPreview({
  candidate,
  fallbackTitle,
  fallbackArtist,
  coverUrl,
  lines,
  loading,
  error,
  time,
  duration,
  playing,
  onSeek,
  onTogglePlay,
  onImport,
  onClose,
  importing = false,
  layout,
  onLayout,
  quality,
  onQuality,
  playerAnchor,
  wordSync = false,
  backdrop = '',
}: LyricsPreviewProps) {
  const [cover, setCover] = useState(coverUrl);
  const [drag, setDrag] = useState<number | null>(null);
  const viewRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const [shift, setShift] = useState(0);

  useEffect(() => {
    setCover(coverUrl);
  }, [coverUrl]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // Smooth clock: the player reports time in bursts, so advance it locally
  // while it is playing and snap back each time a fresh time arrives. A short
  // lead covers the delay of the reported clock so the paint stays on the beat.
  const [clock, setClock] = useState(time);
  const baseRef = useRef({ time, at: Date.now() });
  useEffect(() => {
    baseRef.current = { time, at: Date.now() };
    setClock(time);
  }, [time]);
  useEffect(() => {
    if (!playing) {
      setClock(baseRef.current.time);
      return;
    }
    const timer = window.setInterval(() => {
      const base = baseRef.current;
      setClock(base.time + (Date.now() - base.at) / 1000);
    }, 50);
    return () => window.clearInterval(timer);
  }, [playing]);

  const synced = !candidate || candidate.format !== 'plain';
  const total = duration > 0 ? duration : candidate?.duration || 0;
  const current = drag ?? (total > 0 ? Math.min(clock, total) : clock);
  const lyricClock = clock + (playing ? 0.12 : 0);

  const active = useMemo(() => {
    if (!synced || !lines.length) return -1;
    let idx = -1;
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].start <= lyricClock) idx = i;
      else break;
    }
    return idx;
  }, [lines, synced, lyricClock]);

  useEffect(() => {
    const view = viewRef.current;
    const inner = innerRef.current;
    if (!view || !inner) return;
    const measure = () => {
      const el = active >= 0 ? inner.querySelector<HTMLElement>(`[data-line="${active}"]`) : null;
      if (el) {
        const center = el.offsetTop + el.offsetHeight / 2;
        setShift(view.clientHeight * 0.46 - center);
      } else {
        setShift(synced ? view.clientHeight * 0.46 : 0);
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(view);
    return () => ro.disconnect();
  }, [active, lines, loading, error, synced, layout]);

  const title = candidate?.title || fallbackTitle || 'YouTube';
  const metaParts = [candidate?.artist || fallbackArtist, candidate?.album].filter(Boolean);
  const sourceHome = candidate
    ? LYRICS_SOURCES.find((s) => s.id === candidate.source)?.home || '#'
    : '#';

  const changeCover = () => {
    setCover((cur) => {
      const list = youtubeCoverCandidates(cur);
      const at = list.indexOf(cur);
      if (at >= 0 && at + 1 < list.length) return list[at + 1];
      return list[list.length - 1] || cur;
    });
  };

  const transport = (
    <div className="lp-progress">
      <input
        className="lp-range"
        type="range"
        min={0}
        max={Math.max(1, total || 1)}
        step={0.1}
        value={Math.max(0, Math.min(Math.max(1, total || 1), current))}
        aria-label="Seek"
        onChange={(e) => setDrag(Number(e.target.value))}
        onPointerUp={() => {
          if (drag != null) {
            onSeek(drag);
            setDrag(null);
          }
        }}
        onKeyUp={() => {
          if (drag != null) {
            onSeek(drag);
            setDrag(null);
          }
        }}
      />
      <div className="lp-times">
        <span>{formatDuration(current)}</span>
        <span>{formatDuration(total)}</span>
      </div>
    </div>
  );

  const playButton = (extra = '') => (
    <button
      className={`lp-play${extra}`}
      onClick={onTogglePlay}
      title={playing ? 'Pause' : 'Play'}
      aria-label={playing ? 'Pause' : 'Play'}
    >
      {playing ? '❚❚' : '▶'}
    </button>
  );

  const lyricColumn = (
    <>
      <div className="lp-heading">
        <div className="lp-title">{title}</div>
        {metaParts.length > 0 && <div className="lp-meta">{metaParts.join(' · ')}</div>}
      </div>

      {layout === 'audio' && (
        <div className="lp-note-mark" aria-hidden>
          ♪
        </div>
      )}

      <div className="lp-lines" ref={viewRef}>
        {loading ? (
          <div className="lp-state">
            <span className="lp-note">♪</span>
            <span>Loading lyrics…</span>
          </div>
        ) : error ? (
          <div className="lp-state err">{error}</div>
        ) : !lines.length ? (
          <div className="lp-state">
            <span className="lp-note">♪</span>
            <span>No lyrics to preview.</span>
          </div>
        ) : (
          <div
            className="lp-lines-inner"
            ref={innerRef}
            style={{ transform: `translateY(${shift}px)` }}
          >
            {lines.map((line, i) => (
              <p
                key={line.id}
                data-line={i}
                className={
                  'lp-line' +
                  (i === active ? ' active' : '') +
                  (active >= 0 && i === active + 1 ? ' next' : '') +
                  (synced ? ' clickable' : '')
                }
                onClick={() => {
                  if (synced) onSeek(line.start);
                }}
                title={synced ? 'Jump to this line' : undefined}
              >
                <LineText line={line} active={i === active} clock={lyricClock} wordSync={wordSync} />
              </p>
            ))}
          </div>
        )}
      </div>

      <div className="lp-credit">
        {candidate &&
          (candidate.source === 'unison' && candidate.attribution ? (
            <>
              Lyrics from{' '}
              <a
                href={`https://unison.betterlyrics.org/song/${candidate.attribution.videoId}`}
                target="_blank"
                rel="noreferrer"
              >
                Unison
              </a>
              {candidate.attribution.submitter && (
                <>
                  {' · submitted by '}
                  <a
                    href={
                      candidate.attribution.submitterKey
                        ? `https://unison.betterlyrics.org/curator/${candidate.attribution.submitterKey}`
                        : 'https://unison.betterlyrics.org/curators'
                    }
                    target="_blank"
                    rel="noreferrer"
                  >
                    {candidate.attribution.submitter}
                  </a>
                </>
              )}
            </>
          ) : (
            <>
              Lyrics from{' '}
              <a href={sourceHome} target="_blank" rel="noreferrer">
                {candidate.sourceName}
              </a>
            </>
          ))}
      </div>
    </>
  );

  return (
    <div className={`lp-overlay lp-layout-${layout}`} role="dialog" aria-label="Lyrics preview">
      {layout !== 'subtitle' && (
        <>
          <div className="lp-bg" style={{ backgroundImage: cover ? `url("${cover}")` : undefined }} />
          {backdrop && (
            <img className="lp-bg lp-bg-live" src={backdrop} alt="" draggable={false} aria-hidden />
          )}
          <div className="lp-shade" />
        </>
      )}

      <header className="lp-head">
        <button className="lp-back" onClick={onClose}>
          ← Browse YouTube
        </button>
        <div className="lp-head-right">
          <div className="lp-layouts" role="group" aria-label="Preview layout">
            {LAYOUTS.map((m) => (
              <button
                key={m.id}
                className={`lp-layout-btn${layout === m.id ? ' on' : ''}`}
                aria-pressed={layout === m.id}
                onClick={() => onLayout(m.id)}
              >
                {m.label}
              </button>
            ))}
          </div>
          {layout !== 'audio' && (
            <label className="lp-quality">
              <span>Resolution</span>
              <select value={quality} onChange={(e) => onQuality(e.target.value)}>
                {PREVIEW_QUALITIES.map((q) => (
                  <option key={q.value} value={q.value}>
                    {q.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          {candidate && (
            <span className="lp-chip">{`${candidate.sourceName} · ${candidate.syncLabel}`}</span>
          )}
          <button
            className="primary lp-import"
            disabled={loading || !lines.length || !!error || importing}
            onClick={onImport}
          >
            {importing ? 'Importing…' : 'Use these lyrics'}
          </button>
        </div>
      </header>

      {layout === 'subtitle' ? (
        <div className="lp-sub-anchor" ref={playerAnchor} />
      ) : layout === 'video' ? (
        <main className="lp-video-main">
          <div className="lp-video-box" ref={playerAnchor} />
          <section className="lp-right lp-video-side">
            {lyricColumn}
            <div className="lp-video-transport">
              {playButton(' sm')}
              {transport}
            </div>
          </section>
        </main>
      ) : (
        <main className="lp-main">
          <aside className="lp-side">
            <div className="lp-cover">
              {cover ? (
                <img src={cover} alt="" draggable={false} onError={changeCover} />
              ) : (
                <div className="lp-cover-fallback">♪</div>
              )}
            </div>
            {transport}
            {playButton()}
          </aside>
          <section className="lp-right">{lyricColumn}</section>
        </main>
      )}

      {layout === 'subtitle' &&
        createPortal(
          <div className="lp-subs">
            {loading ? (
              <div className="lp-subs-side">Loading lyrics…</div>
            ) : error ? (
              <div className="lp-subs-side err">{error}</div>
            ) : lines.length > 0 ? (
              <>
                {active > 0 && (
                  <div className="lp-subs-side prev">
                    <LineText line={lines[active - 1]} active={false} clock={lyricClock} wordSync={wordSync} />
                  </div>
                )}
                {active >= 0 ? (
                  <div className="lp-subs-cur">
                    <LineText line={lines[active]} active clock={lyricClock} wordSync={wordSync} />
                  </div>
                ) : (
                  <div className="lp-subs-cur dim">{stripRuby(lines[0].text)}</div>
                )}
                {active >= 0 && active + 1 < lines.length && (
                  <div className="lp-subs-side next">{stripRuby(lines[active + 1].text)}</div>
                )}
              </>
            ) : (
              <div className="lp-subs-side">No lyrics to preview.</div>
            )}
          </div>,
          document.body,
        )}
    </div>
  );
}
