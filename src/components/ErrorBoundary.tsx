import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message:
        error instanceof Error
          ? error.message
          : 'An unexpected interface error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('MYRA ErrorBoundary caught an error:', error, info);
  }

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="flex min-h-[100dvh] w-full items-center justify-center bg-[#050711] p-6 text-slate-100">
        <div className="w-full max-w-md rounded-2xl border border-rose-500/30 bg-[#0d1222] p-6 shadow-2xl">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-500/15 text-rose-300">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-semibold text-white">
                MYRA encountered an error
              </h1>
              <p className="mt-0.5 text-xs text-slate-400">
                Your saved local memories remain safe in browser storage.
              </p>
            </div>
          </div>

          <p className="mt-4 rounded-xl border border-white/10 bg-[#050711] p-3 text-xs leading-relaxed text-rose-200 break-words">
            {this.state.message}
          </p>

          <div className="mt-5 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-cyan-400/35 bg-cyan-500/15 px-4 text-xs font-medium text-cyan-100 transition-colors hover:bg-cyan-500/25"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Recover Interface</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
