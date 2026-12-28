import { autoRubySpans, isJapaneseText, isKanaChar, parseRuby, romanize, romajiPunctuation } from './japanese';
import type { RubySpan } from './japanese';
import { drawNoteHighway, drawPianoRoll } from './midiOverlays';
import { drawSongInfo } from './songInfo';
import {
  midiViewOf,
  resolveRowStyle,
  rowOf,
  type Align,
  type BackgroundMedia,
  type FillMode,
  type Line,
  type LyricRow,
  type Project,
  type Style,
} from '../types';

interface CharBox {
  ch: string;
  w: number;
  /** Advance to the next glyph: glyph width plus tracking. */
  adv: number;
  start: number;
  end: number;
  /** Furigana reading shown above this glyph run (first glyph only). */
  ruby?: string;
  /** Number of base glyphs the reading covers. */
  rubySpan?: number;
}

interface RubyBox {
  reading: string;
  /** Offset of the kanji run from the start of the row, in pixels. */
  x: number;
  /** Width of the kanji run, in pixels. */
  w: number;
}

/** One painted row: the main line, or the small Japanese row above romaji. */
interface Layer {
  chars: CharBox[];
  total: number;
  font: number;
  track: number;
  /** Full row text, used to paint the whole string when there is no tracking. */
  text: string;
  whole: boolean;
  ruby?: RubyBox[];
  /** Outline width at this layer's font size. */
  stroke: number;
}

let checker: HTMLCanvasElement | null = null;

function checkerPattern(): CanvasPattern | null {
  if (typeof document === 'undefined') return null;
  if (!checker) {
    const size = 16;
    const c = document.createElement('canvas');
    c.width = size * 2;
    c.height = size * 2;
    const g = c.getContext('2d')!;
    g.fillStyle = '#3a3a3a';
    g.fillRect(0, 0, size * 2, size * 2);
    g.fillStyle = '#454545';
    g.fillRect(0, 0, size, size);
    g.fillRect(size, size, size, size);
    checker = c;
  }
  const tmp = document.createElement('canvas').getContext('2d');
  return tmp ? tmp.createPattern(checker, 'repeat') : null;
}

