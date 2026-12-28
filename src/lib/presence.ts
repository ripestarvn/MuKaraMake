/**
 * Discord Rich Presence: the app name, the song being worked on and the
 * playback time appear on the Discord profile. The desktop build sends them
 * through the Electron bridge; the local web demo posts them to the dev server.
 */
import { isDarkTheme, type ThemeName } from './settings';
import { GITHUB_URL } from './updates';

export interface PresenceActivity {
  details: string;
  state: string;
  startTimestamp?: number;
  endTimestamp?: number;
  largeImageKey?: string;
  largeImageText?: string;
  buttons?: { label: string; url: string }[];
}

declare global {
  interface Window {
    karaokePresence?: { set: (activity: PresenceActivity | null) => void };
  }
}

/** Note icons uploaded in the Discord Developer Portal, one per app theme. */
const NOTE_ASSET = { dark: 'nenden', light: 'nentrang' } as const;
/** Discord accepts at most 256 characters for an image key or URL. */
const MAX_IMAGE_KEY = 256;
/** Discord limits rich presence updates; two changes close together become one. */
const DEBOUNCE_MS = 1200;

let lastSignature = '';
let queued: PresenceActivity | null = null;
let timer: number | undefined;

function send(activity: PresenceActivity | null) {
  const bridge = window.karaokePresence;
  if (bridge) {
    bridge.set(activity);
    return;
  }
  // The web demo has no Discord socket: the Vite dev server relays the activity.
  if (!/^https?:$/.test(window.location.protocol)) return;
  void fetch('/__presence', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(activity),
  }).catch(() => {
    /* no dev server relay: presence is optional */
  });
}

/** Send an activity, or hide it with null. Repeat calls with the same text are dropped. */
export function updatePresence(activity: PresenceActivity | null): void {
  const signature = activity
    ? JSON.stringify({ ...activity, startTimestamp: 0, endTimestamp: 0 })
    : 'off';
  if (signature === lastSignature) return;
  lastSignature = signature;
  queued = activity;
  if (timer) window.clearTimeout(timer);
  timer = window.setTimeout(() => {
    timer = undefined;
    send(queued);
  }, DEBOUNCE_MS);
}

/**
 * The project cover can go to Discord only as a public https link (a YouTube
 * cover). A picture picked from this computer is kept as a data URL, so it
 * stays offline and Discord shows the note icon instead.
 */
function coverImage(cover: string | undefined, show: boolean): string | null {
  if (!show) return null;
  const value = (cover || '').trim();
  if (!value || !/^https:\/\//i.test(value)) return null;
  if (value.length <= MAX_IMAGE_KEY) return value;
  // A signed YouTube thumbnail can be long; the plain file name works too.
  const plain = value.split('?')[0];
  return plain.length <= MAX_IMAGE_KEY ? plain : null;
}

/** A YouTube watch link for the "Watch on YouTube" button; empty when the link is not YouTube. */
function youtubeWatchLink(url: string | undefined): string {
  const value = (url || '').trim();
  if (value.length > 512) return '';
  return /^https:\/\/(?:www\.|m\.)?(?:youtube\.com\/watch\?|youtu\.be\/)/i.test(value) ? value : '';
}

/** Build the activity for the welcome screen or for the project in the editor. */
export function presenceForProject(input: {
  welcome: boolean;
  /** Song title and artist from the song info card. */
  title: string;
  artist: string;
  /** Name of the project, used when the song info has no title. */
  projectName: string;
  playing: boolean;
  position: number;
  duration: number;
  cover?: string;
  /** Link the music or background video was downloaded from (YouTube). */
  sourceUrl?: string;
  theme: ThemeName;
  showCover: boolean;
}): PresenceActivity {
  const title = (input.title || '').trim();
  const artist = (input.artist || '').trim();
  const name = title || (input.projectName || '').trim() || 'Untitled project';
  const note = NOTE_ASSET[isDarkTheme(input.theme) ? 'dark' : 'light'];
  const cover = input.welcome ? null : coverImage(input.cover, input.showCover);
  const watch = input.welcome ? '' : youtubeWatchLink(input.sourceUrl);
  const buttons = watch
    ? [
        { label: 'Watch on YouTube', url: watch },
        { label: 'Github', url: GITHUB_URL },
      ]
    : [{ label: 'Github', url: GITHUB_URL }];
  const activity: PresenceActivity = input.welcome
    ? {
        details: 'MuKaraMake',
        state: 'At the welcome screen',
        largeImageKey: note,
        largeImageText: 'MuKaraMake',
        buttons,
      }
    : {
        details: name,
        state: artist || 'Making karaoke lyrics',
        largeImageKey: cover || note,
        largeImageText: cover ? name : 'MuKaraMake',
        buttons,
      };

  if (!input.welcome && input.playing && Number.isFinite(input.position)) {
    const position = Math.max(0, input.position);
    const start = Date.now() - Math.round(position * 1000);
    activity.startTimestamp = start;
    if (Number.isFinite(input.duration) && input.duration > 0) {
      activity.endTimestamp = start + Math.round(input.duration * 1000);
    }
  }
  return activity;
}
