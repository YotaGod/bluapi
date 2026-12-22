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
4. **Out-of-Scope Protocols:**
   - `bluapi` covers **REST (HTTP/JSON/multipart)** and **GraphQL**.
   - **gRPC, WebSocket, SOAP, and tRPC** are out of scope; if detected, record them as `"out of scope (<protocol>)"` in the inventory without generating tests.

---

## Supported Stacks

### 1. Express.js / Fastify / Koa / Hono
- Entrypoints: `src/index.*`, `src/app.*`, `src/server.*`; Routes: `src/routes/**`, `routes/**`; Middleware/Validators: `src/middleware/**`, `src/validators/**`.
- Trace `app.use('/prefix', router)`, `router.use(auth)`, Zod/Joi/`express-validator`, rate-limit middleware (`429`), and global error middleware (`500`).

### 2. NestJS
- Controllers: `src/**/*.controller.ts` (`@Controller('prefix')`, `@Get()`, `@Post()`, `@Patch()`, `@Delete()`).
- Global prefix/versioning: `app.setGlobalPrefix('api')`, `app.enableVersioning(...)` in `main.ts`.
- Auth & Validation: `@UseGuards(JwtAuthGuard, RolesGuard)`, `@Roles(...)`, `ValidationPipe` + `class-validator` DTOs (`@IsEmail()`, `@MinLength()`).

### 3. Next.js API Routes
- App Router: `app/api/**/route.{ts,js}` (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`).
- Pages Router: `pages/api/**/*.{ts,js}` (`req.method`).
- Middleware: `middleware.{ts,js}` (`matcher`), `getServerSession` / `auth()` / `cookies()`.

### 4. FastAPI & Django / DRF (Python)
- **FastAPI:** `main.py`, `app/routers/**`, `app.include_router(..., prefix=...)`, `@router.<method>`, Pydantic `BaseModel` (`422` implicit), `Depends(get_current_user)`.
- **Django / DRF:** `urls.py` (`path()`, `re_path()`, `DefaultRouter`), `views.py` / `viewsets.py` (`ModelViewSet`, `APIView`), `serializers.py`, `permission_classes` (`IsAuthenticated`, custom object permissions `has_object_permission`).

### 5. Laravel & Ruby on Rails
- **Laravel:** `routes/api.php`, `bootstrap/app.php`, `Route::apiResource`, `FormRequest::rules()` (`422` implicit), `Policies` (`403`).
- **Rails:** `config/routes.rb` (`resources`, `namespace :api`), `app/controllers/**` (`before_action :authenticate_user!`), strong params (`params.require(...).permit(...)`), Pundit/CanCanCan (`403`).

### 6. Go, Spring Boot & ASP.NET Core
- **Go (`net/http`, Gin, Echo, Chi, Fiber):** `mux.HandleFunc`, `r.Group`, struct tags (`binding:"required"`, `validate:"required"`).
- **Spring Boot:** `@RestController`, `@RequestMapping`, `@GetMapping`/`@PostMapping`, `@Valid` DTOs, `@PreAuthorize` / Spring Security config.
- **ASP.NET Core:** `[ApiController]`, `[Route("api/[controller]")]`, `[HttpGet]`/`[HttpPost]`, `[Authorize(Roles = ...)]`, DataAnnotations / FluentValidation.

### 7. Serverless & GraphQL
- **Serverless (AWS Lambda / Vercel / Cloudflare Workers):** `serverless.yml` / `template.yaml` HTTP events, `functions/**`, `api/**`.
- **GraphQL:** `**/*.graphql`, `**/*.gql`, `src/resolvers/**`; trace `POST /graphql`, `Query`/`Mutation` signatures, input types, and `extensions.code` errors.
