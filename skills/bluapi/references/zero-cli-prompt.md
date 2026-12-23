# Zero-CLI & Browser Vibe-Coder Prompt Guide

Use this prompt directly inside **Lovable, Bolt.new, v0, Replit Agent, Firebase Studio, ChatGPT, or Claude Web** when you do not have a local shell installer or Node.js/Python helpers available.

---

## Universal Copy-Paste Protocol

Paste into your project's **Custom Instructions / Project Rules / Chat Prompt**:

```markdown
<!-- bluapi:start -->
## Evidence-Based API Discovery, Cross-Check & Testing (bluapi Protocol)
1. **MODE**: Choose `discovery-only` (map backend endpoints), `crosscheck-only` (find UI-to-API blind spots), `generate-only` (write tests in `tests/api/`), or `full-run` (run local/test server + tests + honest report). Never start a server or run tests outside `full-run`.
2. **ZERO FABRICATION**: Never invent endpoints, fields, auth rules, or status codes—cite `file:line` for every claim (mark framework-implicit codes `"implicit via <framework>"` and unknown fields `"unverified"`). Never alter app source code just to pass a failing test.
3. **UI BLIND-SPOT CROSS-CHECK (STATIC)**: Compare frontend calls (`fetch`, `axios`, React Query, `tRPC`, `supabase.from`/`functions.invoke`, Server Actions) against backend routes and flag 404/405/400/401/403/shape mismatches (`UI-xxx`). Remember UI E2E belongs to `blupaw`.
4. **ANTI-PRODUCTION & TESTS**: Reject public/production URLs unless explicitly approved. Write self-contained repeatable tests (`T-xxx` ID prefix) covering 400/422, 401, 403/IDOR, 404, 409, and 429, verify cleanup, redact all secrets (`***REDACTED***`), and save `blu-result/bluapi/api-inventory.md` + `blu-result/bluapi/reports/run test (X).md` honestly (`BLOCKED > FAIL > partial > PASS`).
<!-- bluapi:end -->
```
