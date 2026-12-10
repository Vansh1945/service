const sharp = require('sharp');
const cache = require('../../shared/utils/cache');
const { isSafeUrl } = require('./remote-config-service');

const DEFAULT_SITE_URL = 'https://rajelectricalservices.vercel.app';
const DEFAULT_BACKEND_URL = 'https://raj-electrical-services.onrender.com';

const escapeHtml = (str = '') =>
  String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const truncateText = (str = '', max = 160) => {
  const clean = String(str).replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1).trim()}…`;
};

const normalizeHex = (hex, fallback) => {
  if (typeof hex === 'string' && /^#[0-9A-Fa-f]{6}$/.test(hex.trim())) {
    return hex.trim().toUpperCase();
  }
  return fallback;
};

const resolveSiteOrigin = (config, reqOrigin = '') => {
  const configured = config?.seoSettings?.siteUrl;
  if (configured && isSafeUrl(configured) && configured.startsWith('https://')) {
    return configured.replace(/\/+$/, '');
  }
  if (reqOrigin && reqOrigin.startsWith('https://')) {
    return reqOrigin.replace(/\/+$/, '');
  }
  return DEFAULT_SITE_URL;
};

const resolveBackendOrigin = (req) => {
  if (process.env.BACKEND_PUBLIC_URL && process.env.BACKEND_PUBLIC_URL.startsWith('https://')) {
    return process.env.BACKEND_PUBLIC_URL.replace(/\/+$/, '');
  }
  if (req) {
    const proto = req.headers['x-forwarded-proto'] || req.protocol;
    const host = req.get('host');
    if (host && !host.includes('localhost') && !host.includes('127.0.0.1')) {
      return `https://${host}`;
    }
    if (proto === 'http' && host) {
      return `http://${host}`;
    }
  }
  return DEFAULT_BACKEND_URL;
};

const isPrivatePath = (pathname = '/') => {
  const lower = pathname.toLowerCase();
  return (
    lower.startsWith('/admin') ||
    lower.startsWith('/customer/bookings') ||
    lower.startsWith('/customer/profile') ||
    lower.startsWith('/customer/book-service') ||
    lower.startsWith('/customer/booking-confirm') ||
    lower.startsWith('/customer/complaints') ||
    lower.startsWith('/customer/feedback') ||
    lower.startsWith('/customer/refer-earn') ||
    lower.startsWith('/customer/track') ||
    lower.startsWith('/provider/') ||
    lower === '/login' ||
    lower === '/forgot-password' ||
    lower === '/unauthorized'
  );
};

const buildOgImageUrl = (backendOrigin, params = {}) => {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && String(v).trim() !== '') {
      qs.set(k, String(v).trim());
    }
  });
  return `${backendOrigin}/api/system-setting/seo/og-image.png?${qs.toString()}`;
};

const resolveAbsoluteImage = (candidate, fallbackUrl, siteOrigin) => {
  if (candidate && typeof candidate === 'string') {
    const trimmed = candidate.trim();
    if (trimmed.startsWith('https://')) return trimmed;
    if (trimmed.startsWith('/')) return `${siteOrigin}${trimmed}`;
  }
  return fallbackUrl;
};

