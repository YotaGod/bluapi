const SENSITIVE_KEY_PART = '[a-z0-9_-]*(?:token|secret|password|passwd|api[-_]?key|authorization|set-cookie|cookie|session|csrf)[a-z0-9_-]*';
const HEADER_KEY_PART = '[a-z0-9_-]*(?:authorization|cookie|token|api[-_]?key|apikey|secret)[a-z0-9_-]*';
const QUERY_KEY_PART = '(?:[a-z0-9_-]*(?:token|secret|password|passwd|api[-_]?key|apikey|authorization|cookie|session|csrf)[a-z0-9_-]*|key)';

const RE_URL_CREDS = /([a-z][a-z0-9+.-]*:\/\/)([^\s/?#]+)@([a-z0-9.-]+(?::\d+)?(?:[/?#]|$))/gi;
const RE_SCHEME_TOKEN = /\b(Bearer|Basic)\s+[^\s"',;\r\n\\]+/gi;
const RE_HEADER = new RegExp(`(^|\\r?\\n|\\\\n|['"])([ \\t]*${HEADER_KEY_PART}[ \\t]*:[ \\t]*)(?:(?!\\\\n)[^\\r\\n'"])+`, 'gi');
const RE_JSON_STR = new RegExp(`("${SENSITIVE_KEY_PART}"\\s*:\\s*)"(?:\\\\.|[^"\\\\])*"`, 'gi');
const RE_ESCAPED_JSON_STR = new RegExp(`(\\\\"${SENSITIVE_KEY_PART}\\\\"\\s*:\\s*\\\\")(.*?)(\\\\")`, 'gi');
const RE_JSON_NON_STR = new RegExp(`("${SENSITIVE_KEY_PART}"\\s*:\\s*)(?!["']\\*\\*\\*REDACTED\\*\\*\\*)(-?\\d+(?:\\.\\d+)?|true|false)`, 'gi');
const RE_QUERY_FORM = new RegExp(`([?&]|^|\\s)(${QUERY_KEY_PART}=)[^&\\s\\r\\n"'\\]}]+`, 'gim');

export function redactSecrets(text) {
  return String(text)
    .replace(RE_URL_CREDS, '$1***REDACTED***@$3')
    .replace(RE_SCHEME_TOKEN, '$1 ***REDACTED***')
    .replace(RE_ESCAPED_JSON_STR, '$1***REDACTED***$3')
    .replace(RE_JSON_STR, '$1"***REDACTED***"')
    .replace(RE_JSON_NON_STR, '$1"***REDACTED***"')
    .replace(RE_HEADER, '$1$2***REDACTED***')
    .replace(RE_QUERY_FORM, '$1$2***REDACTED***');
}
