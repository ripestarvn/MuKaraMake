import { useEffect, useRef, useState } from 'react';
import type { MidiChannel } from '../../types';
import type { GameModel, GameProgress, PlayerSong } from '../../lib/playerBridge';
import {
  CALIB_MAX_DELAY,
  CALIB_PITCH_CLASSES,
  calibrationLength,
  calibrationNotes,
  estimateMicDelay,
  noteName,
  type DelayEstimate,
  type GuideNote,
  type LiveScore,
  type MicFrame,
  type ScoreResult,
} from '../../lib/midiScore';

/* ------------------------------------------------------------ pitch guide */

const TIER_COLOR: Record<string, string> = {
  accurate: '#3ed48a',
  close: '#ffcc4d',
  miss: '#ff6b6b',
  silent: '#f4f4f4',
};

/**
 * Rolling pitch lane: guide notes (bars) and the singer's pitch (dot). The
 * playhead sits a quarter of the way from the left. With a microphone delay
 * the score (and the singer dot) trail the playhead by that many seconds.
 */
export function PitchGuide({
  notes,
  getTime,
  getLive,
  delay = 0,
}: {
  notes: GuideNote[];
  getTime: () => number;
  getLive: () => LiveScore;
  delay?: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const notesRef = useRef(notes);
  notesRef.current = notes;
  const delayRef = useRef(delay);
  delayRef.current = delay;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const W = 1000;
    const H = 180;
    const WINDOW_AHEAD = 3;
    const left = 70;
    const right = 30;
    let raf = 0;

    const draw = () => {
      const now = getTime();
      const scoreNow = now - delayRef.current;
      const live = getLive();
      const list = notesRef.current;
      const WINDOW_BACK = Math.max(1, delayRef.current + 0.6);
      const t0 = now - WINDOW_BACK;
      const t1 = now + WINDOW_AHEAD;
      const xOf = (t: number) => left + ((t - t0) / (t1 - t0)) * (W - left - right);

      // Pitch range around the notes visible in the window.
      let lo = 60;
      let hi = 72;
      let found = false;
      for (const n of list) {
        if (n.end < t0 || n.start > t1) continue;
        if (!found) {
          lo = hi = n.pitch;
          found = true;
        } else {
          lo = Math.min(lo, n.pitch);
          hi = Math.max(hi, n.pitch);
        }
      }
      if (found) {
        const pad = Math.max(3, (hi - lo) * 0.25);
        lo -= pad;
        hi += pad;
      } else {
        lo = 55;
        hi = 75;
      }
      const yOf = (pitch: number) => H - 18 - ((pitch - lo) / Math.max(1, hi - lo)) * (H - 36);

      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = 'rgba(8, 10, 16, 0.62)';
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = 2;
      roundRect(ctx, 1, 1, W - 2, H - 2, 20);
      ctx.fill();
      ctx.stroke();

      // Octave guide lines.
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
      ctx.lineWidth = 1;
      for (let p = Math.ceil(lo); p <= hi; p++) {
        if (p % 12 !== 0) continue;
        const y = yOf(p);
        ctx.beginPath();
        ctx.moveTo(left, y);
        ctx.lineTo(W - right, y);
        ctx.stroke();
      }

      // Guide notes.
      for (let i = 0; i < list.length; i++) {
        const n = list[i];
        if (n.end < t0 || n.start > t1) continue;
        const x1 = Math.max(left, xOf(n.start));
        const x2 = Math.min(W - right, xOf(n.end));
        const w = Math.max(4, x2 - x1 - 2);
        const y = yOf(n.pitch);
        const active = i === live.activeIndex;
        const passed = n.end < scoreNow;
        ctx.globalAlpha = passed ? 0.4 : 1;
        ctx.fillStyle = active ? TIER_COLOR[live.activeTier] || TIER_COLOR.silent : passed ? '#8b96a3' : 'rgba(255, 255, 255, 0.86)';
        roundRect(ctx, x1 + 1, y - 7, w, 14, 7);
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      // Playhead.
      const px = xOf(now);
      ctx.strokeStyle = 'rgba(255, 138, 42, 0.75)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(px, 8);
      ctx.lineTo(px, H - 8);
      ctx.stroke();

      // Singer pitch dot (octave-matched to the guide). It sits at the time
      // the voice was sung, so it trails the playhead by the mic delay.
      if (live.singing && live.micMidi > 0) {
        const sx = Math.max(left, Math.min(W - right, xOf(scoreNow)));
        const clamped = Math.max(lo, Math.min(hi, live.micMidi));
        const y = yOf(clamped);
        ctx.fillStyle = TIER_COLOR[live.activeTier] || '#f4f4f4';
        ctx.shadowColor = ctx.fillStyle;
        ctx.shadowBlur = 14;
        ctx.beginPath();
        ctx.arc(sx, y, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#fff';
        ctx.font = '700 15px Segoe UI, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(noteName(live.micMidi), sx + 16, y + 5);
      } else {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.font = '600 15px Segoe UI, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText('Sing along to score', px + 14, 26);
      }

      // Note name of the active note on the left.
      const activeNote = live.activeIndex >= 0 ? list[live.activeIndex] : null;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
      ctx.font = '700 13px Segoe UI, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(activeNote ? noteName(activeNote.pitch) : '', 16, H / 2 + 5);

      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [getTime, getLive]);

  return <canvas ref={canvasRef} className="ps-pitch" width={1000} height={180} aria-hidden="true" />;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

/* ------------------------------------------------------------------- HUD */

export function ScoreHUD({
  live,
  micOn,
  hasGuide,
  onOpenPanel,
}: {
  live: LiveScore;
  micOn: boolean;
  hasGuide: boolean;
  onOpenPanel: () => void;
}) {
  if (!hasGuide) {
    return (
      <div className="ps-score is-idle">
        <div className="ps-score-label">SCORE</div>
        <div className="ps-score-hint">No MIDI guide for scoring yet.</div>
        <button type="button" className="ps-score-link" onClick={onOpenPanel}>
          MIDI &amp; score settings…
        </button>
      </div>
    );
  }
  if (!micOn) {
    return (
      <div className="ps-score is-idle">
        <div className="ps-score-label">SCORE</div>
        <div className="ps-score-hint">Turn on a microphone (Mic: PC or phone) to start scoring.</div>
      </div>
    );
  }
  const { counts } = live;
  return (
    <div className="ps-score">
      <div className="ps-score-label">SCORE</div>
      <div className="ps-score-value">
        {live.score}
        <span>/100</span>
      </div>
      <div className="ps-score-combo">
        {live.combo > 1 ? (
          <>
            <b>{live.combo}×</b> combo
          </>
        ) : (
          <span className="ps-score-dim">Keep singing…</span>
        )}
      </div>
      <div className="ps-score-counts">
        <span className="is-good">{counts.accurate} good</span>
        <span className="is-ok">{counts.close} near</span>
        <span className="is-bad">{counts.missed} missed</span>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------- result overlay */

export function ResultOverlay({
  result,
  title,
  best,
  isBest,
  countdown,
  canNext,
  onNext,
  onAgain,
  onBack,
}: {
  result: ScoreResult;
  title: string;
  best: number;
  isBest: boolean;
  countdown: number;
  canNext: boolean;
  onNext: () => void;
  onAgain: () => void;
  onBack: () => void;
}) {
  return (
    <div className="ps-result">
      <div className="ps-result-card">
        <div className="ps-result-top">RESULT</div>
        <div className="ps-result-song">{title}</div>
        <div className="ps-result-main">
          <div className="ps-result-score">
            <b>{result.score}</b>
            <span>points</span>
          </div>
          <div className={`ps-result-grade grade-${result.grade}`}>{result.grade}</div>
        </div>
        <div className="ps-result-stars" aria-label={`${result.stars} of 5 stars`}>
          {[0, 1, 2, 3, 4].map((i) => (
            <span key={i} className={i < result.stars ? 'is-on' : ''}>
              ★
            </span>
          ))}
        </div>
        <div className="ps-result-counts">
          <div className="is-good">
            <b>{result.counts.accurate}</b>
            <span>Good</span>
          </div>
          <div className="is-ok">
            <b>{result.counts.close}</b>
            <span>Near</span>
          </div>
          <div className="is-bad">
            <b>{result.counts.missed}</b>
            <span>Missed</span>
          </div>
          <div>
            <b>{result.bestCombo}</b>
            <span>Best combo</span>
          </div>
        </div>
        <div className="ps-result-best">
          {isBest ? <b>New best score!</b> : <>Best score: {best}</>}
        </div>
        <div className="ps-result-actions">
          <button type="button" className="ps-ghost-btn" onClick={onBack}>
            ← Library
          </button>
          <button type="button" className="ps-ghost-btn" onClick={onAgain}>
            Sing again
          </button>
          {canNext && (
            <button type="button" className="ps-primary-btn" onClick={onNext}>
              Next song{countdown > 0 ? ` (${countdown})` : ''} →
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------- mic delay test */

/** Solfège name for each pitch class (0 = C = Do). */
const SOLFEGE = ['Do', 'Do#', 'Re', 'Re#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'La#', 'Si'];

export function MicDelayPanel({
  delay,
  micOn,
  getMicPc,
  onApply,
  onClear,
  onClose,
}: {
  delay: number;
  micOn: boolean;
  /** Pitch class from the microphone now (0..11), or -1 for silence. */
  getMicPc: () => number;
  onApply: (seconds: number) => void;
  onClear: () => void;
  onClose: () => void;
}) {
  const notes = useRef(calibrationNotes()).current;
  const total = useRef(calibrationLength()).current;
  const [phase, setPhase] = useState<'idle' | 'countdown' | 'listen' | 'done'>('idle');
  const [count, setCount] = useState(3);
  const [now, setNow] = useState(0);
  const [micPc, setMicPc] = useState(-1);
  const [result, setResult] = useState<DelayEstimate | null>(null);
  const [runKey, setRunKey] = useState(0);
  const getMicPcRef = useRef(getMicPc);
  getMicPcRef.current = getMicPc;
  const onApplyRef = useRef(onApply);
  onApplyRef.current = onApply;

  // Three second countdown so the singer is ready.
  useEffect(() => {
    if (phase !== 'countdown') return;
    setCount(3);
    let left = 3;
    const timer = window.setInterval(() => {
      left -= 1;
      if (left <= 0) {
        window.clearInterval(timer);
        setPhase('listen');
        setRunKey((k) => k + 1);
      } else {
        setCount(left);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [phase]);

  // Listen to the microphone, collect pitch frames with their arrival time,
  // then compare them with the guide notes.
  useEffect(() => {
    if (phase !== 'listen') return;
    const listenEnd = total + CALIB_MAX_DELAY + 0.35;
    const frames: MicFrame[] = [];
    const t0 = performance.now();
    let raf = 0;
    let lastUi = 0;
    const tick = () => {
      const t = (performance.now() - t0) / 1000;
      const pc = getMicPcRef.current();
      if (pc >= 0) frames.push({ t, pc });
      if (t - lastUi >= 0.05) {
        lastUi = t;
        setNow(t);
        setMicPc(pc);
      }
      if (t >= listenEnd) {
        const est = estimateMicDelay(frames, notes);
        setResult(est);
        if (est.ok) onApplyRef.current(est.delay);
        setPhase('done');
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [phase, runKey, notes, total]);

  const start = () => {
    setResult(null);
    setMicPc(-1);
    setNow(0);
    setPhase('countdown');
  };

  let activeIdx = -1;
  if (phase === 'listen') {
    for (let i = 0; i < notes.length; i++) {
      if (now >= notes[i].start - 0.06 && now <= notes[i].end + 0.2) {
        activeIdx = i;
        break;
      }
    }
  }
  const listeningTail = phase === 'listen' && now > total;

  return (
    <div className="ps-calib-overlay" onClick={onClose}>
      <div className="ps-calib" onClick={(e) => e.stopPropagation()}>
        <div className="ps-calib-head">
          <div>
            <b>Microphone delay test</b>
            <span>Find out how late your voice reaches the PC, then score with that delay.</span>
          </div>
          <button type="button" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        <p className="ps-calib-text">
          Press Start and sing each note when it lights up: <b>Do Re Mi Fa Sol La Si Do</b>. Keep the same distance from the
          microphone as when you sing. The delay is the time between the note on screen and your voice arriving from the mic.
        </p>

        <div className="ps-calib-notes" data-phase={phase}>
          {notes.map((n, i) => {
            const isActive = i === activeIdx;
            const passed = phase === 'listen' && now > n.end + 0.2;
            return (
              <div key={i} className={`ps-calib-tile${isActive ? ' is-active' : ''}${passed ? ' is-passed' : ''}`}>
                <b>{SOLFEGE[CALIB_PITCH_CLASSES[i]]}</b>
                <i
                  className="ps-calib-fill"
                  style={{
                    width: isActive
                      ? `${Math.min(100, Math.max(0, ((now - notes[i].start + 0.06) / (n.end - n.start + 0.26)) * 100))}%`
                      : passed
                        ? '100%'
                        : '0%',
                  }}
                />
              </div>
            );
          })}
        </div>

        <div className="ps-calib-status">
          {!micOn && phase === 'idle' && <span className="ps-calib-warn">Turn on a microphone first (Mic: PC or phone).</span>}
          {phase === 'idle' && micOn && <span>Ready. Singing will start after a 3 second countdown.</span>}
          {phase === 'countdown' && <span className="ps-calib-big">Get ready… {count}</span>}
          {phase === 'listen' && !listeningTail && (
            <span className="ps-calib-big">
              Sing now!
              {micPc >= 0 && <em>Mic: {SOLFEGE[micPc]}</em>}
            </span>
          )}
          {listeningTail && <span>Listening for the last notes…</span>}
          {phase === 'done' && result && result.ok && (
            <div className="ps-calib-result">
              <b>{result.delay.toFixed(2)} s</b>
              <span>
                Average delay from {result.matched} of {notes.length} notes. Saved: scoring uses this delay.
              </span>
            </div>
          )}
          {phase === 'done' && result && !result.ok && (
            <div className="ps-calib-result is-fail">
              <b>Could not measure</b>
              <span>Sing louder, move closer to the microphone, and follow the notes.</span>
            </div>
          )}
        </div>

        <div className="ps-calib-actions">
          <span className="ps-calib-current">
            Current delay: <b>{delay.toFixed(2)} s</b>
            {delay > 0 && (
              <button type="button" className="ps-score-link" onClick={onClear}>
                Reset to 0
              </button>
            )}
          </span>
          <span className="ps-calib-btns">
            {phase === 'idle' && (
              <button type="button" className="ps-primary-btn" onClick={start} disabled={!micOn}>
                Start test
              </button>
            )}
            {(phase === 'countdown' || phase === 'listen') && (
              <button type="button" className="ps-ghost-btn" onClick={() => setPhase('idle')}>
                Cancel
              </button>
            )}
            {phase === 'done' && (
              <>
                <button type="button" className="ps-ghost-btn" onClick={start}>
                  Test again
                </button>
                <button type="button" className="ps-primary-btn" onClick={onClose}>
                  Done
                </button>
              </>
            )}
          </span>
        </div>
      </div>
    </div>
  );
}

/* --------------------------------------------------------------- MIDI panel */

const LANGUAGE_NAMES: Record<string, string> = {
  en: 'English',
  ja: 'Japanese',
  yue: 'Cantonese',
  zh: 'Chinese',
  ko: 'Korean',
  vi: 'Vietnamese',
};

export function MidiPanel({
  song,
  midiName,
  channels,
  channel,
  lyricsSource,
  hasMidiLyrics,
  hasFileLyrics,
  guideCount,
  models,
  activeModel,
  gameJob,
  onClose,
  onChannel,
  onLyricsSource,
  onPickMidi,
  onTranscribe,
  onInstallModel,
  onUseModel,
  onRemoveModel,
}: {
  song: PlayerSong;
  midiName: string;
  channels: MidiChannel[];
  channel: number;
  lyricsSource: 'midi' | 'file';
  hasMidiLyrics: boolean;
  hasFileLyrics: boolean;
  guideCount: number;
  models: GameModel[];
  activeModel: string;
  gameJob: GameProgress | null;
  onClose: () => void;
  onChannel: (channel: number) => void;
  onLyricsSource: (source: 'midi' | 'file') => void;
  onPickMidi: () => void;
  onTranscribe: (language: string) => void;
  onInstallModel: (id: string) => void;
  onUseModel: (id: string) => void;
  onRemoveModel: (id: string) => void;
}) {
  const [language, setLanguage] = useState('');
  const active = models.find((m) => m.id === activeModel);
  const languages = Object.keys(active?.languages || {});
  const transcribing = gameJob?.kind === 'transcribe';
  const installing = gameJob?.kind === 'install';
  const busy = transcribing || installing;

  return (
    <div className="ps-midi-overlay" onClick={onClose}>
      <div className="ps-midi" onClick={(e) => e.stopPropagation()}>
        <div className="ps-midi-head">
          <div>
            <b>Score &amp; MIDI</b>
            <span>
              {song.id} · {song.title}
            </span>
          </div>
          <button type="button" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        <section className="ps-midi-sec">
          <h3>Guide MIDI &amp; lyrics</h3>
          {midiName ? (
            <>
              <div className="ps-midi-row">
                <span className="ps-midi-file">
                  <img src="./player/midi.png" alt="" /> {midiName}
                </span>
                <button type="button" className="ps-ghost-btn" onClick={onPickMidi} disabled={busy}>
                  Change MIDI file…
                </button>
              </div>
              {channels.length > 0 && (
                <label className="ps-midi-field">
                  <span>MIDI channel (used as the guide)</span>
                  <select value={channel} onChange={(e) => onChannel(Number(e.target.value))}>
                    {channels.map((ch) => (
                      <option key={ch.channel} value={ch.channel}>
                        Channel {ch.channel + 1} · {ch.instrument || ch.name} ({ch.notes} note{ch.notes === 1 ? '' : 's'})
                      </option>
                    ))}
                    <option value={-1}>No channel (no scoring)</option>
                  </select>
                </label>
              )}
              <div className="ps-midi-note">
                {guideCount > 0
                  ? `${guideCount} guide notes on this channel.`
                  : 'The chosen channel has no notes. Pick another channel to score.'}
              </div>
              <div className="ps-midi-field">
                <span>Lyrics from</span>
                <div className="ps-midi-choices">
                  <label className={!hasMidiLyrics ? 'is-off' : ''}>
                    <input
                      type="radio"
                      name="lyrics-source"
                      checked={lyricsSource === 'midi'}
                      disabled={!hasMidiLyrics}
                      onChange={() => onLyricsSource('midi')}
                    />
                    MIDI file{hasMidiLyrics ? '' : ' (no lyrics in this MIDI)'}
                  </label>
                  <label className={!hasFileLyrics ? 'is-off' : ''}>
                    <input
                      type="radio"
                      name="lyrics-source"
                      checked={lyricsSource === 'file'}
                      disabled={!hasFileLyrics}
                      onChange={() => onLyricsSource('file')}
                    />
                    Lyrics file{hasFileLyrics ? '' : ' (no lyric file)'}
                  </label>
                </div>
              </div>
            </>
          ) : (
            <div className="ps-midi-note">
              This song has no MIDI file yet. Add one, or create a guide from the vocal track with GAME below. Scoring needs
              a MIDI guide.
            </div>
          )}
          {!midiName && (
            <div className="ps-midi-row">
              <button type="button" className="ps-ghost-btn" onClick={onPickMidi} disabled={busy}>
                Add MIDI file (.mid / .kar)…
              </button>
            </div>
          )}
        </section>

        <section className="ps-midi-sec">
          <h3>Create MIDI from the vocals (GAME)</h3>
          <p className="ps-midi-text">
            The app transcribes the song&apos;s <b>Vocals</b> file into notes and pitches, then saves it as{' '}
            <code>Midi.mid</code>. The selected channel becomes the scoring guide.
          </p>
          {!song.vocals && (
            <div className="ps-midi-warn">
              This song has no Vocals file. Add one in Infosong.txt (Vocals: …) or in the editor first.
            </div>
          )}
          <div className="ps-midi-row">
            <label className="ps-midi-field is-inline">
              <span>Singing language</span>
              <select value={language} onChange={(e) => setLanguage(e.target.value)} disabled={busy}>
                <option value="">Auto</option>
                {(languages.length ? languages : ['en', 'ja', 'yue', 'zh']).map((code) => (
                  <option key={code} value={code}>
                    {LANGUAGE_NAMES[code] || code}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="ps-primary-btn"
              disabled={!song.vocals || !activeModel || busy}
              onClick={() => onTranscribe(language)}
            >
              {transcribing ? 'Creating MIDI…' : 'Create MIDI from vocals'}
            </button>
          </div>
          {transcribing && gameJob && (
            <div className="ps-midi-progress">
              <div className="ps-midi-bar">
                <i style={{ width: `${Math.max(2, Math.min(100, gameJob.percent))}%` }} />
              </div>
              <span>{gameJob.stage}</span>
            </div>
          )}
          {!activeModel && !transcribing && (
            <div className="ps-midi-note">Install a GAME model below first.</div>
          )}
        </section>

        <section className="ps-midi-sec">
          <h3>GAME models</h3>
          <p className="ps-midi-text">
            Models come from the openvpi/GAME release page and are saved on this computer. You choose which one to install;
            only one is used at a time.
          </p>
          <div className="ps-midi-models">
            {models.map((m) => {
              const job = installing && gameJob?.id === m.id ? gameJob : null;
              return (
                <div className={`ps-midi-model${m.active ? ' is-active' : ''}`} key={m.id}>
                  <div className="ps-midi-model-info">
                    <b>
                      {m.label} <small>{m.sizeMB} MB</small>
                    </b>
                    <span>{m.note}</span>
                  </div>
                  <div className="ps-midi-model-actions">
                    {m.installed ? (
                      <>
                        {m.active ? (
                          <span className="ps-midi-badge">In use</span>
                        ) : (
                          <button type="button" className="ps-ghost-btn" onClick={() => onUseModel(m.id)} disabled={busy}>
                            Use
                          </button>
                        )}
                        <button
                          type="button"
                          className="ps-ghost-btn"
                          onClick={() => onRemoveModel(m.id)}
                          disabled={busy}
                        >
                          Remove
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="ps-primary-btn"
                        onClick={() => onInstallModel(m.id)}
                        disabled={busy}
                      >
                        Install
                      </button>
                    )}
                  </div>
                  {job && (
                    <div className="ps-midi-progress is-wide">
                      <div className="ps-midi-bar">
                        <i style={{ width: `${Math.max(2, Math.min(100, job.percent))}%` }} />
                      </div>
                      <span>{job.stage}</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