const resolveMetadataForPath = async ({ pathname = '/', query = {}, config = {}, req = null }) => {
  const cleanPath = `/${String(pathname || '/').replace(/^\/+/, '').split('?')[0].split('#')[0]}`.replace(/\/+/g, '/');
  const siteOrigin = resolveSiteOrigin(config);
  const backendOrigin = resolveBackendOrigin(req);
  const cv = Number(config?.remoteConfigVersion || 1);
  const companyName = config?.companyName || 'Raj Electrical Services';
  const seo = config?.seoSettings || {};

  const defaultTitle = seo.defaultTitle || `${companyName} | Book Trusted Electricians Near You`;
  const defaultDescription =
    seo.defaultDescription ||
    config?.tagline ||
    'Book certified electricians for home and commercial electrical repairs, installations, and maintenance.';
  const generatedDefaultImg = buildOgImageUrl(backendOrigin, { type: 'home', cv });
  const defaultImage = resolveAbsoluteImage(seo.defaultShareImage, generatedDefaultImg, siteOrigin);

  const baseMeta = {
    title: defaultTitle,
    description: truncateText(defaultDescription, 160),
    canonicalUrl: `${siteOrigin}${cleanPath === '/' ? '/' : cleanPath}`,
    ogType: 'website',
    siteName: companyName,
    locale: 'en_IN',
    image: defaultImage,
    imageWidth: 1200,
    imageHeight: 630,
    imageAlt: `${companyName} Preview`,
    twitterCard: 'summary_large_image',
    robots: 'index, follow',
    notFound: false,
  };

  // 1. Private/Authenticated paths -> generic safe metadata + noindex
  if (isPrivatePath(cleanPath)) {
    return {
      ...baseMeta,
      title: `${companyName} | Account Portal`,
      description: `Secure portal for ${companyName}.`,
      canonicalUrl: `${siteOrigin}/`,
      image: defaultImage,
      robots: 'noindex, nofollow',
    };
  }

  // 2. Custom Admin Page Overrides (if configured)
  const customOverride = seo.pageOverrides?.[cleanPath];

  // 3. Customer & Provider APK Download Landing Pages
  if (
    cleanPath === '/download/customer' ||
    (cleanPath === '/download-app' && query.app === 'customer')
  ) {
    const custImg = resolveAbsoluteImage(
      seo.customerShareImage,
      buildOgImageUrl(backendOrigin, { type: 'customer_app', cv }),
      siteOrigin
    );
    return {
      ...baseMeta,
      title: seo.customerShareTitle || `Download ${config?.customerBranding?.appName || 'Raj Electrical Services'} (Customer App)`,
      description: truncateText(
        seo.customerShareDescription ||
          'Book certified electricians, track live technician arrival, and pay securely via Razorpay or COD.',
        160
      ),
      image: custImg,
      imageAlt: `${companyName} Customer Android App`,
    };
  }

  if (
    cleanPath === '/download/provider' ||
    (cleanPath === '/download-app' && query.app === 'provider')
  ) {
    const provImg = resolveAbsoluteImage(
      seo.providerShareImage,
      buildOgImageUrl(backendOrigin, { type: 'provider_app', cv }),
      siteOrigin
    );
    return {
      ...baseMeta,
      title: seo.providerShareTitle || `Download ${config?.providerBranding?.appName || 'Raj Electrical Partner'} (Provider App)`,
      description: truncateText(
        seo.providerShareDescription ||
          'Join as a certified electrician partner. Accept nearby electrical jobs and track earnings.',
        160
      ),
      image: provImg,
      imageAlt: `${companyName} Provider Android App`,
    };
  }

  if (cleanPath === '/download/apps' || cleanPath === '/download-app' || cleanPath === '/apps') {
    return {
      ...baseMeta,
      title: `Download Android Apps | ${companyName}`,
      description: truncateText(
        `Download the official ${companyName} Customer App and Partner Provider App for Android.`,
        160
      ),
      image: buildOgImageUrl(backendOrigin, { type: 'apps', cv }),
    };
  }

  // 4. Service Detail Sharing (/services/:id or /customer/services/:id)
  const serviceMatch = cleanPath.match(/^\/(?:customer\/)?services\/([a-fA-F0-9]{24})$/);
  if (serviceMatch) {
    try {
      const Service = require('../catalog/service-model');
      const service = await Service.findOne({
        _id: serviceMatch[1],
        isActive: true,
        isDeleted: { $ne: true },
      })
        .populate('category', 'name')
        .lean();

      if (!service) {
        return {
          ...baseMeta,
          title: `Service Unavailable | ${companyName}`,
          description: `Explore certified electrical services from ${companyName}.`,
          robots: 'noindex, follow',
          notFound: true,
        };
      }

      const priceLabel = typeof service.basePrice === 'number' ? `₹${service.basePrice}` : '';
      const catName = service.category?.name || 'Electrical Service';
      const serviceImg = resolveAbsoluteImage(
        Array.isArray(service.images) ? service.images[0] : '',
        buildOgImageUrl(backendOrigin, { type: 'service', id: String(service._id), cv }),
        siteOrigin
      );

      return {
        ...baseMeta,
        title: `${service.title}${priceLabel ? ` (${priceLabel})` : ''} | ${companyName}`,
        description: truncateText(service.description || `${catName} by ${companyName}`, 160),
        ogType: 'product',
        image: serviceImg,
        imageAlt: service.title,
      };
    } catch {
      return baseMeta;
    }
  }

  // 5. Category / Services Catalog Sharing (/services?category=...)
  if (cleanPath === '/services' || cleanPath.startsWith('/categories/')) {
    const catId = cleanPath.startsWith('/categories/')
      ? cleanPath.split('/categories/')[1]
      : query.category;

    if (catId && /^[a-fA-F0-9]{24}$/.test(String(catId))) {
      try {
        const { Category } = require('./system-setting-model');
        const cat = await Category.findOne({ _id: catId, isActive: true, isDeleted: { $ne: true } }).lean();
        if (cat) {
          return {
            ...baseMeta,
            title: `${cat.name} Services | ${companyName}`,
            description: truncateText(
              cat.description || `Book trusted ${cat.name} electricians with ${companyName}.`,
              160
            ),
            image: resolveAbsoluteImage(
              cat.icon,
              buildOgImageUrl(backendOrigin, { type: 'category', id: String(cat._id), cv }),
              siteOrigin
            ),
            imageAlt: cat.name,
          };
        }
      } catch {
        // Fallback to general services metadata
      }
    }

    return {
      ...baseMeta,
      title: customOverride?.title || `Electrical Services | ${companyName}`,
      description: truncateText(
        customOverride?.description || `Browse certified electrical repair, wiring, and installation services from ${companyName}.`,
        160
      ),
      image: resolveAbsoluteImage(
        customOverride?.image,
        buildOgImageUrl(backendOrigin, { type: 'services', cv }),
        siteOrigin
      ),
    };
  }

  // 6. Referral & Partner Invitation Sharing (strictly public, zero PII/wallet/user IDs)
  if (cleanPath.startsWith('/ref/') || query.ref) {
    const refCode = String(cleanPath.startsWith('/ref/') ? cleanPath.split('/ref/')[1] : query.ref || '').trim();
    const isPartnerInvite = refCode.toUpperCase().startsWith('PROV-') || cleanPath === '/register-provider';

    return {
      ...baseMeta,
      title: isPartnerInvite
        ? `Join ${companyName} as a Certified Electrician Partner`
        : `You're Invited to ${companyName} — Book Trusted Electricians`,
      description: truncateText(
        isPartnerInvite
          ? `Register as a verified electrical partner with ${companyName} and grow your earnings.`
          : `Sign up with ${companyName} for fast, reliable electrical repairs and installations at your doorstep.`,
        160
      ),
      image: buildOgImageUrl(backendOrigin, { type: isPartnerInvite ? 'partner_invite' : 'referral', cv }),
      robots: 'noindex, follow',
    };
  }

  // 7. Offers / Subscriptions / Static Public Pages
  const staticMap = {
    '/about': {
      title: `About Us | ${companyName}`,
      description: `Learn about ${companyName} and our certified electrical service professionals.`,
    },
    '/contact': {
      title: `Contact Us | ${companyName}`,
      description: `Get in touch with ${companyName} support for bookings, inquiries, and assistance.`,
    },
    '/careers': {
      title: `Careers & Partner Opportunities | ${companyName}`,
      description: `Explore technician and partner opportunities with ${companyName}.`,
    },
    '/offers': {
      title: `Special Offers & Coupons | ${companyName}`,
      description: `Save on electrical repairs and installations with verified offers from ${companyName}.`,
    },
    '/plans': {
      title: `Subscription Plans | ${companyName}`,
      description: `Explore electrical maintenance and priority service plans from ${companyName}.`,
    },
    '/privacy-policy': {
      title: `Privacy Policy | ${companyName}`,
      description: `Privacy policy for ${companyName}.`,
    },
    '/terms-and-conditions': {
      title: `Terms & Conditions | ${companyName}`,
      description: `Terms and conditions for ${companyName}.`,
    },
    '/refund-policy': {
      title: `Refund & Cancellation Policy | ${companyName}`,
      description: `Refund and cancellation policy for ${companyName}.`,
    },
  };

  const staticMeta = staticMap[cleanPath] || {};
  return {
    ...baseMeta,
    title: customOverride?.title || staticMeta.title || baseMeta.title,
    description: truncateText(customOverride?.description || staticMeta.description || baseMeta.description, 160),
    image: resolveAbsoluteImage(customOverride?.image, baseMeta.image, siteOrigin),
  };
};

