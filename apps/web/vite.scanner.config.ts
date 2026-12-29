import { defineConfig } from 'vite';

// Builds only the phone scanner, without the old web dashboard.
export default defineConfig({
  build: { outDir: 'dist/scanner', rollupOptions: { input: 'scanner.html' } }
});
