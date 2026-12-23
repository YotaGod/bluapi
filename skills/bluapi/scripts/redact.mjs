const SENSITIVE_NAME_RE = /(?:token|secret|password|passwd|api[-_]?key|apikey|authorization|set-cookie|cookie|session|csrf|access[-_]?key|private[-_]?key|^auth$|^auth[-_]|[-_]auth$)/i;
const SENSITIVE_KEY_PART = '(?:[a-z0-9_-]*(?:token|secret|password|passwd|api[-_]?key|apikey|authorization|set-cookie|cookie|session|csrf|access[-_]?key|private[-_]?key)[a-z0-9_-]*|auth|auth[-_][a-z0-9_-]+|[a-z0-9_-]+[-_]auth)';
const HEADER_KEY_PART = '[a-z0-9_-]*(?:authorization|cookie|token|api[-_]?key|apikey|secret|session|csrf)[a-z0-9_-]*';
const QUERY_KEY_PART = `(?:${SENSITIVE_KEY_PART}|key)`;

const RE_PEM_PRIVATE_KEY = /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g;
const RE_JWT = /\beyJ[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}\b/g;
const RE_AWS_KEY = /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g;
const RE_OPENAI_KEY = /\bsk-[A-Za-z0-9_-]{16,}\b/g;
const RE_GITHUB_TOKEN = /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g;
const RE_GOOGLE_API_KEY = /\bAIza[0-9A-Za-z_-]{35}\b/g;
const RE_URL_CREDS = /([a-z][a-z0-9+.-]*:\/\/)([^\s/?#]+)@([a-z0-9.-]+(?::\d+)?(?:[/?#]|$))/gi;
const RE_SCHEME_TOKEN = /\b(Bearer|Basic)\s+[^\s,;)\]}\r\n"']+(?:(?:"|')[^\s,;)\]}\r\n"']+)*/gi;
const RE_RAW_HEADER = new RegExp(`(^|\\r?\\n)([ \\t]*${HEADER_KEY_PART}[ \\t]*:[ \\t]*)[^\\r\\n]+`, 'gi');
const RE_INSPECT_HEADER = new RegExp(`(\\\\n|')([ \\t]*${HEADER_KEY_PART}[ \\t]*:[ \\t]*)(?:\\\\.|(?!\\\\n)[^\\r\\n'])+`, 'gi');
const RE_QUERY_FORM = new RegExp(`([?&]|^|\\s)(${QUERY_KEY_PART}=)[^&\\s\\r\\n"'\\]}]+`, 'gim');

export function isSensitiveKeyName(keyName) {
  if (SENSITIVE_NAME_RE.test(keyName)) return true;
  // Normalize dotted, spaced, or hyphenated nested keys (e.g. auth.token, api key).
  return SENSITIVE_NAME_RE.test(keyName.replace(/[.\s-]+/g, '_'));
}

