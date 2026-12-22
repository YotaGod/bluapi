# Frontend API Call Cross-Check Guide (Static, No Browser)

Use this guide in **Stage 3 (UI Blind-Spot Cross-Check)** to detect mismatches between frontend API calls and verified backend contracts before running tests.

> **Boundary:** This stage is strictly static code analysis. Do NOT launch a browser, inspect DOM selectors, or capture screenshots (that belongs to `blupaw`).

---

## 1. Where to Scan Frontend API Call Sites

- **Native & HTTP Clients:** `fetch(...)`, `axios.get/post/put/patch/delete(...)`, `axios({...})`, `ky.get/post(...)`
- **Shared API Wrappers:** `src/lib/api.*`, `src/services/**`, `src/api/**`, `utils/fetcher.*`
- **Data-Fetching Hooks:** `useQuery`, `useMutation` (TanStack/React Query), `useSWR`
- **Framework Actions / Loaders:** Next.js Server Actions (`'use server'`), `loader`/`action` in Remix/SvelteKit
- **GraphQL & Generated Clients:** `useQuery(GQL_...)`, `gql\`...\``, OpenAPI/tRPC/GraphQL codegen clients

---

## 2. Normalization Rules

1. **Base URL & Prefix:** Resolve `process.env.NEXT_PUBLIC_API_URL`, `import.meta.env.VITE_API_URL`, or `axios.create({ baseURL: '/api' })` so relative calls like `api.post('/notes', ...)` normalize to `/api/notes`.
2. **Dynamic Path Segments:** Normalize template literals such as `` `/api/notes/${id}` `` or `'/api/notes/' + noteId` to `/api/notes/:id` to match backend route parameters.
3. **HTTP Method:** Default `fetch(url)` without `method` to `GET`; read explicit `method: 'POST'` / `axios.delete(...)`.
4. **Payload & Headers:** Extract JSON body keys (`JSON.stringify({ ... })` or `axios.post(url, { ... })`), query params (`URLSearchParams` / `params: { ... }`), and auth headers (`Authorization`, `x-api-key`, `credentials: 'include'`).

---

## 3. Mismatch Classification

Compare every normalized frontend call against `blu-result/bluapi/api-inventory.md`:

| Mismatch Type | Condition Observed in Code | Likely Runtime Failure |
|---|---|---|
| `MISSING_ENDPOINT` | Frontend calls a path that has no matching backend route | `404 Not Found` |
| `METHOD_MISMATCH` | Path exists, but backend does not register that HTTP method | `405 Method Not Allowed` / `404` |
| `PAYLOAD_MISMATCH` | Frontend omits a backend-required body/query field or sends wrong type | `400 Bad Request` / `422` |
| `AUTH_MISMATCH` | Backend requires `Bearer` / API key / cookie, but frontend omits or uses wrong scheme | `401 Unauthorized` / `403` |
| `ROLE_OWNERSHIP_RISK` | Frontend invokes admin/owner-only route from non-privileged UI context | `403 Forbidden` |
| `RESPONSE_SHAPE_MISMATCH` | Frontend reads `res.data.items` when backend returns `res.items` or different keys | Runtime UI crash / `undefined` |

Record each finding in `blu-result/bluapi/api-inventory.md` with both `frontend file:line` and `backend file:line` (or `"missing in backend"`), and generate a direct API test for every UI call shape.
