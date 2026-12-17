import { lazy } from 'react';
import { createBrowserRouter } from 'react-router';
import { AppShell } from './AppShell';

function RouteError() {
  return (
    <div className="grid min-h-dvh place-items-center p-6 text-center">
      <div className="card max-w-md p-8">
        <p className="text-4xl">🌧️</p>
        <h1 className="mt-2 text-lg font-bold">Something went wrong</h1>
        <p className="mt-1 text-sm text-muted">Your data is safe. Reload to continue.</p>
        <button onClick={() => window.location.assign('/')} className="mt-4 cursor-pointer rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-on-primary">
          Back to dashboard
        </button>
      </div>
    </div>
  );
}

// Route-level code splitting: each page is its own chunk.
const Dashboard = lazy(() => import('@/features/dashboard/DashboardPage'));
const MyDay = lazy(() => import('@/features/myday/MyDayPage'));
const Calendar = lazy(() => import('@/features/calendar/CalendarPage'));
const Tasks = lazy(() => import('@/features/tasks/TasksPage'));
const Reminders = lazy(() => import('@/features/reminders/RemindersPage'));
const Health = lazy(() => import('@/features/health/HealthPage'));
const Memories = lazy(() => import('@/features/memories/MemoriesPage'));
const Diary = lazy(() => import('@/features/diary/DiaryPage'));
const YearReview = lazy(() => import('@/features/diary/YearReviewPage'));
const Habits = lazy(() => import('@/features/habits/HabitsPage'));
const Goals = lazy(() => import('@/features/goals/GoalsPage'));
const Themes = lazy(() => import('@/features/themes/ThemeGalleryPage'));
const Settings = lazy(() => import('@/features/settings/SettingsPage'));

export const router = createBrowserRouter([
  {
    path: '/',
    element: <AppShell />,
    errorElement: <RouteError />,
    children: [
      { index: true, element: <Dashboard /> },
      { path: 'my-day', element: <MyDay /> },
      { path: 'calendar', element: <Calendar /> },
      { path: 'tasks', element: <Tasks /> },
      { path: 'reminders', element: <Reminders /> },
      { path: 'health', element: <Health /> },
      { path: 'memories', element: <Memories /> },
      { path: 'diary', element: <Diary /> },
      { path: 'year/:year', element: <YearReview /> },
      { path: 'habits', element: <Habits /> },
      { path: 'goals', element: <Goals /> },
      { path: 'themes', element: <Themes /> },
      { path: 'settings', element: <Settings /> },
      { path: '*', element: <Dashboard /> },
    ],
  },
]);
