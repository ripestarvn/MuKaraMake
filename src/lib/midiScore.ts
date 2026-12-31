/**
 * Score singing against guide MIDI notes.
 *
 * The ideas follow Encore Karaoke: the microphone pitch is tracked frame by
 * frame, compared with the active guide note (with octave normalisation so any
 * voice range can sing the same guide), each note gets a tier (accurate / close
 * / missed) and the weighted total becomes a score out of 100.
 */

export interface GuideNote {
  start: number;
  end: number;
  /** MIDI note number (60 = middle C). */
  pitch: number;
}

export type NoteTier = 'accurate' | 'close' | 'miss';
export type NoteResult = 'accurate' | 'close' | 'missed';

export interface ScoreCounts {
  accurate: number;
  close: number;
  missed: number;
  total: number;
}

export interface LiveScore {
  /** Points out of 100 for the notes finished so far. */
  score: number;
  combo: number;
  bestCombo: number;
  counts: ScoreCounts;
  /** Index of the active guide note, or -1 between notes. */
  activeIndex: number;
  activeTier: NoteTier | 'silent';
  /** Smoothed singer pitch in MIDI numbers, octave-matched to the guide. */
  micMidi: number;
  singing: boolean;
}

export interface ScoreResult {
  score: number;
  grade: string;
  stars: number;
  counts: ScoreCounts;
  bestCombo: number;
  notes: NoteResult[];
}

export const ACCURATE_CENTS = 0.85;
export const CLOSE_CENTS = 1.75;

export function hzToMidi(hz: number): number {
  return 69 + 12 * Math.log2(hz / 440);
}

export function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function noteName(midi: number): string {
  const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const n = Math.round(midi);
  return `${names[((n % 12) + 12) % 12]}${Math.floor(n / 12) - 1}`;
}

export function gradeFor(score: number): { grade: string; stars: number } {
  const stars = Math.max(0, Math.min(5, Math.round(score / 20)));
  if (score >= 95) return { grade: 'S', stars };
  if (score >= 88) return { grade: 'A', stars };
  if (score >= 78) return { grade: 'B', stars };
  if (score >= 65) return { grade: 'C', stars };
  if (score >= 50) return { grade: 'D', stars };
  return { grade: 'E', stars };
}

/* ------------------------------------------------------------ pitch */

/**
 * Pitch detector (YIN style difference function) for one analysis window.
 * Returns Hz (0 when no clear voice) and a clarity value from 0 to 1.
 */
export class PitchDetector {
  private diff: Float32Array;
  private cmnd: Float32Array;

  constructor(maxTau = 1024) {
    this.diff = new Float32Array(maxTau + 1);
    this.cmnd = new Float32Array(maxTau + 1);
  }

  detect(input: Float32Array, sampleRate: number): { hz: number; clarity: number; rms: number } {
    const n = input.length;
    let sum = 0;
    for (let i = 0; i < n; i++) sum += input[i] * input[i];
    const rms = Math.sqrt(sum / n);
    if (rms < 1e-4) return { hz: 0, clarity: 0, rms };

    const minTau = Math.max(2, Math.floor(sampleRate / 1200));
    const maxTau = Math.min(this.diff.length - 1, Math.floor(sampleRate / 70), Math.floor(n / 2));
    const w = n - maxTau;
    const diff = this.diff;
    const cmnd = this.cmnd;

    diff[0] = 0;
    for (let tau = 1; tau <= maxTau; tau++) {
      let d = 0;
      for (let j = 0; j < w; j++) {
        const delta = input[j] - input[j + tau];
        d += delta * delta;
      }
      diff[tau] = d;
    }
    cmnd[0] = 1;
    let running = 0;
    for (let tau = 1; tau <= maxTau; tau++) {
      running += diff[tau];
      cmnd[tau] = running > 0 ? (diff[tau] * tau) / running : 1;
    }

    // First dip below the threshold, else the global minimum.
    let tau = -1;
    const threshold = 0.18;
    for (let t = minTau; t <= maxTau; t++) {
      if (cmnd[t] < threshold) {
        while (t + 1 <= maxTau && cmnd[t + 1] < cmnd[t]) t++;
        tau = t;
        break;
      }
    }
    if (tau < 0) {
      let best = -1;
      let bestVal = 1;
      for (let t = minTau; t <= maxTau; t++) {
        if (cmnd[t] < bestVal) {
          bestVal = cmnd[t];
          best = t;
        }
      }
      if (best < 0 || bestVal > 0.6) return { hz: 0, clarity: 0, rms };
      tau = best;
    }

    // Parabolic interpolation around tau for a finer pitch.
    let better = tau;
    if (tau > minTau && tau < maxTau) {
      const a = cmnd[tau - 1];
      const b = cmnd[tau];
      const c = cmnd[tau + 1];
      const denom = a - 2 * b + c;
      if (Math.abs(denom) > 1e-9) better = tau + (0.5 * (a - c)) / denom;
    }
    const hz = sampleRate / better;
    const clarity = Math.max(0, Math.min(1, 1 - cmnd[tau]));
    return { hz, clarity, rms };
  }
}

