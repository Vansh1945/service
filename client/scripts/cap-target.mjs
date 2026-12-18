import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { prepareNativeBrandingForTarget } from './prepare-native-branding.mjs';
import { runSigningDiagnostics, parsePropertiesFile } from './android-signing.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const clientRoot = path.resolve(__dirname, '..');

const TARGETS = {
  customer: {
    appId: 'com.rajelectrical.customer',
    appName: 'Raj Electrical Services',
    webDir: 'dist-customer',
    gradleFlavor: 'Customer',
    apkOutputName: 'app-customer-release.apk',
  },
  provider: {
    appId: 'com.rajelectrical.provider',
    appName: 'Raj Electrical Partner',
    webDir: 'dist-provider',
    gradleFlavor: 'Provider',
    apkOutputName: 'app-provider-release.apk',
  },
};

const [, , targetArg, actionArg = 'sync'] = process.argv;
const target = (targetArg || '').trim().toLowerCase();

if (!TARGETS[target]) {
  console.error(`Invalid target "${targetArg}". Usage: node scripts/cap-target.mjs <customer|provider> [build|sync|debug|release|bundle]`);
  process.exit(1);
}

const cfg = TARGETS[target];
const capConfigPath = path.join(clientRoot, 'capacitor.config.json');
const originalCapConfigContent = fs.readFileSync(capConfigPath, 'utf-8');
const restoreCapConfig = () => {
  fs.writeFileSync(capConfigPath, originalCapConfigContent, 'utf-8');
};
const writeCapConfig = () => {
  const existing = JSON.parse(originalCapConfigContent);
  const updated = {
    ...existing,
    appId: cfg.appId,
    appName: cfg.appName,
    webDir: cfg.webDir,
  };
  fs.writeFileSync(capConfigPath, JSON.stringify(updated, null, 2) + '\n', 'utf-8');
  console.log(`[cap-target] Configured capacitor.config.json for ${target} (${cfg.appId}, webDir=${cfg.webDir})`);
};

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

const CANONICAL_BACKEND_URL = 'https://service-tw5w.onrender.com/api';

let validatedProdEnv = null;

const validateProductionEnv = () => {
  const prodEnvPath = path.join(clientRoot, '.env.production');
  if (fs.existsSync(prodEnvPath)) {
    throw new Error(`[cap-target] Conflicting ${prodEnvPath} found. Remove client/.env.production so Vite uses client/.env consistently.`);
  }
  const envPath = path.join(clientRoot, '.env');
  if (!fs.existsSync(envPath)) {
    throw new Error(`[cap-target] Missing ${envPath}. Production release builds require client/.env.`);
  }
  const fileEnv = parsePropertiesFile(envPath);
  if (process.env.VITE_BACKEND_URL && fileEnv.VITE_BACKEND_URL && process.env.VITE_BACKEND_URL.trim() !== fileEnv.VITE_BACKEND_URL.trim()) {
    console.warn(
      `[cap-target] Ignoring stale shell VITE_BACKEND_URL="${process.env.VITE_BACKEND_URL}" in favor of canonical client/.env ("${fileEnv.VITE_BACKEND_URL}").`
    );
  }
  // Use client/.env as the canonical source for build env vars so stale shell variables cannot override them
  const envVars = { ...process.env, ...fileEnv };
  const backendUrl = (fileEnv.VITE_BACKEND_URL || '').trim().replace(/\/+$/, '');
  console.log(`[cap-target] Resolved VITE_BACKEND_URL=${backendUrl || '(empty)'}`);

  if (!backendUrl.startsWith('https://') || /localhost|127\.0\.0\.1|192\.168\./i.test(backendUrl)) {
    throw new Error(`[cap-target] Invalid production VITE_BACKEND_URL="${backendUrl}". Must be a public HTTPS URL (no localhost).`);
  }
  if (/raj-electrical-services\.onrender\.com/i.test(backendUrl)) {
    throw new Error(`[cap-target] Refusing build with incorrect backend domain "raj-electrical-services.onrender.com". Set VITE_BACKEND_URL=${CANONICAL_BACKEND_URL} in client/.env.`);
  }
  if (backendUrl !== CANONICAL_BACKEND_URL && envVars.ALLOW_CUSTOM_BACKEND_URL !== 'true') {
    throw new Error(`[cap-target] VITE_BACKEND_URL="${backendUrl}" does not match canonical production API "${CANONICAL_BACKEND_URL}". Update client/.env.`);
  }
  const rzpKey = (fileEnv.VITE_RAZORPAY_KEY_ID || '').trim();
  if (!rzpKey || rzpKey.includes('REPLACE_')) {
    throw new Error(`[cap-target] VITE_RAZORPAY_KEY_ID is not configured in ${path.basename(envPath)}.`);
  }
  if (rzpKey.startsWith('rzp_test_') && envVars.ALLOW_TEST_RAZORPAY !== 'true') {
    throw new Error('[cap-target] Refusing production release build with Razorpay Test Key (rzp_test_*). Configure rzp_live_* or set ALLOW_TEST_RAZORPAY=true for internal testing.');
  }
  process.env.VITE_BACKEND_URL = backendUrl;
  process.env.VITE_RAZORPAY_KEY_ID = rzpKey;
  validatedProdEnv = { backendUrl, rzpKey };
  console.log(`[cap-target] Production env validated (${path.basename(envPath)}): VITE_BACKEND_URL=${backendUrl}, Razorpay=${rzpKey.slice(0, 10)}...`);
};

