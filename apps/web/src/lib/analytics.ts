/** Google Analytics 4 loader, env-gated by VITE_GA_MEASUREMENT_ID.
 *  Analytics consent is always on per Dayvune Terms/Privacy (no Settings switch).
 *  No ID configured = no script loaded, no tracking. */
declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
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
