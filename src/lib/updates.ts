/**
 * Update check and project links for the welcome screen. The editor itself
 * stays offline; these helpers only run when the user presses "Check update"
 * or "Github".
 */
declare const __APP_VERSION__: string;

export const APP_VERSION: string = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0';
export const GITHUB_URL = 'https://github.com/ripestarvn/Karaoke-Studio';
const RELEASES_API = 'https://api.github.com/repos/ripestarvn/Karaoke-Studio/releases/latest';

export interface UpdateCheck {
  ok: boolean;
  /** The newest release is newer than this build. */
  newer?: boolean;
  /** Version of the newest release, without the leading "v". */
  version?: string;
  /** Download / release page of the newest release. */
  url?: string;
  error?: string;
}

function parts(version: string): number[] {
  return version
    .trim()
    .replace(/^v/i, '')
    .split(/[^0-9]+/)
    .filter(Boolean)
    .map(Number);
}

/** True when `candidate` is a newer version than `current`. */
export function isNewerVersion(candidate: string, current: string): boolean {
  const a = parts(candidate);
  const b = parts(current);
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const x = a[i] || 0;
    const y = b[i] || 0;
    if (x !== y) return x > y;
  }
  return false;
}

/** Ask GitHub for the newest release of the app. Needs an internet connection. */
export async function checkForUpdate(): Promise<UpdateCheck> {
  try {
    const res = await fetch(RELEASES_API, {
      headers: { Accept: 'application/vnd.github+json' },
      cache: 'no-store',
    });
    if (res.status === 404) return { ok: false, error: 'GitHub has no release yet' };
    if (!res.ok) return { ok: false, error: `GitHub answered ${res.status}.` };
    const data = (await res.json()) as { tag_name?: string; html_url?: string };
    const version = String(data.tag_name || '').replace(/^v/i, '');
    if (!version) return { ok: false, error: 'GitHub returned no version.' };
    return {
      ok: true,
      newer: isNewerVersion(version, APP_VERSION),
      version,
      url: data.html_url || `${GITHUB_URL}/releases/latest`,
    };
  } catch {
    return { ok: false, error: 'no internet connection' };
  }
}
