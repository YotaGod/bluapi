import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';

const PROD_ENV_KEYS = ['NODE_ENV', 'APP_ENV', 'ENVIRONMENT', 'RAILS_ENV', 'FLASK_ENV', 'ENV'];
const DB_ENV_KEYS = [
  'DATABASE_URL', 'DB_URL', 'MONGO_URL', 'MONGODB_URI', 'REDIS_URL', 'POSTGRES_URL', 'MYSQL_URL',
  'DATABASE_HOST', 'DB_HOST', 'PGHOST', 'MYSQL_HOST', 'MONGO_HOST', 'REDIS_HOST',
];
const PROD_ENV_FILES = ['.env.production', '.env.prod'];
const INSPECTABLE_ENV_FILES = ['.env', '.env.local', '.env.development', '.env.staging', '.env.test'];

function readEnvFileKeyValues(filePath) {
  const parsed = {};
  if (!fs.existsSync(filePath)) return parsed;
  const content = fs.readFileSync(filePath, 'utf-8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const cleaned = line.startsWith('export ') ? line.slice(7).trim() : line;
    const eqIdx = cleaned.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = cleaned.slice(0, eqIdx).trim();
    let val = cleaned.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    } else {
      val = val.replace(/\s+#.*$/, '').trim();
    }
    parsed[key] = val;
  }
  return parsed;
}

function bareHostname(hostname) {
  return String(hostname || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
}

export function isLoopbackOrPrivateHost(hostname) {
  const host = bareHostname(hostname);
  if (!host) return false;
  if (host === 'localhost' || host === '0.0.0.0' || host === '::1') return true;
  if (host.endsWith('.localhost')) return true;
  const ipVersion = net.isIP(host);
  if (ipVersion === 4) {
    const parts = host.split('.').map(Number);
    if (parts[0] === 127) return true;
    if (parts[0] === 10) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    return false;
  }
  if (ipVersion === 6) {
    // fc00::/7 unique local addresses (fd00::/8 and fc00::/8) and IPv4-mapped loopback.
    return /^f[cd][0-9a-f]{2}:/i.test(host) || host === '::1';
  }
  return false;
}

function extractHostFromDbValue(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  if (raw.includes('://')) {
    try {
      return bareHostname(new URL(raw).hostname);
    } catch {
      return '';
    }
  }
  return bareHostname(raw.split('/')[0].split(':')[0]);
}

export function checkTargetSafety({
  baseUrl,
  env = process.env,
  cwd = process.cwd(),
  allowRemote = false,
  allowProduction = false,
} = {}) {
  const reasons = [];
  let parsed;
  try {
    parsed = new URL(baseUrl);
  } catch {
    return {
      allowed: false,
      baseUrl: String(baseUrl || ''),
      host: '',
      isLocalOrPrivate: false,
      reasons: [`invalid base URL: ${String(baseUrl)}`],
      productionIndicators: [],
    };
  }

  const host = bareHostname(parsed.hostname);
  const local = isLoopbackOrPrivateHost(host);

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    reasons.push(`unsupported protocol '${parsed.protocol}' (only http/https allowed)`);
  }
  if (!local && !allowRemote) {
    reasons.push(`public/non-local target '${host}' requires explicit user opt-in (allowRemote)`);
  }

  const collectIndicators = (sourceEnv, sourceLabel = '') => {
    const prefix = sourceLabel ? `${sourceLabel}: ` : '';
    for (const key of PROD_ENV_KEYS) {
      const rawVal = sourceEnv[key];
      const value = String(rawVal ?? '').trim().toLowerCase();
      if (value === 'production' || value === 'prod') {
        productionIndicators.push(`${prefix}${key}=${rawVal}`);
      }
    }
    for (const key of DB_ENV_KEYS) {
      const value = sourceEnv[key];
      if (!value) continue;
      const dbHost = extractHostFromDbValue(value);
      if (dbHost && !isLoopbackOrPrivateHost(dbHost)) {
        productionIndicators.push(`${prefix}${key} points to non-local host '${dbHost}'`);
      }
    }
  };

  const productionIndicators = [];
  collectIndicators(env);

  for (const file of PROD_ENV_FILES) {
    if (fs.existsSync(path.join(cwd, file))) {
      productionIndicators.push(`production env file present: ${file}`);
    }
  }

  for (const file of INSPECTABLE_ENV_FILES) {
    const fullPath = path.join(cwd, file);
    if (fs.existsSync(fullPath)) {
      collectIndicators(readEnvFileKeyValues(fullPath), file);
    }
  }

  if (productionIndicators.length > 0 && !allowProduction) {
    reasons.push(`production indicators detected without explicit user opt-in (allowProduction): ${productionIndicators.join('; ')}`);
  }

  return {
    allowed: reasons.length === 0,
    baseUrl: parsed.toString(),
    host,
    isLocalOrPrivate: local,
    reasons,
    productionIndicators,
  };
}
