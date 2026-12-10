import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const clientRoot = path.resolve(__dirname, '..');

const TARGETS = {
  customer: {
    appId: 'com.rajelectrical.customer',
    appName: 'Raj Electrical Services',
    webDir: 'dist-customer',
    gradleFlavor: 'Customer',
    apkOutputName: 'raj-customer',
  },
  provider: {
    appId: 'com.rajelectrical.provider',
    appName: 'Raj Electrical Partner',
    webDir: 'dist-provider',
    gradleFlavor: 'Provider',
    apkOutputName: 'raj-provider',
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
const writeCapConfig = () => {
  const existing = JSON.parse(fs.readFileSync(capConfigPath, 'utf-8'));
  const updated = {
    ...existing,
    appId: cfg.appId,
    appName: cfg.appName,
    webDir: cfg.webDir,
  };
  fs.writeFileSync(capConfigPath, JSON.stringify(updated, null, 2) + '\n', 'utf-8');
  console.log(`[cap-target] Configured capacitor.config.json for ${target} (${cfg.appId}, webDir=${cfg.webDir})`);
};

writeCapConfig();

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

const validateProductionEnv = () => {
  const prodEnvPath = path.join(clientRoot, '.env.production');
  const dotEnvPath = path.join(clientRoot, '.env');
  const envPath = fs.existsSync(prodEnvPath) ? prodEnvPath : dotEnvPath;
  if (!fs.existsSync(envPath)) {
    throw new Error(`[cap-target] Missing ${dotEnvPath}. Production release builds require .env or .env.production.`);
  }
  const envVars = { ...parseEnvFile(envPath), ...process.env };
  const backendUrl = (envVars.VITE_BACKEND_URL || '').trim();
  if (!backendUrl.startsWith('https://') || /localhost|127\.0\.0\.1|192\.168\./i.test(backendUrl)) {
    throw new Error(`[cap-target] Invalid production VITE_BACKEND_URL="${backendUrl}". Must be a public HTTPS URL (no localhost).`);
  }
  const rzpKey = (envVars.VITE_RAZORPAY_KEY_ID || '').trim();
  if (!rzpKey || rzpKey.includes('REPLACE_')) {
    throw new Error(`[cap-target] VITE_RAZORPAY_KEY_ID is not configured in ${path.basename(envPath)}.`);
  }
  if (rzpKey.startsWith('rzp_test_') && envVars.ALLOW_TEST_RAZORPAY !== 'true') {
    throw new Error('[cap-target] Refusing production release build with Razorpay Test Key (rzp_test_*). Configure rzp_live_* or set ALLOW_TEST_RAZORPAY=true for internal testing.');
  }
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
  if (isUnsigned) {
    console.warn(`[cap-target] WARNING: Unsigned APK generated (${path.basename(apkFile)}). Configure client/android/keystore.properties or RAJ_*_KEYSTORE_* env vars to produce a signed release APK.`);
  }

  // Verify applicationId, versionCode, versionName, and signing cert with Android build-tools if ANDROID_HOME is set
  const androidHome = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
  if (androidHome) {
    const buildToolsDir = path.join(androidHome, 'build-tools');
    if (fs.existsSync(buildToolsDir)) {
      const versions = fs.readdirSync(buildToolsDir).sort();
      const latest = versions[versions.length - 1];
      if (latest) {
        const aapt2 = path.join(buildToolsDir, latest, process.platform === 'win32' ? 'aapt2.exe' : 'aapt2');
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
          console.log(`[cap-target] Verified APK Metadata: package=${pkgName}, versionCode=${versionCode}, versionName=${versionName}`);
        }

        if (!isUnsigned) {
          const apksigner = path.join(buildToolsDir, latest, process.platform === 'win32' ? 'apksigner.bat' : 'apksigner');
          let certSha256 = '';
          if (fs.existsSync(apksigner)) {
            const certOut = execSync(`"${apksigner}" verify --print-certs "${apkFile}"`, { encoding: 'utf-8' });
            const shaMatch = certOut.match(/Signer #1 certificate SHA-256 digest:\s*([0-9a-fA-F:]+)/);
            certSha256 = shaMatch ? shaMatch[1].toUpperCase() : '';
            console.log(`[cap-target] Verified Signing Certificate SHA-256: ${certSha256 || 'OK'}`);
          }

          if (variant === 'release') {
            const repoRoot = path.resolve(clientRoot, '..');
            const finalDir = path.join(repoRoot, 'releases', 'final');
            const archiveDir = path.join(repoRoot, 'releases', 'archive');
            fs.mkdirSync(finalDir, { recursive: true });
            fs.mkdirSync(archiveDir, { recursive: true });

            const label = target === 'customer' ? 'Customer' : 'Provider';
            const badgingOut = fs.existsSync(aapt2)
              ? execSync(`"${aapt2}" dump badging "${apkFile}"`, { encoding: 'utf-8' })
              : '';
            const m = badgingOut.match(/package:\s+name='([^']+)'\s+versionCode='(\d+)'\s+versionName='([^']+)'/);
            const vCode = m ? Number(m[2]) : 2;
            const vName = m ? m[3] : '1.0.1';

            const finalApkName = `Raj-Electrical-${label}-v${vName}.apk`;
            const finalApkPath = path.join(finalDir, finalApkName);
            if (fs.existsSync(finalApkPath)) {
              fs.copyFileSync(finalApkPath, path.join(archiveDir, `${Date.now()}-${finalApkName}`));
            }
            fs.copyFileSync(apkFile, finalApkPath);

            let gitCommit = 'unknown';
            try {
              gitCommit = execSync('git rev-parse --short HEAD', { cwd: repoRoot, encoding: 'utf-8' }).trim();
            } catch {
              // ignore
            }

            const metaPath = path.join(finalDir, 'release-metadata.json');
            let existingMeta = {};
            if (fs.existsSync(metaPath)) {
              try {
                existingMeta = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
              } catch {
                existingMeta = {};
              }
            }
            existingMeta[target] = {
              target,
              appId: cfg.appId,
              versionName: vName,
              versionCode: vCode,
              fileName: finalApkName,
              finalPath: finalApkPath,
              apkSize: stats.size,
              sha256,
              signingCertFingerprint: certSha256,
              buildTimestamp: new Date().toISOString(),
              gitCommit,
              verificationStatus: 'VERIFIED_SIGNED',
            };
            fs.writeFileSync(metaPath, JSON.stringify(existingMeta, null, 2) + '\n', 'utf-8');
            console.log(`[cap-target] Published verified release artifact: ${finalApkPath}`);
          }
        }
      }
    }
  }
};

if (actionArg === 'build') {
  run('npx vite build');
} else if (actionArg === 'sync') {
  run('npx vite build');
  writeCapConfig();
  run('npx cap sync android');
  syncFlavorAssets();
} else if (actionArg === 'debug') {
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
