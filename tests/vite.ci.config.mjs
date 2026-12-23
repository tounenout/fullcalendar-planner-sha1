import { defineConfig } from 'vite';

// Configuration reservee aux tests Chromium sur GitHub Actions.
export default defineConfig({
  server: {
    host: '127.0.0.1',
    port: 18766,
    strictPort: true,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:18765',
        changeOrigin: true,
      },
    },
  },
});
