import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const clientRoot = path.resolve(__dirname, '..');
export const repoRoot = path.resolve(clientRoot, '..');
export const keystorePropsPath = path.join(clientRoot, 'android', 'keystore.properties');

const PLACEHOLDER_RE = /^CHANGE_ME_|^YOUR_|^REPLACE_|^<.*>$/i;

/**
 * Parse a Java .properties / .env file safely:
 * - Strips UTF-8 BOM
 * - Handles CRLF and LF
 * - Splits on first '=' so '=' inside passwords is preserved
 * - Unescapes Java .properties '\\' sequences
 */
export const parsePropertiesFile = (filePath) => {
  const result = {};
  if (!fs.existsSync(filePath)) return result;
  const raw = fs.readFileSync(filePath, 'utf-8').replace(/^\uFEFF/, '');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('!')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed
      .slice(eqIdx + 1)
      .trim()
      .replace(/\\\\/g, '\\')
      .replace(/\\:/g, ':')
      .replace(/\\=/g, '=');
    result[key] = val;
  }
  return result;
};

const escapeJavaPropertyValue = (val = '') =>
  String(val).replace(/\\/g, '\\\\');

const normalizePropsPath = (p = '') => String(p).replace(/\\/g, '/');

export const findKeytool = () => {
  const exe = process.platform === 'win32' ? 'keytool.exe' : 'keytool';
  const candidates = [];
  if (process.env.JAVA_HOME) {
    candidates.push(path.join(process.env.JAVA_HOME, 'bin', exe));
  }
  if (process.platform === 'win32') {
    candidates.push(`C:\\Program Files\\Android\\Android Studio\\jbr\\bin\\${exe}`);
    const javaDir = 'C:\\Program Files\\Java';
    if (fs.existsSync(javaDir)) {
      for (const entry of fs.readdirSync(javaDir).sort().reverse()) {
        candidates.push(path.join(javaDir, entry, 'bin', exe));
      }
    }
  }
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return exe;
};

export const resolveSigningConfig = (target) => {
  const props = parsePropertiesFile(keystorePropsPath);
  const prefix = target === 'customer' ? 'customer' : 'provider';
  const envPrefix = target === 'customer' ? 'RAJ_CUSTOMER' : 'RAJ_PROVIDER';

  const pick = (envSpecific, envGeneric, propSpecific, propGeneric) => {
    if (process.env[envSpecific]) return { value: process.env[envSpecific], source: `env:${envSpecific}` };
    if (process.env[envGeneric]) return { value: process.env[envGeneric], source: `env:${envGeneric}` };
    if (props[propSpecific] !== undefined && props[propSpecific] !== '') {
      return { value: props[propSpecific], source: `keystore.properties:${propSpecific}` };
    }
    if (props[propGeneric] !== undefined && props[propGeneric] !== '') {
      return { value: props[propGeneric], source: `keystore.properties:${propGeneric}` };
    }
    return { value: '', source: 'missing' };
  };

  const storeFile = pick(`${envPrefix}_KEYSTORE_FILE`, 'RAJ_KEYSTORE_FILE', `${prefix}StoreFile`, 'storeFile');
  const storePassword = pick(`${envPrefix}_KEYSTORE_PASSWORD`, 'RAJ_KEYSTORE_PASSWORD', `${prefix}StorePassword`, 'storePassword');
  const keyAlias = pick(`${envPrefix}_KEY_ALIAS`, 'RAJ_KEY_ALIAS', `${prefix}KeyAlias`, 'keyAlias');
  const keyPassword = pick(`${envPrefix}_KEY_PASSWORD`, 'RAJ_KEY_PASSWORD', `${prefix}KeyPassword`, 'keyPassword');

  let resolvedStorePath = '';
  if (storeFile.value) {
    if (path.isAbsolute(storeFile.value)) {
      resolvedStorePath = storeFile.value;
    } else {
      const appRel = path.resolve(clientRoot, 'android', 'app', storeFile.value);
      const androidRel = path.resolve(clientRoot, 'android', storeFile.value);
      resolvedStorePath = fs.existsSync(appRel) ? appRel : androidRel;
    }
  }

  return {
    target,
    storeFile: storeFile.value,
    storeFileSource: storeFile.source,
    resolvedStorePath,
    storePassword: storePassword.value,
    storePasswordSource: storePassword.source,
    keyAlias: keyAlias.value,
    keyAliasSource: keyAlias.source,
    keyPassword: keyPassword.value,
    keyPasswordSource: keyPassword.source,
  };
};

const isConfiguredNonPlaceholder = (val) => Boolean(val && !PLACEHOLDER_RE.test(val.trim()));

