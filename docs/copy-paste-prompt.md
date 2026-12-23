# Copy-Paste Prompt for Web Builders & Non-CLI Tools

Use this when running inside **Lovable, Bolt.new, v0, Replit, ChatGPT, or Claude Web** before exporting to a local IDE.

```markdown
Operating with `bluapi` v3.7.0 (API / HTTP / GraphQL / tRPC / BaaS layer):

1. Select mode: `discovery-only` | `crosscheck-only` | `generate-only` | `full-run` (never start servers/tests outside `full-run`).
2. Verify every backend endpoint, method, auth/ownership rule, validation, and status code with `file:line` citations (never fabricate).
3. Statically scan frontend calls (`fetch`, `axios`, `tRPC`, `supabase`, Server Actions) to detect UI blind spots (`UI-xxx` -> `T-xxx`) without launching a browser.
4. Generate self-contained negative/auth/IDOR tests in `tests/api/` prefixed with `T-xxx`, refuse production targets by default, redact all secrets, and report honestly in `blu-result/bluapi/api-inventory.md` and `blu-result/bluapi/reports/run test (X).md`.
```
