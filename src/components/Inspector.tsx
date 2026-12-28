import { memo, useEffect, useState, type ReactNode } from 'react';
import { fontBridgeAvailable, loadInstalledFonts } from '../lib/fonts';
import { t } from '../lib/i18n';
import { channelInstrument } from '../lib/midi';
import {
  GUIDE_LOOKS,
  STYLE_SOURCES,
  loadStyleSync,
  saveStyleSync,
  syncStyleSources,
  type StyleSyncState,
} from '../lib/styleSources';
import {
  midiViewOf,
  type Align,
  type FillMode,
  type LineTransition,
  type MidiView,
  type Project,
  type RowLayout,
  type Style,
} from '../types';

interface Props {
  project: Project;
  onStyle: (patch: Partial<Style>) => void;
  onMuteChannel?: (channel: number) => void;
}

const FONTS = [
  'Segoe UI',
  'Arial',
  'Tahoma',
  'Verdana',
  'Trebuchet MS',
  'Times New Roman',
  'Georgia',
  'Impact',
  'Roboto',
  'Noto Sans',
  'Noto Sans Vietnamese',
  'Microsoft YaHei',
  'Yu Gothic UI',
  'Meiryo',
];

const PRESETS: { label: string; w: number; h: number }[] = [
  { label: 'HD 1920×1080', w: 1920, h: 1080 },
  { label: 'HD 1280×720', w: 1280, h: 720 },
  { label: '4K 3840×2160', w: 3840, h: 2160 },
  { label: 'Square 1080×1080', w: 1080, h: 1080 },
  { label: 'Vertical 1080×1920', w: 1080, h: 1920 },
];

/**
 * Ready-made text looks taken from reference karaoke videos: two staggered rows,
 * white text, a coloured outline for each row and a soft glow around it.
 */