const run = (cmd, cwd = clientRoot) => {
  console.log(`[cap-target] > ${cmd}`);
  execSync(cmd, {
    cwd,
    stdio: 'inherit',
    env: {
      ...process.env,
      VITE_APP_TARGET: target,
      VITE_APP_PLATFORM: 'android',
      ...(validatedProdEnv
        ? {
            VITE_BACKEND_URL: validatedProdEnv.backendUrl,
            VITE_RAZORPAY_KEY_ID: validatedProdEnv.rzpKey,
          }
        : {}),
    },
  });
};

const syncFlavorAssets = () => {
  const mainAssets = path.join(clientRoot, 'android', 'app', 'src', 'main', 'assets');
  const flavorAssets = path.join(clientRoot, 'android', 'app', 'src', target, 'assets');
  fs.mkdirSync(flavorAssets, { recursive: true });

  // Copy directly from target's dist-* directory to guarantee zero cross-flavor contamination
  const distDir = path.join(clientRoot, cfg.webDir);
  const flavorPublic = path.join(flavorAssets, 'public');
  if (fs.existsSync(distDir)) {
    fs.rmSync(flavorPublic, { recursive: true, force: true });
    fs.cpSync(distDir, flavorPublic, { recursive: true });
  }

  // Remove shared main/assets/public so Gradle only packages flavor-specific assets
  const mainPublic = path.join(mainAssets, 'public');
  if (fs.existsSync(mainPublic)) {
    fs.rmSync(mainPublic, { recursive: true, force: true });
  }

  // Write flavor-specific capacitor.config.json and remove shared main/assets/capacitor.config.json
  const mainCapCfg = path.join(mainAssets, 'capacitor.config.json');
  const flavorCapCfg = path.join(flavorAssets, 'capacitor.config.json');
  fs.copyFileSync(capConfigPath, flavorCapCfg);
  if (fs.existsSync(mainCapCfg)) {
    fs.rmSync(mainCapCfg, { force: true });
  }
  console.log(`[cap-target] Isolated web assets into android/app/src/${target}/assets/`);
};

const validateReleaseSigning = () => {
  const diag = runSigningDiagnostics(target);
  if (!diag.passed) {
    const failed = diag.checks.filter((c) => c.status === 'FAIL' || c.status === 'BLOCKED');
    const summary = failed.map((c) => `  [${c.status}] ${c.name}: ${c.detail}`).join('\n');
    throw new Error(
      `[cap-target] Release signing check failed for "${target}":\n${summary}\nRun "npm run android:signing:setup" in client/ to configure and verify your signing credentials.`
    );
  }
  console.log(`[cap-target] Release signing verified for "${target}" (SHA-256: ${diag.certSha256})`);
};