function drawCover(ctx: CanvasRenderingContext2D, el: HTMLImageElement | HTMLVideoElement, w: number, h: number): void {
  const isVideo = el instanceof HTMLVideoElement;
  const iw = isVideo ? (el as HTMLVideoElement).videoWidth : (el as HTMLImageElement).naturalWidth;
  const ih = isVideo ? (el as HTMLVideoElement).videoHeight : (el as HTMLImageElement).naturalHeight;
  if (!iw || !ih) return;
  const scale = Math.max(w / iw, h / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  ctx.drawImage(el, (w - dw) / 2, (h - dh) / 2, dw, dh);
}

export function backgroundReady(bg: BackgroundMedia): boolean {
  if (bg.kind === 'image') return !!bg.image && bg.image.complete && bg.image.naturalWidth > 0;
  if (bg.kind === 'video') return !!bg.video && bg.video.readyState >= 2;
  return false;
}

/* ------------------------------------------------------------- text layout */

function fontString(style: Style, size: number): string {
  return `${style.italic ? 'italic ' : ''}${style.fontWeight} ${size}px "${style.fontFamily}", "Segoe UI", Arial, sans-serif`;
}

/**
 * Lay out the base text of a line (ruby markup removed). Each glyph keeps its
 * timing; the first glyph of a kanji run also carries the furigana reading.
 */
function layoutBase(
  ctx: CanvasRenderingContext2D,
  line: Line,
  style: Style,
  fontSize: number,
  tracking: number,
): { chars: CharBox[]; total: number; text: string } {
  ctx.font = fontString(style, fontSize);
  const chars: CharBox[] = [];
  const spaceW = ctx.measureText(' ').width;

  const parts =
    line.words.length > 1
      ? line.words.map((word) => {
          const start = Number.isFinite(word.start) ? word.start : line.start;
          const end = Math.max(start + 0.02, Number.isFinite(word.end) ? word.end : start + 0.3);
          return { raw: word.text, from: start, to: end };
        })
      : [
          {
            raw: line.text,
            from: line.start,
            to: Math.max(line.start + 0.05, line.end),
          },
        ];

  // Base glyphs as drawn (ruby removed, one gap between syllable parts).
  const drawBase = parts.map((p) => parseRuby(p.raw).base).join(' ');
  // Typed readings win; automatic readings fill the remaining kanji runs.
  const typed: RubySpan[] = [];
  let typedOffset = 0;
  for (const part of parts) {
    const parsed = parseRuby(part.raw);
    const len = Array.from(parsed.base).length;
    for (const r of parsed.ruby) {
      typed.push({ start: typedOffset + r.start, length: r.length, reading: r.reading });
    }
    typedOffset += len + 1;
  }
  const autoAt = new Map<number, { reading: string; span: number }>();
  for (const r of autoRubySpans(drawBase)) {
    const end = r.start + r.length;
    if (typed.some((t) => r.start < t.start + t.length && t.start < end)) continue;
    autoAt.set(r.start, { reading: r.reading, span: r.length });
  }

  let baseOffset = 0;
  const pushParsed = (raw: string, from: number, to: number) => {
    const { base, ruby } = parseRuby(raw);
    const glyphs = Array.from(base);
    const rubyAt = new Map<number, { reading: string; span: number }>();
    for (const r of ruby) {
      if (r.start >= 0 && r.start < glyphs.length && r.reading) {
        rubyAt.set(r.start, { reading: r.reading, span: r.length });
      }
    }
    const dur = Math.max(0.02, to - from);
    const step = dur / Math.max(1, glyphs.length);
    glyphs.forEach((ch, gi) => {
      const w = ch === ' ' ? spaceW : ctx.measureText(ch).width;
      const mark = rubyAt.get(gi) ?? autoAt.get(baseOffset + gi);
      chars.push({
        ch,
        w,
        adv: w + tracking,
        start: from + step * gi,
        end: from + step * (gi + 1),
        ruby: mark?.reading,
        rubySpan: mark?.span,
      });
    });
    baseOffset += glyphs.length;
  };

  parts.forEach((part, pi) => {
    pushParsed(part.raw, part.from, part.to);
    if (pi < parts.length - 1) {
      chars.push({ ch: ' ', w: spaceW, adv: spaceW + tracking, start: part.to, end: part.to });
      baseOffset += 1;
    }
  });
  // The last glyph has no trailing gap, so its tracking must not widen the line.
  const total = chars.length ? Math.max(0, chars.reduce((sum, c) => sum + c.adv, 0) - tracking) : 0;
  return { chars, total, text: chars.map((c) => c.ch).join('') };
}

/**
 * Build the romaji row from the base row: kana become Hepburn romaji and each
 * ruby reading becomes the romaji of the kanji it sits on. Timings of the
 * source glyphs are carried over, so the sweep follows the Japanese line.
 */
function layoutRomaji(
  ctx: CanvasRenderingContext2D,
  base: { chars: CharBox[] },
  style: Style,
  fontSize: number,
  tracking: number,
): { chars: CharBox[]; total: number; text: string } {
  ctx.font = fontString(style, fontSize);
  const spaceW = ctx.measureText(' ').width;
  const out: { ch: string; start: number; end: number }[] = [];
  const pushSpan = (text: string, start: number, end: number) => {
    const glyphs = Array.from(text);
    const step = Math.max(0, end - start) / Math.max(1, glyphs.length);
    glyphs.forEach((ch, gi) => out.push({ ch, start: start + step * gi, end: Math.max(start + 0.01, start + step * (gi + 1)) }));
  };
  const baseChars = base.chars;
  let i = 0;
  while (i < baseChars.length) {
    const c = baseChars[i];
    if (c.ruby) {
      const span = Math.max(1, c.rubySpan ?? 1);
      const endIdx = Math.min(baseChars.length - 1, i + span - 1);
      const start = c.start;
      const end = Math.max(start + 0.02, baseChars[endIdx].end);
      pushSpan(romanize(c.ruby).map((g) => g.ch).join(''), start, end);
      i = endIdx + 1;
      continue;
    }
    if (isKanaChar(c.ch)) {
      let j = i;
      let run = '';
      while (j < baseChars.length && isKanaChar(baseChars[j].ch)) {
        run += baseChars[j].ch;
        j++;
      }
      const groups = new Map<number, string[]>();
      for (const g of romanize(run)) {
        const list = groups.get(g.src) ?? [];
        list.push(g.ch);
        groups.set(g.src, list);
      }
      groups.forEach((letters, src) => {
        const source = baseChars[i + src];
        if (!source) return;
        pushSpan(letters.join(''), source.start, source.end);
      });
      i = j;
      continue;
    }
    if (c.ch.trim() === '') {
      out.push({ ch: ' ', start: c.start, end: c.end });
    } else {
      const mapped = romajiPunctuation(c.ch);
      out.push({ ch: mapped, start: c.start, end: Math.max(c.start + 0.01, c.end) });
    }
    i++;
  }
  // A romaji line opens with a capital letter, like the reference mock-ups.
  const first = out.find((g) => /[a-z]/i.test(g.ch));
  if (first) first.ch = first.ch.toUpperCase();

  const chars: CharBox[] = out.map((g) => {
    const w = g.ch === ' ' ? spaceW : ctx.measureText(g.ch).width;
    return { ch: g.ch, w, adv: w + tracking, start: g.start, end: Math.max(g.start + 0.01, g.end) };
  });
  const total = chars.length ? Math.max(0, chars.reduce((sum, c) => sum + c.adv, 0) - tracking) : 0;
  return { chars, total, text: chars.map((c) => c.ch).join('') };
}

/** Reading boxes centred over each kanji run, in pixels from the row start. */
function rubyBoxes(chars: CharBox[]): RubyBox[] {
  const out: RubyBox[] = [];
  let x = 0;
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    if (c.ruby) {
      const span = Math.max(1, c.rubySpan ?? 1);
      let runW = 0;
      for (let j = i; j < Math.min(chars.length, i + span); j++) runW += chars[j].w;
      out.push({ reading: c.ruby, x, w: runW });
    }
    x += c.adv;
  }
  return out;
}

