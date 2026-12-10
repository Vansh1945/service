import React, { useState } from 'react';
import { Share2, ExternalLink, Copy, RotateCcw, Save, Info, ChevronDown, ChevronUp, UploadCloud } from 'lucide-react';
import { toast } from '../../../../../components/ui/Toast';
import * as SystemService from '../../../../../services/SystemService';

const SeoSharingTab = ({ seoSettings = {}, companyName = 'Raj Electrical Services', configVersion = 1, onChange, onSave, saving }) => {
  const [previewTarget, setPreviewTarget] = useState('home'); // 'home' | 'customer_app' | 'provider_app'
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [uploading, setUploading] = useState(false);

  const siteUrl = (seoSettings.siteUrl || 'https://rajelectricalservices.vercel.app').replace(/\/+$/, '');
  const backendOrigin = (import.meta.env.VITE_BACKEND_URL || 'https://raj-electrical-services.onrender.com').replace(/\/api\/?$/, '');

  const updateField = (field, value) => {
    onChange({ ...seoSettings, [field]: value });
  };

  const getPreviewMeta = () => {
    if (previewTarget === 'customer_app') {
      return {
        url: `${siteUrl}/download/customer`,
        title: seoSettings.customerShareTitle || `Download ${companyName} (Customer App)`,
        description: seoSettings.customerShareDescription || 'Book certified electricians, track live arrival & pay securely.',
        img: seoSettings.defaultShareImage || `${backendOrigin}/api/system-setting/seo/og-image.png?type=customer_app&cv=${configVersion}`,
      };
    }
    if (previewTarget === 'provider_app') {
      return {
        url: `${siteUrl}/download/provider`,
        title: seoSettings.providerShareTitle || 'Download Raj Electrical Partner (Provider App)',
        description: seoSettings.providerShareDescription || 'Accept nearby electrical jobs & track earnings.',
        img: seoSettings.defaultShareImage || `${backendOrigin}/api/system-setting/seo/og-image.png?type=provider_app&cv=${configVersion}`,
      };
    }
    return {
      url: `${siteUrl}/`,
      title: seoSettings.defaultTitle || `${companyName} | Book Trusted Electricians Near You`,
      description: seoSettings.defaultDescription || 'Book certified electricians for home and commercial electrical repairs.',
      img: seoSettings.defaultShareImage || `${backendOrigin}/api/system-setting/seo/og-image.png?type=home&cv=${configVersion}`,
    };
  };

  const preview = getPreviewMeta();

  const handleUploadCustomImage = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setUploading(true);
      const fd = new FormData();
      fd.append('asset', file);
      fd.append('target', 'seo');
      fd.append('assetKey', 'defaultShareImage');
      const res = await SystemService.uploadRemoteConfigAsset(fd);
      if (res.data?.success && res.data?.data?.url) {
        updateField('defaultShareImage', res.data.data.url);
        toast('Custom sharing image uploaded. Click Save & Publish.', 'success');
      }
    } catch (err) {
      toast(err.response?.data?.message || 'Upload failed', 'error');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleResetDefaults = () => {
    onChange({
      ...seoSettings,
      defaultTitle: '',
      defaultDescription: '',
      defaultShareImage: '',
    });
    toast('Cleared SEO overrides to use canonical company branding automatically.', 'info');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border">
        <div>
          <h3 className="text-base font-bold text-neutral-900 font-poppins flex items-center gap-2">
            <Share2 className="w-5 h-5 text-primary" /> Social Sharing &amp; SEO
          </h3>
          <p className="text-xs text-text-muted mt-1">
            Automatically generates branded 1200×630 Open Graph preview cards from your canonical company name, logo, and theme colors.
          </p>
        </div>
        <button
          type="button"
          onClick={handleResetDefaults}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-border text-xs font-semibold text-neutral-700 hover:bg-surface-muted"
        >
          <RotateCcw className="w-3.5 h-3.5" /> Reset to Auto Defaults
        </button>
      </div>

      {/* Live Automatic Preview Card */}
      <div className="rounded-2xl border border-border bg-surface-muted p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-xl border border-border bg-surface p-1 text-xs">
            {[
              { id: 'home', label: 'Website Home' },
              { id: 'customer_app', label: 'Customer App' },
              { id: 'provider_app', label: 'Provider App' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setPreviewTarget(item.id)}
                className={`px-3 py-1 rounded-lg font-semibold ${previewTarget === item.id ? 'bg-primary text-primary-foreground' : 'text-text-secondary'}`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(preview.url);
                toast('Share link copied', 'success');
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-border bg-surface text-xs font-semibold hover:bg-surface-muted"
            >
              <Copy className="w-3.5 h-3.5 text-primary" /> Copy Share Link
            </button>
            <a
              href={`${backendOrigin}/api/system-setting/seo/render?path=${encodeURIComponent(new URL(preview.url).pathname)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-border bg-surface text-xs font-semibold hover:bg-surface-muted"
            >
              <ExternalLink className="w-3.5 h-3.5 text-primary" /> Preview Public Page
            </a>
          </div>
        </div>

        <div className="max-w-md rounded-2xl border border-border bg-surface overflow-hidden shadow-sm">
          <img src={preview.img} alt="OG Preview" className="w-full aspect-[1200/630] object-cover bg-neutral-900" />
          <div className="p-3.5 space-y-1">
            <div className="text-[11px] font-medium text-text-muted uppercase">{new URL(preview.url).hostname}</div>
            <div className="text-sm font-bold text-neutral-900 line-clamp-1">{preview.title}</div>
            <div className="text-xs text-text-secondary line-clamp-2">{preview.description}</div>
          </div>
        </div>

        <p className="text-[11px] text-text-muted flex items-start gap-1.5">
          <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-info" />
          External platforms (WhatsApp, Facebook, LinkedIn) cache link previews on their own servers. Newly shared links use versioned image URLs (?cv={configVersion}).
        </p>
      </div>

      {/* Simple Optional SEO Title & Description Overrides */}
      <div className="space-y-3">
        <div>
          <label className="block text-xs font-semibold text-neutral-700 mb-1">Default SEO Title (Optional Override)</label>
          <input
            type="text"
            value={seoSettings.defaultTitle || ''}
            onChange={(e) => updateField('defaultTitle', e.target.value)}
            placeholder={`Auto: ${companyName} | Book Trusted Electricians Near You`}
            className="w-full px-3 py-2 rounded-xl border border-border bg-surface text-xs"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-neutral-700 mb-1">Default SEO Description (Optional Override)</label>
          <textarea
            rows="2"
            value={seoSettings.defaultDescription || ''}
            onChange={(e) => updateField('defaultDescription', e.target.value)}
            placeholder="Leave blank to automatically use your company tagline"
            className="w-full px-3 py-2 rounded-xl border border-border bg-surface text-xs"
          />
        </div>
      </div>

      {/* Collapsed Advanced Custom Share Image */}
      <div className="rounded-2xl border border-border overflow-hidden">
        <button
          type="button"
          onClick={() => setShowAdvanced((p) => !p)}
          className="w-full px-4 py-3 bg-surface-muted flex items-center justify-between text-left"
        >
          <div>
            <div className="text-sm font-bold text-neutral-900">Advanced Custom Sharing Image (Optional)</div>
            <div className="text-[11px] text-text-muted">Upload a custom 1200×630 image instead of auto-generated branded cards</div>
          </div>
          {showAdvanced ? <ChevronUp className="w-4 h-4 text-text-muted" /> : <ChevronDown className="w-4 h-4 text-text-muted" />}
        </button>

        {showAdvanced && (
          <div className="p-4 border-t border-border flex flex-wrap items-center gap-4">
            {seoSettings.defaultShareImage && (
              <img src={seoSettings.defaultShareImage} alt="Custom Share" className="h-16 rounded-xl border border-border object-cover" />
            )}
            <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-border bg-surface text-xs font-semibold text-primary cursor-pointer hover:bg-surface-muted">
              <UploadCloud className="w-4 h-4" />
              {uploading ? 'Uploading...' : 'Upload Custom 1200×630 Image'}
              <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleUploadCustomImage} className="hidden" />
            </label>
            {seoSettings.defaultShareImage && (
              <button
                type="button"
                onClick={() => updateField('defaultShareImage', '')}
                className="text-xs font-semibold text-danger hover:underline"
              >
                Remove Override
              </button>
            )}
          </div>
        )}
      </div>

      <div className="flex justify-end">
        <button
          type="button"
          onClick={onSave}
          disabled={saving}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-xs font-bold hover:bg-primary-hover disabled:opacity-50"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Publishing...' : 'Save & Publish Sharing & SEO'}
        </button>
      </div>
    </div>
  );
};

export default SeoSharingTab;