const LOOKS: { id: string; label: string; hint: string; patch: (s: Style) => Partial<Style> }[] = [
  {
    id: 'neon',
    label: 'Neon pink + green',
    hint: 'Bold upright, green outline, pink glow. Row 1 left, row 2 indented.',
    patch: (s) => {
      const k = s.width / 1920;
      return {
        fontWeight: 700,
        italic: false,
        fontSize: Math.max(14, Math.round(60 * k)),
        baseColor: '#ffffff',
        baseFill: 'solid',
        highlightColor: '#ff3d9c',
        highlightFill: 'solid',
        highlightMode: 'fill',
        furigana: false,
        showRomaji: false,
        strokeEnabled: true,
        strokeColor: '#45e06b',
        strokeWidth: Math.max(1, Math.round(3.5 * k * 2) / 2),
        shadowEnabled: false,
        glowEnabled: true,
        glowColor: '#ff3df0',
        glowBlur: Math.round(16 * k),
        showNext: true,
        rows: [
          { align: 'left', x: Math.round(s.width * 0.17), y: Math.round(s.height * 0.78) },
          { align: 'left', x: Math.round(s.width * 0.43), y: Math.round(s.height * 0.89) },
        ],
      };
    },
  },
  {
    id: 'pastel',
    label: 'Pastel blue + pink',
    hint: 'Bold italic, blue row and pink row, soft glow in the row colour.',
    patch: (s) => {
      const k = s.width / 1920;
      return {
        fontWeight: 700,
        italic: true,
        fontSize: Math.max(14, Math.round(64 * k)),
        baseColor: '#ffffff',
        baseFill: 'solid',
        highlightColor: '#d9d2ff',
        highlightFill: 'solid',
        highlightMode: 'fill',
        furigana: false,
        showRomaji: false,
        strokeEnabled: true,
        strokeColor: '#8c9bff',
        strokeWidth: Math.max(1, Math.round(3 * k * 2) / 2),
        shadowEnabled: false,
        glowEnabled: true,
        glowColor: '#8c9bff',
        glowBlur: Math.round(14 * k),
        showNext: true,
        rows: [
          {
            align: 'left',
            x: Math.round(s.width * 0.062),
            y: Math.round(s.height * 0.71),
            strokeColor: '#8c9bff',
            glowColor: '#8c9bff',
            highlightColor: '#b3bcff',
          },
          {
            align: 'left',
            x: Math.round(s.width * 0.42),
            y: Math.round(s.height * 0.855),
            strokeColor: '#ff7bd5',
            glowColor: '#ff7bd5',
            highlightColor: '#ff9ee0',
          },
        ],
      };
    },
  },
  {
    id: 'japanese-green',
    label: 'Japanese · green outline',
    hint: 'White text, green outline that sweeps with the song, furigana above kanji. Type 死(し) or {死|し} for readings.',
    patch: (s) => {
      const k = s.width / 1920;
      return {
        fontFamily: 'Yu Gothic UI',
        fontWeight: 700,
        italic: false,
        fontSize: Math.max(14, Math.round(64 * k)),
        baseColor: '#ffffff',
        baseColor2: '#ffffff',
        baseFill: 'solid',
        highlightColor: '#14c800',
        highlightColor2: '#14c800',
        highlightFill: 'solid',
        highlightMode: 'outline',
        strokeEnabled: true,
        strokeColor: '#000000',
        strokeWidth: Math.max(1, Math.round(5 * k * 2) / 2),
        shadowEnabled: true,
        shadowColor: '#000000',
        shadowBlur: 0,
        shadowOffsetX: 0,
        shadowOffsetY: Math.round(4 * k),
        glowEnabled: false,
        karaokeMode: 'sweep',
        furigana: true,
        furiganaScale: 0.42,
        showRomaji: false,
        showNext: true,
        nextScale: 1,
        nextOpacity: 1,
        rows: [
          { align: 'left', x: Math.round(s.width * 0.06), y: Math.round(s.height * 0.72) },
          { align: 'left', x: Math.round(s.width * 0.28), y: Math.round(s.height * 0.845) },
        ],
      };
    },
  },
  {
    id: 'japanese-romaji',
    label: 'Japanese · romaji',
    hint: 'Big romaji karaoke line with the small Japanese line above it, furigana and green outline sweep.',
    patch: (s) => {
      const k = s.width / 1920;
      return {
        fontFamily: 'Yu Gothic UI',
        fontWeight: 700,
        italic: false,
        fontSize: Math.max(14, Math.round(64 * k)),
        baseColor: '#ffffff',
        baseColor2: '#ffffff',
        baseFill: 'solid',
        highlightColor: '#14c800',
        highlightColor2: '#14c800',
        highlightFill: 'solid',
        highlightMode: 'outline',
        strokeEnabled: true,
        strokeColor: '#000000',
        strokeWidth: Math.max(1, Math.round(5 * k * 2) / 2),
        shadowEnabled: true,
        shadowColor: '#000000',
        shadowBlur: 0,
        shadowOffsetX: 0,
        shadowOffsetY: Math.round(4 * k),
        glowEnabled: false,
        karaokeMode: 'sweep',
        furigana: true,
        furiganaScale: 0.42,
        showRomaji: true,
        romajiGuideScale: 0.58,
        showNext: true,
        nextScale: 1,
        nextOpacity: 1,
        rows: [
          { align: 'center', x: Math.round(s.width * 0.5), y: Math.round(s.height * 0.72) },
          { align: 'center', x: Math.round(s.width * 0.5), y: Math.round(s.height * 0.845) },
        ],
      };
    },
  },
];

function Num({
  value,
  onChange,
  min,
  max,
  step = 1,
}: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
}) {
  return (
    <input
      type="number"
      value={Number.isFinite(value) ? value : 0}
      min={min}
      max={max}
      step={step}
      onChange={(e) => {
        const v = Number(e.target.value);
        if (Number.isFinite(v)) onChange(v);
      }}
    />
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="field">
      <label>{label}</label>
      <div className="ctl">{children}</div>
    </div>
  );
}

/** Solid / Linear Gradient / Radial Gradient, the fill styles of the Sayatoo engine. */
function FillModeRow({ value, onChange }: { value: FillMode; onChange: (m: FillMode) => void }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value as FillMode)}>
      <option value="solid">Solid</option>
      <option value="linear">Linear gradient</option>
      <option value="radial">Radial gradient</option>
    </select>
  );
}

