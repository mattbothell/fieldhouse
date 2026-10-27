import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
// @ts-ignore - plain JS module shared with the production server
import { createApiHandler } from './server/api.mjs';

// The /api routes run inside the Vite dev server too, so `npm run dev` is all you need.
export default defineConfig({
  plugins: [
    react(),
    {
      name: 'fieldhouse-api',
      configureServer(server) {
        server.middlewares.use(createApiHandler());
      },
    },
  ],
  server: { host: '127.0.0.1', port: 5173 },
});
