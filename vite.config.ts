import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, type Plugin } from 'vite';
import { getAllExperimentRecords, recordExperimentEvent } from './server/store.mjs';

function experimentApiPlugin(): Plugin {
  return {
    name: 'shiplint-experiment-api',
    configureServer(server) {
      server.middlewares.use('/api/experiment/results', (req, res, next) => {
        if (req.method !== 'GET') return next();
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify(getAllExperimentRecords()));
      });

      server.middlewares.use('/api/experiment/event', (req, res, next) => {
        if (req.method !== 'POST') return next();
        let body = '';
        req.on('data', (chunk) => {
          body += chunk;
        });
        req.on('end', () => {
          try {
            const parsed = JSON.parse(body || '{}');
            const result = recordExperimentEvent(parsed);
            res.statusCode = result.ok ? 200 : 400;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(JSON.stringify(result));
          } catch {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(JSON.stringify({ ok: false, error: 'Malformed JSON body' }));
          }
        });
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), experimentApiPlugin()],
});