export const Inspector = memo(function Inspector({ project, onStyle, onMuteChannel }: Props) {
  const [tab, setTab] = useState<'basic' | 'text' | 'effects'>('basic');
  /** Systems fonts of this computer, merged with the built-in suggestions. */
  const [systemFonts, setSystemFonts] = useState<string[]>([]);
  /** Last result of reading the guide articles for the bundled looks. */
  const [guideSync, setGuideSync] = useState<StyleSyncState | null>(() => loadStyleSync());
  const [guideSyncing, setGuideSyncing] = useState(false);

  const syncGuides = async () => {
    setGuideSyncing(true);
    try {
      const next = await syncStyleSources(guideSync);
      saveStyleSync(next);
      setGuideSync(next);
    } finally {
      setGuideSyncing(false);
    }
  };

  const guideSyncText = (): string => {
    if (guideSyncing) return t('Reading the source articles…');
    if (!guideSync) return t('Bundled guide looks. Sync to check the source articles.');
    const reachable = guideSync.sources.filter((source) => source.ok).length;
    const changed = guideSync.sources.filter((source) => source.changed).length;
    const when = new Date(guideSync.syncedAt).toLocaleString();
    const changedPart = changed ? ` · ${changed} ${t('article(s) changed')}` : '';
    return `${t('Sources reachable')}: ${reachable}/${STYLE_SOURCES.length}${changedPart} · ${t('last sync')} ${when}`;
  };

  useEffect(() => {
    if (!fontBridgeAvailable()) return;
    let alive = true;
    void loadInstalledFonts().then((fonts) => {
      if (alive) setSystemFonts(fonts);
    });
    return () => {
      alive = false;
    };
  }, []);

  const fontChoices = systemFonts.length
    ? [...FONTS, ...systemFonts.filter((f) => !FONTS.includes(f))]
    : FONTS;
  const s = project.style;
  const gradient = s.baseFill !== 'solid' || s.highlightFill !== 'solid';

  /** Placement of a row, falling back to the shared layout when it is not set. */
  const rowLayout = (i: 0 | 1): RowLayout =>
    s.rows?.[i] ?? { align: s.align, x: s.posX, y: s.posY + i * s.fontSize * s.lineGap };

  const setRow = (i: 0 | 1, patch: Partial<RowLayout>) => {
    const next: [RowLayout, RowLayout] = s.rows
      ? [{ ...s.rows[0] }, { ...s.rows[1] }]
      : [rowLayout(0), rowLayout(1)];
    next[i] = { ...next[i], ...patch };
    onStyle({ rows: next });
  };

  return (
    <div className="panel right">
      <div className="tabs">
        <button className={tab === 'basic' ? 'on' : ''} onClick={() => setTab('basic')}>
          Basic
        </button>
        <button className={tab === 'text' ? 'on' : ''} onClick={() => setTab('text')}>
          Text
        </button>
        <button className={tab === 'effects' ? 'on' : ''} onClick={() => setTab('effects')}>
          Effects
        </button>
      </div>
      <div className="inspector-body">
        {tab === 'basic' && (
          <>
            <details className="group" open>
              <summary>Quick looks</summary>
              {LOOKS.map((look) => (
                <div key={look.id} className="row-group">
                  <Row label={look.label}>
                    <button type="button" className="mini" onClick={() => onStyle(look.patch(s))}>
                      Apply
                    </button>
                  </Row>
                  <div className="muted">{look.hint}</div>
                </div>
              ))}
              <div className="row-group">
                <div className="row-group-title">Guide looks</div>
                {GUIDE_LOOKS.map((look) => {
                  const source = STYLE_SOURCES.find((item) => item.id === look.source);
                  const status = guideSync?.sources.find((item) => item.id === look.source);
                  return (
                    <div key={look.id} className="row-group">
                      <Row label={look.label}>
                        <button type="button" className="mini" onClick={() => onStyle(look.patch(s))}>
                          Apply
                        </button>
                      </Row>
                      <div className="muted">
                        {look.hint}{' '}
                        {source && (
                          <a href={source.url} target="_blank" rel="noreferrer">
                            Open article
                          </a>
                        )}
                        {status && !status.ok ? ` · ${status.error || 'not reachable'}` : ''}
                        {status?.changed ? ` · ${t('the article changed since the last sync')}` : ''}
                      </div>
                    </div>
                  );
                })}
                <Row label="Sync">
                  <button
                    type="button"
                    className="mini"
                    disabled={guideSyncing}
                    onClick={() => void syncGuides()}
                  >
                    Sync from sources
                  </button>
                </Row>
                <div className="muted">{guideSyncText()}</div>
              </div>
            </details>

            <details className="group" open>
              <summary>Screen</summary>
              <Row label="Preset">
                <select
                  value={`${s.width}x${s.height}`}
                  onChange={(e) => {
                    const [w, h] = e.target.value.split('x').map(Number);
                    onStyle({
                      width: w,
                      height: h,
                      posX: w / 2,
                      posY: Math.round(h * 0.76),
                      fontSize: Math.max(14, Math.round((w / 1920) * project.style.fontSize)),
                      // Row positions are in project pixels, so scale them with the canvas.
                      rows: s.rows
                        ? [
                            {
                              align: s.rows[0].align,
                              x: Math.round((s.rows[0].x * w) / s.width),
                              y: Math.round((s.rows[0].y * h) / s.height),
                            },
                            {
                              align: s.rows[1].align,
                              x: Math.round((s.rows[1].x * w) / s.width),
                              y: Math.round((s.rows[1].y * h) / s.height),
                            },
                          ]
                        : undefined,
                    });
                  }}
                >
                  <option value="custom">
                    {s.width}×{s.height} (custom)
                  </option>
                  {PRESETS.map((p) => (
                    <option key={p.label} value={`${p.w}x${p.h}`}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </Row>
              <Row label="Width">
                <Num value={s.width} min={320} max={7680} onChange={(v) => onStyle({ width: v })} />
              </Row>
              <Row label="Height">
                <Num value={s.height} min={240} max={4320} onChange={(v) => onStyle({ height: v })} />
              </Row>
              <Row label="Background colour">
                <input
                  type="color"
                  value={s.bgColor}
                  onChange={(e) => onStyle({ bgColor: e.target.value })}
                />
                <span className="unit">{s.bgColor}</span>
              </Row>
              <Row label="Background dim">
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={s.bgDim}
                  onChange={(e) => onStyle({ bgDim: Number(e.target.value) })}
                />
                <span className="unit">{Math.round(s.bgDim * 100)}%</span>
              </Row>
            </details>

            <details className="group" open>
              <summary>Layout</summary>
              <Row label="Align">
                <select value={s.align} onChange={(e) => onStyle({ align: e.target.value as Style['align'] })}>
                  <option value="left">Left</option>
                  <option value="center">Center</option>
                  <option value="right">Right</option>
                </select>
              </Row>
              <Row label="Position X">
                <Num value={s.posX} onChange={(v) => onStyle({ posX: v })} />
              </Row>
              <Row label="Position Y">
                <Num value={s.posY} onChange={(v) => onStyle({ posY: v })} />
              </Row>
              <Row label="Row gap">
                <Num value={s.lineGap} step={0.1} onChange={(v) => onStyle({ lineGap: v })} />
                <span className="unit">× font</span>
              </Row>
              <Row label="Next line">
                <label className="chk">
                  <input
                    type="checkbox"
                    checked={s.showNext}
                    onChange={(e) => onStyle({ showNext: e.target.checked })}
                  />
                  show preview
                </label>
              </Row>
            </details>

            <details className="group" open>
              <summary>Row layout (two rows)</summary>
              {([0, 1] as const).map((i) => {
                const place = rowLayout(i);
                return (
                  <div key={i} className="row-group">
                    <div className="row-group-title">Row {i + 1}</div>
                    <Row label="Align">
                      <select
                        value={place.align}
                        onChange={(e) => setRow(i, { align: e.target.value as Align })}
                      >
                        <option value="left">Left</option>
                        <option value="center">Center</option>
                        <option value="right">Right</option>
                      </select>
                    </Row>
                    <Row label="Position X">
                      <Num value={place.x} onChange={(v) => setRow(i, { x: v })} />
                    </Row>
                    <Row label="Position Y">
                      <Num value={place.y} onChange={(v) => setRow(i, { y: v })} />
                    </Row>
                    <Row label="Singer">
                      <input
                        value={place.label ?? ''}
                        placeholder={`Row ${i + 1}`}
                        onChange={(e) => setRow(i, { label: e.target.value || undefined })}
                      />
                    </Row>
                    <Row label="Text color">
                      <input
                        type="color"
                        value={place.baseColor ?? s.baseColor}
                        onChange={(e) => setRow(i, { baseColor: e.target.value })}
                      />
                      <span className="unit">{place.baseColor ?? 'shared'}</span>
                    </Row>
                    <Row label="Karaoke color">
                      <input
                        type="color"
                        value={place.highlightColor ?? s.highlightColor}
                        onChange={(e) => setRow(i, { highlightColor: e.target.value })}
                      />
                      <span className="unit">{place.highlightColor ?? 'shared'}</span>
                    </Row>
                    <Row label="Outline color">
                      <input
                        type="color"
                        value={place.strokeColor ?? s.strokeColor}
                        onChange={(e) => setRow(i, { strokeColor: e.target.value })}
                      />
                      <span className="unit">{place.strokeColor ?? 'shared'}</span>
                    </Row>
                    <Row label="Glow color">
                      <input
                        type="color"
                        value={place.glowColor ?? s.glowColor}
                        onChange={(e) => setRow(i, { glowColor: e.target.value })}
                      />
                      <span className="unit">{place.glowColor ?? 'shared'}</span>
                    </Row>
                    {(place.baseColor ||
                      place.highlightColor ||
                      place.strokeColor ||
                      place.glowColor) && (
                      <Row label="Colours">
                        <button
                          type="button"
                          className="mini"
                          onClick={() =>
                            setRow(i, {
                              baseColor: undefined,
                              highlightColor: undefined,
                              strokeColor: undefined,
                              glowColor: undefined,
                            })
                          }
                        >
                          Use shared colours
                        </button>
                      </Row>
                    )}
                  </div>
                );
              })}
              <Row label="Preset">
                <button
                  type="button"
                  className="mini"
                  onClick={() =>
                    onStyle({
                      rows: [
                        { align: 'left', x: Math.round(s.width * 0.064), y: Math.round(s.height * 0.722) },
                        { align: 'right', x: Math.round(s.width * 0.936), y: Math.round(s.height * 0.855) },
                      ],
                    })
                  }
                >
                  Row 1 left · Row 2 right
                </button>
              </Row>
              {s.rows && (
                <Row label="Shared">
                  <button type="button" className="mini" onClick={() => onStyle({ rows: undefined })}>
                    Back to one shared position
                  </button>
                </Row>
              )}
            </details>
          </>
        )}

        {tab === 'text' && (
          <>
            <details className="group" open>
              <summary>Japanese karaoke</summary>
              <Row label="Furigana">
                <label className="chk">
                  <input
                    type="checkbox"
                    checked={!!s.furigana}
                    onChange={(e) => onStyle({ furigana: e.target.checked })}
                  />
                  furigana above kanji
                </label>
              </Row>
              <Row label="Ruby size">
                <input
                  type="range"
                  min={0.3}
                  max={0.7}
                  step={0.01}
                  value={s.furiganaScale ?? 0.45}
                  onChange={(e) => onStyle({ furiganaScale: Number(e.target.value) })}
                />
                <span className="unit">{Math.round((s.furiganaScale ?? 0.45) * 100)}%</span>
              </Row>
              <Row label="Romaji">
                <label className="chk">
                  <input
                    type="checkbox"
                    checked={!!s.showRomaji}
                    onChange={(e) => onStyle({ showRomaji: e.target.checked })}
                  />
                  romaji karaoke line
                </label>
              </Row>
              <Row label="Small text">
                <input
                  type="range"
                  min={0.4}
                  max={0.9}
                  step={0.01}
                  value={s.romajiGuideScale ?? 0.58}
                  onChange={(e) => onStyle({ romajiGuideScale: Number(e.target.value) })}
                />
                <span className="unit">{Math.round((s.romajiGuideScale ?? 0.58) * 100)}%</span>
              </Row>
              <Row label="Karaoke effect">
                <select
                  value={s.highlightMode ?? 'fill'}
                  onChange={(e) => onStyle({ highlightMode: e.target.value as Style['highlightMode'] })}
                >
                  <option value="fill">Fill colour</option>
                  <option value="outline">Outline colour</option>
                </select>
              </Row>
              <div className="muted">
                Write readings right after the kanji: 死(し)にたい or &#123;死|し&#125;にたい. Only kana
                inside brackets counts as a reading. Romaji is made from kana and readings; put spaces
                where words should break.
              </div>
            </details>

            <details className="group" open>
              <summary>Font</summary>
              <Row label="Family">
                <input
                  list="font-list"
                  value={s.fontFamily}
                  onChange={(e) => onStyle({ fontFamily: e.target.value })}
                />
                <datalist id="font-list">
                  {fontChoices.map((f) => (
                    <option key={f} value={f} />
                  ))}
                </datalist>
              </Row>
              <div className="muted">
                {systemFonts.length
                  ? `${systemFonts.length} fonts installed on this computer are available in the list.`
                  : 'Type any font name, or pick one installed on this computer.'}
              </div>
              <Row label="Size">
                <Num value={s.fontSize} min={8} max={400} onChange={(v) => onStyle({ fontSize: v })} />
                <span className="unit">px</span>
              </Row>
              <Row label="Weight">
                <select
                  value={s.fontWeight}
                  onChange={(e) => onStyle({ fontWeight: Number(e.target.value) })}
                >
                  <option value={400}>Regular</option>
                  <option value={600}>Semi bold</option>
                  <option value={700}>Bold</option>
                  <option value={800}>Extra bold</option>
                  <option value={900}>Black</option>
                </select>
              </Row>
              <Row label="Italic">
                <label className="chk">
                  <input
                    type="checkbox"
                    checked={!!s.italic}
                    onChange={(e) => onStyle({ italic: e.target.checked })}
                  />
                  italic text
                </label>
              </Row>
              <Row label="Tracking">
                <input
                  type="range"
                  min={-5}
                  max={40}
                  step={0.5}
                  value={s.tracking}
                  onChange={(e) => onStyle({ tracking: Number(e.target.value) })}
                />
                <span className="unit">{s.tracking}px</span>
              </Row>
            </details>

            <details className="group" open>
              <summary>Fill (Solid / Gradient)</summary>
              <Row label="Text color">
                <input
                  type="color"
                  value={s.baseColor}
                  onChange={(e) => onStyle({ baseColor: e.target.value })}
                />
                <span className="unit">{s.baseColor}</span>
              </Row>
              <Row label="Fill mode">
                <FillModeRow value={s.baseFill} onChange={(m) => onStyle({ baseFill: m })} />
              </Row>
              {s.baseFill !== 'solid' && (
                <Row label="Second color">
                  <input
                    type="color"
                    value={s.baseColor2}
                    onChange={(e) => onStyle({ baseColor2: e.target.value })}
                  />
                  <span className="unit">{s.baseColor2}</span>
                </Row>
              )}
              <Row label="Karaoke color">
                <input
                  type="color"
                  value={s.highlightColor}
                  onChange={(e) => onStyle({ highlightColor: e.target.value })}
                />
                <span className="unit">{s.highlightColor}</span>
              </Row>
              <Row label="Karaoke fill">
                <FillModeRow value={s.highlightFill} onChange={(m) => onStyle({ highlightFill: m })} />
              </Row>
              {s.highlightFill !== 'solid' && (
                <Row label="Second color">
                  <input
                    type="color"
                    value={s.highlightColor2}
                    onChange={(e) => onStyle({ highlightColor2: e.target.value })}
                  />
                  <span className="unit">{s.highlightColor2}</span>
                </Row>
              )}
              {gradient && (
                <Row label="Angle">
                  <input
                    type="range"
                    min={0}
                    max={360}
                    step={5}
                    value={s.gradientAngle}
                    onChange={(e) => onStyle({ gradientAngle: Number(e.target.value) })}
                  />
                  <span className="unit">{s.gradientAngle}°</span>
                </Row>
              )}
            </details>

            <details className="group" open>
              <summary>Stroke</summary>
              <Row label="Enabled">
                <input
                  type="checkbox"
                  checked={s.strokeEnabled}
                  onChange={(e) => onStyle({ strokeEnabled: e.target.checked })}
                />
              </Row>
              <Row label="Color">
                <input
                  type="color"
                  value={s.strokeColor}
                  onChange={(e) => onStyle({ strokeColor: e.target.value })}
                />
              </Row>
              <Row label="Width">
                <input
                  type="range"
                  min={0}
                  max={14}
                  step={0.5}
                  value={s.strokeWidth}
                  onChange={(e) => onStyle({ strokeWidth: Number(e.target.value) })}
                />
                <span className="unit">{s.strokeWidth}</span>
              </Row>
            </details>

            <details className="group">
              <summary>Shadow</summary>
              <Row label="Enabled">
                <input
                  type="checkbox"
                  checked={s.shadowEnabled}
                  onChange={(e) => onStyle({ shadowEnabled: e.target.checked })}
                />
              </Row>
              <Row label="Color">
                <input
                  type="color"
                  value={s.shadowColor}
                  onChange={(e) => onStyle({ shadowColor: e.target.value })}
                />
              </Row>
              <Row label="Blur">
                <Num value={s.shadowBlur} min={0} max={100} onChange={(v) => onStyle({ shadowBlur: v })} />
              </Row>
              <Row label="Offset X">
                <Num value={s.shadowOffsetX} onChange={(v) => onStyle({ shadowOffsetX: v })} />
              </Row>
              <Row label="Offset Y">
                <Num value={s.shadowOffsetY} onChange={(v) => onStyle({ shadowOffsetY: v })} />
              </Row>
            </details>

            <details className="group">
              <summary>Glow (neon outline)</summary>
              <Row label="Enabled">
                <input
                  type="checkbox"
                  checked={s.glowEnabled}
                  onChange={(e) => onStyle({ glowEnabled: e.target.checked })}
                />
              </Row>
              <Row label="Color">
                <input
                  type="color"
                  value={s.glowColor}
                  onChange={(e) => onStyle({ glowColor: e.target.value })}
                />
                <span className="unit">{s.glowColor}</span>
              </Row>
              <Row label="Size">
                <input
                  type="range"
                  min={0}
                  max={60}
                  step={1}
                  value={s.glowBlur}
                  onChange={(e) => onStyle({ glowBlur: Number(e.target.value) })}
                />
                <span className="unit">{s.glowBlur}px</span>
              </Row>
            </details>
          </>
        )}

        {tab === 'effects' && (
          <>
            <details className="group" open>
              <summary>Karaoke</summary>
              <Row label="Mode">
                <select
                  value={s.karaokeMode}
                  onChange={(e) => onStyle({ karaokeMode: e.target.value as Style['karaokeMode'] })}
                >
                  <option value="sweep">Sweep</option>
                  <option value="word">Per word</option>
                  <option value="none">None</option>
                </select>
              </Row>
              <Row label="Fade in">
                <Num value={s.fadeIn} min={0} max={2000} step={10} onChange={(v) => onStyle({ fadeIn: v })} />
                <span className="unit">ms</span>
              </Row>
              <Row label="Fade out">
                <Num value={s.fadeOut} min={0} max={2000} step={10} onChange={(v) => onStyle({ fadeOut: v })} />
                <span className="unit">ms</span>
              </Row>
              <Row label="Delay time">
                <Num value={s.delay} min={-2000} max={5000} step={10} onChange={(v) => onStyle({ delay: v })} />
                <span className="unit">ms</span>
              </Row>
            </details>

            <details className="group" open>
              <summary>Lyric timing</summary>
              <Row label="Show before">
                <Num
                  value={s.lineLeadIn}
                  min={0}
                  max={15}
                  step={0.5}
                  onChange={(v) => onStyle({ lineLeadIn: v })}
                />
                <span className="unit">s</span>
              </Row>
              <Row label="Keep after">
                <Num
                  value={s.holdTime}
                  min={0}
                  max={8}
                  step={0.1}
                  onChange={(v) => onStyle({ holdTime: v })}
                />
                <span className="unit">s</span>
              </Row>
              <Row label="Fade">
                <label className="chk">
                  <input
                    type="checkbox"
                    checked={s.fadeEnabled !== false}
                    onChange={(e) => onStyle({ fadeEnabled: e.target.checked })}
                  />
                  fade in / fade out
                </label>
              </Row>
              <div className="empty-hint" style={{ padding: '2px 2px 6px' }}>
                A line appears this many seconds early. After its last word it stays for the hold time,
                or less when the next line on that row comes sooner.
              </div>
            </details>

            {project.midi && (
              <details className="group" open>
                <summary>MIDI visualizer (piano roll)</summary>
                <Row label="View">
                  <select
                    value={midiViewOf(s)}
                    onChange={(e) => {
                      const view = e.target.value as MidiView;
                      onStyle({ midiView: view, showMidiVisualizer: false });
                    }}
                  >
                    <option value="off">off</option>
                    <option value="pianoRoll">piano roll</option>
                  </select>
                </Row>
                {midiViewOf(s) === 'pianoRoll' && (
                  <>
                    <Row label="Position">
                      <Num value={s.midiRollX ?? 96} min={0} max={7000} step={10} onChange={(v) => onStyle({ midiRollX: v })} />
                      <Num value={s.midiRollY ?? 32} min={0} max={4000} step={10} onChange={(v) => onStyle({ midiRollY: v })} />
                      <span className="unit">X / Y</span>
                    </Row>
                    <Row label="Size">
                      <Num value={s.midiRollW ?? 1728} min={160} max={7680} step={20} onChange={(v) => onStyle({ midiRollW: v })} />
                      <Num value={s.midiRollH ?? 540} min={80} max={2160} step={10} onChange={(v) => onStyle({ midiRollH: v })} />
                      <span className="unit">W / H</span>
                    </Row>
                    <Row label="Seconds ahead">
                      <Num
                        value={s.midiRollSeconds ?? 4}
                        min={2}
                        max={12}
                        step={1}
                        onChange={(v) => onStyle({ midiRollSeconds: Math.max(2, Math.min(12, v)) })}
                      />
                      <span className="unit">s</span>
                    </Row>
                    <Row label="Opacity">
                      <Num
                        value={s.midiRollOpacity ?? 1}
                        min={0.15}
                        max={1}
                        step={0.05}
                        onChange={(v) => onStyle({ midiRollOpacity: Math.max(0.15, Math.min(1, v)) })}
                      />
                    </Row>
                    <Row label="Mute">
                      <div className="mute-list">
                        {project.midi?.channels.map((c) => {
                          const off = (project.midi?.muted ?? []).includes(c.channel);
                          return (
                            <button
                              key={c.channel}
                              type="button"
                              className={`mini${off ? ' on' : ''}`}
                              aria-pressed={off}
                              onClick={() => onMuteChannel?.(c.channel)}
                            >
                              {channelInstrument(c)}
                            </button>
                          );
                        })}
                      </div>
                    </Row>
                    <div className="empty-hint" style={{ padding: '2px 2px 6px' }}>
                      Notes fall toward the keyboard at the bottom. Each instrument keeps its own
                      colour and the keys light up while a note sounds. Muted channels stay out of
                      the roll. The roll goes into the rendered picture.
                    </div>
                  </>
                )}
              </details>
            )}

            {project.midi && (
              <details className="group" open>
                <summary>Pitch guide</summary>
                <Row label="Show">
                  <label className="chk">
                    <input
                      type="checkbox"
                      checked={s.showNoteHighway}
                      onChange={(e) => onStyle({ showNoteHighway: e.target.checked })}
                    />
                    note highway
                  </label>
                </Row>
                <Row label="Position">
                  <Num value={s.guideX ?? 77} min={0} max={7000} step={10} onChange={(v) => onStyle({ guideX: v })} />
                  <Num value={s.guideY ?? 43} min={0} max={4000} step={10} onChange={(v) => onStyle({ guideY: v })} />
                  <span className="unit">X / Y</span>
                </Row>
                <Row label="Size">
                  <Num
                    value={s.guideW ?? 1766}
                    min={100}
                    max={7680}
                    step={20}
                    onChange={(v) => onStyle({ guideW: v })}
                  />
                  <Num
                    value={s.guideH ?? 173}
                    min={40}
                    max={2160}
                    step={10}
                    onChange={(v) => onStyle({ guideH: v })}
                  />
                  <span className="unit">W / H</span>
                </Row>
                <Row label="Notes">
                  <input
                    type="color"
                    value={s.guideColor ?? '#ff3caa'}
                    onChange={(e) => onStyle({ guideColor: e.target.value })}
                  />
                  <input
                    type="color"
                    value={s.guideActiveColor ?? '#ffd23c'}
                    onChange={(e) => onStyle({ guideActiveColor: e.target.value })}
                  />
                  <span className="unit">idle / at the line</span>
                </Row>
                <Row label="Opacity">
                  <Num
                    value={s.guideOpacity ?? 1}
                    min={0.15}
                    max={1}
                    step={0.05}
                    onChange={(v) => onStyle({ guideOpacity: Math.max(0.15, Math.min(1, v)) })}
                  />
                </Row>
                <div className="empty-hint" style={{ padding: '2px 2px 6px' }}>
                  The guide always goes into the rendered picture and follows the melody channel in the
                  timeline. The band moves right of the card when they overlap.
                </div>
              </details>
            )}

            <details className="group" open>
              <summary>Line transition</summary>
              <Row label="Type">
                <select
                  value={s.transition}
                  onChange={(e) => onStyle({ transition: e.target.value as LineTransition })}
                >
                  <option value="fade">Fade</option>
                  <option value="roll">Roll</option>
                  <option value="zoom">Zoom</option>
                  <option value="none">None</option>
                </select>
              </Row>
              <div className="empty-hint" style={{ padding: '2px 2px 6px' }}>
                Fade in / Fade out set how long the transition takes.
              </div>
            </details>

            <details className="group" open>
              <summary>Next line</summary>
              <Row label="Scale">
                <input
                  type="range"
                  min={0.4}
                  max={1}
                  step={0.01}
                  value={s.nextScale}
                  onChange={(e) => onStyle({ nextScale: Number(e.target.value) })}
                />
                <span className="unit">{Math.round(s.nextScale * 100)}%</span>
              </Row>
              <Row label="Opacity">
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={s.nextOpacity}
                  onChange={(e) => onStyle({ nextOpacity: Number(e.target.value) })}
                />
                <span className="unit">{Math.round(s.nextOpacity * 100)}%</span>
              </Row>
            </details>

            <div className="empty-hint" style={{ padding: '8px 2px' }}>
              Karaoke color follows the word timings. Use <b>Tools → Generate syllables</b> to give
              every syllable its own slot, then fine tune in <b>Word tap</b> mode.
            </div>
          </>
        )}
      </div>
    </div>
  );
});
