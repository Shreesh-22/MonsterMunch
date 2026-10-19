import { defineConfig } from 'vite';
export default defineConfig({ server: { port: 5173, open: true }, build: { chunkSizeWarningLimit: 1200, rollupOptions: { input: { game: 'index.html', researchAccess: 'research-access.html' } } } });