const verifyApkOutput = (variant) => {
  const apkDir = path.join(clientRoot, 'android', 'app', 'build', 'outputs', 'apk', target, variant);
  const signedApk = path.join(apkDir, `app-${target}-${variant}.apk`);
  const unsignedApk = path.join(apkDir, `app-${target}-${variant}-unsigned.apk`);
  const apkFile = fs.existsSync(signedApk) ? signedApk : unsignedApk;

  if (!fs.existsSync(apkFile)) {
    throw new Error(`[cap-target] Expected APK not found in ${apkDir}`);
  }

  const isUnsigned = apkFile.endsWith('-unsigned.apk');
  const stats = fs.statSync(apkFile);
  const sha256 = crypto.createHash('sha256').update(fs.readFileSync(apkFile)).digest('hex');

  console.log(`[cap-target] APK Output Path: ${apkFile}`);
  console.log(`[cap-target] APK Size: ${stats.size} bytes`);
  console.log(`[cap-target] APK SHA-256: ${sha256}`);
  if (variant === 'release' && isUnsigned) {
    throw new Error(`[cap-target] Unsigned APK generated (${path.basename(apkFile)}). Refusing to publish unsigned release APK.`);
  }

  // Verify bundled production JS does not contain localhost API URLs
  if (variant === 'release') {
    const distDir = path.join(clientRoot, cfg.webDir, 'assets');
    if (!fs.existsSync(path.join(clientRoot, cfg.webDir, 'index.html'))) {
      throw new Error(`[cap-target] Missing index.html in ${cfg.webDir}`);
    }
    if (fs.existsSync(distDir)) {
      for (const file of fs.readdirSync(distDir)) {
        if (file.endsWith('.js')) {
          const content = fs.readFileSync(path.join(distDir, file), 'utf-8');
          if (/http:\/\/(localhost|127\.0\.0\.1):5000/i.test(content)) {
            throw new Error(`[cap-target] Production bundle ${file} contains localhost:5000 backend URL!`);
          }
          if (/raj-electrical-services\.onrender\.com/i.test(content)) {
            throw new Error(`[cap-target] Production bundle ${file} contains incorrect backend domain raj-electrical-services.onrender.com!`);
          }
        }
      }
    }
  }

  const fallbackWinSdk = process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk') : '';
  const androidHome = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || (fallbackWinSdk && fs.existsSync(fallbackWinSdk) ? fallbackWinSdk : '');
  if (!androidHome) {
    throw new Error('[cap-target] ANDROID_HOME / ANDROID_SDK_ROOT is not set; cannot verify APK metadata and signature.');
  }

  const buildToolsDir = path.join(androidHome, 'build-tools');
  const versions = fs.existsSync(buildToolsDir) ? fs.readdirSync(buildToolsDir).sort() : [];
  const latest = versions[versions.length - 1];
  if (!latest) {
    throw new Error('[cap-target] No Android build-tools found to verify APK.');
  }

  const aapt2 = path.join(buildToolsDir, latest, process.platform === 'win32' ? 'aapt2.exe' : 'aapt2');
  let vCode = 2;
  let vName = '1.0.1';
  if (fs.existsSync(aapt2)) {
    const badging = execSync(`"${aapt2}" dump badging "${apkFile}"`, { encoding: 'utf-8' });
    const pkgMatch = badging.match(/package:\s+name='([^']+)'\s+versionCode='(\d+)'\s+versionName='([^']+)'/);
    if (!pkgMatch) {
      throw new Error(`[cap-target] Could not parse package metadata from ${apkFile}`);
    }
    const [, pkgName, versionCode, versionName] = pkgMatch;
    if (pkgName !== cfg.appId) {
      throw new Error(`[cap-target] Package ID mismatch! Expected ${cfg.appId}, got ${pkgName}`);
    }
    if (variant === 'release' && /application-debuggable/.test(badging)) {
      throw new Error('[cap-target] Release APK has debuggable=true!');
    }
    vCode = Number(versionCode);
    vName = versionName;
    console.log(`[cap-target] Verified APK Metadata: package=${pkgName}, versionCode=${versionCode}, versionName=${versionName}`);
  }

  if (variant === 'release') {
    const apksigner = path.join(buildToolsDir, latest, process.platform === 'win32' ? 'apksigner.bat' : 'apksigner');
    if (!fs.existsSync(apksigner)) {
      throw new Error('[cap-target] apksigner not found; cannot verify release APK signature.');
    }
    const certOut = execSync(`"${apksigner}" verify --print-certs "${apkFile}"`, { encoding: 'utf-8' });
    const shaMatch =
      certOut.match(/V\d+\s+Signer:\s+certificate SHA-256 digest:\s*([0-9a-fA-F:]+)/i) ||
      certOut.match(/Signer #1 certificate SHA-256 digest:\s*([0-9a-fA-F:]+)/i);
    const certSha256 = shaMatch ? shaMatch[1].toUpperCase() : '';
    console.log(`[cap-target] Verified Signing Certificate SHA-256: ${certSha256 || 'OK'}`);

    const repoRoot = path.resolve(clientRoot, '..');
    const targetReleaseDir = path.join(repoRoot, 'releases', target);
    const archiveDir = path.join(repoRoot, 'releases', 'archive');
    fs.mkdirSync(targetReleaseDir, { recursive: true });
    fs.mkdirSync(archiveDir, { recursive: true });

    const finalApkPath = path.join(targetReleaseDir, cfg.apkOutputName);
    if (fs.existsSync(finalApkPath)) {
      fs.copyFileSync(finalApkPath, path.join(archiveDir, `${Date.now()}-${cfg.apkOutputName}`));
    }
    fs.copyFileSync(apkFile, finalApkPath);

    let gitCommit = 'unknown';
    try {
      gitCommit = execSync('git rev-parse --short HEAD', { cwd: repoRoot, encoding: 'utf-8' }).trim();
    } catch {
      // ignore
    }

    const metaPath = path.join(repoRoot, 'releases', 'release-manifest.json');
    let existingMeta = {};
    if (fs.existsSync(metaPath)) {
      try {
        existingMeta = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
      } catch {
        existingMeta = {};
      }
    }
    const entryMeta = {
      target,
      appId: cfg.appId,
      appName: cfg.appName,
      versionName: vName,
      versionCode: vCode,
      fileName: cfg.apkOutputName,
      finalPath: finalApkPath,
      fileSize: stats.size,
      buildDate: new Date().toISOString(),
      buildTimestamp: new Date().toISOString(),
      sha256,
      signingCertFingerprint: certSha256,
      backendUrl: validatedProdEnv?.backendUrl || CANONICAL_BACKEND_URL,
      sourceRevision: gitCommit,
      verificationStatus: 'VERIFIED_SIGNED',
    };
    existingMeta[target] = entryMeta;
    fs.writeFileSync(metaPath, JSON.stringify(existingMeta, null, 2) + '\n', 'utf-8');

    const infoPath = path.join(repoRoot, 'releases', 'release-info.json');
    let existingInfo = {};
    if (fs.existsSync(infoPath)) {
      try {
        existingInfo = JSON.parse(fs.readFileSync(infoPath, 'utf-8'));
      } catch {
        existingInfo = {};
      }
    }
    existingInfo[target] = entryMeta;
    fs.writeFileSync(infoPath, JSON.stringify(existingInfo, null, 2) + '\n', 'utf-8');
    console.log(`[cap-target] Published verified release artifact: ${finalApkPath}`);
  }
};

try {
  if (actionArg === 'build') {
    run('npx vite build');
  } else if (actionArg === 'sync') {
    await prepareNativeBrandingForTarget(target);
    run('npx vite build');
    writeCapConfig();
    run('npx cap sync android');
    syncFlavorAssets();
  } else if (actionArg === 'debug') {
    await prepareNativeBrandingForTarget(target);
    run('npx vite build');
    writeCapConfig();
    run('npx cap sync android');
    syncFlavorAssets();
    const androidDir = path.join(clientRoot, 'android');
    const gradlew = process.platform === 'win32' ? 'gradlew.bat' : './gradlew';
    run(`${gradlew} assemble${cfg.gradleFlavor}Debug`, androidDir);
    verifyApkOutput('debug');
  } else if (actionArg === 'release') {
    validateProductionEnv();
    validateReleaseSigning();
    await prepareNativeBrandingForTarget(target);
    run('npx vite build');
    writeCapConfig();
    run('npx cap sync android');
    syncFlavorAssets();
    const androidDir = path.join(clientRoot, 'android');
    const gradlew = process.platform === 'win32' ? 'gradlew.bat' : './gradlew';
    run(`${gradlew} assemble${cfg.gradleFlavor}Release`, androidDir);
    verifyApkOutput('release');
  } else if (actionArg === 'bundle') {
    validateProductionEnv();
    validateReleaseSigning();
    await prepareNativeBrandingForTarget(target);
    run('npx vite build');
    writeCapConfig();
    run('npx cap sync android');
    syncFlavorAssets();
    const androidDir = path.join(clientRoot, 'android');
    const gradlew = process.platform === 'win32' ? 'gradlew.bat' : './gradlew';
    run(`${gradlew} bundle${cfg.gradleFlavor}Release`, androidDir);
  } else {
    console.error(`Unknown action "${actionArg}".`);
    process.exit(1);
  }
} finally {
  restoreCapConfig();
}