/* ------------------------------------------------------------ session */

interface Frame {
  tier: NoteTier;
}

export class ScoreSession {
  readonly notes: GuideNote[];
  private frames: Frame[][];
  private finalized: boolean[];
  private results: NoteResult[];
  private evaluatedWeight = 0;
  private earnedWeight = 0;
  private combo = 0;
  private bestCombo = 0;
  private lastTime = -1;
  private octaveOffset = 0;
  private hasOctave = false;
  private smoothed = 0;
  private wasSinging = false;
  private activeIndex = -1;
  private activeTier: NoteTier | 'silent' = 'silent';
  private singing = false;

  constructor(notes: GuideNote[]) {
    this.notes = notes
      .filter((n) => n && n.end - n.start >= 0.06 && Number.isFinite(n.pitch))
      .map((n) => ({ start: n.start, end: n.end, pitch: n.pitch }))
      .sort((a, b) => a.start - b.start);
    this.frames = this.notes.map(() => []);
    this.finalized = this.notes.map(() => false);
    this.results = this.notes.map(() => 'missed');
  }

  reset(): void {
    this.frames = this.notes.map(() => []);
    this.finalized = this.notes.map(() => false);
    this.results = this.notes.map(() => 'missed');
    this.evaluatedWeight = 0;
    this.earnedWeight = 0;
    this.combo = 0;
    this.bestCombo = 0;
    this.lastTime = -1;
    this.octaveOffset = 0;
    this.hasOctave = false;
    this.smoothed = 0;
    this.wasSinging = false;
    this.activeIndex = -1;
    this.activeTier = 'silent';
    this.singing = false;
  }

  private finalizeNote(index: number): void {
    if (this.finalized[index]) return;
    this.finalized[index] = true;
    const note = this.notes[index];
    const frames = this.frames[index];
    const total = frames.length;
    let accurate = 0;
    let close = 0;
    let miss = 0;
    for (const f of frames) {
      if (f.tier === 'accurate') accurate++;
      else if (f.tier === 'close') close++;
      else miss++;
    }
    let result: NoteResult;
    let credit = 0;
    if (total < 3) {
      result = 'missed';
    } else if (accurate >= total * 0.35 || (accurate >= close && accurate >= miss)) {
      result = 'accurate';
      credit = 1;
    } else if (accurate + close >= miss && accurate + close > 0) {
      result = 'close';
      credit = 0.5;
    } else {
      result = 'missed';
    }
    this.results[index] = result;
    const weight = Math.max(0.01, note.end - note.start);
    this.evaluatedWeight += weight;
    this.earnedWeight += credit * weight;
    if (result === 'accurate') {
      this.combo += 1;
      if (this.combo > this.bestCombo) this.bestCombo = this.combo;
    } else {
      this.combo = 0;
    }
  }