function scanBalancedJsonValue(str, startIdx) {
  let i = startIdx;
  while (i < str.length && /\s/.test(str[i])) i += 1;
  if (i >= str.length) return -1;

  const ch = str[i];
  if (ch === '"') {
    i += 1;
    while (i < str.length) {
      if (str[i] === '\\') { i += 2; continue; }
      if (str[i] === '"') return i + 1;
      i += 1;
    }
    return -1;
  }

  if (ch === '{' || ch === '[') {
    let depth = 0;
    while (i < str.length) {
      const c = str[i];
      if (c === '"') {
        i += 1;
        while (i < str.length) {
          if (str[i] === '\\') { i += 2; continue; }
          if (str[i] === '"') { i += 1; break; }
          i += 1;
        }
        continue;
      }
      if (c === '{' || c === '[') depth += 1;
      else if (c === '}' || c === ']') {
        depth -= 1;
        if (depth === 0) return i + 1;
      }
      i += 1;
    }
    return -1;
  }

  const scalar = str.slice(i).match(/^(?:null|true|false|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/);
  return scalar ? i + scalar[0].length : -1;
}

function scanBalancedSingleQuotedValue(str, startIdx) {
  let i = startIdx;
  while (i < str.length && /\s/.test(str[i])) i += 1;
  if (i >= str.length) return -1;

  if (str[i] === "'") {
    i += 1;
    while (i < str.length) {
      if (str[i] === '\\') { i += 2; continue; }
      if (str[i] === "'") return i + 1;
      i += 1;
    }
    return -1;
  }

  if (str[i] === '{' || str[i] === '[') {
    let depth = 0;
    while (i < str.length) {
      const c = str[i];
      if (c === "'" || c === '"') {
        const quote = c;
        i += 1;
        while (i < str.length) {
          if (str[i] === '\\') { i += 2; continue; }
          if (str[i] === quote) { i += 1; break; }
          i += 1;
        }
        continue;
      }
      if (c === '{' || c === '[') depth += 1;
      else if (c === '}' || c === ']') {
        depth -= 1;
        if (depth === 0) return i + 1;
      }
      i += 1;
    }
    return -1;
  }

  const scalar = str.slice(i).match(/^(?:null|true|false|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/);
  return scalar ? i + scalar[0].length : -1;
}

function redactSingleQuotedJsonSensitiveValues(text) {
  const keyRe = /'([a-zA-Z0-9_. -]+)'\s*:\s*/g;
  let out = '';
  let cursor = 0;
  let match;

  while ((match = keyRe.exec(text)) !== null) {
    const keyName = match[1];
    if (!isSensitiveKeyName(keyName)) continue;

    const valStart = match.index + match[0].length;
    const valEnd = scanBalancedSingleQuotedValue(text, valStart);
    if (valEnd === -1) continue;

    out += text.slice(cursor, valStart) + "'***REDACTED***'";
    cursor = valEnd;
    keyRe.lastIndex = valEnd;
  }

  return cursor === 0 ? text : out + text.slice(cursor);
}

function redactJsonSensitiveValues(text) {
  const keyRe = /"([a-zA-Z0-9_. -]+)"\s*:\s*/g;
  let out = '';
  let cursor = 0;
  let match;

  while ((match = keyRe.exec(text)) !== null) {
    const keyName = match[1];
    if (!isSensitiveKeyName(keyName)) continue;

    const valStart = match.index + match[0].length;
    const valEnd = scanBalancedJsonValue(text, valStart);
    if (valEnd === -1) continue;

    out += text.slice(cursor, valStart) + '"***REDACTED***"';
    cursor = valEnd;
    keyRe.lastIndex = valEnd;
  }

  return cursor === 0 ? text : out + text.slice(cursor);
}

function backslashRunBefore(str, quoteIdx) {
  let n = 0;
  let i = quoteIdx - 1;
  while (i >= 0 && str[i] === '\\') {
    n += 1;
    i -= 1;
  }
  return n;
}

function scanEscapedString(str, startIdx) {
  let i = startIdx;
  let openRun = 0;
  while (i < str.length && str[i] === '\\') {
    openRun += 1;
    i += 1;
  }
  if (openRun === 0 || str[i] !== '"') return -1;
  i += 1;

  while (i < str.length) {
    if (str[i] === '"') {
      const run = backslashRunBefore(str, i);
      // Closing quotes use the same escaping depth as the opening quote.
      // Deeper runs are escaped quotes belonging to the string content.
      if (run <= openRun) return i + 1;
    }
    i += 1;
  }

  // Prefer over-redaction to leaking the rest of a malformed line.
  const nl = str.indexOf('\n', startIdx);
  return nl === -1 ? str.length : nl;
}

function skipRawJsonString(str, startIdx) {
  let i = startIdx + 1;
  while (i < str.length) {
    if (str[i] === '\\') {
      i += 2;
      continue;
    }
    if (str[i] === '"') return i + 1;
    i += 1;
  }
  return -1;
}

function scanEscapedJsonValue(str, startIdx) {
  let i = startIdx;
  while (i < str.length && /\s/.test(str[i])) i += 1;
  if (i >= str.length) return -1;

  if (str[i] === '\\') {
    let j = i;
    while (j < str.length && str[j] === '\\') j += 1;
    if (str[j] === '"') return scanEscapedString(str, i);
  }
  if (str[i] === '"') return skipRawJsonString(str, i);

  if (str[i] === '{' || str[i] === '[') {
    let depth = 0;
    while (i < str.length) {
      const c = str[i];
      if (c === '\\') {
        let j = i;
        while (j < str.length && str[j] === '\\') j += 1;
        if (str[j] === '"') {
          const end = scanEscapedString(str, i);
          if (end === -1) return -1;
          i = end;
          continue;
        }
        i += 1;
        continue;
      }
      if (c === '"') {
        const end = skipRawJsonString(str, i);
        if (end === -1) return -1;
        i = end;
        continue;
      }
      if (c === '{' || c === '[') depth += 1;
      else if (c === '}' || c === ']') {
        depth -= 1;
        if (depth === 0) return i + 1;
      }
      i += 1;
    }
    return -1;
  }

  const scalar = str.slice(i).match(/^(?:null|true|false|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/);
  return scalar ? i + scalar[0].length : -1;
}

function redactEscapedJsonSensitiveValues(text) {
  const keyRe = /(\\+)"([a-zA-Z0-9_. -]+)\\+"\s*:\s*/g;
  let out = '';
  let cursor = 0;
  let match;

  while ((match = keyRe.exec(text)) !== null) {
    const [full, backslashes, keyName] = match;
    if (!isSensitiveKeyName(keyName)) continue;

    const valStart = match.index + full.length;
    const valEnd = scanEscapedJsonValue(text, valStart);
    if (valEnd === -1) continue;

    out += text.slice(cursor, valStart) + `${backslashes}"***REDACTED***${backslashes}"`;
    cursor = valEnd;
    keyRe.lastIndex = valEnd;
  }

  return cursor === 0 ? text : out + text.slice(cursor);
}

export function redactSecrets(text) {
  let result = String(text)
    .replace(RE_PEM_PRIVATE_KEY, '***REDACTED***')
    .replace(RE_JWT, '***REDACTED***')
    .replace(RE_AWS_KEY, '***REDACTED***')
    .replace(RE_OPENAI_KEY, '***REDACTED***')
    .replace(RE_GITHUB_TOKEN, '***REDACTED***')
    .replace(RE_GOOGLE_API_KEY, '***REDACTED***')
    .replace(RE_URL_CREDS, '$1***REDACTED***@$3')
    .replace(RE_SCHEME_TOKEN, '$1 ***REDACTED***');

  result = redactEscapedJsonSensitiveValues(result);
  result = redactJsonSensitiveValues(result);
  result = redactSingleQuotedJsonSensitiveValues(result);

  return result
    .replace(RE_RAW_HEADER, '$1$2***REDACTED***')
    .replace(RE_INSPECT_HEADER, '$1$2***REDACTED***')
    .replace(RE_QUERY_FORM, '$1$2***REDACTED***');
}
