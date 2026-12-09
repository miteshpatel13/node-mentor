---
name: nestjs-security
description: Implement and review security in NestJS APIs — input validation (ValidationPipe whitelist/transform or Standard Schema), authentication (JWT, sessions, API keys, Passport or @nestjs/authentication), authorization and resource ownership (guards, policies, IDOR/BOLA prevention), rate limiting with @nestjs/throttler, CORS, Helmet, CSRF, password hashing, secrets, safe error responses, file uploads, and WebSocket auth. Use when building or reviewing auth, securing an endpoint, reviewing a NestJS API for security or VAPT findings, or hardening a Nest app for production.
argument-hint: "[endpoint, module, or finding]"
---

# NestJS Security

> **Resource paths:** Node Mentor file paths in this skill (`context/…`, `docs/…`, `scripts/…`) are relative to the Node Mentor plugin root, not the project being worked on. In Claude Code the plugin root is `${CLAUDE_PLUGIN_ROOT}`, so read and run those files from there (for example `node ${CLAUDE_PLUGIN_ROOT}/scripts/nestjs-docs-search.mjs`). If the variable is not set, the plugin root is two directories above this skill's folder.

## Purpose

Make a Nest API secure by default. Every input is validated and stripped, every route is authenticated unless explicitly public, every resource access checks ownership, and failures return safe errors. This skill is the Nest-specific instantiation of Engineering Mentor's security standards. It names the Nest mechanism for each control and the Nest-specific ways those controls get bypassed.

## Scope

**In scope:** `ValidationPipe` and Standard Schema validation; DTO design for untrusted input; authentication strategies and token handling; guards, roles and policies; ownership checks; `@nestjs/throttler`; CORS; Helmet; CSRF; hashing and encryption; secrets and config; exception filters and error shape; file uploads; WebSocket and microservice auth; security-relevant logging.

**Out of scope:** generic threat modeling and severity policy (`engineering-mentor:security-review` when installed); infrastructure and network security; dependency vulnerability upgrades (`upgrade-deps`); payment-provider specifics (`engineering-mentor:payment-integration` when installed).

## When to Use

- Building login, tokens, sessions, API keys, roles or permissions.
- "Review this NestJS API for security", a VAPT or pentest finding on a Nest service.
- Adding an endpoint that takes untrusted input or touches another user's data.
- Enabling CORS, Helmet, CSRF, rate limiting, uploads, or WebSocket auth.

## Official Documentation

Retrieve with `node ${CLAUDE_PLUGIN_ROOT}/scripts/nestjs-docs-search.mjs "<terms>" --project .`. `security/authentication.md` (v12) is ~250 KB, so always use `--outline` then `--section`.

| Topic | v12 | v11 |
|---|---|---|
| Validation | `v12:application/validation.md` | `v11:techniques/validation.md` |
| Pipes (parsing params) | `v12:pipes.md` | `v11:pipes.md` |
| Authentication | `v12:security/authentication.md` | `v11:security/authentication.md` |
| Passport | `v12:recipes/passport.md` | `v11:recipes/passport.md` |
| Authorization | `v12:security/authorization.md` | `v11:security/authorization.md` |
| Guards | `v12:guards.md` | `v11:guards.md` |
| Rate limiting | `v12:security/rate-limiting.md` | `v11:security/rate-limiting.md` |
| CORS, Helmet, CSRF | `v12:security/cors.md`, `v12:security/helmet.md`, `v12:security/csrf.md` | `v11:security/cors.md`, `v11:security/helmet.md`, `v11:security/csrf.md` |
| Hashing and encryption | `v12:security/encryption-hashing.md` | `v11:security/encryption-hashing.md` |
| Exception filters | `v12:exception-filters.md` | `v11:exception-filters.md` |
| Serialization (hiding fields) | `v12:application/serialization.md` | `v11:techniques/serialization.md` |
| File upload | `v12:http/file-upload.md` | `v11:techniques/file-upload.md` |
| Cookies, sessions | `v12:http/cookies.md`, `v12:http/sessions.md` | `v11:techniques/cookies.md`, `v11:techniques/sessions.md` |
| WebSocket guards | `v12:websockets/guards.md` | `v11:websockets/guards.md` |
| Webhooks (signature verification, raw body) | `v12:http/webhooks.md`, `v12:faq/raw-body.md` | `v11:faq/raw-body.md` |

## Implementation Guidelines

