import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const clientRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(clientRoot, '..');

const require = createRequire(import.meta.url);
const sharp = require(path.join(repoRoot, 'server', 'node_modules', 'sharp'));

const FLAVOR_DEFAULTS = {
  customer: {
    appName: 'Raj Electrical Services',
    bgHex: '#0D9488',
    splashBgHex: '#FFFFFF',
  },
  provider: {
    appName: 'Raj Electrical Partner',
    bgHex: '#F97316',
    splashBgHex: '#FFFFFF',
  },
};

const MIPMAP_DENSITIES = [
  { name: 'mdpi', legacy: 48, fg: 108, notif: 24 },
  { name: 'hdpi', legacy: 72, fg: 162, notif: 36 },
  { name: 'xhdpi', legacy: 96, fg: 216, notif: 48 },
  { name: 'xxhdpi', legacy: 144, fg: 324, notif: 72 },
  { name: 'xxxhdpi', legacy: 192, fg: 432, notif: 96 },
];

const SPLASH_SIZES = [
  { dir: 'drawable', w: 480, h: 800 },
  { dir: 'drawable-port-mdpi', w: 320, h: 480 },
  { dir: 'drawable-port-hdpi', w: 480, h: 800 },
  { dir: 'drawable-port-xhdpi', w: 720, h: 1280 },
  { dir: 'drawable-port-xxhdpi', w: 960, h: 1600 },
  { dir: 'drawable-port-xxxhdpi', w: 1280, h: 1920 },
  { dir: 'drawable-land-mdpi', w: 480, h: 320 },
  { dir: 'drawable-land-hdpi', w: 800, h: 480 },
  { dir: 'drawable-land-xhdpi', w: 1280, h: 720 },
  { dir: 'drawable-land-xxhdpi', w: 1600, h: 960 },
  { dir: 'drawable-land-xxxhdpi', w: 1920, h: 1280 },
];

