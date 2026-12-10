import React from 'react';
import { Wrench, Clock, Phone, Mail, MessageCircle, RefreshCw } from 'lucide-react';

const formatTime = (dt) => {
  if (!dt) return null;
  try {
    return new Date(dt).toLocaleString();
  } catch {
    return null;
  }
};

/**
 * Reusable Maintenance Screen for Web, Customer Android, and Provider Android targets.
 * Preserves Admin access and never interrupts active payments or webhooks.
 */
const MaintenanceScreen = ({
  target = 'web',
  maintenance = {},
  globalMessage = '',
  supportContact = {},
  brandName = 'Raj Electrical Services',
  logo = '',
  onRetry,
}) => {
  const targetData = maintenance?.[target] || {};
  const title = targetData.title || `${brandName} is Under Maintenance`;
  const message =
    targetData.message ||
    globalMessage ||
    'We are performing scheduled maintenance to improve your experience. Please check back shortly.';

  const effectiveContact = {
    phone: targetData.supportContact?.phone || supportContact?.phone || '',
    email: targetData.supportContact?.email || supportContact?.email || '',
    whatsapp: targetData.supportContact?.whatsapp || supportContact?.whatsapp || '',
  };

  const startStr = formatTime(targetData.scheduledStart);
  const endStr = formatTime(targetData.expectedEnd);

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-3xl border border-border bg-surface p-8 shadow-lg text-center space-y-6">
        {logo ? (
          <img src={logo} alt={brandName} className="h-12 mx-auto object-contain" />
        ) : (
          <div className="w-16 h-16 mx-auto rounded-2xl bg-warning-light text-warning flex items-center justify-center">
            <Wrench className="w-8 h-8" />
          </div>
        )}

        <div className="space-y-2">
          <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-bold bg-warning-light text-warning uppercase tracking-wider">
            Scheduled Maintenance
          </span>
          <h1 className="text-2xl font-bold text-neutral-900 font-poppins">
            {title}
          </h1>
          <p className="text-sm text-text-secondary leading-relaxed">
            {message}
          </p>
        </div>

        {(startStr || endStr) && (
          <div className="rounded-2xl bg-neutral-50 border border-border p-4 text-xs text-neutral-700 space-y-1.5">
            {startStr && (
              <div className="flex items-center justify-center gap-2">
                <Clock className="w-4 h-4 text-primary" />
                <span>Started: <strong>{startStr}</strong></span>
              </div>
            )}
            {endStr && (
              <div className="flex items-center justify-center gap-2">
                <Clock className="w-4 h-4 text-success" />
                <span>Expected Back: <strong>{endStr}</strong></span>
              </div>
            )}
          </div>
        )}

        {(effectiveContact.phone || effectiveContact.email || effectiveContact.whatsapp) && (
          <div className="pt-2 border-t border-border space-y-2">
            <p className="text-xs font-semibold text-text-muted uppercase tracking-wider">Need Urgent Assistance?</p>
            <div className="flex flex-wrap items-center justify-center gap-3 text-xs">
              {effectiveContact.phone && (
                <a href={`tel:${effectiveContact.phone}`} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-border hover:bg-neutral-50 text-neutral-800 font-medium">
                  <Phone className="w-3.5 h-3.5 text-primary" /> {effectiveContact.phone}
                </a>
              )}
              {effectiveContact.email && (
                <a href={`mailto:${effectiveContact.email}`} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-border hover:bg-neutral-50 text-neutral-800 font-medium">
                  <Mail className="w-3.5 h-3.5 text-primary" /> {effectiveContact.email}
                </a>
              )}
              {effectiveContact.whatsapp && (
                <a
                  href={`https://wa.me/${effectiveContact.whatsapp.replace(/[^0-9]/g, '')}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-border hover:bg-neutral-50 text-neutral-800 font-medium"
                >
                  <MessageCircle className="w-3.5 h-3.5 text-success" /> WhatsApp Support
                </a>
              )}
            </div>
          </div>
        )}

        {onRetry && (
          <div className="pt-2">
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-xs font-bold hover:bg-primary-hover shadow-sm"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Check Availability
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default MaintenanceScreen;
