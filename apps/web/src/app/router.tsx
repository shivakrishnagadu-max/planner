import { lazy, type ReactNode } from 'react';
import { Navigate, createBrowserRouter, useLocation, useParams } from 'react-router';
import { AppShell } from './AppShell';
import { Spinner } from '@/components/ui';
import { useAuth } from '@/lib/auth';

function RouteError() {
  return (
    <div className="grid min-h-dvh place-items-center p-6 text-center">
      <div className="card max-w-md p-8">
        <p className="text-4xl">🌧️</p>
        <h1 className="mt-2 text-lg font-bold">Something went wrong</h1>
        <p className="mt-1 text-sm text-muted">Your data is safe. Reload to continue.</p>
        <button onClick={() => window.location.assign('/today')} className="mt-4 cursor-pointer rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-on-primary">
          Back to Today
        </button>
      </div>
    </div>
  );
}

/**
 * Old URLs (bookmarks, notifications, assistant replies, search results) keep working: they
 * redirect into the five sections with their query string intact.
 */
function Moved({ to, rename }: { to: string; rename?: Record<string, string> }) {
  const { search } = useLocation();
  const { year } = useParams();
  const [path, preset] = to.split('?') as [string, string | undefined];
  const p = new URLSearchParams(search);
  for (const [k, v] of new URLSearchParams(preset)) p.set(k, v);
  for (const [from, into] of Object.entries(rename ?? {})) {
    const v = p.get(from);
    if (v !== null) {
      p.delete(from);
      p.set(into, v);
    }
  }
  const qs = p.toString();
  return <Navigate to={`${path.replace(':year', year ?? String(new Date().getFullYear()))}${qs ? `?${qs}` : ''}`} replace />;
}


function AuthLoading() {
  return (
    <div className="grid min-h-dvh place-items-center" role="status" aria-label="Loading Dayvune">
      <Spinner className="h-8 w-8" />
    </div>
  );
}

function storedReturnTo() {
  try {
    const value = sessionStorage.getItem('lp-post-login');
    if (value?.startsWith('/') && !value.startsWith('//') && value !== '/login') return value;
  } catch {
    /* ignore */
  }
  return '/today';
}

