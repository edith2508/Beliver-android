import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  fallbackTitle?: string;
  compact?: boolean;
  resetKey?: string | number;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const message = error instanceof Error ? error.message : String(error || 'Unexpected display error');
    return { hasError: true, errorMessage: message };
  }

  componentDidCatch(error: unknown) {
    console.warn(`[BELIVER ErrorBoundary${this.props.fallbackTitle ? ` - ${this.props.fallbackTitle}` : ''}]:`, error);
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, errorMessage: '' });
    }
  }

  private handleReset = () => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    if (this.props.compact) {
      return (
        <div
          role="alert"
          className="h-full w-full flex flex-col items-center justify-center p-4 text-center gap-2 bg-[var(--theme-bg-surface)] text-[var(--theme-text-primary)]"
        >
          <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0" />
          <div className="text-xs font-bold">{this.props.fallbackTitle || 'Pane interrupted safely'}</div>
          <p className="text-[11px] text-[var(--theme-text-muted)] max-w-xs line-clamp-2">
            {this.state.errorMessage || 'A rendering error occurred in this pane.'}
          </p>
          <button
            type="button"
            onClick={this.handleReset}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Recover Pane
          </button>
        </div>
      );
    }

    return (
      <div
        role="alert"
        className="h-full w-full min-h-[220px] flex flex-col items-center justify-center p-6 text-center gap-3 bg-[var(--theme-bg-app)] text-[var(--theme-text-primary)]"
      >
        <div className="w-11 h-11 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-500">
          <AlertTriangle className="w-5 h-5" />
        </div>
        <div className="space-y-1 max-w-md">
          <h2 className="text-sm font-bold">{this.props.fallbackTitle || 'Workspace view recovered cleanly'}</h2>
          <p className="text-xs text-[var(--theme-text-muted)]">
            {this.state.errorMessage || 'An unexpected error occurred. Your study data remains safely saved.'}
          </p>
        </div>
        <button
          type="button"
          onClick={this.handleReset}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shadow-sm cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" /> Reload View
        </button>
      </div>
    );
  }
}