/** Fill paint for one text layer: solid colour, or a gradient across the row. */
function textPaint(
  ctx: CanvasRenderingContext2D,
  style: Style,
  from: string,
  to: string,
  mode: FillMode,
  x: number,
  y: number,
  w: number,
  h: number,
): string | CanvasGradient {
  if (mode === 'solid') return from;
  const cx = x + w / 2;
  if (mode === 'radial') {
    const radius = Math.max(1, Math.max(w, h) / 2);
    const g = ctx.createRadialGradient(cx, y, 0, cx, y, radius);
    g.addColorStop(0, from);
    g.addColorStop(1, to);
    return g;
  }
  const angle = ((style.gradientAngle || 0) * Math.PI) / 180;
  const half = (Math.abs(Math.cos(angle)) * w + Math.abs(Math.sin(angle)) * h) / 2 || 1;
  const dx = Math.cos(angle) * half;
  const dy = Math.sin(angle) * half;
  const g = ctx.createLinearGradient(cx - dx, y - dy, cx + dx, y + dy);
  g.addColorStop(0, from);
  g.addColorStop(1, to);
  return g;
}

function paint(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  fill: string | CanvasGradient,
  style: Style,
  shadow: boolean,
): void {
  if (shadow && style.shadowEnabled) {
    ctx.shadowColor = style.shadowColor;
    ctx.shadowBlur = style.shadowBlur;
    ctx.shadowOffsetX = style.shadowOffsetX;
    ctx.shadowOffsetY = style.shadowOffsetY;
  } else {
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
  }
  if (style.strokeEnabled && style.strokeWidth > 0) {
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;
    ctx.lineWidth = style.strokeWidth * 2;
    ctx.strokeStyle = style.strokeColor;
    ctx.strokeText(text, x, y);
  }
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
}

