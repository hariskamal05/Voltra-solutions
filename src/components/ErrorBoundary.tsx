import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let message = error.message || 'An unexpected error occurred.';
    try {
      const parsed = JSON.parse(message) as { error?: string; operationType?: string; path?: string };
      if (parsed && parsed.error) {
        message = `Database ${parsed.operationType ?? 'operation'} failed (${parsed.path ?? 'unknown path'}): ${parsed.error}`;
      }
    } catch {
      // plain error string
    }
    return { hasError: true, message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-900 p-gutter-xl shadow-sm flex flex-col gap-gutter-md">
            <h1 className="font-headline text-headline-lg text-slate-900 dark:text-slate-100">Something went wrong</h1>
            <p className="font-body text-body-md text-slate-600 dark:text-slate-400">{this.state.message}</p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.hash = '#/locator';
                window.location.reload();
              }}
              className="self-start px-gutter-lg py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container cursor-pointer"
            >
              Reload Voltra
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
