// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const stylesheet = readFileSync(new URL('../public/boot-splash.css', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const flatHtml = html.replace(/\s*\n\s*/g, ' ').replace(/\s+\/>/g, ' />');

describe('Desk first paint', () => {
  it('loads the SDK theme, the pre-paint script and the splash colours before the application, with no inline code', () => {
    const application = html.indexOf('type="module"');
    expect(html).toMatch(/<html[^>]*class="theme-ocharo"/);
    expect(html.indexOf('src="%BASE_URL%theme.js"')).toBeGreaterThan(-1);
    expect(html.indexOf('src="%BASE_URL%theme.js"')).toBeLessThan(application);
    expect(html.indexOf('href="%BASE_URL%boot-splash.css"')).toBeLessThan(application);
    expect(html).not.toMatch(/<style|<script(?![^>]*src=)/);
  });

  it('paints the Ocharo theme background and text in light and dark', () => {
    expect(stylesheet).toMatch(/html, body \{ background: #f5f1ea; color: #13262d;/);
    expect(stylesheet).toMatch(/html\.dark, html\.dark body \{ background: #062a35; color: #e9f6f8;/);
  });

  it('matches the browser chrome colour to the page in both colour modes', () => {
    expect(flatHtml).toContain('<meta name="theme-color" content="#f5f1ea" media="(prefers-color-scheme: light)" />');
    expect(flatHtml).toContain('<meta name="theme-color" content="#062a35" media="(prefers-color-scheme: dark)" />');
  });

  it('keeps none of the earlier palette', () => {
    for (const old of ['f5f6fa', '181b25', '141416', 'f4f2f5', 'eef0f6', '262629', '8b2459', 'c24783']) {
      expect(stylesheet.toLowerCase()).not.toContain(old);
      expect(html.toLowerCase()).not.toContain(old);
    }
  });
});