/** Fill and style of a layer pass: unsung, or sung (fill or outline mode). */
function fillFor(
  ctx: CanvasRenderingContext2D,
  style: Style,
  base: Style,
  layer: Layer,
  x0: number,
  y: number,
  mode: 'base' | 'lit',
): { fill: string | CanvasGradient; paintStyle: Style } {
  const outlineLit =
    mode === 'lit' && style.highlightMode === 'outline' && base.strokeEnabled && base.strokeWidth > 0;
  if (mode === 'lit' && !outlineLit) {
    return {
      fill: textPaint(
        ctx,
        style,
        style.highlightColor,
        style.highlightColor2,
        style.highlightFill,
        x0,
        y,
        layer.total,
        layer.font,
      ),
      paintStyle: base,
    };
  }
  return {
    fill: textPaint(
      ctx,
      style,
      style.baseColor,
      style.baseColor2,
      style.baseFill,
      x0,
      y,
      layer.total,
      layer.font,
    ),
    paintStyle: outlineLit ? { ...base, strokeColor: style.highlightColor } : base,
  };
}

/** Paint one layer (glyphs + furigana) at its anchor, in base or sung colours. */
function paintLayer(
  ctx: CanvasRenderingContext2D,
  layer: Layer,
  x0: number,
  centerY: number,
  style: Style,
  mode: 'base' | 'lit',
  shadow: boolean,
): void {
  const layerStyle: Style = layer.stroke === style.strokeWidth ? style : { ...style, strokeWidth: layer.stroke };
  const { fill, paintStyle } = fillFor(ctx, style, layerStyle, layer, x0, centerY, mode);
  ctx.save();
  ctx.font = fontString(layerStyle, layer.font);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  if (layer.whole || layer.chars.length === 0) {
    paint(ctx, layer.text, x0, centerY, fill, paintStyle, shadow);
  } else {
    let gx = x0;
    for (const c of layer.chars) {
      if (c.ch.trim()) paint(ctx, c.ch, gx, centerY, fill, paintStyle, shadow);
      gx += c.adv;
    }
  }
  if (layer.ruby && layer.ruby.length) {
    const rubyFont = Math.max(6, layer.font * (style.furiganaScale ?? 0.45));
    const rubyY = centerY - layer.font * 0.5 - rubyFont * 0.62;
    const rubyStyle: Style =
      layer.stroke > 0 ? { ...paintStyle, strokeWidth: layer.stroke * (rubyFont / layer.font) } : paintStyle;
    ctx.font = fontString(rubyStyle, rubyFont);
    ctx.textAlign = 'center';
    for (const r of layer.ruby) {
      paint(ctx, r.reading, x0 + r.x + r.w / 2, rubyY, fill, rubyStyle, shadow);
    }
  }
  ctx.restore();
}

/** Neon halo under a layer: a soft glow in the glow colour. */
function paintLayerGlow(ctx: CanvasRenderingContext2D, layer: Layer, x0: number, centerY: number, style: Style): void {
  const glowBlur = style.glowBlur || 0;
  if (!style.glowEnabled || glowBlur <= 0) return;
  ctx.save();
  ctx.font = fontString(style, layer.font);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = style.glowColor;
  ctx.shadowBlur = glowBlur;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;
  ctx.fillStyle = style.glowColor;
  ctx.strokeStyle = style.glowColor;
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;
  ctx.lineWidth =
    style.strokeEnabled && style.strokeWidth > 0
      ? style.strokeWidth * 2
      : Math.max(1.5, layer.font * 0.05);
  const halo = (txt: string, hx: number) => {
    if (txt.trim()) ctx.strokeText(txt, hx, centerY);
    ctx.fillText(txt, hx, centerY);
  };
  if (layer.whole) {
    halo(layer.text, x0);
  } else {
    let gx = x0;
    for (const c of layer.chars) {
      halo(c.ch, gx);
      gx += c.adv;
    }
  }
  ctx.restore();
}

