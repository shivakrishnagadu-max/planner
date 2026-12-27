/**
 * Link previews for "Saved to try": a title and a thumbnail for a link someone pasted or shared.
 *
 * The server fetches untrusted URLs here, so this is written defensively (SSRF):
 * - only http(s) on the default ports;
 * - every address a hostname resolves to is checked at connect time (no private, loopback,
 *   link-local, CGNAT, multicast or reserved ranges, IPv4 or IPv6), which also defeats DNS rebinding;
 * - at most 3 redirects, each re-checked; 5 s timeout; at most 512 KB read; HTML only.
 * YouTube links use YouTube's public oEmbed endpoint. A failed preview is never an error: the item
 * is saved without one.
 */
import { lookup as dnsLookup, type LookupAddress } from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { siteOf, SITES, type LinkPreview } from '@lp/shared';

const TIMEOUT_MS = 5000;
const MAX_BYTES = 512 * 1024;
const MAX_REDIRECTS = 3;
const UA = 'Mozilla/5.0 (compatible; MyLifePlannerPreview/1.0)';

function ipv4ToInt(ip: string) {
  return ip.split('.').reduce((n, o) => (n << 8) + Number(o), 0) >>> 0;
}
const V4_BLOCKED: [string, number][] = [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24],
  ['224.0.0.0', 4], ['240.0.0.0', 4],
];

/** True for addresses a public link must never reach. */
export function isBlockedAddress(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const n = ipv4ToInt(ip);
    return V4_BLOCKED.some(([base, bits]) => (n >>> (32 - bits)) === (ipv4ToInt(base) >>> (32 - bits)));
  }
  if (net.isIPv6(ip)) {
    const v = ip.toLowerCase();
    const mapped = v.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isBlockedAddress(mapped[1]!);
    return v === '::' || v === '::1' || /^f[cd]/.test(v) || /^fe[89ab]/.test(v) || /^ff/.test(v) || v.startsWith('64:ff9b:') || v.startsWith('2001:db8');
  }
  return true;
}

/** dns.lookup that refuses blocked addresses; used by the socket itself, so it can't be bypassed. */
function safeLookup(hostname: string, options: object, cb: (err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void) {
  dnsLookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return cb(err, '');
    const list = (addresses as LookupAddress[]).filter((a) => !isBlockedAddress(a.address));
    if (!list.length) return cb(Object.assign(new Error('Blocked address'), { code: 'EBLOCKED' }), '');
    if ((options as { all?: boolean }).all) return cb(null, list);
    cb(null, list[0]!.address, list[0]!.family);
  });
}

interface Fetched {
  url: string;
  status: number;
  type: string;
  body: string;
}

function fetchOnce(url: URL): Promise<Fetched & { location?: string }> {
  return new Promise((resolve, reject) => {
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return reject(new Error('Unsupported protocol'));
    if (url.port && url.port !== '80' && url.port !== '443') return reject(new Error('Unsupported port'));
    if (url.username || url.password) return reject(new Error('Credentials in URL'));
    if (net.isIP(url.hostname.replace(/^\[|\]$/g, '')) && isBlockedAddress(url.hostname.replace(/^\[|\]$/g, ''))) return reject(new Error('Blocked address'));
    const lib = url.protocol === 'https:' ? https : http;
    const req = lib.get(
      url,
      { lookup: safeLookup as never, timeout: TIMEOUT_MS, headers: { 'user-agent': UA, accept: 'text/html,application/xhtml+xml,application/json;q=0.9', 'accept-language': 'en' } },
      (res) => {
        const status = res.statusCode ?? 0;
        const type = String(res.headers['content-type'] ?? '');
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          return resolve({ url: url.toString(), status, type, body: '', location: res.headers.location });
        }
        if (!/html|json/i.test(type)) {
          res.resume();
          return resolve({ url: url.toString(), status, type, body: '' });
        }
        let size = 0;
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => {
          size += c.length;
          if (size > MAX_BYTES) {
            res.destroy();
            return;
          }
          chunks.push(c);
        });
        res.on('close', () => resolve({ url: url.toString(), status, type, body: Buffer.concat(chunks).toString('utf8') }));
        res.on('error', reject);
      },
    );
    req.on('timeout', () => req.destroy(new Error('Timed out')));
    req.on('error', reject);
  });
}

async function safeFetch(raw: string): Promise<Fetched | null> {
  let url = new URL(raw);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const r = await fetchOnce(url);
    if (!r.location) return r;
    url = new URL(r.location, url);
  }
  return null;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'", '#x27': "'" };
// Single-pass decode: chained replaces double-unescape (e.g. &amp;lt; -> <).
const decode = (s: string) =>
  s
    .replace(/&(amp|lt|gt|quot|apos|#39|#x27|#(\d+));/g, (_m, name: string, code?: string) =>
      code ? String.fromCodePoint(Math.min(Number(code), 0x10ffff)) : ENTITIES[name]!,
    )
    .replace(/\s+/g, ' ')
    .trim();

function meta(html: string, key: string): string | null {
  const re = new RegExp(`<meta[^>]{0,512}?(?:property|name)=["']${key}["'][^>]{0,512}>`, 'i');
  const tag = html.match(re)?.[0];
  const content = tag?.match(/content=["']([^"']{0,1000})["']/i)?.[1];
  return content ? decode(content) : null;
}

const httpsOnly = (u: string | null, base: string) => {
  if (!u) return null;
  try {
    const abs = new URL(u, base);
    return abs.protocol === 'https:' && abs.toString().length <= 2000 ? abs.toString() : null;
  } catch {
    return null;
  }
};

/** Title, site name and thumbnail for a link. Never throws; missing parts are null. */
export async function linkPreview(raw: string): Promise<LinkPreview> {
  const site = siteOf(raw);
  const empty: LinkPreview = { url: raw, title: null, site, siteName: site ? SITES[site as keyof typeof SITES].label : null, thumbnailUrl: null };
  try {
    if (site === 'youtube') {
      const r = await safeFetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(raw)}`);
      if (r?.status === 200) {
        const j = JSON.parse(r.body) as { title?: string; author_name?: string; thumbnail_url?: string };
        return { ...empty, title: j.title?.slice(0, 200) ?? null, siteName: j.author_name ? `YouTube · ${j.author_name}`.slice(0, 80) : 'YouTube', thumbnailUrl: httpsOnly(j.thumbnail_url ?? null, raw) };
      }
    }
    const r = await safeFetch(raw);
    if (!r || r.status >= 400 || !r.body) return empty;
    const head = r.body.slice(0, 200_000);
    const title = meta(head, 'og:title') ?? meta(head, 'twitter:title') ?? (head.match(/<title[^>]{0,256}>([^<]{1,300})<\/title>/i)?.[1] ? decode(head.match(/<title[^>]{0,256}>([^<]{1,300})<\/title>/i)![1]!) : null);
    // Instagram's logged-out page title is just "Instagram": not useful as a title.
    const useful = title && !/^(instagram|login • instagram|facebook|log in)$/i.test(title) ? title.slice(0, 200) : null;
    return {
      ...empty,
      title: useful,
      siteName: meta(head, 'og:site_name')?.slice(0, 80) ?? empty.siteName,
      thumbnailUrl: httpsOnly(meta(head, 'og:image') ?? meta(head, 'twitter:image'), r.url),
    };
  } catch {
    return empty;
  }
}
