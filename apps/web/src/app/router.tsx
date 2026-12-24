import { lazy } from 'react';
import { Navigate, createBrowserRouter, useLocation, useParams } from 'react-router';
import { AppShell } from './AppShell';

function RouteError() {
  return (
    <div className="grid min-h-dvh place-items-center p-6 text-center">
      <div className="card max-w-md p-8">
        <p className="text-4xl">🌧️</p>
        <h1 className="mt-2 text-lg font-bold">Something went wrong</h1>
        <p className="mt-1 text-sm text-muted">Your data is safe. Reload to continue.</p>
        <button onClick={() => window.location.assign('/')} className="mt-4 cursor-pointer rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-on-primary">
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

// Route-level code splitting: each page is its own chunk.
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
const Focus = lazy(() => import('@/features/focus/FocusPage'));
const Saved = lazy(() => import('@/features/saved/SavedPage'));

export const router = createBrowserRouter([
  {
    path: '/',
    element: <AppShell />,
    errorElement: <RouteError />,
    children: [
      { index: true, element: <Today /> },
      {
        path: 'plan',
        element: <PlanLayout />,
        children: [
          { index: true, element: <Calendar /> },
          { path: 'tasks', element: <Tasks /> },
          { path: 'goals', element: <Goals /> },
          { path: 'saved', element: <Saved /> },
        ],
      },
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
      { path: 'settings', element: <Settings /> },
      // The phone's Share menu opens /share?title=…&text=…&url=… (see manifest.webmanifest).
      { path: 'share', element: <Moved to="/plan/saved?add=1" /> },
      { path: 'saved', element: <Moved to="/plan/saved" /> },

      // Old locations.
      { path: 'dashboard', element: <Moved to="/" /> },
      { path: 'my-day', element: <Moved to="/" /> },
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
      { path: '*', element: <Moved to="/" /> },
    ],
  },
]);
