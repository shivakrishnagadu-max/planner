import { Component, type ReactNode } from 'react';
import { RefreshCw } from 'lucide-react';

export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  override componentDidCatch(error: Error) {
    console.error(error);
  }
  override render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="card mx-auto mt-10 max-w-md p-8 text-center">
        <p className="text-4xl">🌧️</p>
        <h2 className="mt-2 text-lg font-bold">This page hit a bump</h2>
        <p className="mt-1 text-sm text-muted">Your data is safe. Try reloading the page.</p>
        <button onClick={() => window.location.reload()} className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-on-primary">
          <RefreshCw className="h-4 w-4" /> Reload
        </button>
      </div>
    );
  }
}
