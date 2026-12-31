import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { initAnalytics, initClarity, isClarityPublicRoute } from '@/lib/analytics';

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
    for (const r of ['/','/pricing','/terms','/privacy','/refunds','/contact','/shipping','/daily-planner-app','/habit-tracker-app','/journal-app','/expense-tracker-app','/ai-day-planner'])
      expect(sitemap).toContain(`<loc>https://dayvune.com${r === '/' ? '/' : r}</loc>`);
    expect(sitemap).not.toContain('/today');
  });
  it('GA loader is env-gated: no ID, no script', () => {
    initAnalytics(undefined);
    expect(document.querySelector('script[src*="googletagmanager"]')).toBeNull();
  });
  it('robots has explicit AI-crawler blocks, app disallowed for all', () => {
    const robots = pub('robots.txt');
    for (const bot of ['OAI-SearchBot','PerplexityBot','Claude-SearchBot','GPTBot','ClaudeBot','Google-Extended'])
      expect(robots).toContain(`User-agent: ${bot}`);
    expect(robots.split('Disallow: /today').length).toBeGreaterThan(3);
    expect(robots).toContain('Disallow: /login');
  });
  it('llms.txt carries factual pricing and contact', () => {
    const llms = pub('llms.txt');
    expect(llms).toContain('Founding ₹99/year');
    expect(llms).toContain('contact@dayvune.com');
    expect(llms).toContain('https://dayvune.com/pricing');
    expect(llms).toContain('https://dayvune.com/daily-planner-app');
  });
  it('sitemap has lastmod and no app routes', () => {
    const sitemap = pub('sitemap.xml');
    expect(sitemap).toContain('<lastmod>');
    expect(sitemap).not.toContain('/login');
  });
  it('SWA config: real 404, app routes rewrite to SPA, no soft-404 fallback', () => {
    const cfg = JSON.parse(pub('staticwebapp.config.json'));
    expect(cfg.navigationFallback).toBeUndefined();
    expect(cfg.responseOverrides['404'].rewrite).toBe('/404.html');
    const routes = Object.fromEntries(cfg.routes.map((r: {route:string;rewrite?:string}) => [r.route, r.rewrite]));
    expect(routes['/login']).toBe('/login.html');
    expect(routes['/daily-planner-app']).toBe('/daily-planner-app.html');
    expect(routes['/pricing']).toBe('/pricing.html');
    expect(routes['/today']).toBe('/index.html');
    expect(routes['/plan/*']).toBe('/index.html');
    expect(routes['/journal/*']).toBe('/index.html');
  });
  it('Clarity is env-gated and public-routes only', () => {
    initClarity(undefined, '/');
    initClarity('test-id', '/today');
    initClarity('test-id', '/journal');
    expect(document.querySelector('script[src*="clarity.ms"]')).toBeNull();
    expect(isClarityPublicRoute('/pricing')).toBe(true);
    expect(isClarityPublicRoute('/habit-tracker-app')).toBe(true);
    expect(isClarityPublicRoute('/money')).toBe(false);
    expect(isClarityPublicRoute('/login')).toBe(false);
  });
});
