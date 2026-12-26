import { createRequire } from 'node:module';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import pkg from './package.json';

const requireCjs = createRequire(import.meta.url);

/**
 * Discord Rich Presence for the local web demo: the page posts its activity to
 * `/__presence` and this server process relays it to the Discord client. A
 * browser cannot open the Discord socket itself.
 */
function discordPresencePlugin(): Plugin {
  return {
    name: 'mukara-discord-presence',
    apply: 'serve',
    configureServer(server) {
      const { createDiscordPresence } = requireCjs('./electron/discordRpc.cjs') as {
        createDiscordPresence: () => {
          set: (activity: unknown) => void;
          clear: () => void;
          destroy: () => void;
        };
      };
      const presence = createDiscordPresence();
      server.middlewares.use('/__presence', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end('POST only');
          return;
        }
        let body = '';
        req.on('data', (chunk) => {
          body += chunk;
          if (body.length > 8000) req.destroy();
        });
        req.on('end', () => {
          try {
            presence.set(JSON.parse(body));
            res.statusCode = 204;
          } catch {
            res.statusCode = 400;
          }
          res.end();
        });
      });
      server.httpServer?.once('close', () => presence.destroy());
    },
  };
}

// Extra dev-server hostnames come from the environment so no host is baked into the repo.
const allowedHosts = (process.env.VITE_ALLOWED_HOSTS || '')
  .split(',')
  .map((h) => h.trim())
  .filter(Boolean);

// base './' so the production build also loads from file:// inside Electron.
export default defineConfig({
  base: './',
  plugins: [react(), discordPresencePlugin()],
  // The welcome screen shows this version and compares it with GitHub releases.
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  server: {
    host: '0.0.0.0',
    port: 3000,
    strictPort: true,
    allowedHosts: allowedHosts.length ? allowedHosts : undefined,
  },
  build: {
    target: 'es2020',
    outDir: 'dist',
  },
});
