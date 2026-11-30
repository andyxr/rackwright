import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';

// Rack's component SVGs are served from your Rack install, not copied into this repo.
// Override with RACK_DIR=/path/to/Rack2 (the folder containing res/ComponentLibrary).
const RACK_DIR = process.env.RACK_DIR ?? 'C:/Program Files/VCV/Rack2Free';
const LIB = path.resolve(RACK_DIR, 'res/ComponentLibrary');

function rackComponents(): Plugin {
  return {
    name: 'rack-components',
    configureServer(server) {
      if (!fs.existsSync(LIB)) server.config.logger.warn('Rack ComponentLibrary not found at ' + LIB + ': components draw as placeholders. Set RACK_DIR.');
      server.middlewares.use('/rack', (req, res, next) => {
        const f = path.resolve(LIB, '.' + decodeURIComponent((req.url ?? '').split('?')[0]));
        if (!f.startsWith(LIB + path.sep) || !f.endsWith('.svg') || !fs.existsSync(f)) return next();
        res.setHeader('Content-Type', 'image/svg+xml');
        res.setHeader('Cache-Control', 'max-age=3600');
        fs.createReadStream(f).pipe(res);
      });
    },
  };
}

export default defineConfig({ plugins: [react(), rackComponents()] });
