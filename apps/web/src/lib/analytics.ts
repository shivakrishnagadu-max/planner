/** Google Analytics 4 loader, env-gated by VITE_GA_MEASUREMENT_ID.
 *  Analytics consent is always on per Dayvune Terms/Privacy (no Settings switch).
 *  No ID configured = no script loaded, no tracking. */
declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    clarity?: (...args: unknown[]) => void;
  }
}

let loadedId: string | undefined;

export function initAnalytics(measurementId: string | undefined): void {
  if (!measurementId || loadedId === measurementId || typeof document === 'undefined') return;
  loadedId = measurementId;
  window.dataLayer = window.dataLayer ?? [];
  window.gtag = (...args: unknown[]) => window.dataLayer!.push(args);
  window.gtag('js', new Date());
  window.gtag('config', measurementId, { anonymize_ip: true });
  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
  document.head.appendChild(script);
}

export function trackPageView(path: string): void {
  if (!loadedId || !window.gtag) return;
  window.gtag('event', 'page_view', { page_path: path, page_location: window.location.href });
}

/** Microsoft Clarity, env-gated by VITE_CLARITY_PROJECT_ID (default OFF).
 *  Public marketing pages only — hard allow-list, default-deny for app
 *  routes. Strict masking must also be set in the Clarity dashboard.
 *  No ID configured = no script loaded, no recording. */
export const CLARITY_PUBLIC_ROUTES = [
  '/',
  '/pricing',
  '/terms',
  '/privacy',
  '/refunds',
  '/contact',
  '/shipping',
  '/daily-planner-app',
  '/habit-tracker-app',
  '/journal-app',
  '/expense-tracker-app',
  '/ai-day-planner',
] as const;

let clarityLoadedId: string | undefined;

export function isClarityPublicRoute(path: string): boolean {
  return (CLARITY_PUBLIC_ROUTES as readonly string[]).includes(path);
}

export function initClarity(projectId: string | undefined, path: string): void {
  if (!projectId || typeof document === 'undefined') return;
  if (!isClarityPublicRoute(path)) return;
  if (clarityLoadedId === projectId) {
    window.clarity?.('start');
    return;
  }
  clarityLoadedId = projectId;
  window.clarity =
    window.clarity ??
    ((...args: unknown[]) => {
      const queue = ((window.clarity as unknown as { q?: unknown[] }).q ??= []);
      queue.push(args);
    });
  // Mask text by default on public pages; never unmask form inputs.
  document.body?.setAttribute('data-clarity-mask', 'true');
  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.clarity.ms/tag/${encodeURIComponent(projectId)}`;
  document.head.appendChild(script);
}

/** Stop Clarity when navigating into the signed-in app; resume on public pages. */
export function trackClarityRoute(projectId: string | undefined, path: string): void {
  if (!projectId) return;
  if (isClarityPublicRoute(path)) {
    initClarity(projectId, path);
  } else if (clarityLoadedId) {
    window.clarity?.('stop');
  }
}
