import { useEffect, useState } from 'react';
import { formatTime } from '../lib/utils';
import { youtubeCoverCandidates } from '../lib/ytdlp';

interface Props {
  now: number;
  duration: number;
  playing: boolean;
  volume: number;
  audioName: string;
  /** Project cover or YouTube thumbnail, shown next to the audio name. */
  cover?: string;
  onToggle: () => void;
  onStop: () => void;
  /** Music note button: pick the song to sync with (guide's first sync step). */
  onPickAudio?: () => void;
  onSeek: (t: number) => void;
  onVolume: (v: number) => void;
}

export function Transport({
  now,
  duration,
  playing,
  volume,
  audioName,
  cover,
  onToggle,
  onStop,
  onPickAudio,
  onSeek,
  onVolume,
}: Props) {
  const sources = cover ? youtubeCoverCandidates(cover) : [];
  const [step, setStep] = useState(0);
  useEffect(() => setStep(0), [cover]);
  const src = sources[Math.min(step, Math.max(0, sources.length - 1))];
  return (
    <div className="transport">
      {onPickAudio && (
        <button className="ghost" title="Choose a song" onClick={onPickAudio}>
          🎵
        </button>
      )}
      <button className="ghost" title="Stop" onClick={onStop}>
        ■
      </button>
      <button className="play" title="Play / Pause (Space)" onClick={onToggle}>
        {playing ? '❚❚' : '▶'}
      </button>
      <div className="timecode">
        {formatTime(now)} <span className="muted">/ {formatTime(duration)}</span>
      </div>
      <input
        className="seek"
        type="range"
        min={0}
        max={duration || 1}
        step={0.01}
        value={Math.min(now, duration || 1)}
        onChange={(e) => onSeek(Number(e.target.value))}
        disabled={!duration}
      />
      {src && (
        <img
          className="transport-cover"
          src={src}
          alt=""
          title={audioName}
          draggable={false}
          onError={() => setStep((n) => Math.min(n + 1, sources.length - 1))}
        />
      )}
      <span className="tag" title={audioName}>
        {audioName || 'no audio'}
      </span>
      <span style={{ color: 'var(--muted)' }}>🔊</span>
      <input
        className="vol"
        type="range"
        min={0}
        max={1}
        step={0.01}
        value={volume}
        onChange={(e) => onVolume(Number(e.target.value))}
      />
    </div>
  );
}
