import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Built assets are served by the Polly server at /panel, so base is '/panel/'.
export default defineConfig({
  plugins: [react()],
  base: '/panel/',
  server: { port: 5173 },
});
