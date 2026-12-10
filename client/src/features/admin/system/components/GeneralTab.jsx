import React from 'react';
import { Globe, Phone, Mail, MapPin, Sparkles, Upload } from 'lucide-react';
import { SettingInput } from './SharedComponents';

const GeneralTab = ({
  systemSettings, handleSystemSettingsChange,
  setSignatureFile, setSealFile,
  previewSignature, previewSeal
}) => (
  <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
    <div className="lg:col-span-2 space-y-6">
      <div>
        <h3 className="text-base font-semibold text-secondary pb-1 border-b border-border font-poppins flex items-center gap-2">
          <Globe className="w-5 h-5 text-primary" /> Company Information &amp; Support Contact
        </h3>
        <p className="text-xs text-text-muted mt-1 font-inter">
          Canonical company identity and contact details. Company phone and email are used as default support contacts unless overridden.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <SettingInput
          label="Company Name *"
          name="companyName"
          value={systemSettings.companyName || ''}
          onChange={handleSystemSettingsChange}
          placeholder="e.g. Raj Electrical Services"
        />
        <SettingInput
          label="Company Tagline"
          name="tagline"
          value={systemSettings.tagline || ''}
          onChange={handleSystemSettingsChange}
          placeholder="e.g. Certified Electricians at Your Doorstep"
        />
        <SettingInput
          label="Company Phone"
          name="phone"
          value={systemSettings.phone || ''}
          onChange={handleSystemSettingsChange}
          placeholder="e.g. +91 9876543210"
          type="tel"
          icon={Phone}
        />
        <SettingInput
          label="Company Email"
          name="email"
          value={systemSettings.email || ''}
          onChange={handleSystemSettingsChange}
          placeholder="e.g. info@rajelectrical.com"
          type="email"
          icon={Mail}
        />
        <SettingInput
          label="Support Phone (Optional Override)"
          name="supportPhone"
          value={systemSettings.supportPhone || ''}
          onChange={handleSystemSettingsChange}
          placeholder="Defaults to Company Phone"
          type="tel"
          icon={Phone}
        />
        <SettingInput
          label="Support Email (Optional Override)"
          name="supportEmail"
          value={systemSettings.supportEmail || ''}
          onChange={handleSystemSettingsChange}
          placeholder="Defaults to Company Email"
          type="email"
          icon={Mail}
        />
        <SettingInput
          label="WhatsApp Number"
          name="whatsappNumber"
          value={systemSettings.whatsappNumber || ''}
          onChange={handleSystemSettingsChange}
          placeholder="e.g. +91 9876543210"
          type="tel"
          icon={Phone}
        />
      </div>

      <div>
        <label className="block text-sm font-semibold text-secondary mb-2 font-inter">Company Address</label>
        <div className="relative">
          <MapPin className="absolute left-3.5 top-3.5 text-text-muted w-4 h-4" />
          <textarea
            name="address"
            value={systemSettings.address || ''}
            onChange={handleSystemSettingsChange}
            rows="2"
            className="w-full pl-10 pr-3.5 py-2.5 border border-border rounded-xl focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all font-inter text-secondary bg-surface text-sm"
            placeholder="Full physical headquarters address"
          />
        </div>
      </div>

      {/* Regional Settings */}
      <div className="pt-4 border-t border-border space-y-4">
        <h4 className="text-sm font-bold text-secondary font-poppins">Regional Settings</h4>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div>
            <label className="block text-sm font-semibold text-secondary mb-2 font-inter">Currency</label>
            <select
              name="defaultCurrency"
              value={systemSettings.defaultCurrency}
              onChange={handleSystemSettingsChange}
              className="w-full px-3.5 py-2.5 border border-border rounded-xl focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all font-inter text-secondary bg-surface text-sm"
            >
              <option value="INR">INR (₹) - Indian Rupee</option>
              <option value="USD">USD ($) - US Dollar</option>
              <option value="EUR">EUR (€) - Euro</option>
              <option value="GBP">GBP (£) - British Pound</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-semibold text-secondary mb-2 font-inter">Timezone</label>
            <select
              name="timezone"
              value={systemSettings.timezone}
              onChange={handleSystemSettingsChange}
              className="w-full px-3.5 py-2.5 border border-border rounded-xl focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all font-inter text-secondary bg-surface text-sm"
            >
              <option value="Asia/Kolkata">Asia/Kolkata (GMT+5:30)</option>
              <option value="UTC">UTC (GMT+0:00)</option>
              <option value="America/New_York">America/New_York (EST)</option>
              <option value="Europe/London">Europe/London (GMT)</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-semibold text-secondary mb-2 font-inter">Time Format</label>
            <select
              name="timeFormat"
              value={systemSettings.timeFormat}
              onChange={handleSystemSettingsChange}
              className="w-full px-3.5 py-2.5 border border-border rounded-xl focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all font-inter text-secondary bg-surface text-sm"
            >
              <option value="12h">12-Hour Format (AM/PM)</option>
              <option value="24h">24-Hour Format</option>
            </select>
          </div>
        </div>
      </div>
    </div>

    {/* Operational Invoice Assets */}
    <div className="space-y-6">
      <div>
        <h3 className="text-base font-semibold text-secondary pb-1 border-b border-border font-poppins flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-primary" /> Invoice &amp; Official Seal
        </h3>
        <p className="text-xs text-text-muted mt-1 font-inter">Authorized signature and seal printed on GST invoices and PDFs.</p>
      </div>

      <div className="border border-border rounded-2xl p-5 text-center bg-surface-muted">
        <label className="block text-xs font-bold text-text-muted uppercase mb-3">Digital Signature</label>
        {previewSignature && <img src={previewSignature} alt="Digital signature preview" loading="lazy" decoding="async" className="mx-auto w-24 h-12 object-contain bg-surface rounded-xl p-1 mb-3" />}
        <label className="inline-flex items-center gap-1.5 bg-primary text-primary-foreground text-xs font-semibold px-4 py-2 rounded-lg cursor-pointer">
          <Upload className="w-3.5 h-3.5" /> Select Signature
          <input type="file" accept="image/*" onChange={(e) => e.target.files?.[0] && setSignatureFile(e.target.files[0])} className="hidden" />
        </label>
      </div>

      <div className="border border-border rounded-2xl p-5 text-center bg-surface-muted">
        <label className="block text-xs font-bold text-text-muted uppercase mb-3">Company Seal</label>
        {previewSeal && <img src={previewSeal} alt="Company seal preview" loading="lazy" decoding="async" className="mx-auto w-16 h-16 object-contain bg-surface rounded-xl p-1 mb-3" />}
        <label className="inline-flex items-center gap-1.5 bg-secondary text-secondary-foreground text-xs font-semibold px-4 py-2 rounded-lg cursor-pointer">
          <Upload className="w-3.5 h-3.5" /> Select Seal
          <input type="file" accept="image/*" onChange={(e) => e.target.files?.[0] && setSealFile(e.target.files[0])} className="hidden" />
        </label>
      </div>
    </div>
  </div>
);

export default GeneralTab;