  private counts(): ScoreCounts {
    let accurate = 0;
    let close = 0;
    let missed = 0;
    for (let i = 0; i < this.results.length; i++) {
      if (!this.finalized[i]) continue;
      if (this.results[i] === 'accurate') accurate++;
      else if (this.results[i] === 'close') close++;
      else missed++;
    }
    return { accurate, close, missed, total: this.notes.length };
  }

  private currentScore(): number {
    if (this.evaluatedWeight <= 0) return 0;
    return Math.max(0, Math.min(100, Math.round((this.earnedWeight / this.evaluatedWeight) * 100)));
  }

  /** Feed one microphone reading at song time `time` (seconds). */
  update(time: number, micMidi: number, singing: boolean): LiveScore {
    if (time < this.lastTime - 0.08) this.reset();
    this.lastTime = time;
    this.singing = singing;

    // Finish notes that ended before now.
    for (let i = 0; i < this.notes.length; i++) {
      if (this.finalized[i]) continue;
      if (this.notes[i].end < time - 0.02) this.finalizeNote(i);
    }
    // Pick the guide note under the playhead.
    let active = -1;
    for (let i = 0; i < this.notes.length; i++) {
      const n = this.notes[i];
      if (n.start > time) break;
      if (time < n.end && !this.finalized[i]) {
        active = i;
        break;
      }
    }
    this.activeIndex = active;
    this.activeTier = 'silent';

    if (singing && micMidi > 0) {
      const targetIndex = active >= 0 ? active : this.nextNoteIndex(time);
      const target = targetIndex >= 0 ? this.notes[targetIndex].pitch : 60;
      if (!this.wasSinging || !this.hasOctave) {
        this.octaveOffset = Math.round((target - micMidi) / 12) * 12;
        this.hasOctave = true;
      }
      let normalized = micMidi + this.octaveOffset;
      if (Math.abs(normalized - target) > 7) {
        this.octaveOffset = Math.round((target - micMidi) / 12) * 12;
        normalized = micMidi + this.octaveOffset;
      }
      this.smoothed = this.smoothed > 0 ? this.smoothed + (normalized - this.smoothed) * 0.4 : normalized;
      this.wasSinging = true;

      if (active >= 0) {
        const diff = this.smoothed - this.notes[active].pitch;
        const abs = Math.abs(diff);
        const tier: NoteTier = abs <= ACCURATE_CENTS ? 'accurate' : abs <= CLOSE_CENTS ? 'close' : 'miss';
        this.activeTier = tier;
        this.frames[active].push({ tier });
      }
    } else {
      this.wasSinging = false;
      this.smoothed = 0;
    }

    return this.live();
  }

  private nextNoteIndex(time: number): number {
    for (let i = 0; i < this.notes.length; i++) {
      if (!this.finalized[i] && this.notes[i].start > time) return i;
    }
    return -1;
  }

  live(): LiveScore {
    return {
      score: this.currentScore(),
      combo: this.combo,
      bestCombo: this.bestCombo,
      counts: this.counts(),
      activeIndex: this.activeIndex,
      activeTier: this.activeTier,
      micMidi: this.smoothed,
      singing: this.singing,
    };
  }

  /** Finish every remaining note and return the result. */
  finish(): ScoreResult {
    for (let i = 0; i < this.notes.length; i++) {
      if (!this.finalized[i]) this.finalizeNote(i);
    }
    this.activeIndex = -1;
    this.activeTier = 'silent';
    const score = this.currentScore();
    const { grade, stars } = gradeFor(score);
    return {
      score,
      grade,
      stars,
      counts: this.counts(),
      bestCombo: this.bestCombo,
      notes: [...this.results],
    };
  }
}

/* -------------------------------------------------------- mic delay test */

/** Do Re Mi Fa Sol La Si Do (pitch classes of the C major scale). */
export const CALIB_PITCH_CLASSES = [0, 2, 4, 5, 7, 9, 11, 0];
export const CALIB_NOTE_SEC = 0.6;
export const CALIB_GAP_SEC = 0.3;
/** The test accepts delays from 0 to this many seconds. */
export const CALIB_MAX_DELAY = 2.5;

