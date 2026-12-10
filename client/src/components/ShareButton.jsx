import React, { useState } from 'react';
import { Share2, Copy, Check, MessageCircle, Send, Facebook } from 'lucide-react';
import { toast } from './ui/Toast';
import { useAuth } from '../context/auth';
import {
  buildCanonicalShareUrl,
  triggerNativeOrWebShare,
  getPlatformShareHref,
} from '../utils/shareService';

/**
 * Centralized Reusable Share Component
 * Supports Native Capacitor Share, Web Share API, WhatsApp, Telegram, Facebook, and Copy Link.
 */
const ShareButton = ({
  title = 'Raj Electrical Services',
  text = '',
  path = '/',
  label = 'Share',
  className = '',
  compact = false,
}) => {
  const { remoteConfig } = useAuth();
  const [openMenu, setOpenMenu] = useState(false);
  const [copied, setCopied] = useState(false);

  const shareUrl = buildCanonicalShareUrl(path, remoteConfig?.seoSettings?.siteUrl);

  const handlePrimaryShare = async () => {
    try {
      const mode = await triggerNativeOrWebShare({ title, text, url: shareUrl });
      if (mode === 'fallback') {
        setOpenMenu((prev) => !prev);
      }
    } catch (err) {
      if (err?.name !== 'AbortError') {
        setOpenMenu((prev) => !prev);
      }
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      toast('Share link copied to clipboard', 'success');
      setTimeout(() => setCopied(false), 2000);
      setOpenMenu(false);
    } catch {
      toast('Could not copy link', 'error');
    }
  };

  const openSocial = (channel) => {
    const href = getPlatformShareHref(channel, { url: shareUrl, text: text || title });
    window.open(href, '_blank', 'noopener,noreferrer');
    setOpenMenu(false);
  };

  return (
    <div className="relative inline-block">
      <button
        type="button"
        onClick={handlePrimaryShare}
        className={
          className ||
          'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-border bg-surface hover:bg-surface-muted text-xs font-semibold text-neutral-800 transition-colors'
        }
        aria-label={label}
      >
        <Share2 className="w-3.5 h-3.5 text-primary" />
        {!compact && <span>{label}</span>}
      </button>

      {openMenu && (
        <div className="absolute right-0 mt-2 w-48 rounded-2xl border border-border bg-surface shadow-xl p-1.5 z-50 space-y-1">
          <button
            type="button"
            onClick={() => openSocial('whatsapp')}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-neutral-800 hover:bg-surface-muted text-left"
          >
            <MessageCircle className="w-3.5 h-3.5 text-success" /> WhatsApp
          </button>
          <button
            type="button"
            onClick={() => openSocial('telegram')}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-neutral-800 hover:bg-surface-muted text-left"
          >
            <Send className="w-3.5 h-3.5 text-info" /> Telegram
          </button>
          <button
            type="button"
            onClick={() => openSocial('facebook')}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-neutral-800 hover:bg-surface-muted text-left"
          >
            <Facebook className="w-3.5 h-3.5 text-info" /> Facebook
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-neutral-800 hover:bg-surface-muted text-left border-t border-border pt-2"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5 text-primary" />}
            {copied ? 'Copied!' : 'Copy Link'}
          </button>
        </div>
      )}
    </div>
  );
};

export default ShareButton;
