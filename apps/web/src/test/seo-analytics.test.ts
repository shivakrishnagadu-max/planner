import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { initAnalytics } from '@/lib/analytics';

const pub = (f: string) => readFileSync(join(process.cwd(), 'public', f), 'utf8');

describe('SEO public files', () => {
  it('robots allows public, disallows app routes, lists sitemap', () => {
    const robots = pub('robots.txt');
    expect(robots).toContain('Allow: /');
    for (const r of ['/today','/plan','/track','/money','/journal','/focus','/settings','/admin'])
      expect(robots).toContain(`Disallow: ${r}`);
    expect(robots).toContain('Sitemap: https://dayvune.com/sitemap.xml');
  });
  it('sitemap lists only public routes on dayvune.com', () => {
    const sitemap = pub('sitemap.xml');
    for (const r of ['/','/pricing','/terms','/privacy','/refunds','/contact','/shipping'])
      expect(sitemap).toContain(`<loc>https://dayvune.com${r === '/' ? '/' : r}</loc>`);
    expect(sitemap).not.toContain('/today');
  });
  it('GA loader is env-gated: no ID, no script', () => {
    initAnalytics(undefined);
    expect(document.querySelector('script[src*="googletagmanager"]')).toBeNull();
  });
});
