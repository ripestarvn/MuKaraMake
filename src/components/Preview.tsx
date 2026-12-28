import { useEffect, useRef, useState } from 'react';
import type { AudioEngine } from '../lib/audioEngine';
import { drawFrame } from '../lib/renderer';
import type { BackgroundMedia, Project } from '../types';
import { youtubeCoverCandidates } from '../lib/ytdlp';
import { stripRuby, warmJapaneseReadings } from '../lib/japanese';

interface Props {
  project: Project;
  background: BackgroundMedia;
  engine: AudioEngine;
  hasLines: boolean;
  /** Click in project pixels, used by the MIDI channel card. */
  onCanvasClick?: (x: number, y: number) => void;
  /** Stop drawing while an offline export is using the machine. */
  paused?: boolean;
}

export function Preview({ project, background, engine, hasLines, onCanvasClick, paused = false }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const projectRef = useRef(project);
  const bgRef = useRef(background);
  projectRef.current = project;
  bgRef.current = background;

  // Fetch kana readings for the kanji of this project before the first frames.
  useEffect(() => {
    const texts: string[] = [];
    for (const line of project.lines) {
      texts.push(stripRuby(line.text));
      if (line.words.length > 1) texts.push(line.words.map((w) => stripRuby(w.text)).join(' '));
    }
    if (texts.length) warmJapaneseReadings(texts);
  }, [project.lines]);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      setBox({ w: Math.max(0, r.width - 28), h: Math.max(0, r.height - 28) });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (paused) return;
    let raf = 0;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const loop = () => {
      const p = projectRef.current;
      if (canvas.width !== p.style.width || canvas.height !== p.style.height) {
        canvas.width = p.style.width;
        canvas.height = p.style.height;
      }
      if (ctx) drawFrame(ctx, p, bgRef.current, engine.currentTime, { checker: true, interactive: true });
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [engine, paused]);

  const aspect = project.style.width / project.style.height;
  let stageW = box.w;
  let stageH = stageW / aspect;
  if (stageH > box.h) {
    stageH = box.h;
    stageW = stageH * aspect;
  }

  // On a freshly opened project with no background yet, show its cover (the
  // YouTube thumbnail of the downloaded song) behind the empty-stage hint.
  const cover = project.cover || project.source?.thumbnail || '';
  const covers = cover ? youtubeCoverCandidates(cover) : [];
  const [coverStep, setCoverStep] = useState(0);
  useEffect(() => setCoverStep(0), [cover]);
  const coverSrc = covers.length ? covers[Math.min(coverStep, covers.length - 1)] : '';

  return (
    <div className="stage-wrap" ref={wrapRef}>
      <div className="stage" style={{ width: stageW, height: stageH }}>
        <canvas
          ref={canvasRef}
          width={project.style.width}
          height={project.style.height}
          onClick={(e) => {
            if (!onCanvasClick) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const x = ((e.clientX - rect.left) / rect.width) * project.style.width;
            const y = ((e.clientY - rect.top) / rect.height) * project.style.height;
            onCanvasClick(x, y);
          }}
        />
        {!hasLines && background.kind === 'none' && coverSrc && (
          <img
            className="stage-cover"
            src={coverSrc}
            alt=""
            draggable={false}
            onError={() => setCoverStep((n) => Math.min(n + 1, covers.length - 1))}
          />
        )}
        {!hasLines && background.kind === 'none' && (
          <div className="stage-empty">
            <strong>Import lyrics to get started</strong>
            <span>File → Import Lyrics (SRT / LRC / TTML / TXT) or paste them</span>
          </div>
        )}
      </div>
    </div>
  );
}
