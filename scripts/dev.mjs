// MuKaraMake dev launcher: runs the app straight from the source (no build).
// Vite serves src/ on 127.0.0.1 and Electron opens a window on it with the
// desktop bridge (Rich Presence, yt-dlp, ffmpeg…) already loaded. Close the
// window and both stop. The desktop shortcut "MuKaraMake Dev.lnk" starts this.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(root);

const require = createRequire(import.meta.url);
let vite;
let electronPath;
try {
  vite = await import('vite');
  electronPath = require('electron');
} catch (error) {
  console.error('Dev packages are missing. Run "npm install" once first.');
  console.error(String(error?.message || error));
  process.exit(1);
}
if (typeof electronPath !== 'string' || !existsSync(electronPath)) {
  console.error('The Electron binary was not found. Run "npm install" once first.');
  process.exit(1);
}

// The config sets host 0.0.0.0 for phone testing; the desktop launcher stays local.
const server = await vite.createServer({
  root,
  server: { host: '127.0.0.1', port: 3000, strictPort: false },
});
await server.listen();
const address = server.httpServer?.address();
const port = address && typeof address === 'object' ? address.port : 3000;
const url = `http://127.0.0.1:${port}`;
console.log(`MuKaraMake source server: ${url}`);

const child = spawn(electronPath, ['.'], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, VITE_DEV_SERVER: url },
});

let closing = false;
async function shutdown(code) {
  if (closing) return;
  closing = true;
  try {
    child.kill();
  } catch {
    /* already closed */
  }
  try {
    await server.close();
  } catch {
    /* already closed */
  }
  process.exit(code);
}

child.on('error', (error) => {
  console.error(`Cannot start Electron: ${error.message}`);
  void shutdown(1);
});
child.on('exit', (code) => void shutdown(code ?? 0));
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => void shutdown(0));
}
