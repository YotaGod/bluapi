export function redactSecrets(text) {
  return String(text)
    .replace(/([a-z]+:\/\/)([^:\s/@]+:[^@\s/]+)@/gi, '$1***REDACTED***@')
    .replace(/(Bearer|Basic)\s+[^\s"',;\r\n]+/gi, '$1 ***REDACTED***')
    .replace(/((?:Authorization|Set-Cookie|Cookie|x-api-key)\s*:\s*)[^\r\n]+/gi, '$1***REDACTED***')
    .replace(/("(?:password|token|access_token|refresh_token|apiKey|api_key|secret|authorization|cookie|set-cookie|x-api-key)"\s*:\s*)"[^"]*"/gi, '$1"***REDACTED***"')
    .replace(/([?&](?:token|access_token|api_key|password)=)[^&\s\r\n]+/gi, '$1***REDACTED***')
    .replace(/(^|[&\s])((?:token|access_token|api_key|password)=)[^&\s\r\n]+/gim, '$1$2***REDACTED***');
}
