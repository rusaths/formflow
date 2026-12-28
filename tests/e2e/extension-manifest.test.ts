import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

describe('Extension Manifest V3 configuration', () => {
  it('restricts content scripts and host permissions to https://sis.emis.moe.gov.lk/*', () => {
    const manifestPath = path.resolve(__dirname, '../../apps/extension/src/manifest.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8')) as {
      manifest_version: number;
      host_permissions: string[];
      content_scripts: Array<{ matches: string[] }>;
      side_panel: { default_path: string };
    };

    expect(manifest.manifest_version).toBe(3);
    expect(manifest.host_permissions).toEqual(['https://sis.emis.moe.gov.lk/*']);
    expect(manifest.content_scripts[0]?.matches).toEqual(['https://sis.emis.moe.gov.lk/*']);
    expect(manifest.side_panel.default_path).toBe('sidepanel.html');
  });
});
