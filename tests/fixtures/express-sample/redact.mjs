const SENSITIVE_NAME_RE = /(?:token|secret|password|passwd|api[-_]?key|apikey|authorization|set-cookie|cookie|session|csrf|access[-_]?key|private[-_]?key|^auth$|^auth[-_]|[-_]auth$)/i;
const SENSITIVE_KEY_PART = '(?:[a-z0-9_-]*(?:token|secret|password|passwd|api[-_]?key|apikey|authorization|set-cookie|cookie|session|csrf|access[-_]?key|private[-_]?key)[a-z0-9_-]*|auth|auth[-_][a-z0-9_-]+|[a-z0-9_-]+[-_]auth)';
const HEADER_KEY_PART = '[a-z0-9_-]*(?:authorization|cookie|token|api[-_]?key|apikey|secret|session|csrf)[a-z0-9_-]*';
const QUERY_KEY_PART = `(?:${SENSITIVE_KEY_PART}|key)`;

const RE_URL_CREDS = /([a-z][a-z0-9+.-]*:\/\/)([^\s/?#]+)@([a-z0-9.-]+(?::\d+)?(?:[/?#]|$))/gi;
const RE_SCHEME_TOKEN = /\b(Bearer|Basic)\s+[^\s"',;\r\n\\]+/gi;
const RE_ESCAPED_JSON_STR = new RegExp(`(\\\\+"${SENSITIVE_KEY_PART}\\\\+"\\s*:\\s*\\\\+")(.*?)(\\\\+")`, 'gi');
const RE_RAW_HEADER = new RegExp(`(^|\\r?\\n)([ \\t]*${HEADER_KEY_PART}[ \\t]*:[ \\t]*)[^\\r\\n]+`, 'gi');
const RE_INSPECT_HEADER = new RegExp(`(\\\\n|')([ \\t]*${HEADER_KEY_PART}[ \\t]*:[ \\t]*)(?:\\\\.|(?!\\\\n)[^\\r\\n'])+`, 'gi');
const RE_QUERY_FORM = new RegExp(`([?&]|^|\\s)(${QUERY_KEY_PART}=)[^&\\s\\r\\n"'\\]}]+`, 'gim');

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

function redactJsonSensitiveValues(text) {
  const keyRe = /"([a-zA-Z0-9_-]+)"\s*:\s*/g;
  let out = '';
  let cursor = 0;
  let match;

  while ((match = keyRe.exec(text)) !== null) {
    const keyName = match[1];
    if (!SENSITIVE_NAME_RE.test(keyName)) continue;

    const valStart = match.index + match[0].length;
    const valEnd = scanBalancedJsonValue(text, valStart);
    if (valEnd === -1) continue;

    out += text.slice(cursor, valStart) + '"***REDACTED***"';
    cursor = valEnd;
    keyRe.lastIndex = valEnd;
  }

  return cursor === 0 ? text : out + text.slice(cursor);
}

export function redactSecrets(text) {
  let result = String(text)
    .replace(RE_URL_CREDS, '$1***REDACTED***@$3')
    .replace(RE_SCHEME_TOKEN, '$1 ***REDACTED***')
    .replace(RE_ESCAPED_JSON_STR, '$1***REDACTED***$3');

  result = redactJsonSensitiveValues(result);

  return result
    .replace(RE_RAW_HEADER, '$1$2***REDACTED***')
    .replace(RE_INSPECT_HEADER, '$1$2***REDACTED***')
    .replace(RE_QUERY_FORM, '$1$2***REDACTED***');
}