const parseEnvFile = (filePath) => {
  const result = {};
  if (!fs.existsSync(filePath)) return result;
  for (const line of fs.readFileSync(filePath, 'utf-8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    result[trimmed.slice(0, eqIdx).trim()] = trimmed.slice(eqIdx + 1).trim();
  }
  return result;
};

const resolveBackendUrl = () => {
  const prodEnv = parseEnvFile(path.join(clientRoot, '.env.production'));
  const devEnv = parseEnvFile(path.join(clientRoot, '.env'));
  const url = (process.env.VITE_BACKEND_URL || prodEnv.VITE_BACKEND_URL || devEnv.VITE_BACKEND_URL || '').trim();
  return url.startsWith('https://') ? url.replace(/\/+$/, '') : '';
};

const fetchRemoteConfig = async (target) => {
  const backendUrl = resolveBackendUrl();
  if (!backendUrl) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`${backendUrl}/system-setting/public-config?target=${target}`, {
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const json = await res.json();
    return json?.success ? json.data : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
};

const loadImageBuffer = async (source) => {
  if (!source || typeof source !== 'string') return null;
  const trimmed = source.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('https://')) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(trimmed, { signal: controller.signal });
      if (!res.ok) return null;
      const arr = await res.arrayBuffer();
      const buf = Buffer.from(arr);
      await sharp(buf).metadata();
      return buf;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  const localCandidates = [
    trimmed,
    path.join(clientRoot, 'public', trimmed.replace(/^\/+/, '')),
  ];
  for (const candidate of localCandidates) {
    if (fs.existsSync(candidate)) {
      try {
        const buf = fs.readFileSync(candidate);
        await sharp(buf).metadata();
        return buf;
      } catch {
        // try next
      }
    }
  }
  return null;
};

const resolveBundledFallback = async () => {
  const candidates = [
    path.join(clientRoot, 'public', 'icon-512.png'),
    path.join(clientRoot, 'public', 'icon-192.png'),
  ];
  for (const p of candidates) {
    const buf = await loadImageBuffer(p);
    if (buf) return { buffer: buf, source: p };
  }
  return null;
};

const resolveBrandingBuffers = async (target, remoteCfg) => {
  const targetBranding = remoteCfg?.[`${target}Branding`] || {};
  const nativePrep = remoteCfg?.nativeBrandingPrep?.[target] || {};
  const bundled = await resolveBundledFallback();

  // Logo fallback order:
  // 1. Valid target-specific logo override
  // 2. Default company logo
  // 3. Bundled official company logo
  const logoCandidates = [
    nativePrep.splashLogoUrl,
    targetBranding.logo,
    remoteCfg?.logo,
    bundled?.source,
  ];

  let logoBuffer = null;
  let logoSource = '';
  for (const src of logoCandidates) {
    const buf = await loadImageBuffer(src);
    if (buf) {
      logoBuffer = buf;
      logoSource = src;
      break;
    }
  }

  // App Icon fallback order:
  // 1. Valid target-specific app icon
  // 2. Default company app icon
  // 3. Company logo converted into a suitable square icon
  // 4. Bundled official company icon
  const iconCandidates = [
    nativePrep.launcherIconUrl,
    targetBranding.icon,
    remoteCfg?.derivedIcons?.icon512,
    remoteCfg?.appIcon,
  ];

  let iconBuffer = null;
  let iconSource = '';
  for (const src of iconCandidates) {
    const buf = await loadImageBuffer(src);
    if (buf) {
      iconBuffer = buf;
      iconSource = src;
      break;
    }
  }

  if (!iconBuffer && logoBuffer) {
    iconBuffer = logoBuffer;
    iconSource = `${logoSource} (derived from company logo)`;
  }
  if (!iconBuffer && bundled) {
    iconBuffer = bundled.buffer;
    iconSource = bundled.source;
  }

  if (!iconBuffer || !logoBuffer) {
    throw new Error(
      `[prepare-native-branding] Fatal: No valid company branding asset found for "${target}". Refusing to build with Capacitor default icons.`
    );
  }

  const splashBgHex = /^#([0-9A-Fa-f]{6})$/.test(nativePrep.splashBackgroundColor || '')
    ? nativePrep.splashBackgroundColor
    : FLAVOR_DEFAULTS[target].splashBgHex;

  return {
    iconBuffer,
    iconSource,
    logoBuffer,
    logoSource,
    bgHex: FLAVOR_DEFAULTS[target].bgHex,
    splashBgHex,
  };
};

const createSquareIcon = async (srcBuffer, size, bgHex, round = false) => {
  const innerSize = Math.round(size * 0.72);
  const resized = await sharp(srcBuffer)
    .resize(innerSize, innerSize, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();

  const composed = await sharp({
    create: {
      width: size,
      height: size,
      channels: 4,
      background: bgHex,
    },
  })
    .composite([{ input: resized, gravity: 'center' }])
    .png()
    .toBuffer();

  if (!round) return composed;

  const circleSvg = Buffer.from(
    `<svg width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="#fff"/></svg>`
  );
  return sharp(composed)
    .composite([{ input: circleSvg, blend: 'dest-in' }])
    .png()
    .toBuffer();
};

const createAdaptiveForeground = async (srcBuffer, size) => {
  // Adaptive icon safe zone is ~66% of 108dp canvas
  const innerSize = Math.round(size * 0.58);
  const resized = await sharp(srcBuffer)
    .resize(innerSize, innerSize, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();

  return sharp({
    create: {
      width: size,
      height: size,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite([{ input: resized, gravity: 'center' }])
    .png()
    .toBuffer();
};

const createMonochromeNotificationIcon = async (srcBuffer, size) => {
  // Pure white (#FFFFFF) silhouette preserving alpha channel for Android status bar
  const pad = Math.max(2, Math.round(size * 0.12));
  const inner = size - pad * 2;
  const { data, info } = await sharp(srcBuffer)
    .resize(inner, inner, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    data[i] = 255;
    data[i + 1] = 255;
    data[i + 2] = 255;
    data[i + 3] = a > 24 ? 255 : 0;
  }

  const silhouette = await sharp(data, {
    raw: { width: info.width, height: info.height, channels: 4 },
  })
    .png()
    .toBuffer();

  return sharp({
    create: {
      width: size,
      height: size,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite([{ input: silhouette, gravity: 'center' }])
    .png()
    .toBuffer();
};

const createSplashImage = async (logoBuffer, width, height, splashBgHex) => {
  const minDim = Math.min(width, height);
  const logoSize = Math.round(minDim * 0.34);
  const resizedLogo = await sharp(logoBuffer)
    .resize(logoSize, logoSize, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();

  return sharp({
    create: {
      width,
      height,
      channels: 4,
      background: splashBgHex,
    },
  })
    .composite([{ input: resizedLogo, gravity: 'center' }])
    .png()
    .toBuffer();
};

const writeAndroidResDir = async (resRoot, assets, includeAdaptiveXml = true) => {
  for (const d of MIPMAP_DENSITIES) {
    const mipmapDir = path.join(resRoot, `mipmap-${d.name}`);
    fs.mkdirSync(mipmapDir, { recursive: true });
    fs.writeFileSync(path.join(mipmapDir, 'ic_launcher.png'), await createSquareIcon(assets.iconBuffer, d.legacy, assets.bgHex, false));
    fs.writeFileSync(path.join(mipmapDir, 'ic_launcher_round.png'), await createSquareIcon(assets.iconBuffer, d.legacy, assets.bgHex, true));
    fs.writeFileSync(path.join(mipmapDir, 'ic_launcher_foreground.png'), await createAdaptiveForeground(assets.iconBuffer, d.fg));

    const notifDir = path.join(resRoot, `drawable-${d.name}`);
    fs.mkdirSync(notifDir, { recursive: true });
    fs.writeFileSync(path.join(notifDir, 'ic_notification.png'), await createMonochromeNotificationIcon(assets.iconBuffer, d.notif));
  }

  if (includeAdaptiveXml) {
    const anyDpiDir = path.join(resRoot, 'mipmap-anydpi-v26');
    fs.mkdirSync(anyDpiDir, { recursive: true });
    fs.writeFileSync(
      path.join(anyDpiDir, 'ic_launcher.xml'),
      `<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n    <background android:drawable="@color/ic_launcher_background"/>\n    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>\n</adaptive-icon>\n`,
      'utf-8'
    );
    fs.writeFileSync(
      path.join(anyDpiDir, 'ic_launcher_round.xml'),
      `<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n    <background android:drawable="@color/ic_launcher_background"/>\n    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>\n</adaptive-icon>\n`,
      'utf-8'
    );
  }

  for (const s of SPLASH_SIZES) {
    const dir = path.join(resRoot, s.dir);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'splash.png'), await createSplashImage(assets.logoBuffer, s.w, s.h, assets.splashBgHex));
  }
};

export const prepareNativeBrandingForTarget = async (target) => {
  if (!FLAVOR_DEFAULTS[target]) {
    throw new Error(`Invalid target "${target}"`);
  }
  const remoteCfg = await fetchRemoteConfig(target);
  const assets = await resolveBrandingBuffers(target, remoteCfg);

  const flavorResRoot = path.join(clientRoot, 'android', 'app', 'src', target, 'res');
  await writeAndroidResDir(flavorResRoot, assets, true);

  // Also ensure main/res never retains stale Capacitor default icons
  if (target === 'customer') {
    const mainResRoot = path.join(clientRoot, 'android', 'app', 'src', 'main', 'res');
    await writeAndroidResDir(mainResRoot, { ...assets, bgHex: '#FFFFFF' }, true);
  }

  console.log(`[prepare-native-branding] Generated native Android resources for "${target}"`);
  console.log(`  Icon source: ${assets.iconSource}`);
  console.log(`  Logo source: ${assets.logoSource}`);
};

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectRun) {
  const arg = (process.argv[2] || 'all').trim().toLowerCase();
  const targets = arg === 'all' ? ['customer', 'provider'] : [arg];
  for (const t of targets) {
    await prepareNativeBrandingForTarget(t);
  }
}
