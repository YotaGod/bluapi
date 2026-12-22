# API Discovery Rules

Use these rules during **Stage 1 (Discovery)** and **Stage 2 (Contract Verification)** to locate endpoints, contracts, validation rules, and auth/ownership checks from backend source code.

> **Fast Path (`bluarc`):** If `blu-result/bluarc/codebase-map.md` (or legacy `.agents/codebase-map.md`) exists, read it first to jump directly to the listed backend entrypoints, route modules, controllers, and middleware files. Only scan directories manually for areas not covered by the map.

---

## 1. Express.js (and Fastify / Koa / Hono)

### Where to Look
- Entrypoints: `src/index.ts`, `src/app.ts`, `src/server.ts`, `app.js`, `server.js`
- Routes: `src/routes/**`, `routes/**`, `src/modules/**/routes.*`
- Middleware & Validators: `src/middleware/**`, `src/validators/**`, `src/schemas/**`

### What to Trace
1. **Mount Prefixes:** Check `app.use('/api/v1', apiRouter)` and nested `router.use('/users', userRouter)` to reconstruct the full mounted path.
2. **Route Definitions:** `router.get('/...', ...middleware, handler)`, `.post(...)`, `.put(...)`, `.patch(...)`, `.delete(...)`, `router.route('/...').get(...).post(...)`. Record exact `file:line`.
3. **Auth Middleware:** Look for `authenticate`, `requireAuth`, `verifyJwt`, `passport.authenticate`, or `req.headers.authorization` / `req.headers['x-api-key']` checks (both router-level `router.use(auth)` and per-route middleware).
4. **Ownership / Role Checks:** Inspect controllers/services for `req.user.id !== resource.userId` or `requireRole('admin')` returning `403`.
5. **Validation & Status Codes:** Check Zod (`schema.parse` / `safeParse`), Joi (`schema.validate`), `express-validator` (`body()`, `param()`, `query()`), or manual `res.status(400)` / `res.status(201)` / `res.status(404)` calls.

---

## 2. Next.js API Routes

### Where to Look
- **App Router:** `app/api/**/route.{ts,js}` or `src/app/api/**/route.{ts,js}`
- **Pages Router:** `pages/api/**/*.{ts,js}` or `src/pages/api/**/*.{ts,js}`
- **Global Middleware:** `middleware.{ts,js}` or `src/middleware.{ts,js}`

### What to Trace
1. **App Router Path Mapping:** File path `app/api/posts/[id]/route.ts` -> `/api/posts/:id`. Exported functions `GET`, `POST`, `PUT`, `PATCH`, `DELETE` define supported methods.
2. **Pages Router Path Mapping:** File path `pages/api/posts/[id].ts` -> `/api/posts/:id`. Inspect `switch (req.method)` or `if (req.method === 'POST')` inside the default export.
3. **Auth & Session:** Check `getServerSession`, `auth()`, `cookies()`, `headers().get('authorization')`, and `middleware.ts` `matcher` rules.
4. **Payloads & Status Codes:** Inspect `await request.json()`, `searchParams.get(...)`, and `NextResponse.json(..., { status: ... })`.

---

## 3. FastAPI (Python)

### Where to Look
- Entrypoint: `main.py`, `app/main.py`, `src/main.py`
- Routers: `app/routers/**`, `app/api/**`, `app/endpoints/**`
- Schemas & Deps: `app/schemas/**`, `app/models/**`, `app/core/security.py`, `app/dependencies.py`

### What to Trace
1. **Router Prefixes:** Trace `app.include_router(router, prefix="/api/v1")` and `APIRouter(prefix="/items")`.
2. **Decorators:** `@router.get(...)`, `@router.post(..., status_code=201)`, `@router.put(...)`, `@router.patch(...)`, `@router.delete(...)`.
3. **Contracts:** Inspect Pydantic `BaseModel` classes for request bodies, `Query(...)` / `Path(...)` constraints, and `response_model=...`. FastAPI returns `422` by default for Pydantic validation errors.
4. **Auth Dependencies:** Trace `Depends(get_current_user)`, `OAuth2PasswordBearer`, `HTTPBearer`, or `APIKeyHeader` for `401`/`403` behavior.

---

## 4. Laravel (PHP)

### Where to Look
- Route files: `routes/api.php`, `routes/web.php`, `bootstrap/app.php` (Laravel 11+ prefixes/middleware)
- Controllers & Requests: `app/Http/Controllers/**`, `app/Http/Requests/**`
- Auth & Policies: `app/Policies/**`, `app/Http/Middleware/**`

### What to Trace
1. **API Prefix:** `routes/api.php` is typically mounted under `/api` (verify in `bootstrap/app.php` or `RouteServiceProvider.php`).
2. **Route Declarations:** `Route::get/post/put/patch/delete`, `Route::apiResource('posts', PostController::class)` (maps to `index`, `store`, `show`, `update`, `destroy`), `Route::prefix(...)`, `Route::middleware('auth:sanctum')`.
3. **Validation:** Inspect `FormRequest::rules()` or `$request->validate([...])` (Laravel returns `422` for JSON validation failures).
4. **Ownership:** Check `$this->authorize(...)`, `Gate::allows(...)`, or Policy methods returning `false` (`403`).

---

## 5. Go (`net/http`, Gin, Echo, Chi, Fiber)

### Where to Look
- Entrypoints & Routers: `cmd/**/main.go`, `internal/router/**`, `internal/routes/**`, `routes/**`
- Handlers & Middleware: `internal/handlers/**`, `internal/middleware/**`, `internal/dto/**`

### What to Trace
1. **Route Registration:**
   - `net/http`: `mux.HandleFunc("GET /api/items/{id}", ...)` or `http.HandleFunc(...)`
   - `gin`: `r.Group("/api")` + `grp.GET("/items/:id", ...)` + `grp.Use(AuthMiddleware())`
   - `echo`: `e.Group("/api")` + `g.POST("/items", ...)`
   - `chi`: `r.Route("/api", func(r chi.Router) { r.Use(...); r.Get("/items/{id}", ...) })`
   - `fiber`: `app.Group("/api")` + `api.Post("/items", ...)`
2. **Structs & Validation:** Inspect request structs with `json:"field"` and `binding:"required"` (Gin) or `validate:"required"` (`go-playground/validator`).
3. **Status Codes:** Check `c.JSON(http.StatusCreated, ...)` / `w.WriteHeader(http.StatusBadRequest)` and auth middleware `401`/`403` returns.

---

## 6. GraphQL APIs (When Present)

### Where to Look
- Schemas: `**/*.graphql`, `**/*.gql`, `src/schema/**`
- Resolvers: `src/resolvers/**`, `src/graphql/**`

### What to Trace
- Endpoint path (typically `POST /graphql`, verified from server setup).
- `type Query` and `type Mutation` signatures, required arguments (`!`), and input types.
- Context-level auth and ownership checks inside resolvers.
