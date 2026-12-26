import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  autoSyncBridge,
  buildAutoSync,
  type AutoSyncDone,
  type AutoSyncMode,
  type AutoSyncOutcome,
  type AutoSyncProbe,
} from '../lib/autoSync';
import { t } from '../lib/i18n';
import { formatTime } from '../lib/utils';
import type { Line } from '../types';

const LANGUAGES: { id: string; label: string }[] = [
  { id: 'vi', label: 'Tiếng Việt' },
  { id: 'en', label: 'English' },
  { id: 'auto', label: 'Auto detect' },
];

/** A model that is already on this computer is tried first, best one first. */
function bestModel(probe: AutoSyncProbe): string {
  const installed = new Set(probe.models.filter((m) => m.installed).map((m) => m.id));
  for (const id of ['medium', 'small', 'base', 'tiny']) {
    if (installed.has(id)) return id;
  }
  return 'small';
}

/**
 * AI auto sync: the speech engine on this computer listens to the loaded track.
 * Two ways: paste lyrics that need timing, or turn the sung audio into lyrics.
 */
export function AutoSyncDialog({
  audio,
  audioName,
  lyricsText,
  duration,
  onClose,
  onApply,
}: {
  /** Data URL of the loaded track, or '' when no audio is open. */
  audio: string;
  audioName: string;
  /** Current lyric lines, offered as the text to sync. */
  lyricsText: string;
  duration: number;
  onClose: () => void;
  onApply: (lines: Line[]) => void;
}) {
  const bridge = useMemo(() => autoSyncBridge(), []);
  const [probe, setProbe] = useState<AutoSyncProbe | null>(null);
  const [mode, setMode] = useState<AutoSyncMode>(lyricsText.trim() ? 'sync' : 'transcribe');
  const [text, setText] = useState(lyricsText);
  const [model, setModel] = useState('');
  const [language, setLanguage] = useState('vi');
  const [job, setJob] = useState<{ id: string; percent: number; stage: string } | null>(null);
  const [outcome, setOutcome] = useState<{ mode: AutoSyncMode; result: AutoSyncOutcome } | null>(null);
  const [error, setError] = useState('');
  const jobRef = useRef('');
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const textRef = useRef(text);
  textRef.current = text;
  const durationRef = useRef(duration);
  durationRef.current = duration;

  useEffect(() => {
    if (!bridge) return;
    void bridge.probe().then((result) => {
      setProbe(result);
      setModel((current) => current || bestModel(result));
    });
    const offProgress = bridge.onProgress((payload) => {
      if (payload.jobId !== jobRef.current) return;
      setJob({ id: payload.jobId, percent: payload.percent, stage: payload.stage });
    });
    const offDone = bridge.onDone((payload: AutoSyncDone) => {
      if (payload.jobId !== jobRef.current) return;
      jobRef.current = '';
      setJob(null);
      if (!payload.ok) {
        if (!payload.canceled) setError(payload.error || 'AI sync failed.');
        return;
      }
      try {
        const result = buildAutoSync(
          modeRef.current,
          textRef.current,
          payload.result ?? { segments: [] },
          durationRef.current,
        );
        if (!result.lines.length || (modeRef.current === 'sync' && result.stats.matched === 0)) {
          setError(
            modeRef.current === 'sync'
              ? 'AI could not match any lyric word to the audio. Check that the audio matches the lyrics, or use Audio → text instead.'
              : 'The AI did not hear any words in this audio.',
          );
          return;
        }
        setOutcome({ mode: modeRef.current, result });
      } catch (e) {
        setError(e instanceof Error ? e.message : 'The AI result could not be read.');
      }
    });
    return () => {
      offProgress();
      offDone();
    };
  }, [bridge]);

  const start = useCallback(async () => {
    if (!bridge || !audio || !model || job) return;
    if (mode === 'sync' && !text.trim()) {
      setError('Nothing to sync yet. Paste the lyrics first.');
      return;
    }
    setError('');
    setOutcome(null);
    try {
      const res = await bridge.start({ audio, name: audioName || 'audio.mp3', model, language });
      if (!res.ok || !res.jobId) {
        setError(res.error || 'Could not start the AI sync.');
        return;
      }
      jobRef.current = res.jobId;
      setJob({ id: res.jobId, percent: 0, stage: 'Starting…' });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start the AI sync.');
    }
  }, [bridge, audio, audioName, model, language, mode, text, job]);

  const chooseEngine = useCallback(async () => {
    if (!bridge) return;
    const res = await bridge.choose();
    if (res.ok && res.probe) {
      setProbe(res.probe);
      setModel((current) => current || bestModel(res.probe as AutoSyncProbe));
      setError('');
    } else if (!res.canceled && res.error) {
      setError(res.error);
    }
  }, [bridge]);

  const pickMode = (next: AutoSyncMode) => {
    if (job) return;
    setMode(next);
    setOutcome(null);
    setError('');
  };

  const canStart = !!bridge && !!audio && !!model && !job;
  const stats = outcome?.result.stats;

  return (
    <div
      className="overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="dialog" style={{ width: 640 }}>
        <h2>AI auto sync lyrics</h2>
        <div className="body">
          {!bridge && (
            <div className="yt-note">
              AI lyric sync works in the desktop app, where it can run the speech engine on this machine.
            </div>
          )}

          {bridge && !audio && (
            <div className="yt-note">Load an audio track first, then come back to sync the lyrics.</div>
          )}

          {bridge && (
            <>
              <div className="row">
                <button
                  className={mode === 'sync' ? 'primary' : ''}
                  disabled={!!job}
                  onClick={() => pickMode('sync')}
                >
                  Paste lyrics to sync
                </button>
                <button
                  className={mode === 'transcribe' ? 'primary' : ''}
                  disabled={!!job}
                  onClick={() => pickMode('transcribe')}
                >
                  Audio → text
                </button>
              </div>

              {mode === 'sync' ? (
                <>
                  <div className="muted">
                    Paste the lyrics, one line per row. The AI listens to the audio and puts every word on its time.
                  </div>
                  <textarea
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    placeholder={'Line one\nLine two\nLine three'}
                    spellCheck={false}
                    disabled={!!job}
                    style={{ minHeight: 150 }}
                  />
                </>
              ) : (
                <div className="muted">
                  The AI listens to the audio and writes the timed lyrics for you. Use it when you have no lyrics
                  text yet.
                </div>
              )}

              {probe && (
                <>
                  {probe.ok ? (
                    <div className="muted">
                      Speech engine: <b>{probe.engineName}</b>
                    </div>
                  ) : (
                    <div className="yt-note warn">
                      <span>
                        No speech engine was found. Install Subtitle Edit (its Whisper tool, faster-whisper-xxl.exe) or
                        choose the .exe here.
                      </span>
                    </div>
                  )}
                  <div className="row">
                    <label className="yt-field">
                      <span>Model</span>
                      <select value={model} onChange={(e) => setModel(e.target.value)} disabled={!!job || !probe.models.length}>
                        {probe.models.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label} · {m.installed ? 'installed' : 'download'} {m.size}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="yt-field">
                      <span>Language</span>
                      <select value={language} onChange={(e) => setLanguage(e.target.value)} disabled={!!job}>
                        {LANGUAGES.map((l) => (
                          <option key={l.id} value={l.id}>
                            {l.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button className="mini" disabled={!!job} onClick={() => void chooseEngine()}>
                      Choose engine…
                    </button>
                  </div>
                  <div className="muted">
                    Models marked “download” are fetched on first use (an internet connection is needed). Vietnamese
                    is the default language.
                  </div>
                </>
              )}

              <div className="muted">
                The track stays on this computer: the speech model runs locally. The result replaces the lyrics in this
                project.
              </div>

              {job ? (
                <div className="yt-download">
                  <div className="progress">
                    <div style={{ width: `${Math.max(0, Math.min(100, job.percent))}%` }} />
                  </div>
                  <div className="yt-download-line">
                    <span className="muted">
                      {t(job.stage)} {job.percent > 0 ? `${job.percent}%` : ''}
                    </span>
                    <button onClick={() => void bridge?.cancel(job.id)}>Cancel</button>
                  </div>
                </div>
              ) : (
                <button className="primary" disabled={!canStart} onClick={() => void start()}>
                  {mode === 'sync' ? 'Sync lyrics with AI' : 'Transcribe with AI'}
                </button>
              )}

              {outcome && stats && (
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                    padding: '8px 10px',
                    border: '1px solid var(--border)',
                    borderRadius: 5,
                    background: 'var(--input-bg)',
                  }}
                >
                  <div className="muted">
                    <b>{t(outcome.mode === 'sync' ? 'Sync result' : 'Transcription')}</b> ·{' '}
                    {t(`${stats.lines} lines · ${stats.words} syllables`)}
                    {outcome.mode === 'sync' &&
                      ` · ${t(
                        `matched ${stats.matched}/${stats.total} words (${Math.round((stats.matched / Math.max(1, stats.total)) * 100)}%)`,
                      )}`}
                  </div>
                  <div
                    style={{
                      maxHeight: 170,
                      overflowY: 'auto',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 3,
                      fontSize: 11.5,
                    }}
                  >
                    {outcome.result.lines.map((line) => (
                      <div key={line.id} style={{ display: 'flex', gap: 8 }}>
                        <span style={{ color: 'var(--muted)', fontFamily: 'Consolas, monospace', flex: 'none' }}>
                          {formatTime(line.start)}
                        </span>
                        <span>{line.text}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {outcome && (
                <div className="muted">
                  AI can mishear words. Check the timing after applying and fix any wrong line by hand.
                </div>
              )}
            </>
          )}

          {error && <div className="yt-error">{error}</div>}
        </div>
        <div className="foot">
          <button onClick={onClose}>Close</button>
          <button className="primary" disabled={!outcome || !!job} onClick={() => outcome && onApply(outcome.result.lines)}>
            Apply to project
          </button>
        </div>
      </div>
    </div>
  );
}
