import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The launcher's home screen. Built into launcher/dist and loaded from disk by Electron.
export default defineConfig({
  root: import.meta.dirname,
  base: './',
  plugins: [react()],
  build: { outDir: 'dist', emptyOutDir: true },
  server: { host: '127.0.0.1', port: 5175 },
});
