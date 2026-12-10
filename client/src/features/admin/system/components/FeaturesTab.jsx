import React from 'react';
import { Flag } from 'lucide-react';
import { ToggleSwitch } from './SharedComponents';

const FeaturesTab = ({ systemSettings, handleNestedChange }) => (
  <div className="space-y-6">
    <div>
      <h3 className="text-base font-semibold text-secondary pb-1 border-b border-border font-poppins flex items-center gap-2">
        <Flag className="w-5 h-5 text-primary" /> Business Feature Controls
      </h3>
      <p className="text-xs text-text-muted mt-1 font-inter">
        Canonical feature flags for platform capabilities. Backend business rules and authorization remain enforced server-side.
      </p>
    </div>

    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
      <ToggleSwitch
        label="SaaS Wallet Integration"
        description="Allow user transaction credits, payouts, and in-app balances."
        checked={systemSettings.featureFlags?.walletEnabled ?? true}
        onChange={(val) => handleNestedChange('featureFlags', 'walletEnabled', val)}
      />
      <ToggleSwitch
        label="Referral Program Display"
        description="Show referral & earn widgets across customer and provider panels."
        checked={systemSettings.featureFlags?.referralDisplay ?? true}
        onChange={(val) => handleNestedChange('featureFlags', 'referralDisplay', val)}
      />
      <ToggleSwitch
        label="Subscription Availability"
        description="Enable subscription plans in the UI."
        checked={systemSettings.featureFlags?.subscriptionAvailable ?? true}
        onChange={(val) => handleNestedChange('featureFlags', 'subscriptionAvailable', val)}
      />
      <ToggleSwitch
        label="Promotional Banners"
        description="Display home page promotional banners."
        checked={systemSettings.featureFlags?.promotionalBanners ?? true}
        onChange={(val) => handleNestedChange('featureFlags', 'promotionalBanners', val)}
      />
      <ToggleSwitch
        label="Service Catalog Visibility"
        description="Show public service catalog listings."
        checked={systemSettings.featureFlags?.serviceVisibility ?? true}
        onChange={(val) => handleNestedChange('featureFlags', 'serviceVisibility', val)}
      />
      <ToggleSwitch
        label="Marketing Features"
        description="Enable announcements and marketing promos."
        checked={systemSettings.featureFlags?.marketingFeatures ?? true}
        onChange={(val) => handleNestedChange('featureFlags', 'marketingFeatures', val)}
      />
    </div>
  </div>
);

export default FeaturesTab;