1. **Global validation, strict by default.** v11/class-validator: `new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })` registered as `APP_PIPE`. v12 can use the same pipe or `StandardSchemaValidationPipe` (Zod, Valibot, ArkType). Follow the project. Every DTO property gets a validator, including max lengths, array max sizes and nested `@ValidateNested()` + `@Type()`. An unvalidated field is an injection or mass-assignment vector.
2. **Never bind entities as request bodies.** Use input DTOs that omit server-owned fields (`id`, `ownerId`, `role`, `status`, prices, totals). Set those in the service from the authenticated principal or server-side calculation.
3. **Authenticate globally, opt out explicitly.** Register the auth guard as `APP_GUARD`, with a `@Public()` decorator read via `Reflector` for the exceptions. Forgetting `@UseGuards()` should fail closed.
4. **Authorize at two levels.** A guard checks role or permission for the route. The service checks **ownership or tenancy of the specific resource** (`where: { id, ownerId: user.id }` or a policy check), and returns 404 (or 403, per the project's convention) for another principal's resource. Route-level roles alone don't stop IDOR/BOLA.
5. **Tokens:** short-lived access tokens; refresh tokens rotated, stored hashed server-side, and revocable. Verify signature, `exp`, `iss`, `aud`, and pin the algorithm. Secrets come from config, never defaults. Use httpOnly + Secure + SameSite cookies for browser sessions, with CSRF protection when cookies authenticate state-changing requests.
6. **Passwords:** hash with argon2id or bcrypt (cost tuned to ~100 ms on production hardware). Use constant-time comparison. Return the same response and timing for unknown users and wrong passwords. Rate-limit login and reset per account and per IP.
7. **Rate limiting:** `@nestjs/throttler` globally, with tighter limits on auth, OTP, reset and expensive endpoints. Behind a proxy, configure `trust proxy` correctly so the client IP isn't spoofable. With more than one instance, use a shared (Redis) storage, or limits multiply by instance count.
8. **Errors:** a global exception filter maps known exceptions to the project's error shape and maps unknown errors to a generic 500 with a correlation ID. Log full detail server-side. Never return stack traces, SQL, driver messages or validation internals that reveal schema. Use status codes accurately: 400/422 for validation, 401 for unauthenticated, 403 for authenticated but not allowed, 404, 409, 429.
9. **Response shaping:** exclude secrets (password hashes, tokens, internal flags) with explicit response DTOs or serialization groups. `ClassSerializerInterceptor` only strips what you mark.
10. **Headers and browser controls:** Helmet on. CORS with an explicit origin allowlist; never `origin: true` together with `credentials: true`.
11. **Uploads:** limit size and count in the multer options. Validate type by content (magic bytes), not by extension or client MIME. Generate storage keys server-side. Never serve uploads from the app's origin without `Content-Disposition` and the correct type. For S3, see `nestjs-production`.
12. **Webhooks:** verify signatures over the **raw** body (`rawBody: true`), compare in constant time, reject stale timestamps, and process idempotently (see `nestjs-redis-queues`).
13. **WebSockets and microservices:** authenticate at connection or handshake (token in the handshake auth payload, not the query string where it gets logged), re-check authorization per message for resource access, and validate payloads with pipes. Microservice transports are not authenticated by default: put them on a private network and/or use TLS and credentials.

## Production Practices

- Keep secrets in a secret manager (AWS Secrets Manager, SSM) or injected env vars. Validate their presence at startup. Rotate them, and support two active JWT keys (a `kid`) during rotation.
- Log authentication failures, authorization denials and rate-limit hits with principal, IP and route. Never log passwords, tokens, full card or ID numbers, or request bodies of auth endpoints.
- Run `npm audit` in CI (see `quality-gate`) and track advisories for `@nestjs/*`, `passport-*`, `jsonwebtoken` and `multer`.

## Security

This whole skill is the security section. The bypass routes to check in every review: an alternate HTTP method or route without the guard; a GraphQL resolver or WebSocket handler for the same data without the check; a microservice message pattern reachable from outside; `transform: true` with `enableImplicitConversion` turning `"false"` into `true`; nested objects without `@ValidateNested`; query-string arrays (`?id=1&id=2`) defeating a string check; prototype-pollution keys (`__proto__`) in loosely typed bodies.

## Performance

- Password hashing is CPU-bound and runs on the libuv threadpool (argon2 and bcrypt native bindings). Size `UV_THREADPOOL_SIZE` and rate-limit login so a burst can't starve other work.
- Cache JWKS and public keys. Don't fetch them per request.
- Authorization lookups on hot paths: index the ownership columns (`nestjs-data`) and avoid N+1 policy checks on lists. Filter in the query instead.

## Common Mistakes

- `ValidationPipe` registered with `app.useGlobalPipes` in `main.ts` but missing from the e2e test bootstrap, so tests pass while validation is untested.
- `whitelist` without `forbidNonWhitelisted`, so unknown fields are silently dropped and clients never learn they sent `isAdmin`. Decide deliberately.
- Role guard present, ownership check missing.
- `@Roles()` metadata read with `reflector.get` on the handler only, so class-level roles are ignored. Use `getAllAndOverride` (or `getAllAndMerge`).
- Returning `401` for "authenticated but not allowed".
- Exception filter that returns `exception.message` for every error, leaking driver errors.
- Throttler without a shared store behind a load balancer.

## Anti-patterns

- Authorization in the frontend or in interceptors only.
- Rolling your own crypto or JWT parsing.
- Long-lived, non-revocable tokens with permissions baked in.
- Disabling validation "for performance".

## Testing

- An e2e test per protected route: no token returns 401, wrong role returns 403, another user's resource returns 404/403, and valid input returns success. Assert the error body leaks nothing.
- Validation: unknown fields, wrong types, oversize strings and arrays, nested invalid objects, `__proto__` keys.
- Rate limiting: the N+1th request returns 429 with `Retry-After`.
- Token edge cases: expired, wrong signature, wrong `alg`, wrong audience, revoked refresh token reuse.

## Governance

Security sits at the top of the precedence order: no project convention or Node Mentor recommendation can weaken it.

If `engineering-mentor` is installed, run `/engineering-mentor:security-review`, plus `/engineering-mentor:api-review` for contract changes. Its Mandatory rules and severity taxonomy govern the findings. Otherwise apply this skill's Implementation Guidelines and bypass list as the checklist, and classify findings as CRITICAL (exploitable access-control or injection), HIGH, MEDIUM, LOW or INFO.

## Related Skills

- `nestjs-architecture`: where guards, pipes and filters are bound.
- `new-endpoint`: applies this skill to every new route.
- `nestjs-data`: parameterized queries, ownership-scoped queries.
- `nestjs-realtime-microservices`: socket and transport authentication details.
- `nestjs-production`: secrets management, logging and redaction.
