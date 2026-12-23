# API Discovery Rules

Use these rules during **Stage 1 (Discovery)** and **Stage 2 (Contract Verification)** to locate endpoints, contracts, validation rules, and auth/ownership checks from backend source code.

> **Fast Path (`bluarc`):** If `blu-result/bluarc/codebase-map.md` (or legacy `.agents/codebase-map.md`) exists, read it first to jump directly to backend entrypoints, route modules, controllers, and middleware files.

---

## Global Contract & Normalization Rules

1. **Explicit vs. Implicit Status Codes:**
   - Every explicit status code (`res.status(403)`, `HTTPException(status_code=404)`) MUST cite `file:line`.
   - Framework-implicit statuses (e.g., FastAPI `422` Pydantic error, Express `404` unmatched route, Laravel `422` FormRequest) MUST be labeled `"implicit via <framework>"` and MUST NOT be claimed as runtime-verified until executed.
2. **Payload Derivation:**
   - Derive valid payloads only from validators (Zod/Joi/Pydantic/FormRequest/DTO), TypeScript/Go/Java/C# types, enums, defaults, seed scripts, or OpenAPI/Swagger specs.
   - If a field's valid shape cannot be determined from source, mark it `"unverified"` — never invent sample data.
3. **Cross-Framework Parameter & Path Normalization:**
   - Normalize `:id` (Express/Rails/Gin), `[id]` (Next.js), `{id}` (FastAPI/Laravel/Chi/Spring/ASP.NET), and `<int:id>` (Django) when matching against frontend calls.
   - Note **trailing slash** strictness, **wildcard** routes (`*`, `[...slug]`), **nested routers** (`app.use('/api', v1Router)`), **conditional/feature-flag routes** (`if (env.ENABLE_X)`), **global error handlers** (`app.use((err, req, res, next) => ...)`), and **rate limiters** (`429`).
4. **Supported vs. Out-of-Scope Protocols:**
   - `bluapi` covers **REST (HTTP/JSON/multipart/SSE streaming)**, **GraphQL**, **tRPC** (HTTP `/trpc/*`), **Next.js Server Actions** (`'use server'`), and **BaaS HTTP/RPC/Edge Functions** (Supabase, Firebase Functions, Convex).
   - **gRPC, pure binary WebSockets, and legacy SOAP** remain out of scope; if detected, record them as `"out of scope (<protocol>)"` in the inventory without generating tests.
5. **OpenAPI / Swagger Cross-Verification:**
   - If `openapi.{json,yaml,yml}`, `swagger.{json,yaml,yml}`, or a framework spec route exists, parse it and cross-verify every operation, method, path, auth scheme, request field, and response status/shape against actual source (`file:line`).
   - Record each discrepancy in `## OpenAPI / Swagger Contract Diff` (spec-only, source-only, or mismatched entries) and include the contract diff in the report. Specs are evidence, not proof: source remains authoritative when they disagree, and differences must be reported, never hidden.
6. **GraphQL Inventory Rules:**
   - Inventory each `Query` and `Mutation` operation as its own endpoint (`EP-xxx`) with `POST /graphql` (or the verified route), operation type, arguments/input types, and response selection shape; do not collapse all operations into one endpoint.
   - Verify auth/ownership per field/resolver (including nested field resolvers and object-level ownership checks) with `file:line`; a public query field does not make sibling mutations public.
   - Verify error mapping via `errors[].extensions.code` (e.g. `UNAUTHENTICATED`, `FORBIDDEN`, `BAD_USER_INPUT`, `GRAPHQL_VALIDATION_FAILED`, `NOT_FOUND`, `CONFLICT`, `TOO_MANY_REQUESTS`, `INTERNAL_SERVER_ERROR`) on HTTP `200` when that is the framework behavior.
   - Record introspection/SDL rules: whether introspection is enabled in each environment, whether SDL files (`**/*.graphql`, `**/*.gql`) are the source of truth, and any depth/complexity/rate limits verified in code.
7. **Large Backend Batching (>30 Endpoints):**
   - When the target has >30 endpoints and no explicit prefix scope is requested, partition Stage 1–3 scanning by router/module group, preserve persistent `EP-xxx` IDs across batches, and merge everything into a single unified `blu-result/bluapi/api-inventory.md`.

---

## Supported Stacks

### 1. Express.js / Fastify / Koa / Hono / Bun Elysia
- Entrypoints: `src/index.*`, `src/app.*`, `src/server.*`; Routes: `src/routes/**`, `routes/**`; Middleware/Validators: `src/middleware/**`, `src/validators/**`.
- Trace `app.use('/prefix', router)`, `router.use(auth)`, Zod/Joi/TypeBox/`express-validator`, rate-limit middleware (`429`), SSE streams (`text/event-stream` pre-stream validation & `401`/`429`), and global error middleware (`500`).

