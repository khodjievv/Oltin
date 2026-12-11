import { defineConfig } from 'vite';

// two pages: the site (index.html) and the Telegram mini app "Oltin 3D" (app.html)
export default defineConfig({
  build: {
    rollupOptions: {
      input: { main: 'index.html', app: 'app.html' },
    },
  },
});