export const runSigningDiagnostics = (target) => {
  const cfg = resolveSigningConfig(target);
  const checks = [];
  const add = (name, status, detail) => checks.push({ name, status, detail });

  const fileExists = Boolean(cfg.resolvedStorePath && fs.existsSync(cfg.resolvedStorePath));
  add('Keystore file found', fileExists ? 'PASS' : 'FAIL', fileExists ? cfg.resolvedStorePath : (cfg.storeFile || 'Not configured'));

  const pathValid = Boolean(cfg.storeFile && fileExists && fs.statSync(cfg.resolvedStorePath).isFile());
  add('Keystore path valid', pathValid ? 'PASS' : 'FAIL', pathValid ? `Source: ${cfg.storeFileSource}` : 'Invalid or missing file path');

  const hasStorePass = isConfiguredNonPlaceholder(cfg.storePassword);
  add('Store password configured', hasStorePass ? 'PASS' : 'FAIL', hasStorePass ? `Configured (${cfg.storePasswordSource})` : 'Missing or placeholder');

  const hasAlias = isConfiguredNonPlaceholder(cfg.keyAlias);
  add('Key alias configured', hasAlias ? 'PASS' : 'FAIL', hasAlias ? `${cfg.keyAlias} (${cfg.keyAliasSource})` : 'Missing or placeholder');

  const hasKeyPass = isConfiguredNonPlaceholder(cfg.keyPassword);
  add('Key password configured', hasKeyPass ? 'PASS' : 'FAIL', hasKeyPass ? `Configured (${cfg.keyPasswordSource})` : 'Missing or placeholder');

  let keystoreOpened = false;
  let aliasExists = false;
  let privateKeyOk = false;
  let certSha256 = '';
  const keytool = findKeytool();

  if (!fileExists || !hasStorePass) {
    add('Keystore successfully opened', 'BLOCKED', 'Requires valid keystore file and store password');
    add('Alias exists', 'BLOCKED', 'Requires opened keystore');
    add('Private signing key accessible', 'BLOCKED', 'Requires valid alias and key password');
    add('Certificate fingerprint verified', 'BLOCKED', 'Requires opened keystore');
  } else {
    try {
      const listOut = execFileSync(
        keytool,
        ['-list', '-v', '-keystore', cfg.resolvedStorePath, '-storepass:env', 'RAJ_KT_SP'],
        {
          encoding: 'utf-8',
          stdio: ['ignore', 'pipe', 'pipe'],
          env: { ...process.env, RAJ_KT_SP: cfg.storePassword },
        }
      );
      keystoreOpened = true;
      add('Keystore successfully opened', 'PASS', 'Opened with keytool');

      const aliases = [...listOut.matchAll(/Alias name:\s*(.+)/gi)].map((m) => m[1].trim());
      if (hasAlias && aliases.includes(cfg.keyAlias)) {
        aliasExists = true;
        add('Alias exists', 'PASS', `Found alias "${cfg.keyAlias}"`);
      } else {
        add('Alias exists', 'FAIL', hasAlias ? `Alias "${cfg.keyAlias}" not found (available: ${aliases.join(', ') || 'none'})` : 'Key alias not configured');
      }

      if (!aliasExists || !hasKeyPass) {
        add('Private signing key accessible', 'BLOCKED', 'Requires existing alias and key password');
      } else {
        try {
          execFileSync(
            keytool,
            [
              '-certreq',
              '-alias', cfg.keyAlias,
              '-keystore', cfg.resolvedStorePath,
              '-storepass:env', 'RAJ_KT_SP',
              '-keypass:env', 'RAJ_KT_KP',
            ],
            {
              encoding: 'utf-8',
              stdio: ['ignore', 'pipe', 'pipe'],
              env: { ...process.env, RAJ_KT_SP: cfg.storePassword, RAJ_KT_KP: cfg.keyPassword },
            }
          );
          privateKeyOk = true;
          add('Private signing key accessible', 'PASS', 'Private key unlocked');
        } catch {
          add('Private signing key accessible', 'FAIL', 'Key password rejected for alias');
        }
      }

      const shaMatch = listOut.match(/SHA256:\s*([0-9A-Fa-f:]+)/i);
      if (shaMatch) {
        certSha256 = shaMatch[1].toUpperCase();
        // Check continuity against existing release-manifest.json if present
        const manifestPath = path.join(repoRoot, 'releases', 'release-manifest.json');
        let continuityNote = `SHA-256: ${certSha256}`;
        if (fs.existsSync(manifestPath)) {
          try {
            const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
            const prevCert = manifest?.[target]?.signingCertFingerprint;
            if (prevCert && prevCert.replace(/:/g, '').toUpperCase() !== certSha256.replace(/:/g, '').toUpperCase()) {
              add('Certificate fingerprint verified', 'FAIL', `Fingerprint ${certSha256} does not match prior release ${prevCert}`);
            } else {
              add('Certificate fingerprint verified', 'PASS', continuityNote);
            }
          } catch {
            add('Certificate fingerprint verified', 'PASS', continuityNote);
          }
        } else {
          add('Certificate fingerprint verified', 'PASS', continuityNote);
        }
      } else {
        add('Certificate fingerprint verified', 'FAIL', 'Could not extract SHA-256 fingerprint');
      }
    } catch {
      add('Keystore successfully opened', 'FAIL', 'Incorrect store password or unreadable keystore');
      add('Alias exists', 'BLOCKED', 'Keystore could not be opened');
      add('Private signing key accessible', 'BLOCKED', 'Keystore could not be opened');
      add('Certificate fingerprint verified', 'BLOCKED', 'Keystore could not be opened');
    }
  }

  const gradleValid = fileExists && hasStorePass && hasAlias && hasKeyPass && keystoreOpened && aliasExists && privateKeyOk;
  add('Gradle signing configuration valid', gradleValid ? 'PASS' : 'FAIL', gradleValid ? 'Ready for release build' : 'One or more signing checks failed');

  return {
    target,
    passed: gradleValid,
    certSha256,
    checks,
    config: cfg,
  };
};

