import React, { useEffect, useRef, useState } from 'react';
import { ServerCrash, WifiOff, RefreshCw, Phone, Mail } from 'lucide-react';

/**
 * Dedicated screen for genuine backend connectivity outages (502/503/504/timeout)
 * or user internet disconnection. Distinct from Scheduled Maintenance.
 * Uses controlled exponential backoff without logging users out or inventing restoration times.
 */
const ServerUnavailableScreen = ({
  isOffline = false,
  brandName = 'Raj Electrical Services',
  logo = '',
  supportContact = {},
  onRetry,
}) => {
  const [retrying, setRetrying] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const timerRef = useRef(null);

  useEffect(() => {
    if (isOffline || typeof onRetry !== 'function') return;
    // Controlled exponential backoff: 10s, 20s, 40s, capped at 60s
    const delayMs = Math.min(60000, 10000 * Math.pow(2, Math.min(attempt, 3)));
    timerRef.current = setTimeout(async () => {
      setRetrying(true);
      try {
        await onRetry();
      } finally {
        setRetrying(false);
        setAttempt((a) => a + 1);
      }
    }, delayMs);
    return () => clearTimeout(timerRef.current);
  }, [attempt, isOffline, onRetry]);

  const handleManualRetry = async () => {
    if (!onRetry) return;
    clearTimeout(timerRef.current);
    setRetrying(true);
    try {
      await onRetry();
    } finally {
      setRetrying(false);
      setAttempt((a) => a + 1);
    }
  };

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-3xl border border-border bg-surface p-8 shadow-lg text-center space-y-5">
        {logo ? (
          <img src={logo} alt={brandName} className="h-11 mx-auto object-contain" />
        ) : (
          <div className="w-14 h-14 mx-auto rounded-2xl bg-danger-light text-danger flex items-center justify-center">
            {isOffline ? <WifiOff className="w-7 h-7" /> : <ServerCrash className="w-7 h-7" />}
          </div>
        )}

        <div className="space-y-2">
          <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-bold bg-danger-light text-danger uppercase tracking-wider">
            {isOffline ? 'No Internet Connection' : 'Server Unavailable'}
          </span>
          <h1 className="text-xl font-bold text-neutral-900 font-poppins">
            {isOffline ? 'You appear to be offline' : `${brandName} is temporarily unreachable`}
          </h1>
          <p className="text-xs text-text-secondary leading-relaxed">
            {isOffline
              ? 'Please check your Wi-Fi or mobile data connection. Your session is preserved and will reconnect automatically.'
              : 'Our servers are experiencing a temporary connectivity issue. Your session and data remain safe — please try again in a moment.'}
          </p>
        </div>

        {(supportContact?.phone || supportContact?.email) && (
          <div className="flex flex-wrap items-center justify-center gap-2 pt-2 border-t border-border text-xs">
            {supportContact.phone && (
              <a href={`tel:${supportContact.phone}`} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-border text-neutral-800">
                <Phone className="w-3.5 h-3.5 text-primary" /> {supportContact.phone}
              </a>
            )}
            {supportContact.email && (
              <a href={`mailto:${supportContact.email}`} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-border text-neutral-800">
                <Mail className="w-3.5 h-3.5 text-primary" /> {supportContact.email}
              </a>
            )}
          </div>
        )}

        <button
          type="button"
          disabled={retrying}
          onClick={handleManualRetry}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-xs font-bold hover:bg-primary-hover disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${retrying ? 'animate-spin' : ''}`} />
          {retrying ? 'Reconnecting...' : 'Retry Connection'}
        </button>
      </div>
    </div>
  );
};

export default ServerUnavailableScreen;
