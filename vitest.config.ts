import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  esbuild: {
    jsx: 'automatic'
  },
  resolve: {
    alias: {
      react: path.resolve(__dirname, 'apps/extension/node_modules/react'),
      'react-dom': path.resolve(__dirname, 'apps/extension/node_modules/react-dom')
    }
  },
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['tests/**/*.test.{ts,tsx}'],
    setupFiles: ['./tests/setup.ts']
  }
});
