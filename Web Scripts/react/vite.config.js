import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Dev: the React app runs on http://localhost:5173 and forwards /api/* to XAMPP,
// so the PHP session cookie works without any CORS setup.
// Build: `npm run build` writes ./dist, which uses relative asset paths so it can be
// copied anywhere under htdocs (see README notes in the chat).
export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost/CMSC447',
        changeOrigin: true,
      },
    },
  },
});