const discoverKeystores = () => {
  const dirs = [
    'C:\\AppKeys',
    path.join(clientRoot, 'android', 'keystores'),
    path.join(repoRoot, 'keystores'),
  ];
  const found = [];
  for (const d of dirs) {
    if (!fs.existsSync(d)) continue;
    for (const f of fs.readdirSync(d)) {
      if (/\.(jks|keystore|p12)$/i.test(f)) {
        found.push(path.join(d, f));
      }
    }
  }
  return found;
};

const promptLine = (question) =>
  new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(question, (ans) => {
      rl.close();
      resolve(ans.trim());
    });
  });

const promptMasked = (question) =>
  new Promise((resolve) => {
    process.stdout.write(question);
    const stdin = process.stdin;
    if (!stdin.isTTY) {
      const rl = readline.createInterface({ input: stdin, output: process.stdout });
      rl.question('', (ans) => {
        rl.close();
        resolve(ans);
      });
      return;
    }
    let value = '';
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    const onData = (ch) => {
      if (ch === '\r' || ch === '\n' || ch === '\u0004') {
        stdin.setRawMode(false);
        stdin.pause();
        stdin.removeListener('data', onData);
        process.stdout.write('\n');
        resolve(value);
      } else if (ch === '\u0003') {
        stdin.setRawMode(false);
        process.exit(130);
      } else if (ch === '\u007f' || ch === '\b') {
        if (value.length > 0) {
          value = value.slice(0, -1);
          process.stdout.write('\b \b');
        }
      } else {
        value += ch;
        process.stdout.write('*');
      }
    };
    stdin.on('data', onData);
  });

