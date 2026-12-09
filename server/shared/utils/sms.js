const axios = require('axios');

/**
 * Normalize and validate an Indian or E.164 mobile number.
 * Returns normalized E.164 string (e.g. "+919876543210") or null if invalid.
 */
const normalizePhoneNumber = (phone, defaultCountryCode = '+91') => {
  if (!phone || typeof phone !== 'string') return null;
  const cleaned = phone.replace(/[\s\-()]/g, '');
  if (/^\+[1-9]\d{7,14}$/.test(cleaned)) {
    return cleaned;
  }
  const digitsOnly = cleaned.replace(/\D/g, '');
  if (digitsOnly.length === 10 && /^[6-9]\d{9}$/.test(digitsOnly)) {
    return `${defaultCountryCode}${digitsOnly}`;
  }
  if (digitsOnly.length === 12 && digitsOnly.startsWith('91')) {
    return `+${digitsOnly}`;
  }
  return null;
};

/**
 * Lightweight SMS provider adapter with TRAI/DLT metadata support.
 * Never sends live SMS when credentials are missing or in test mode;
 * explicitly reports missing configuration instead of faking delivery.
 */
const sendSms = async ({
  to,
  message,
  category = 'transactional', // 'transactional' | 'service' | 'promotional' | 'security'
  templateId = null,
  dltEntityId = process.env.SMS_DLT_ENTITY_ID || null,
  senderId = process.env.SMS_SENDER_ID || null,
  consentVerified = true,
}) => {
  const normalizedPhone = normalizePhoneNumber(to);
  if (!normalizedPhone) {
    return {
      success: false,
      status: 'failed',
      error: 'Invalid recipient phone number',
    };
  }

  if (!message || !String(message).trim()) {
    return {
      success: false,
      status: 'failed',
      error: 'SMS message body is required',
    };
  }

  if (category === 'promotional' && !consentVerified) {
    return {
      success: false,
      status: 'blocked',
      error: 'Promotional SMS requires explicit recipient consent',
    };
  }

  const provider = (process.env.SMS_PROVIDER || '').toLowerCase();
  const apiKey = process.env.SMS_API_KEY;

  if (!provider || !apiKey) {
    return {
      success: false,
      status: 'unconfigured',
      provider: provider || 'none',
      to: normalizedPhone,
      error: 'SMS gateway is not configured (set SMS_PROVIDER, SMS_API_KEY, SMS_SENDER_ID, SMS_DLT_ENTITY_ID)',
    };
  }

  if (process.env.NODE_ENV === 'test' || process.env.SMS_SANDBOX === 'true') {
    return {
      success: true,
      status: 'queued_sandbox',
      provider,
      to: normalizedPhone,
      templateId,
      dltEntityId,
      senderId,
      messageId: `sandbox_${Date.now()}`,
    };
  }

  // Generic HTTP gateway dispatch (e.g. MSG91 / Fast2SMS / Twilio webhook proxy)
  const gatewayUrl = process.env.SMS_GATEWAY_URL;
  if (!gatewayUrl) {
    return {
      success: false,
      status: 'unconfigured',
      provider,
      to: normalizedPhone,
      error: 'SMS_GATEWAY_URL is not configured',
    };
  }

  const maxAttempts = 2;
  let lastErr = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const response = await axios.post(
        gatewayUrl,
        {
          to: normalizedPhone,
          message: String(message).trim(),
          category,
          senderId,
          templateId,
          dltEntityId,
        },
        {
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          timeout: 8000,
        }
      );

      return {
        success: true,
        status: 'sent',
        provider,
        to: normalizedPhone,
        messageId: response.data?.messageId || response.data?.request_id || null,
      };
    } catch (err) {
      lastErr = err;
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 500 * attempt));
      }
    }
  }

  return {
    success: false,
    status: 'failed',
    provider,
    to: normalizedPhone,
    error: lastErr?.response?.data?.message || lastErr?.message || 'SMS delivery failed',
  };
};

module.exports = { sendSms, normalizePhoneNumber };
