# Frontend API Call Cross-Check Guide (Static, No Browser)

Use this guide in **Stage 3 (UI Blind-Spot Cross-Check)** to compare frontend API calls against the verified backend inventory in `blu-result/bluapi/api-inventory.md`.

> **Boundary:** Strictly static code analysis. Do NOT launch a browser, inspect DOM selectors, or capture screenshots. Static cross-checking surfaces contract blind spots early, but does **not** replace `blupaw` UI E2E verification.

---

## 1. Exclusions & Scan Targets

- **Exclude:** `node_modules/`, `dist/`, `build/`, `.next/`, `vendor/`, and minified/generated bundles (`*.min.js`, `*.bundle.js`, `**/generated/**` unless inspecting typed OpenAPI client signatures).
- **Scan:** `fetch(...)`, `axios.get/post/put/patch/delete(...)`, `axios({ method, url, data, params, headers })`, `ky.<method>(...)`, shared wrappers (`src/lib/api.*`, `src/services/**`), React Query (`useQuery`/`useMutation`), `useSWR`, Next.js Server Actions (`'use server'`), **tRPC clients** (`trpc.<router>.<proc>.useQuery/useMutation`, `createTRPCClient`), **Supabase clients** (`supabase.functions.invoke(...)`, `supabase.rpc(...)`, `supabase.from(...).select/insert/update/delete`), **Firebase** (`httpsCallable(...)`), **Vercel AI SDK** (`useChat({ api })`, `useCompletion`), and GraphQL clients (`gql\`...\``).

---

## 2. Normalization & Extraction

1. **Method:** Normalize lowercase/uppercase (`axios.post`, `method: 'post'`, `axios({ method: 'DELETE', url })`); default `fetch(url)` without `method` to `GET`.
2. **Base URL & Path:** Resolve `baseURL` (`axios.create({ baseURL })`, `NEXT_PUBLIC_API_URL`, `VITE_API_URL`) and normalize template literals/concatenations (`` `/api/notes/${id}` `` -> `/api/notes/:id`).
3. **Query, Body, Headers & Credentials:** Extract `params` / `URLSearchParams`, JSON/FormData body keys, `Content-Type` / `Authorization` / `x-api-key` headers, and `credentials: 'include'` / `withCredentials: true` (cookies).
4. **Deduplication:** Deduplicate identical `(normalized_method, normalized_path, call_shape)` call sites so each unique shape gets one `UI-xxx` ID with all `file:line` occurrences listed.

---

## 3. Classification, Severity & Confidence

| Type | Verification Procedure | Default Severity |
|---|---|---|
| `MISSING_ENDPOINT` | Normalized path has no match in backend inventory | `High` |
| `METHOD_MISMATCH` | Path matches backend, but HTTP method is not registered | `High` |
| `PAYLOAD_MISMATCH` | Frontend omits backend-required body/query field or sends incompatible type/Content-Type | `High` |
| `AUTH_MISMATCH` | Backend/Edge Function/tRPC `protectedProcedure` requires Bearer/API key/cookie+CSRF, but frontend omits or uses wrong scheme | `High` |
| `ROLE_OWNERSHIP_RISK` | Trace caller component/page/hook context: flag if non-admin/non-owner UI calls role-restricted route, or direct `supabase.from(...)` table lacks verified Postgres RLS policy | `Medium` |
| `RESPONSE_SHAPE_MISMATCH` | Compare destructured/accessed properties in frontend (`res.data.items`) against backend response shape (`{ notes }`) | `Medium` |
| `UNVERIFIED_CALL` | URL/method/payload is dynamically computed, behind proxy rewrite/gateway/BFF, or in minified/generated code | `Info` |

- Record **Confidence** (`High` / `Medium` / `Low`) and reason for any `UNVERIFIED_CALL`.
- Map every actionable mismatch to a Test ID (`UI-xxx -> T-xxx`) so Stage 4 generates a direct API test for that UI call shape.
