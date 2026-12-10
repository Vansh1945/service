import React from 'react';
import { Facebook, Instagram, Youtube, Linkedin, Twitter, FileText } from 'lucide-react';

const SocialLegalTab = ({ systemSettings, handleNestedChange }) => {
  const socialLinks = systemSettings.socialLinks || {};
  const policies = systemSettings.policies || {};

  return (
    <div className="space-y-8">
      {/* Social Media Profiles */}
      <div className="space-y-4">
        <div>
          <h3 className="text-base font-semibold text-secondary pb-1 border-b border-border font-poppins">
            Social Media Profiles
          </h3>
          <p className="text-xs text-text-muted mt-1 font-inter">
            Optional official profile URLs. Empty or invalid links are automatically hidden on the public website.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="flex items-center gap-2.5">
            <Facebook className="text-info w-5 h-5 shrink-0" />
            <input
              type="url"
              value={socialLinks.facebook || ''}
              onChange={(e) => handleNestedChange('socialLinks', 'facebook', e.target.value)}
              className="w-full px-3.5 py-2.5 border border-border rounded-xl bg-surface text-xs font-inter"
              placeholder="https://facebook.com/yourcompany"
            />
          </div>
          <div className="flex items-center gap-2.5">
            <Instagram className="text-accent w-5 h-5 shrink-0" />
            <input
              type="url"
              value={socialLinks.instagram || ''}
              onChange={(e) => handleNestedChange('socialLinks', 'instagram', e.target.value)}
              className="w-full px-3.5 py-2.5 border border-border rounded-xl bg-surface text-xs font-inter"
              placeholder="https://instagram.com/yourcompany"
            />
          </div>
          <div className="flex items-center gap-2.5">
            <Youtube className="text-danger w-5 h-5 shrink-0" />
            <input
              type="url"
              value={socialLinks.youtube || ''}
              onChange={(e) => handleNestedChange('socialLinks', 'youtube', e.target.value)}
              className="w-full px-3.5 py-2.5 border border-border rounded-xl bg-surface text-xs font-inter"
              placeholder="https://youtube.com/@yourcompany"
            />
          </div>
          <div className="flex items-center gap-2.5">
            <Linkedin className="text-info w-5 h-5 shrink-0" />
            <input
              type="url"
              value={socialLinks.linkedin || ''}
              onChange={(e) => handleNestedChange('socialLinks', 'linkedin', e.target.value)}
              className="w-full px-3.5 py-2.5 border border-border rounded-xl bg-surface text-xs font-inter"
              placeholder="https://linkedin.com/company/yourcompany"
            />
          </div>
          <div className="flex items-center gap-2.5 md:col-span-2">
            <Twitter className="text-info w-5 h-5 shrink-0" />
            <input
              type="url"
              value={socialLinks.twitter || ''}
              onChange={(e) => handleNestedChange('socialLinks', 'twitter', e.target.value)}
              className="w-full px-3.5 py-2.5 border border-border rounded-xl bg-surface text-xs font-inter"
              placeholder="https://x.com/yourcompany"
            />
          </div>
        </div>
      </div>

      {/* Legal Policies */}
      <div className="space-y-4">
        <div>
          <h3 className="text-base font-semibold text-secondary pb-1 border-b border-border font-poppins flex items-center gap-2">
            <FileText className="w-5 h-5 text-primary" /> Legal Policies
          </h3>
          <p className="text-xs text-text-muted mt-1 font-inter">
            Served automatically on public routes (<code className="bg-surface-muted px-1 rounded">/privacy-policy</code>, <code className="bg-surface-muted px-1 rounded">/terms-and-conditions</code>, <code className="bg-surface-muted px-1 rounded">/refund-policy</code>).
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-secondary mb-1.5">Privacy Policy</label>
            <textarea
              rows="6"
              value={policies.privacyPolicy || ''}
              onChange={(e) => handleNestedChange('policies', 'privacyPolicy', e.target.value)}
              className="w-full px-3.5 py-2.5 border border-border rounded-xl bg-surface text-xs font-inter"
              placeholder="Enter Privacy Policy content..."
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-secondary mb-1.5">Terms &amp; Conditions</label>
            <textarea
              rows="6"
              value={policies.termsAndConditions || ''}
              onChange={(e) => handleNestedChange('policies', 'termsAndConditions', e.target.value)}
              className="w-full px-3.5 py-2.5 border border-border rounded-xl bg-surface text-xs font-inter"
              placeholder="Enter Terms & Conditions content..."
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-secondary mb-1.5">Refund &amp; Cancellation Policy</label>
            <textarea
              rows="6"
              value={policies.refundAndCancellationPolicy || ''}
              onChange={(e) => handleNestedChange('policies', 'refundAndCancellationPolicy', e.target.value)}
              className="w-full px-3.5 py-2.5 border border-border rounded-xl bg-surface text-xs font-inter"
              placeholder="Enter Refund & Cancellation Policy content..."
            />
          </div>
        </div>
      </div>
    </div>
  );
};

export default SocialLegalTab;
