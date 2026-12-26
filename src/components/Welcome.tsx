import { useEffect, useRef, useState } from 'react';
import type { AutosaveDraft } from '../lib/autosave';
import type { LibraryMeta } from '../lib/library';
import { useLang } from '../lib/i18n';
import { youtubeCoverFallback, youtubeCoverUrl, youtubeIdFromText } from '../lib/ytdlp';

/**
 * Launch screen: what you can do right now, the autosaved but unsaved work,
 * and every project saved on this computer as cover cards. On the right sit
 * the "Come back?" bubble, the update / GitHub buttons and the clock. Shown
 * at startup and from File → Welcome / My projects.
 */

export type ThemeName = 'dark' | 'light';

function when(ts: number): string {
  const date = new Date(ts);
  const today = new Date();
  const sameDay = date.toDateString() === today.toDateString();
  const time = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return sameDay ? `today ${time}` : `${date.toLocaleDateString()} ${time}`;
}

/** Default app cover: the note icon, dark for the dark theme and black for the light one. */
function defaultCover(theme: ThemeName): string {
  return theme === 'light' ? './brand/cover-light.png' : './brand/cover-dark.png';
}

/** Project cover: a chosen image / YouTube thumbnail, or the app icon as fallback. */
function CoverImage({ cover, theme }: { cover?: string; theme: ThemeName }) {
  const fallback = defaultCover(theme);
  const sources: string[] = [];
  if (cover) {
    sources.push(cover);
    const smaller = youtubeCoverFallback(cover);
    if (smaller && smaller !== cover) sources.push(smaller);
  }
  sources.push(fallback);
  const [step, setStep] = useState(0);
  const src = sources[Math.min(step, sources.length - 1)];
  return (
    <img
      className={src === fallback ? 'is-default' : ''}
      src={src}
      alt=""
      draggable={false}
      onError={() => setStep((n) => Math.min(n + 1, sources.length - 1))}
    />
  );
}

function captionOf(title: string, artist?: string): string {
  const name = title || 'Untitled';
  return artist ? `${name} - ${artist}` : name;
}

/** Big live clock and date under the bubble. */
function Clock() {
  const lang = useLang();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 500);
    return () => window.clearInterval(timer);
  }, []);
  const locale = lang === 'vi' ? 'vi-VN' : 'en-US';
  const time = now.toLocaleTimeString(locale, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const date = now.toLocaleDateString(locale, { month: 'long', day: 'numeric', year: 'numeric' });
  return (
    <div className="welcome-clock">
      <div className="clock-time">{time}</div>
      <div className="clock-date">{date}</div>
    </div>
  );
}

