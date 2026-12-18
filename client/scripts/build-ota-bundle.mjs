import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parsePropertiesFile } from './android-signing.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const clientRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(clientRoot, '..');
const CANONICAL_BACKEND_URL = 'https://service-tw5w.onrender.com/api';

const [, , targetArg = 'customer', actionArg = 'build'] = process.argv;
const target = targetArg.trim().toLowerCase();

if (!['customer', 'provider'].includes(target)) {
  console.error('Usage: node scripts/build-ota-bundle.mjs <customer|provider> [build|publish]');
  process.exit(1);
}

const envPath = path.join(clientRoot, '.env');
const fileEnv = fs.existsSync(envPath) ? parsePropertiesFile(envPath) : {};
const backendApiUrl = (process.env.VITE_BACKEND_URL || fileEnv.VITE_BACKEND_URL || CANONICAL_BACKEND_URL).trim().replace(/\/+$/, '');
if (!backendApiUrl.startsWith('https://') || /localhost|127\.0\.0\.1|raj-electrical-services\.onrender\.com/i.test(backendApiUrl)) {
  throw new Error(`[ota-bundle] Invalid VITE_BACKEND_URL="${backendApiUrl}". Expected ${CANONICAL_BACKEND_URL}`);
}

const distDir = path.join(clientRoot, target === 'customer' ? 'dist-customer' : 'dist-provider');
const otaOutDir = path.join(repoRoot, 'releases', target);
fs.mkdirSync(otaOutDir, { recursive: true });
const zipPath = path.join(otaOutDir, `${target}-ota.zip`);

console.log(`[ota-bundle] Building ${target} bundle (${distDir}) with VITE_BACKEND_URL=${backendApiUrl}...`);
execSync('npx vite build', {
  cwd: clientRoot,
  stdio: 'inherit',
  env: {
    ...process.env,
    VITE_APP_TARGET: target,
    VITE_APP_PLATFORM: 'android',
    VITE_BACKEND_URL: backendApiUrl,
  },
});

if (!fs.existsSync(path.join(distDir, 'index.html'))) {
  throw new Error(`[ota-bundle] Missing index.html in ${distDir}`);
}

if (fs.existsSync(zipPath)) fs.rmSync(zipPath, { force: true });

if (process.platform === 'win32') {
  execSync(
    `powershell -NoProfile -Command "Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::CreateFromDirectory('${distDir}', '${zipPath}', [System.IO.Compression.CompressionLevel]::Optimal, $false)"`,
    { stdio: 'inherit' }
  );
} else {
  execSync(`cd "${distDir}" && zip -rq "${zipPath}" .`, { stdio: 'inherit' });
}

const zipBuffer = fs.readFileSync(zipPath);
const sha256 = crypto.createHash('sha256').update(zipBuffer).digest('hex');
console.log(`[ota-bundle] Packaged: ${zipPath} (${zipBuffer.length} bytes)`);
console.log(`[ota-bundle] SHA-256: ${sha256}`);

if (actionArg === 'publish') {
  const backendUrl = (process.env.OTA_BACKEND_URL || backendApiUrl).replace(/\/api\/?$/, '');
  const deployToken = process.env.OTA_DEPLOY_TOKEN || '';
  const minNativeVersionCode = process.env.OTA_MIN_NATIVE_VERSION_CODE || '1';
  const releaseNotes = process.env.OTA_RELEASE_NOTES || `Automated ${target} OTA update`;

  if (!backendUrl || !deployToken) {
    throw new Error('[ota-bundle] OTA_BACKEND_URL and OTA_DEPLOY_TOKEN are required to publish.');
  }

  const form = new FormData();
  form.append('bundle', new Blob([zipBuffer], { type: 'application/zip' }), `${target}-ota.zip`);
  form.append('target', target);
  form.append('minNativeVersionCode', String(minNativeVersionCode));
  form.append('releaseNotes', releaseNotes);

  const response = await fetch(`${backendUrl}/api/system-setting/admin/ota/publish`, {
    method: 'POST',
    headers: { 'x-ota-deploy-token': deployToken },
    body: form,
  });

  const json = await response.json();
  if (!response.ok || !json.success) {
    throw new Error(`[ota-bundle] Publish failed (${response.status}): ${JSON.stringify(json)}`);
  }
  console.log(`[ota-bundle] Published ${target} OTA v${json.data?.bundleVersion} successfully!`);
}
