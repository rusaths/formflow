import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const extensionDir = path.resolve(__dirname, '../../apps/extension');
const read = (file: string) => fs.readFileSync(path.join(extensionDir, file), 'utf-8');

describe('Extension pages', () => {
  it('builds both the side panel and the dashboard', () => {
    const config = read('vite.config.ts');
    for (const page of ['sidepanel', 'dashboard']) {
      expect(config).toContain(`${page}.html`);
      expect(read(`${page}.html`)).toContain(`/src/${page}/main.tsx`);
    }
  });
});