/**
 * Generate a cached 1200x630 PNG preview image using Sharp + SVG template.
 */
const generateOgImagePng = async ({ config = {}, type = 'home', id = '' }) => {
  const cv = Number(config?.remoteConfigVersion || 1);
  const cacheKey = `og_img:${type}:${id}:${cv}`;
  const cached = cache.get(cacheKey);
  if (cached) return cached;

  const companyName = config?.companyName || 'Raj Electrical Services';
  const primary = normalizeHex(config?.themeSettings?.light?.primary, '#0D9488');
  const accent = normalizeHex(config?.themeSettings?.light?.accent, '#F97316');
  const secondary = normalizeHex(config?.themeSettings?.light?.secondary, '#1E293B');

  let badge = 'OFFICIAL PLATFORM';
  let title = companyName;
  let subtitle = config?.tagline || 'Certified Electricians at Your Doorstep';

  if (type === 'customer_app') {
    badge = 'ANDROID CUSTOMER APP';
    title = config?.customerBranding?.appName || 'Raj Electrical Services';
    subtitle = config?.seoSettings?.customerShareDescription || 'Book certified electricians, track live arrival & pay securely.';
  } else if (type === 'provider_app') {
    badge = 'ANDROID PARTNER APP';
    title = config?.providerBranding?.appName || 'Raj Electrical Partner';
    subtitle = config?.seoSettings?.providerShareDescription || 'Accept nearby electrical jobs & manage earnings.';
  } else if (type === 'apps') {
    badge = 'ANDROID APPLICATIONS';
    title = `${companyName} Apps`;
    subtitle = 'Download Customer & Provider Android APKs.';
  } else if (type === 'referral') {
    badge = 'REFERRAL INVITATION';
    title = `Join ${companyName}`;
    subtitle = 'Fast, reliable electrical services at your doorstep.';
  } else if (type === 'partner_invite') {
    badge = 'PARTNER INVITATION';
    title = `Partner with ${companyName}`;
    subtitle = 'Join our network of certified electricians.';
  } else if (type === 'service' && id && /^[a-fA-F0-9]{24}$/.test(id)) {
    try {
      const Service = require('../catalog/service-model');
      const svc = await Service.findOne({ _id: id, isActive: true, isDeleted: { $ne: true } }).lean();
      if (svc) {
        badge = typeof svc.basePrice === 'number' ? `SERVICE • ₹${svc.basePrice}` : 'ELECTRICAL SERVICE';
        title = svc.title;
        subtitle = svc.description || subtitle;
      }
    } catch {
      // fallback
    }
  } else if (type === 'category' && id && /^[a-fA-F0-9]{24}$/.test(id)) {
    try {
      const { Category } = require('./system-setting-model');
      const cat = await Category.findOne({ _id: id, isActive: true, isDeleted: { $ne: true } }).lean();
      if (cat) {
        badge = 'SERVICE CATEGORY';
        title = cat.name;
        subtitle = cat.description || subtitle;
      }
    } catch {
      // fallback
    }
  }

  const safeCompany = escapeHtml(truncateText(companyName, 40));
  const safeBadge = escapeHtml(truncateText(badge, 32));
  const safeTitle = escapeHtml(truncateText(title, 54));
  const safeSub = escapeHtml(truncateText(subtitle, 105));

  const svg = `
  <svg width="1200" height="630" viewBox="0 0 1200 630" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#0F172A"/>
        <stop offset="60%" stop-color="${secondary}"/>
        <stop offset="100%" stop-color="${primary}"/>
      </linearGradient>
    </defs>
    <rect width="1200" height="630" fill="url(#bg)"/>
    <circle cx="1080" cy="110" r="180" fill="${accent}" fill-opacity="0.18"/>
    <circle cx="140" cy="540" r="140" fill="${primary}" fill-opacity="0.22"/>
    <rect x="72" y="72" width="1056" height="486" rx="28" fill="#FFFFFF" fill-opacity="0.06" stroke="#FFFFFF" stroke-opacity="0.14" stroke-width="2"/>
    <rect x="112" y="116" width="320" height="40" rx="20" fill="${accent}"/>
    <text x="136" y="142" font-family="Arial, Helvetica, sans-serif" font-size="18" font-weight="bold" fill="#FFFFFF">${safeBadge}</text>
    <text x="112" y="250" font-family="Arial, Helvetica, sans-serif" font-size="54" font-weight="bold" fill="#FFFFFF">${safeTitle}</text>
    <text x="112" y="325" font-family="Arial, Helvetica, sans-serif" font-size="28" fill="#E2E8F0">${safeSub}</text>
    <line x1="112" y1="440" x2="1088" y2="440" stroke="#FFFFFF" stroke-opacity="0.16" stroke-width="2"/>
    <text x="112" y="500" font-family="Arial, Helvetica, sans-serif" font-size="26" font-weight="bold" fill="#FFFFFF">${safeCompany}</text>
    <text x="1088" y="500" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="20" fill="#CBD5E1">v${cv} • Verified Platform</text>
  </svg>`;

  const pngBuffer = await sharp(Buffer.from(svg)).png({ quality: 90 }).toBuffer();
  cache.set(cacheKey, pngBuffer, 3600); // 1 hour in-memory cache (invalidated by cv bump)
  return pngBuffer;
};