function drawLine(
  ctx: CanvasRenderingContext2D,
  line: Line,
  time: number,
  style: Style,
  opts: {
    alpha: number;
    scale: number;
    y: number;
    karaoke: boolean;
    align: Align;
    x: number;
    /** Time the line starts to appear (default: its start). */
    appear?: number;
    /** Time the line is gone (default: its end). */
    leave?: number;
  },
): void {
  if (!parseRuby(line.text).base.trim()) return;

  // Each row may hug a different edge, so only the room on its own side counts.
  const margin = style.width * 0.03;
  const maxW =
    opts.align === 'left'
      ? style.width - opts.x - margin
      : opts.align === 'right'
        ? opts.x - margin
        : Math.min(opts.x, style.width - opts.x) * 2 - margin * 2;
  // Tracking is set in px at the base font size, so it shrinks with the line.
  const trackingAt = (size: number) => (style.tracking || 0) * (size / Math.max(1, style.fontSize));
  const useRomaji = style.showRomaji === true && isJapaneseText(line.text);
  const furigana = style.furigana === true;

  const build = (size: number): { main: Layer; guide?: Layer } | null => {
    const track = trackingAt(size);
    const base = layoutBase(ctx, line, style, size, track);
    if (!base.chars.length) return null;
    if (!useRomaji) {
      const main: Layer = {
        chars: base.chars,
        total: base.total,
        font: size,
        track,
        text: base.text,
        whole: track === 0,
        ruby: furigana ? rubyBoxes(base.chars) : undefined,
        stroke: style.strokeWidth,
      };
      return { main };
    }
    const romaji = layoutRomaji(ctx, base, style, size, track);
    const main: Layer = {
      chars: romaji.chars,
      total: romaji.total,
      font: size,
      track,
      text: romaji.text,
      whole: track === 0,
      stroke: style.strokeWidth,
    };
    const guideFont = Math.max(8, size * (style.romajiGuideScale ?? 0.58));
    const guideTrack = trackingAt(guideFont);
    const guideBase = layoutBase(ctx, line, style, guideFont, guideTrack);
    // Spread the small Japanese row so it sits over the romaji row, like the mock-ups.
    const n = guideBase.chars.length;
    let extra = 0;
    if (n > 1 && romaji.total > guideBase.total) {
      extra = Math.min(guideFont * 1.1, (romaji.total - guideBase.total) / (n - 1));
    }
    if (extra > 0) {
      for (let i = 0; i < n - 1; i++) guideBase.chars[i].adv += extra;
    }
    const guide: Layer = {
      chars: guideBase.chars,
      total: guideBase.total + extra * Math.max(0, n - 1),
      font: guideFont,
      track: guideTrack + extra,
      text: guideBase.text,
      whole: extra === 0 && guideTrack === 0,
      ruby: furigana ? rubyBoxes(guideBase.chars) : undefined,
      stroke: style.strokeWidth * (guideFont / size),
    };
    return { main, guide };
  };

  let fontSize = style.fontSize * opts.scale;
  let layers = build(fontSize);
  if (!layers) return;
  const widest = Math.max(layers.main.total, layers.guide?.total ?? 0);
  if (widest > maxW && widest > 0) {
    fontSize = Math.max(8, fontSize * ((maxW / widest) * 0.99));
    layers = build(fontSize);
    if (!layers) return;
  }
  const { main, guide } = layers;
  if (!main.chars.length || main.total <= 0) return;

  const anchor = opts.x;
  const mainX0 =
    opts.align === 'left' ? anchor : opts.align === 'right' ? anchor - main.total : anchor - main.total / 2;
  const guideX0 = !guide
    ? 0
    : opts.align === 'left'
      ? anchor
      : opts.align === 'right'
        ? anchor - guide.total
        : anchor - guide.total / 2;

  // Fade / Roll / Zoom: the fade times also drive the movement.
  const anim = style.transition ?? 'fade';
  const fading = style.fadeEnabled !== false && anim !== 'none';
  const fadeIn = fading ? style.fadeIn / 1000 : 0;
  const fadeOut = fading ? style.fadeOut / 1000 : 0;
  const appear = opts.appear ?? line.start;
  const leave = opts.leave ?? line.end;
  let alpha = opts.alpha;
  let moveY = 0;
  let animScale = 1;
  if (opts.karaoke) {
    const pIn = fadeIn > 0 ? Math.max(0, Math.min(1, (time - appear) / fadeIn)) : 1;
    // Fade out only in the room after the last word: a line that leaves right
    // when it ends keeps its full colour until the wipe has reached the end.
    const outFrom = leave - fadeOut;
    const pOut =
      fadeOut > 0 && outFrom >= line.end - 0.001
        ? Math.max(0, Math.min(1, (leave - time) / fadeOut))
        : 1;
    alpha *= pIn * pOut;
    if (anim === 'roll') moveY = (1 - pIn) * fontSize * 0.55 - (1 - pOut) * fontSize * 0.55;
    else if (anim === 'zoom') animScale = 0.84 + 0.16 * Math.min(pIn, pOut);
  }
  alpha = Math.max(0, Math.min(1, alpha));
  if (alpha <= 0.004) return;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  const baseY = opts.y + moveY;
  const guideY = baseY - fontSize * 0.74;
  if (animScale !== 1) {
    const cx = mainX0 + main.total / 2;
    ctx.translate(cx, baseY);
    ctx.scale(animScale, animScale);
    ctx.translate(-cx, -baseY);
  }

  paintLayerGlow(ctx, main, mainX0, baseY, style);
  paintLayer(ctx, main, mainX0, baseY, style, 'base', true);
  if (guide) paintLayer(ctx, guide, guideX0, guideY, style, 'base', true);

  // Karaoke sweep: the sung part is painted again inside a clip that follows the timing.
  if (opts.karaoke && style.karaokeMode !== 'none' && time >= line.start) {
    const sweepOf = (layer: Layer): number => {
      let sweep = 0;
      for (const c of layer.chars) {
        if (time >= c.end) {
          sweep += c.adv;
          continue;
        }
        if (time > c.start) {
          const p = style.karaokeMode === 'word' ? 0 : (time - c.start) / Math.max(0.001, c.end - c.start);
          sweep += c.adv * Math.min(1, Math.max(0, p));
        }
        break;
      }
      return sweep;
    };
    const lit = (layer: Layer, x0: number, centerY: number) => {
      const sweep = sweepOf(layer);
      if (sweep <= 0) return;
      ctx.save();
      // Italic glyphs lean right, so the clip starts a little left of the line.
      const padLeft = style.italic ? layer.font * 0.28 : 4;
      const padRight = style.italic ? layer.font * 0.28 : 0;
      // Tall enough for the furigana above and for the small Japanese row above romaji.
      ctx.beginPath();
      ctx.rect(x0 - padLeft, baseY - fontSize * 2, sweep + padLeft + padRight, fontSize * 3);
      ctx.clip();
      ctx.shadowColor = 'transparent';
      ctx.shadowBlur = 0;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 0;
      paintLayer(ctx, layer, x0, centerY, style, 'lit', false);
      ctx.restore();
    };
    lit(main, mainX0, baseY);
    if (guide) lit(guide, guideX0, guideY);
  }
  ctx.restore();
}