function HomeGate() {
  const { ready, signedIn } = useAuth();
  const location = useLocation();
  if (!ready) return <AuthLoading />;
  // Entra returns cancelled sign-in/sign-up (Back button) to the origin with an error.
  // Send the user back to the login choices instead of the landing page.
  if (!signedIn && /(?:[?#&])error=/.test(`${location.search}${location.hash}`)) return <Navigate to="/login" replace />;
  if (signedIn) return <Navigate to={storedReturnTo()} replace />;
  return <LandingPage />;
}

function LoginRoute() {
  const { ready, signedIn } = useAuth();
  if (!ready) return <AuthLoading />;
  if (signedIn) return <Navigate to={storedReturnTo()} replace />;
  return <SignInPage />;
}

function ProtectedRoute({ children }: { children: ReactNode }) {
  const { ready, signedIn } = useAuth();
  const location = useLocation();
  if (!ready) return <AuthLoading />;
  if (!signedIn) return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />;
  return children;
}

// Route-level code splitting: each page is its own chunk. Public pages do not load the app shell
// or call authenticated APIs.
const LandingPage = lazy(() => import('@/features/public/LandingPage'));
const SignInPage = lazy(() => import('@/features/auth/SignInPage').then((m) => ({ default: m.SignInPage })));
const PricingPage = lazy(() => import('@/features/public/PolicyPages').then((m) => ({ default: m.PricingPage })));
const KeywordLandingPage = lazy(() => import('@/features/public/KeywordLandingPage'));
const TermsPage = lazy(() => import('@/features/public/PolicyPages').then((m) => ({ default: m.TermsPage })));
const PrivacyPage = lazy(() => import('@/features/public/PolicyPages').then((m) => ({ default: m.PrivacyPage })));
const RefundsPage = lazy(() => import('@/features/public/PolicyPages').then((m) => ({ default: m.RefundsPage })));
const ContactPage = lazy(() => import('@/features/public/PolicyPages').then((m) => ({ default: m.ContactPage })));
const ShippingPage = lazy(() => import('@/features/public/PolicyPages').then((m) => ({ default: m.ShippingPage })));
const Today = lazy(() => import('@/features/today/TodayPage'));
const PlanLayout = lazy(() => import('@/features/plan/PlanLayout'));
const Calendar = lazy(() => import('@/features/calendar/CalendarPage'));
const Tasks = lazy(() => import('@/features/tasks/TasksPage'));
const Goals = lazy(() => import('@/features/goals/GoalsPage'));
const Track = lazy(() => import('@/features/track/TrackPage'));
const Money = lazy(() => import('@/features/money/MoneyPage'));
const JournalLayout = lazy(() => import('@/features/journal/JournalLayout'));
const Diary = lazy(() => import('@/features/diary/DiaryPage'));
const Memories = lazy(() => import('@/features/memories/MemoriesPage'));
const YearReview = lazy(() => import('@/features/diary/YearReviewPage'));
const Settings = lazy(() => import('@/features/settings/SettingsPage'));
const Upgrade = lazy(() => import('@/features/upgrade/UpgradePage'));
const Focus = lazy(() => import('@/features/focus/FocusPage'));
const Support = lazy(() => import('@/features/support/SupportPage'));
const SupportThread = lazy(() => import('@/features/support/SupportThreadPage'));
const SupportTeam = lazy(() => import('@/features/support/TeamInboxPage'));
const SupportTeamThread = lazy(() => import('@/features/support/TeamThreadPage'));
const AdminLayout = lazy(() => import('@/features/admin/AdminLayout'));
const AdminOverview = lazy(() => import('@/features/admin/OverviewPage'));
const AdminUsers = lazy(() => import('@/features/admin/UsersPage'));
const AdminUser = lazy(() => import('@/features/admin/UserPage'));
const AdminAttention = lazy(() => import('@/features/admin/AttentionPage'));
const Saved = lazy(() => import('@/features/saved/SavedPage'));

export const router = createBrowserRouter([
  { path: '/', element: <HomeGate />, errorElement: <RouteError /> },
  { path: '/login', element: <LoginRoute />, errorElement: <RouteError /> },
  { path: '/pricing', element: <PricingPage />, errorElement: <RouteError /> },
  { path: '/terms', element: <TermsPage />, errorElement: <RouteError /> },
  { path: '/privacy', element: <PrivacyPage />, errorElement: <RouteError /> },
  { path: '/refunds', element: <RefundsPage />, errorElement: <RouteError /> },
  { path: '/contact', element: <ContactPage />, errorElement: <RouteError /> },
  { path: '/shipping', element: <ShippingPage />, errorElement: <RouteError /> },
  { path: '/daily-planner-app', element: <KeywordLandingPage slug="daily-planner-app" />, errorElement: <RouteError /> },
  { path: '/habit-tracker-app', element: <KeywordLandingPage slug="habit-tracker-app" />, errorElement: <RouteError /> },
  { path: '/journal-app', element: <KeywordLandingPage slug="journal-app" />, errorElement: <RouteError /> },
  { path: '/expense-tracker-app', element: <KeywordLandingPage slug="expense-tracker-app" />, errorElement: <RouteError /> },
  { path: '/ai-day-planner', element: <KeywordLandingPage slug="ai-day-planner" />, errorElement: <RouteError /> },
  {
    element: (
      <ProtectedRoute>
        <AppShell />
      </ProtectedRoute>
    ),
    errorElement: <RouteError />,
    children: [
      { path: 'today', element: <Today /> },
      {
        path: 'plan',
        element: <PlanLayout />,
        children: [
          { index: true, element: <Calendar /> },
          { path: 'tasks', element: <Tasks /> },
          { path: 'goals', element: <Goals /> },
          { path: 'saved', element: <Moved to="/saved" /> },
        ],
      },
      { path: 'saved', element: <Saved /> },
      { path: 'focus', element: <Focus /> },
      { path: 'track', element: <Track /> },
      { path: 'money', element: <Money /> },
      {
        path: 'journal',
        element: <JournalLayout />,
        children: [
          { index: true, element: <Diary /> },
          { path: 'photos', element: <Memories /> },
          { path: 'year/:year', element: <YearReview /> },
        ],
      },
      { path: 'upgrade', element: <Upgrade /> },
      { path: 'settings', element: <Settings /> },
      {
        path: 'admin',
        element: <AdminLayout />,
        children: [
          { index: true, element: <AdminOverview /> },
          { path: 'users', element: <AdminUsers /> },
          { path: 'users/:id', element: <AdminUser /> },
          { path: 'attention', element: <AdminAttention /> },
        ],
      },
      { path: 'support', element: <Support /> },
      { path: 'support/team', element: <SupportTeam /> },
      { path: 'support/team/:id', element: <SupportTeamThread /> },
      { path: 'support/:id', element: <SupportThread /> },
      // The phone's Share menu opens /share?title=…&text=…&url=… (see manifest.webmanifest).
      { path: 'share', element: <Moved to="/saved?add=1" /> },

      // Old locations.
      { path: 'dashboard', element: <Moved to="/today" /> },
      { path: 'my-day', element: <Moved to="/today" /> },
      { path: 'calendar', element: <Moved to="/plan" /> },
      { path: 'tasks', element: <Moved to="/plan/tasks" /> },
      { path: 'reminders', element: <Moved to="/plan/tasks" rename={{ new: 'newReminder' }} /> },
      { path: 'goals', element: <Moved to="/plan/goals" /> },
      { path: 'habits', element: <Moved to="/track" /> },
      { path: 'health', element: <Moved to="/track" /> },
      { path: 'diary', element: <Moved to="/journal" /> },
      { path: 'memories', element: <Moved to="/journal/photos" /> },
      { path: 'year/:year', element: <Moved to="/journal/year/:year" /> },
      { path: 'themes', element: <Moved to="/settings" /> },
    ],
  },
  { path: '*', element: <Navigate to="/" replace /> },
]);