const renderOgHtmlDocument = (meta) => {
  const title = escapeHtml(meta.title);
  const desc = escapeHtml(meta.description);
  const canonical = escapeHtml(meta.canonicalUrl);
  const img = escapeHtml(meta.image);
  const imgAlt = escapeHtml(meta.imageAlt || meta.title);
  const siteName = escapeHtml(meta.siteName);
  const robots = escapeHtml(meta.robots || 'index, follow');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${title}</title>
  <meta name="description" content="${desc}" />
  <meta name="robots" content="${robots}" />
  <link rel="canonical" href="${canonical}" />
  <meta property="og:type" content="${escapeHtml(meta.ogType || 'website')}" />
  <meta property="og:site_name" content="${siteName}" />
  <meta property="og:title" content="${title}" />
  <meta property="og:description" content="${desc}" />
  <meta property="og:url" content="${canonical}" />
  <meta property="og:image" content="${img}" />
  <meta property="og:image:width" content="${meta.imageWidth || 1200}" />
  <meta property="og:image:height" content="${meta.imageHeight || 630}" />
  <meta property="og:image:alt" content="${imgAlt}" />
  <meta property="og:locale" content="${escapeHtml(meta.locale || 'en_IN')}" />
  <meta name="twitter:card" content="${escapeHtml(meta.twitterCard || 'summary_large_image')}" />
  <meta name="twitter:title" content="${title}" />
  <meta name="twitter:description" content="${desc}" />
  <meta name="twitter:image" content="${img}" />
</head>
<body>
  <main>
    <h1>${title}</h1>
    <p>${desc}</p>
    <p><a href="${canonical}">Open ${siteName}</a></p>
  </main>
</body>
</html>`;
};

const generateSitemapXml = async ({ config = {} }) => {
  const siteOrigin = resolveSiteOrigin(config);
  const staticUrls = [
    { loc: '/', changefreq: 'weekly', priority: '1.0' },
    { loc: '/about', changefreq: 'monthly', priority: '0.8' },
    { loc: '/services', changefreq: 'weekly', priority: '0.9' },
    { loc: '/download/customer', changefreq: 'weekly', priority: '0.8' },
    { loc: '/download/provider', changefreq: 'weekly', priority: '0.8' },
    { loc: '/download/apps', changefreq: 'weekly', priority: '0.8' },
    { loc: '/contact', changefreq: 'monthly', priority: '0.7' },
    { loc: '/careers', changefreq: 'monthly', priority: '0.6' },
    { loc: '/privacy-policy', changefreq: 'yearly', priority: '0.4' },
    { loc: '/terms-and-conditions', changefreq: 'yearly', priority: '0.4' },
    { loc: '/refund-policy', changefreq: 'yearly', priority: '0.4' },
  ];

  let serviceUrls = [];
  try {
    const Service = require('../catalog/service-model');
    const services = await Service.find({ isActive: true, isDeleted: { $ne: true } }, '_id updatedAt').limit(500).lean();
    serviceUrls = services.map((s) => ({
      loc: `/services/${s._id}`,
      lastmod: s.updatedAt ? new Date(s.updatedAt).toISOString().slice(0, 10) : undefined,
      changefreq: 'weekly',
      priority: '0.8',
    }));
  } catch {
    // Fallback to static URLs only
  }

  const allUrls = [...staticUrls, ...serviceUrls];
  const entries = allUrls
    .map(
      (u) => `  <url>
    <loc>${escapeHtml(`${siteOrigin}${u.loc}`)}</loc>${u.lastmod ? `\n    <lastmod>${u.lastmod}</lastmod>` : ''}
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries}
</urlset>`;
};

module.exports = {
  escapeHtml,
  truncateText,
  resolveMetadataForPath,
  generateOgImagePng,
  renderOgHtmlDocument,
  generateSitemapXml,
};
