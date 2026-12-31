import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { constants, homedir } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const tokenEncryptionKeyGenerationCommand =
  `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"`;
const requiredEnvironmentVariables = [
  'GOOGLE_CLIENT_ID',
  'GOOGLE_CLIENT_SECRET',
  'TOKEN_ENCRYPTION_KEY',
];
const missingRequiredEnvironmentVariables = requiredEnvironmentVariables.filter(
  (name) => !process.env[name]?.trim(),
);
if (missingRequiredEnvironmentVariables.length > 0) {
  const tokenEncryptionKeyHint = missingRequiredEnvironmentVariables.includes(
    'TOKEN_ENCRYPTION_KEY',
  )
    ? ` Generate one with: ${tokenEncryptionKeyGenerationCommand}`
    : '';
  console.error(
    `[mcp-gsc] Missing required environment variables: ${missingRequiredEnvironmentVariables.join(', ')}. See SETUP.md for local launcher configuration.${tokenEncryptionKeyHint}`,
  );
  process.exit(1);
}

const tokenEncryptionKey = process.env.TOKEN_ENCRYPTION_KEY;
const tokenEncryptionKeyPattern =
  /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
if (
  !tokenEncryptionKeyPattern.test(tokenEncryptionKey)
  || Buffer.from(tokenEncryptionKey, 'base64').byteLength !== 32
  // Buffer's decoder ignores unused padding bits; require the canonical text.
  || Buffer.from(tokenEncryptionKey, 'base64').toString('base64') !== tokenEncryptionKey
) {
  console.error(
    `[mcp-gsc] Invalid TOKEN_ENCRYPTION_KEY: expected a valid base64-encoded 32-byte (256-bit) AES key. See SETUP.md for local launcher configuration. Generate one with: ${tokenEncryptionKeyGenerationCommand}`,
  );
  process.exit(1);
}

const bindIp = process.env.MCP_GSC_BIND_IP?.trim() || '127.0.0.1';
if (bindIp !== '127.0.0.1' && bindIp !== '0.0.0.0') {
  console.error(
    '[mcp-gsc] Invalid MCP_GSC_BIND_IP: expected 127.0.0.1 (safe local default) or 0.0.0.0 (explicit container/network binding).',
  );
  process.exit(1);
}
const accessMode = process.env.GSC_ACCESS_MODE;
if (accessMode && accessMode !== 'readonly' && accessMode !== 'readwrite') {
  console.error('[mcp-gsc] Invalid GSC_ACCESS_MODE: expected readonly or readwrite. See SETUP.md.');
  process.exit(1);
}
// Validate before constructing URLs or spawning Wrangler. PORT comes from the
// host environment and must not become a malformed URL or unexpected CLI value.
const port = process.env.PORT?.trim() || '8080';
if (!/^[1-9][0-9]{0,4}$/.test(port) || Number(port) > 65535) {
  console.error('[mcp-gsc] Invalid PORT: expected a decimal TCP port from 1 to 65535.');
  process.exit(1);
}
const localBaseUrl = `http://127.0.0.1:${port}`;
const mcpUrl = `${localBaseUrl}/mcp`;
const googleRedirectUri = `${localBaseUrl}/google/callback`;
const wranglerConfig = fileURLToPath(
  new URL('../wrangler.example.jsonc', import.meta.url),
);
const stateDir = process.env.MCP_GSC_STATE_DIR
  ? resolve(process.env.MCP_GSC_STATE_DIR)
  : resolve(homedir(), '.mcp-gsc', 'state');
const forwardedVariables = [
  'GOOGLE_CLIENT_ID',
  'GSC_ACCESS_MODE',
  'GLAMA_INSPECTION_MODE',
];
const args = [
  'dev',
  '--config',
  wranglerConfig,
  '--persist-to',
  stateDir,
  '--local',
  '--ip',
  bindIp,
  '--port',
  port,
];

for (const name of forwardedVariables) {
  if (process.env[name]) {
    args.push('--var', `${name}:${process.env[name]}`);
  }
}

console.error(`[mcp-gsc] Local MCP endpoint: ${mcpUrl}`);
console.error(`[mcp-gsc] Google OAuth redirect URI: ${googleRedirectUri}`);
console.error(`[mcp-gsc] Local state directory: ${stateDir}`);

// Configuration-only preflight must not resolve or start Wrangler, open a port,
// access stored tokens, or contact Google.
if (process.argv.slice(2).includes('--check-config')) {
  console.error(`[mcp-gsc] Bind address: ${bindIp}`);
  console.error(`[mcp-gsc] GSC_ACCESS_MODE: ${accessMode || 'not explicitly set (choose readonly for reporting)'}`);
  console.error('[mcp-gsc] Configuration syntax passed. No server started. Google OAuth credentials, property access, and port availability are not verified.');
  process.exit(0);
}

const wranglerCli = createRequire(import.meta.url).resolve('wrangler');
const child = spawn(process.execPath, [wranglerCli, ...args], { stdio: 'inherit' });

const forwardSignal = (signal) => child.kill(signal);
process.on('SIGINT', () => forwardSignal('SIGINT'));
process.on('SIGTERM', () => forwardSignal('SIGTERM'));

child.on('exit', (code, signal) => {
  if (signal) {
    const signalNumber = constants.signals[signal];
    process.exit(signalNumber === undefined ? 1 : 128 + signalNumber);
  } else {
    process.exit(code ?? 1);
  }
});