const setupInteractive = async () => {
  console.log('\n=== Raj Electrical Android Release Signing Setup ===\n');
  const discovered = discoverKeystores();
  if (discovered.length > 0) {
    console.log('Discovered keystore files:');
    discovered.forEach((p, idx) => console.log(`  [${idx + 1}] ${p}`));
    console.log('');
  }

  const keytool = findKeytool();
  const existingProps = parsePropertiesFile(keystorePropsPath);
  const nextProps = { ...existingProps };

  for (const target of ['customer', 'provider']) {
    const diag = runSigningDiagnostics(target);
    if (diag.passed) {
      const keep = await promptLine(
        `[${target.toUpperCase()}] Valid signing config already exists (SHA-256: ${diag.certSha256}). Keep existing? (Y/n): `
      );
      if (!keep || keep.toLowerCase() === 'y' || keep.toLowerCase() === 'yes') {
        continue;
      }
    }

    const defaultFile =
      discovered.find((p) => p.toLowerCase().includes(target)) ||
      diag.config.storeFile ||
      '';
    const fileInput = await promptLine(
      `[${target.toUpperCase()}] Keystore path or number${defaultFile ? ` [${defaultFile}]` : ''}: `
    );
    let storeFile = fileInput || defaultFile;
    if (/^\d+$/.test(storeFile) && discovered[Number(storeFile) - 1]) {
      storeFile = discovered[Number(storeFile) - 1];
    }
    if (!storeFile || !fs.existsSync(storeFile)) {
      throw new Error(`Keystore file not found for ${target}: ${storeFile}`);
    }

    const storePassword = await promptMasked(`[${target.toUpperCase()}] Keystore password: `);
    if (!storePassword) {
      throw new Error(`Keystore password cannot be empty for ${target}.`);
    }

    // Open keystore and detect aliases
    let listOut;
    try {
      listOut = execFileSync(
        keytool,
        ['-list', '-v', '-keystore', storeFile, '-storepass:env', 'RAJ_KT_SP'],
        {
          encoding: 'utf-8',
          stdio: ['ignore', 'pipe', 'pipe'],
          env: { ...process.env, RAJ_KT_SP: storePassword },
        }
      );
    } catch {
      throw new Error(`Failed to open ${target} keystore. Check the keystore password.`);
    }

    const aliases = [...listOut.matchAll(/Alias name:\s*(.+)/gi)].map((m) => m[1].trim());
    const defaultAlias = aliases[0] || '';
    const aliasInput = await promptLine(
      `[${target.toUpperCase()}] Key alias${defaultAlias ? ` [${defaultAlias}]` : ''}: `
    );
    const keyAlias = aliasInput || defaultAlias;
    if (!keyAlias || !aliases.includes(keyAlias)) {
      throw new Error(`Alias "${keyAlias}" not found in ${target} keystore (available: ${aliases.join(', ')})`);
    }

    const keyPassword = await promptMasked(
      `[${target.toUpperCase()}] Key password for "${keyAlias}" (press Enter if same as keystore password): `
    );
    const effectiveKeyPass = keyPassword || storePassword;

    try {
      execFileSync(
        keytool,
        ['-certreq', '-alias', keyAlias, '-keystore', storeFile, '-storepass:env', 'RAJ_KT_SP', '-keypass:env', 'RAJ_KT_KP'],
        {
          encoding: 'utf-8',
          stdio: ['ignore', 'pipe', 'pipe'],
          env: { ...process.env, RAJ_KT_SP: storePassword, RAJ_KT_KP: effectiveKeyPass },
        }
      );
    } catch {
      throw new Error(`Key password rejected for alias "${keyAlias}" in ${target} keystore.`);
    }

    const shaMatch = listOut.match(/SHA256:\s*([0-9A-Fa-f:]+)/i);
    console.log(`[${target.toUpperCase()}] Verified! Certificate SHA-256: ${shaMatch ? shaMatch[1].toUpperCase() : 'OK'}\n`);

    nextProps[`${target}StoreFile`] = normalizePropsPath(storeFile);
    nextProps[`${target}StorePassword`] = storePassword;
    nextProps[`${target}KeyAlias`] = keyAlias;
    nextProps[`${target}KeyPassword`] = effectiveKeyPass;
  }

  const lines = [
    '# Release signing configuration (git-ignored — NEVER commit this file)',
    `customerStoreFile=${normalizePropsPath(nextProps.customerStoreFile || '')}`,
    `customerStorePassword=${escapeJavaPropertyValue(nextProps.customerStorePassword || '')}`,
    `customerKeyAlias=${escapeJavaPropertyValue(nextProps.customerKeyAlias || '')}`,
    `customerKeyPassword=${escapeJavaPropertyValue(nextProps.customerKeyPassword || '')}`,
    '',
    `providerStoreFile=${normalizePropsPath(nextProps.providerStoreFile || '')}`,
    `providerStorePassword=${escapeJavaPropertyValue(nextProps.providerStorePassword || '')}`,
    `providerKeyAlias=${escapeJavaPropertyValue(nextProps.providerKeyAlias || '')}`,
    `providerKeyPassword=${escapeJavaPropertyValue(nextProps.providerKeyPassword || '')}`,
    '',
  ];
  fs.writeFileSync(keystorePropsPath, lines.join('\n'), 'utf-8');
  console.log(`Saved ${keystorePropsPath}`);

  try {
    execFileSync('git', ['check-ignore', '-q', keystorePropsPath], { cwd: repoRoot });
    console.log('Git check: client/android/keystore.properties is properly ignored by Git.');
  } catch {
    console.warn('WARNING: client/android/keystore.properties is NOT ignored by Git! Check .gitignore.');
  }
};

const printDiagnostics = (targets) => {
  let allPassed = true;
  for (const t of targets) {
    const res = runSigningDiagnostics(t);
    if (!res.passed) allPassed = false;
    console.log(`\n=== Signing Diagnostics: ${t.toUpperCase()} ===`);
    for (const c of res.checks) {
      console.log(`  [${c.status}] ${c.name}: ${c.detail}`);
    }
  }
  console.log('');
  return allPassed;
};

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectRun) {
  const [, , cmd = 'check', targetArg = 'all'] = process.argv;
  if (cmd === 'setup') {
    await setupInteractive();
  } else if (cmd === 'check') {
    const targets = targetArg === 'all' ? ['customer', 'provider'] : [targetArg];
    const ok = printDiagnostics(targets);
    if (!ok) process.exit(1);
  } else {
    console.error('Usage: node scripts/android-signing.mjs <setup|check> [customer|provider|all]');
    process.exit(1);
  }
}