export interface DrawOptions {
  checker?: boolean;
  /** Used by the exporter to render pure background instead of transparency. */
  solid?: boolean;
  /** True in the preview: the channel card is an editing aid, not part of the video. */
  interactive?: boolean;
  /** Draw at another resolution: the canvas is style pixels times this factor. */
  scale?: number;
}

export function drawFrame(
  ctx: CanvasRenderingContext2D,
  project: Project,
  bg: BackgroundMedia,
  time: number,
  opts: DrawOptions = {},
): void {
  const style = project.style;
  const { width, height } = style;
  // Delay Time: the lyrics run `delay` ms behind the audio.
  const t = time - (style.delay || 0) / 1000;
  const scale = opts.scale && opts.scale > 0 ? opts.scale : 1;
  ctx.save();
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, width, height);

  if (backgroundReady(bg) && bg.kind === 'image' && bg.image) {
    drawCover(ctx, bg.image, width, height);
  } else if (backgroundReady(bg) && bg.kind === 'video' && bg.video) {
    drawCover(ctx, bg.video, width, height);
  } else if (opts.checker) {
    const pat = checkerPattern();
    if (pat) {
      ctx.fillStyle = pat;
      ctx.fillRect(0, 0, width, height);
    } else {
      ctx.fillStyle = '#3a3a3a';
      ctx.fillRect(0, 0, width, height);
    }
  } else {
    ctx.fillStyle = style.bgColor || '#000000';
    ctx.fillRect(0, 0, width, height);
  }

  if (style.bgDim > 0) {
    ctx.fillStyle = `rgba(0,0,0,${Math.min(1, Math.max(0, style.bgDim))})`;
    ctx.fillRect(0, 0, width, height);
  }

  // Two rows: each one can hold its own line, so a second vocal that starts
  // before the previous line ends stays on screen instead of replacing it.
  const rowLayout = (row: LyricRow): { align: Align; x: number; y: number } => {
    const own = style.rows?.[row];
    return {
      align: own?.align ?? style.align,
      x: own?.x ?? style.posX,
      y: own?.y ?? style.posY + row * style.fontSize * style.lineGap,
    };
  };
  const leadIn = Math.max(0, style.lineLeadIn || 0);
  const hold = Math.max(0, style.holdTime || 0);
  /**
   * The line a row shows now. It appears `lineLeadIn` seconds early (so the
   * singer reads it before the wipe), stays `holdTime` after its last word,
   * and gives the row up when the next line on that row is ready.
   */
  const shown = (row: LyricRow): { line: Line; appear: number; leave: number } | null => {
    const list = project.lines.filter((l) => !l.untimed && rowOf(l) === row).sort((a, b) => a.start - b.start);
    // Windows never overlap: a line cannot appear before the one in front of
    // it has finished, so the row never jumps to the next line and back.
    let best: { line: Line; appear: number; leave: number } | null = null;
    for (let i = 0; i < list.length; i++) {
      const line = list[i];
      const prevEnd = i > 0 ? list[i - 1].end : Number.NEGATIVE_INFINITY;
      const next = list[i + 1];
      // The next line waits for this one to end before its own early show.
      const nextAppear = next ? Math.max(next.start - leadIn, line.end) : Number.POSITIVE_INFINITY;
      const appear = Math.max(line.start - leadIn, prevEnd);
      const leave = Math.max(line.start + 0.1, Math.min(line.end + hold, nextAppear));
      if (t < appear || t > leave) continue;
      // A later window starts where this one ends, so the later line wins there.
      best = { line, appear, leave };
    }
    return best;
  };
  // Soonest line on a row that starts at/after `from` (array order is not time order).
  const nextIn = (row: number, from: number): Line | undefined => {
    let best: Line | undefined;
    for (const l of project.lines) {
      if (l.untimed || rowOf(l) !== row || l.start < from - 0.001) continue;
      if (!best || l.start < best.start) best = l;
    }
    return best;
  };
  const dim = (line: Line, row: LyricRow) => {
    const place = rowLayout(row);
    drawLine(ctx, line, t, resolveRowStyle(style, row), {
      alpha: style.nextOpacity,
      scale: style.nextScale,
      y: place.y,
      karaoke: false,
      align: place.align,
      x: place.x,
    });
  };
  // A row can hold only one line: the line whose turn it is wins over a
  // preview, and a preview is never painted twice on the same baseline.
  for (const row of [0, 1] as const) {
    const entry = shown(row);
    if (entry) {
      const place = rowLayout(row);
      drawLine(ctx, entry.line, t, resolveRowStyle(style, row), {
        alpha: 1,
        scale: 1,
        y: place.y,
        karaoke: true,
        align: place.align,
        x: place.x,
        appear: entry.appear,
        leave: entry.leave,
      });
      continue;
    }
    if (!style.showNext) continue;
    const upcoming = nextIn(row, t);
    if (!upcoming) continue;
    // At the start of the song the row stays empty: no dim preview before the
    // first line, it only shows when its lead-in starts. The preview is for the
    // gap between two lines on the same row.
    const hasEarlier = project.lines.some(
      (l) => !l.untimed && l !== upcoming && rowOf(l) === row && l.end <= upcoming.start,
    );
    if (hasEarlier) dim(upcoming, row);
  }

  // MIDI overlays sit above the background and below nothing else, so the same
  // drawing runs in the preview, the PNG export and the video render.
  if (project.midi) {
    // The falling piano roll and the pitch guide follow their own switch.
    const view = midiViewOf(style);
    if (view === 'pianoRoll') drawPianoRoll(ctx, project, t);
    if (style.showNoteHighway) drawNoteHighway(ctx, project, t);
  }

  // Song info card and structure tag sit on top of everything else.
  drawSongInfo(ctx, project, t);

  ctx.restore();
}
