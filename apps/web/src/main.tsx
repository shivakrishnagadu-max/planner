import { StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import { AuthProvider } from '@/lib/auth';
import { ApiError } from '@/lib/api';
import { router } from '@/app/router';
import { appConfig } from '@/lib/config';
import { initAnalytics, initClarity, trackClarityRoute, trackPageView } from '@/lib/analytics';
import { Spinner } from '@/components/ui';
import { ErrorBoundary } from '@/app/ErrorBoundary';
import './styles/index.css';

initAnalytics(appConfig.gaMeasurementId);
initClarity(appConfig.clarityProjectId, window.location.pathname);
router.subscribe((state) => {
  trackPageView(state.location.pathname);
  trackClarityRoute(appConfig.clarityProjectId, state.location.pathname);
});

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: true,
      retry: (count, err) =>
        err instanceof ApiError && err.code === 'LEGAL_NOT_ACCEPTED'
          ? false // deterministic until the user agrees; retrying only delays the gate
          : !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 2,
      retryDelay: (count) => Math.min(1000 * 2 ** count, 4000),
    },
    mutations: { retry: false },
  },
});

function Gate() {
  return (
    <Suspense
      fallback={
        <div className="grid min-h-dvh place-items-center" role="status" aria-label="Loading Dayvune">
          <Spinner className="h-8 w-8" />
        </div>
      }
    >
      <RouterProvider router={router} />
    </Suspense>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <Gate />
          <Toaster position="top-center" richColors closeButton />
        </AuthProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  </StrictMode>,
);
