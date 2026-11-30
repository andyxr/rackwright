import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';

// Rack's component SVGs are served from your Rack install, not copied into this repo.
// Override with RACK_DIR=/path/to/Rack2 (the folder containing res/ComponentLibrary).
const RACK_DIR = process.env.RACK_DIR ?? 'C:/Program Files/VCV/Rack2Free';
const LIB = path.resolve(RACK_DIR, 'res/ComponentLibrary');
// Optional: a plugin repo whose files (theme fonts, custom component SVGs) the editor may read at /plugin/, e.g. PLUGIN_DIR=../ljomi-systems.
// In the browser you can instead pick the plugin folder (Theme > Plugin folder).
const PLUGIN_DIR = process.env.PLUGIN_DIR ? path.resolve(process.env.PLUGIN_DIR) : null;

function serveDir(root: string, ok: (f: string) => boolean, type: (f: string) => string) {
  return (req: { url?: string }, res: import('node:http').ServerResponse, next: () => void) => {
    const f = path.resolve(root, '.' + decodeURIComponent((req.url ?? '').split('?')[0]));
    if (!f.startsWith(root + path.sep) || !ok(f) || !fs.existsSync(f) || !fs.statSync(f).isFile()) return next();
    res.setHeader('Content-Type', type(f));
    res.setHeader('Cache-Control', 'max-age=3600');
    fs.createReadStream(f).pipe(res);
  };
}

function rackComponents(): Plugin {
  return {
    name: 'rack-components',
    configureServer(server) {
      if (!fs.existsSync(LIB)) server.config.logger.warn('Rack ComponentLibrary not found at ' + LIB + ': components draw as placeholders. Set RACK_DIR.');
      server.middlewares.use('/rack', serveDir(LIB, f => f.endsWith('.svg'), () => 'image/svg+xml'));
      if (PLUGIN_DIR) {
        const ok = /\.(ttf|otf|woff2?|svg)$/i;
        const type = (f: string) => (f.toLowerCase().endsWith('.svg') ? 'image/svg+xml' : 'font/' + path.extname(f).slice(1).toLowerCase());
        server.middlewares.use('/plugin', serveDir(PLUGIN_DIR, f => ok.test(f), type));
      }
    },
  };
}

export default defineConfig({ plugins: [react(), rackComponents()] });