export function Welcome({
  library,
  draft,
  current,
  theme,
  onNew,
  onOpenFile,
  onOpenEntry,
  onDeleteEntry,
  onSetCover,
  onCheckUpdate,
  onGithub,
  onRestoreDraft,
  onDiscardDraft,
  onImportAudio,
  onImportVideo,
  onImportLyrics,
  onYouTube,
  onClose,
}: {
  library: LibraryMeta[];
  draft: AutosaveDraft | null;
  current: {
    title: string;
    lines: number;
    audioName: string;
    saved: boolean;
    artist?: string;
    cover?: string;
  };
  theme: ThemeName;
  onNew: () => void;
  onOpenFile: () => void;
  onOpenEntry: (id: string) => void;
  onDeleteEntry: (id: string) => void;
  /** Change the cover of one saved project (data URL, YouTube cover URL, or '' for the app icon). */
  onSetCover: (id: string, cover: string) => void | Promise<void>;
  onCheckUpdate: () => Promise<void>;
  onGithub: () => void;
  onRestoreDraft: () => void;
  onDiscardDraft: () => void;
  onImportAudio: () => void;
  onImportVideo: () => void;
  onImportLyrics: () => void;
  onYouTube: () => void;
  onClose: () => void;
}) {
  const hasWork = current.lines > 0 || !!current.audioName;
  const [checking, setChecking] = useState(false);
  const [coverEdit, setCoverEdit] = useState<{
    id: string;
    title: string;
    url: string;
    error: string;
  } | null>(null);
  const coverTarget = useRef('');
  const coverInput = useRef<HTMLInputElement>(null);

  const draftCover = draft?.project.cover || draft?.project.songInfo?.cover || '';
  const draftArtist = draft?.project.artist || draft?.project.songInfo?.artist || '';

  const checkUpdate = async () => {
    if (checking) return;
    setChecking(true);
    try {
      await onCheckUpdate();
    } finally {
      setChecking(false);
    }
  };

  const pickCoverFile = () => {
    if (!coverEdit) return;
    coverTarget.current = coverEdit.id;
    setCoverEdit(null);
    coverInput.current?.click();
  };

  const onCoverChosen = (file: File) => {
    const id = coverTarget.current;
    if (!id || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => void onSetCover(id, String(reader.result || ''));
    reader.readAsDataURL(file);
  };

  const applyYoutubeCover = () => {
    if (!coverEdit) return;
    const videoId = youtubeIdFromText(coverEdit.url);
    if (!videoId) {
      setCoverEdit({ ...coverEdit, error: 'That link is not a YouTube video.' });
      return;
    }
    const id = coverEdit.id;
    setCoverEdit(null);
    void onSetCover(id, youtubeCoverUrl(videoId));
  };

  const editedEntry = coverEdit ? library.find((entry) => entry.id === coverEdit.id) : undefined;

  return (
    <div className="welcome">
      <div className="welcome-top">
        <section className="welcome-hero">
          <div className="welcome-brand">
            <span className="dot" />
            <div>
              <h1>MuKaraMake</h1>
              <p>Make synced karaoke lyrics from any song — on this computer, offline.</p>
            </div>
          </div>

          <div className="welcome-actions">
            <button className="hero-action primary" onClick={onNew}>
              <span className="hero-icon">＋</span>
              <span>
                <b>New project</b>
                <small>Start from an empty timeline</small>
              </span>
            </button>
            <button className="hero-action" onClick={onYouTube}>
              <span className="hero-icon">▶</span>
              <span>
                <b>Browse YouTube</b>
                <small>Search, preview and download audio or video</small>
              </span>
            </button>
            <button className="hero-action" onClick={onImportAudio}>
              <span className="hero-icon">♫</span>
              <span>
                <b>Import audio</b>
                <small>MP3, WAV, M4A, FLAC, OGG…</small>
              </span>
            </button>
            <button className="hero-action" onClick={onImportVideo}>
              <span className="hero-icon">▣</span>
              <span>
                <b>Import video</b>
                <small>Use a clip as the background</small>
              </span>
            </button>
            <button className="hero-action" onClick={onImportLyrics}>
              <span className="hero-icon">≡</span>
              <span>
                <b>Import lyrics / MIDI</b>
                <small>SRT, LRC, KRC, TTML, KAS, MID, KAR, TXT</small>
              </span>
            </button>
            <button className="hero-action" onClick={onOpenFile}>
              <span className="hero-icon">▤</span>
              <span>
                <b>Open project file</b>
                <small>A .mukara project file saved anywhere</small>
              </span>
            </button>
          </div>

          <div className="welcome-foot">
            Nothing is uploaded: audio, video and lyrics stay on this machine. In the desktop app, YouTube
            downloads are saved to your Downloads folder.
          </div>
        </section>

        <section className="welcome-side">
          <div className="comeback">
            <div className="comeback-bubble">
              Come back <span className="comeback-cat" aria-hidden="true">🐱</span> ?
            </div>
            <div className="comeback-actions">
              <button className="comeback-btn" disabled={checking} onClick={() => void checkUpdate()}>
                {checking ? 'Checking…' : 'Check update'}
              </button>
              <button className="comeback-btn" onClick={onGithub}>
                Github
              </button>
            </div>
          </div>
          <Clock />
        </section>
      </div>

      <section className="welcome-projects">
        <div className="project-grid">
          {draft && (
            <div className="project-tile draft">
              <button className="tile-cover" onClick={onRestoreDraft} title="Restore">
                <CoverImage key={`draft:${draftCover}`} cover={draftCover} theme={theme} />
              </button>
              <div className="tile-caption">{captionOf(draft.project.title, draftArtist)}</div>
              <div className="tile-meta">
                Unsaved autosaved work · {draft.project.lines.length} line
                {draft.project.lines.length === 1 ? '' : 's'}
                {draft.audio ? ` · ${draft.audio.name}` : ''} · {when(draft.savedAt)}
              </div>
              <div className="tile-actions">
                <button onClick={onDiscardDraft}>Discard</button>
                <button className="primary" onClick={onRestoreDraft}>
                  Restore
                </button>
              </div>
            </div>
          )}

          {hasWork && (
            <div className="project-tile current">
              <button className="tile-cover" onClick={onClose} title="Continue editing">
                <CoverImage key={`current:${current.cover || ''}`} cover={current.cover} theme={theme} />
              </button>
              <button className="tile-caption" onClick={onClose} title={captionOf(current.title, current.artist)}>
                {captionOf(current.title, current.artist)}
              </button>
              <div className="tile-meta">
                In this window · {current.lines} line{current.lines === 1 ? '' : 's'}
                {current.audioName ? ` · ${current.audioName}` : ''} ·{' '}
                {current.saved ? 'saved' : 'not saved yet'}
              </div>
              <div className="tile-actions">
                <button onClick={onClose}>Continue editing</button>
              </div>
            </div>
          )}

          {library.map((entry) => {
            const cover = entry.cover || '';
            const caption = captionOf(entry.title, entry.artist);
            return (
              <div className="project-tile" key={entry.id}>
                <button className="tile-cover" onClick={() => onOpenEntry(entry.id)} title="Open">
                  <CoverImage key={`${entry.id}:${cover}`} cover={cover} theme={theme} />
                </button>
                <div className="tile-tools">
                  <button
                    title="Change cover"
                    aria-label="Change cover"
                    onClick={() => setCoverEdit({ id: entry.id, title: entry.title, url: '', error: '' })}
                  >
                    🖼
                  </button>
                  <button
                    className="danger"
                    title="Delete this saved project"
                    aria-label="Delete this saved project"
                    onClick={() => {
                      if (window.confirm(`Delete “${entry.title || 'Untitled'}” from this computer?`)) {
                        onDeleteEntry(entry.id);
                      }
                    }}
                  >
                    ✕
                  </button>
                </div>
                <button
                  className="tile-caption"
                  title={caption}
                  onClick={() => onOpenEntry(entry.id)}
                >
                  {caption}
                </button>
              </div>
            );
          })}

          {!draft && !hasWork && library.length === 0 && (
            <div className="project-empty">
              <b>No saved projects yet</b>
              Save a project with <kbd>Ctrl</kbd>+<kbd>S</kbd> and it appears here, ready to reopen with
              its audio and background.
            </div>
          )}
        </div>
      </section>

      <input
        ref={coverInput}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onCoverChosen(f);
          e.target.value = '';
        }}
      />

      {coverEdit && (
        <div
          className="overlay"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setCoverEdit(null);
          }}
        >
          <div className="dialog cover-dialog" style={{ width: 480 }}>
            <h2>Cover picture</h2>
            <div className="body">
              <div className="muted">{coverEdit.title || 'Untitled'}</div>
              <div className="muted">
                Paste a YouTube link to take the video cover, or pick an image file on this computer.
              </div>
              <div className="row">
                <input
                  autoFocus
                  value={coverEdit.url}
                  spellCheck={false}
                  placeholder="https://www.youtube.com/watch?v=…"
                  onChange={(e) => setCoverEdit({ ...coverEdit, url: e.target.value, error: '' })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') applyYoutubeCover();
                  }}
                />
                <button className="primary" onClick={applyYoutubeCover}>
                  Use YouTube cover
                </button>
              </div>
              {coverEdit.error && <div className="cover-error">{coverEdit.error}</div>}
              <div className="row">
                <button onClick={pickCoverFile}>Choose image file…</button>
                {editedEntry?.cover && (
                  <button
                    className="ghost"
                    onClick={() => {
                      const id = coverEdit.id;
                      setCoverEdit(null);
                      void onSetCover(id, '');
                    }}
                  >
                    Use default cover
                  </button>
                )}
              </div>
            </div>
            <div className="foot">
              <button onClick={() => setCoverEdit(null)}>Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
