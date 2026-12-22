export function redactSecrets(text) {
  return String(text)
    .replace(/Bearer\s+[^\s"'\r\n]+/gi, 'Bearer ***REDACTED***')
    .replace(/((?:Set-Cookie|Cookie)\s*:\s*)[^\r\n]+/gi, '$1***REDACTED***')
    .replace(/("(?:password|token|access_token|refresh_token)"\s*:\s*)"[^"]*"/gi, '$1"***REDACTED***"')
    .replace(/(x-api-key\s*:\s*)[^\s\r\n]+/gi, '$1***REDACTED***');
}
