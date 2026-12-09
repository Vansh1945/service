import React from 'react';
import { RefreshCw, ArrowLeft, Home, AlertCircle, WifiOff, ShieldAlert, ServerCrash, FileQuestion, Clock } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { normalizeApiError } from '../../utils/messages';

const Error = ({
  error,
  title,
  message,
  onRetry,
  retryText = 'Try Again',
  onBack,
  backText = 'Go Back',
  showBack = true,
  onHome,
  homeText = 'Go to Home',
  showHome = false,
}) => {
  const navigate = useNavigate();

  const normalized = error ? normalizeApiError(error) : null;
  const displayTitle = title || normalized?.title || 'Something went wrong';
  const displayMessage =
    message || normalized?.message || 'We encountered an unexpected error. Please try again.';

  let Icon = AlertCircle;
  if (normalized?.isNetworkError) Icon = WifiOff;
  else if (normalized?.isForbidden) Icon = ShieldAlert;
  else if (normalized?.isServerError) Icon = ServerCrash;
  else if (normalized?.isNotFound) Icon = FileQuestion;
  else if (normalized?.isTimeout) Icon = Clock;

  return (
    <div className="w-full flex items-center justify-center px-4 py-10">
      <div className="max-w-md w-full bg-white rounded-2xl p-6 text-center shadow-sm border border-neutral-200/80">
        <div className="w-11 h-11 rounded-xl bg-danger/10 text-danger flex items-center justify-center mx-auto mb-4">
          <Icon className="w-5 h-5" />
        </div>

        <h3 className="text-base font-bold text-neutral-900 mb-1.5">
          {displayTitle}
        </h3>
        <p className="text-sm text-neutral-500 leading-relaxed mb-5">
          {displayMessage}
        </p>

        <div className="flex flex-wrap items-center justify-center gap-2.5">
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-primary text-white rounded-lg text-xs font-semibold hover:bg-primary/90 transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              {retryText}
            </button>
          )}

          {showBack && (
            <button
              type="button"
              onClick={onBack || (() => navigate(-1))}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-white text-secondary rounded-lg text-xs font-semibold hover:bg-neutral-50 border border-neutral-200 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              {onBack ? backText : 'Go Back'}
            </button>
          )}

          {(showHome || onHome) && (
            <button
              type="button"
              onClick={onHome || (() => navigate('/'))}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-white text-neutral-600 rounded-lg text-xs font-semibold hover:bg-neutral-50 border border-neutral-200 transition-colors"
            >
              <Home className="w-3.5 h-3.5" />
              {homeText}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export const ErrorState = Error;

export class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null, errorInfo: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidUpdate(prevProps) {
    if (this.state.hasError && this.props.resetKey !== prevProps.resetKey) {
      this.setState({ hasError: false, error: null, errorInfo: null });
    }
  }

  componentDidCatch(error, errorInfo) {
    this.setState({ errorInfo });
    console.error('[AppErrorBoundary] Component rendering crash caught:', error, errorInfo);
    try {
      import('@sentry/react')
        .then((Sentry) => {
          Sentry.captureException(error, { extra: errorInfo });
        })
        .catch(() => {});
    } catch {
      // ignore sentry load failure
    }
  }

  handleRetry = () => {
    this.setState({ hasError: false, error: null, errorInfo: null });
  };

  handleReload = () => {
    window.location.reload();
  };

  handleHome = () => {
    window.location.href = '/';
  };

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }

      const errorMessage = this.state.error?.message;

      return (
        <div className="w-full flex items-center justify-center px-4 py-12">
          <div className="max-w-md w-full bg-white rounded-2xl p-6 text-center shadow-sm border border-neutral-200/80">
            <div className="w-11 h-11 rounded-xl bg-danger/10 text-danger flex items-center justify-center mx-auto mb-4">
              <AlertCircle className="w-5 h-5" />
            </div>

            <h3 className="text-base font-bold text-neutral-900 mb-1.5">
              Temporary Display Issue
            </h3>
            <p className="text-sm text-neutral-500 leading-relaxed mb-4">
              We encountered a temporary display issue. Try recovering or reloading the page.
            </p>

            {import.meta.env.DEV && errorMessage && (
              <div className="mb-5 px-3 py-2 rounded-lg bg-neutral-50 border border-neutral-200/80 text-left">
                <p className="text-[11px] font-mono text-neutral-600 break-words line-clamp-3">
                  {errorMessage}
                </p>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={this.handleRetry}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-primary text-white rounded-lg text-xs font-semibold hover:bg-primary/90 transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Try Again
              </button>

              <button
                type="button"
                onClick={this.handleReload}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-white text-secondary rounded-lg text-xs font-semibold hover:bg-neutral-50 border border-neutral-200 transition-colors"
              >
                Reload Page
              </button>

              <button
                type="button"
                onClick={this.handleHome}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-white text-neutral-600 rounded-lg text-xs font-semibold hover:bg-neutral-50 border border-neutral-200 transition-colors"
              >
                <Home className="w-3.5 h-3.5" />
                Home
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export const ErrorBoundary = AppErrorBoundary;
export default Error;