export interface CalibNote {
  pc: number;
  start: number;
  end: number;
}

export function calibrationNotes(): CalibNote[] {
  return CALIB_PITCH_CLASSES.map((pc, i) => {
    const start = i * (CALIB_NOTE_SEC + CALIB_GAP_SEC);
    return { pc, start, end: start + CALIB_NOTE_SEC };
  });
}

/** Time from the start of the test to the end of the last guide note. */
export function calibrationLength(): number {
  const notes = calibrationNotes();
  return notes[notes.length - 1].end;
}

export interface MicFrame {
  /** Arrival time on the PC, in seconds from the start of the test. */
  t: number;
  /** Pitch class 0..11 of the voice, or -1 for silence. */
  pc: number;
}

export interface DelayEstimate {
  ok: boolean;
  /** Average delay in seconds (0 when ok is false). */
  delay: number;
  /** How many of the test notes were found in the microphone stream. */
  matched: number;
}

/**
 * Estimate how late the microphone audio arrives. The singer follows the guide
 * notes (Do Re Mi…); the app compares when each note was shown with when the
 * matching pitch arrived from the microphone. The answer is the average of
 * the per-note differences.
 */
export function estimateMicDelay(
  frames: MicFrame[],
  notes: CalibNote[] = calibrationNotes(),
  maxDelay = CALIB_MAX_DELAY,
): DelayEstimate {
  const sorted = frames
    .filter((f) => f && Number.isFinite(f.t) && f.pc >= 0 && f.pc < 12)
    .sort((a, b) => a.t - b.t);

  // Stable pitch-class segments. Short glitches are ignored, and a pitch
  // change only counts when the next frame agrees with it.
  interface Seg {
    pc: number;
    start: number;
    end: number;
    count: number;
  }
  const segs: Seg[] = [];
  let cur: Seg | null = null;
  for (let i = 0; i < sorted.length; i++) {
    const f = sorted[i];
    if (cur && f.t - cur.end > 0.16) {
      segs.push(cur);
      cur = null;
    }
    if (!cur) {
      cur = { pc: f.pc, start: f.t, end: f.t, count: 1 };
      continue;
    }
    if (f.pc === cur.pc) {
      cur.end = f.t;
      cur.count++;
      continue;
    }
    const next = sorted[i + 1];
    if (next && next.t - f.t < 0.16 && next.pc === f.pc) {
      segs.push(cur);
      cur = { pc: f.pc, start: f.t, end: f.t, count: 1 };
    }
  }
  if (cur) segs.push(cur);
  const usable = segs.filter((s) => s.end - s.start >= 0.1 && s.count >= 2);

  // Match the expected notes to the detected segments, in order.
  const diffs: number[] = [];
  let si = 0;
  for (const note of notes) {
    for (let j = si; j < usable.length; j++) {
      const s = usable[j];
      if (s.pc !== note.pc) continue;
      const diff = s.start - note.start;
      if (diff < -0.15 || diff > maxDelay) continue;
      diffs.push(diff);
      si = j + 1;
      break;
    }
  }
  if (diffs.length < 3) return { ok: false, delay: 0, matched: diffs.length };

  // Robust average: drop notes far from the median, then average the rest.
  const byValue = [...diffs].sort((a, b) => a - b);
  const median = byValue[Math.floor(byValue.length / 2)];
  const near = diffs.filter((d) => Math.abs(d - median) <= 0.3);
  const avg = near.reduce((a, b) => a + b, 0) / near.length;
  const delay = Math.round(Math.max(0, Math.min(maxDelay, avg)) * 100) / 100;
  return { ok: true, delay, matched: diffs.length };
}

/** Notes of the chosen MIDI channel that a singer can follow. */
export function guideNotesFromMidi(
  midi: { notes: { start: number; end: number; pitch: number; channel: number }[] },
  channel: number,
): GuideNote[] {
  return midi.notes
    .filter((n) => n.channel === channel)
    .map((n) => ({ start: n.start, end: n.end, pitch: n.pitch }))
    .sort((a, b) => a.start - b.start);
}
