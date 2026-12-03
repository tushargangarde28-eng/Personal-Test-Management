import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';

const ROOT = process.cwd();

describe('PWA Manifest, Icons & Safe Service Worker Contract', () => {
  it('provides a valid standalone web app manifest with existing icon files', () => {
    const manifestPath = path.join(ROOT, 'public/manifest.webmanifest');
    expect(fs.existsSync(manifestPath)).toBe(true);

    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
      name: string;
      short_name: string;
      start_url: string;
      display: string;
      icons: Array<{ src: string; sizes: string; type: string; purpose?: string }>;
    };

    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('/');
    expect(manifest.icons.some((i) => i.sizes === '192x192')).toBe(true);
    expect(manifest.icons.some((i) => i.sizes === '512x512')).toBe(true);
    expect(manifest.icons.some((i) => i.purpose === 'maskable')).toBe(true);

    for (const icon of manifest.icons) {
      const iconFile = path.join(ROOT, 'public', icon.src.replace(/^\//, ''));
      expect(fs.existsSync(iconFile)).toBe(true);
      expect(fs.statSync(iconFile).size).toBeGreaterThan(100);
    }
  });

  it('includes an offline fallback page and links manifest in index.html', () => {
    expect(fs.existsSync(path.join(ROOT, 'public/offline.html'))).toBe(true);
    const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    expect(indexHtml).toContain('rel="manifest" href="/manifest.webmanifest"');
    expect(indexHtml).toContain('viewport-fit=cover');
  });

  it('enforces static-only caching in sw.js and never caches private Supabase/API endpoints', () => {
    const swPath = path.join(ROOT, 'public/sw.js');
    expect(fs.existsSync(swPath)).toBe(true);
    const sw = fs.readFileSync(swPath, 'utf8');

    expect(sw).toContain("request.method !== 'GET'");
    expect(sw).toContain('url.origin !== self.location.origin');
    expect(sw).toContain("'/rest/'");
    expect(sw).toContain("'/auth/'");
    expect(sw).toContain("'/storage/'");
    expect(sw).toContain("'/functions/'");
    expect(sw).toContain("caches.match('/offline.html')");
  });
});