### 2. NestJS
- Controllers: `src/**/*.controller.ts` (`@Controller('prefix')`, `@Get()`, `@Post()`, `@Patch()`, `@Delete()`).
- Global prefix/versioning: `app.setGlobalPrefix('api')`, `app.enableVersioning(...)` in `main.ts`.
- Auth & Validation: `@UseGuards(JwtAuthGuard, RolesGuard)`, `@Roles(...)`, `ValidationPipe` + `class-validator` DTOs (`@IsEmail()`, `@MinLength()`).

### 3. Next.js, SvelteKit, Nuxt, Remix, Astro & tRPC
- **Next.js:** App Router `app/api/**/route.{ts,js}`, Pages Router `pages/api/**`, `middleware.{ts,js}` (`matcher`), and Server Actions (`'use server'` functions checking `auth()`/`cookies()` and Zod inputs).
- **SvelteKit / Nuxt / Remix / Astro:** `src/routes/**/+server.{ts,js}`, `server/api/**`, `app/routes/**` (`loader`/`action`), `src/pages/api/**`.
- **tRPC:** Trace `router({ ... })` procedures (`query`/`mutation`), `publicProcedure` vs `protectedProcedure` auth context, `.input(zodSchema)`, and `TRPCError` codes (`UNAUTHORIZED`, `FORBIDDEN`, `BAD_REQUEST`, `NOT_FOUND`, `CONFLICT`).

### 4. Supabase, Firebase & Convex (Vibe-Coder BaaS)
- **Supabase:** Trace `supabase/functions/<name>/index.ts` (`Deno.serve`, Bearer JWT checks, CORS, status codes), `supabase.rpc(...)`, and SQL migrations (`supabase/migrations/*.sql`) for **RLS (`ENABLE ROW LEVEL SECURITY`, `CREATE POLICY`)** ownership rules.
- **Firebase / Convex:** Trace Cloud Functions (`onRequest`/`onCall`) and Convex `query`/`mutation`/`action` (`ctx.auth.getUserIdentity()`, `v.*` argument schemas).

### 5. FastAPI, Flask & Django / DRF (Python)
- **FastAPI:** `main.py`, `app/routers/**`, `app.include_router(..., prefix=...)`, `@router.<method>`, Pydantic `BaseModel` (`422` implicit), `Depends(get_current_user)`.
- **Flask / Litestar:** `@app.route` / `@bp.get/post`, Marshmallow/Pydantic validation, `@login_required` / JWT decorators.
- **Django / DRF:** `urls.py` (`path()`, `re_path()`, `DefaultRouter`), `views.py` / `viewsets.py` (`ModelViewSet`, `APIView`), `serializers.py`, `permission_classes` (`IsAuthenticated`, custom object permissions `has_object_permission`).

### 6. Laravel & Ruby on Rails / Sinatra
- **Laravel:** `routes/api.php`, `bootstrap/app.php`, `Route::apiResource`, `FormRequest::rules()` (`422` implicit), `Policies` (`403`).
- **Rails / Sinatra:** `config/routes.rb` (`resources`, `namespace :api`), `app/controllers/**` (`before_action :authenticate_user!`), strong params (`params.require(...).permit(...)`), Pundit/CanCanCan (`403`).

### 7. Go, Rust, Java/Kotlin, C# / .NET, Dart & Elixir
- **Go (`net/http`, Gin, Echo, Chi, Fiber):** `mux.HandleFunc`, `r.Group`, struct tags (`binding:"required"`, `validate:"required"`).
- **Rust (`Axum`, `Actix-web`, `Rocket`):** `Router::new().route(...)`, `#[get/post("/...")]`, `Json<T>` / `serde::Deserialize` / `validator`, auth extractors, `StatusCode` mappings.
- **Java / Kotlin (`Spring Boot`, `Ktor`):** `@RestController`, `@RequestMapping`, `routing { get/post(...) }`, `@Valid` DTOs, `@PreAuthorize` / Spring Security config.
- **C# / ASP.NET Core:** `[ApiController]`, `[Route("api/[controller]")]`, `[HttpGet]`/`[HttpPost]`, Minimal APIs (`app.MapGet`/`MapPost`/`MapGroup`), `[Authorize(Roles = ...)]` / `.RequireAuthorization()`, DataAnnotations / FluentValidation.
- **Dart (`Dart Frog` / `Shelf`) & Deno (`Fresh` / `Oak` / `Hono`):** `routes/**/*.dart` (`onRequest`), `routes/api/**` (`handler`), `Request.headers['authorization']`, status codes.
- **Elixir (`Phoenix` / `Plug`):** `lib/*_web/router.ex` (`scope "/api"`, `pipe_through`), controllers, `Ecto.Changeset` validations (`422` fallback view), Plug auth modules.

### 8. Serverless & GraphQL
- **Serverless (AWS Lambda / Vercel / Cloudflare Workers):** `serverless.yml` / `template.yaml` HTTP events, `functions/**`, `api/**`.
- **GraphQL:** `**/*.graphql`, `**/*.gql`, `src/resolvers/**`; trace `POST /graphql`, every `Query`/`Mutation` operation as its own `EP-xxx`, input types, per-field auth/ownership, `extensions.code` errors, and introspection/SDL rules.
