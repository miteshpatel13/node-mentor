---
name: nestjs-architecture
description: Design and review NestJS application structure — feature modules and their boundaries, providers and dependency injection (custom providers, injection scopes, circular dependencies, module reference), dynamic and configurable modules, configuration management, lifecycle hooks, and the request pipeline (middleware, guards, interceptors, pipes, exception filters, execution order). Use when creating a new NestJS module or service, designing a scalable Nest architecture, debugging dependency-injection resolution, deciding where code belongs, or building a reusable dynamic module.
argument-hint: "[module, feature, or DI problem]"
---

# NestJS Architecture

> **Resource paths:** Node Mentor file paths in this skill (`context/…`, `docs/…`, `scripts/…`) are relative to the Node Mentor plugin root, not the project being worked on. In Claude Code the plugin root is `${CLAUDE_PLUGIN_ROOT}`, so read and run those files from there (for example `node ${CLAUDE_PLUGIN_ROOT}/scripts/nestjs-docs-search.mjs`). If the variable is not set, the plugin root is two directories above this skill's folder.

## Purpose

Produce Nest module structures where each feature owns its code, dependencies point one way, and the request pipeline does each job exactly once. Most Nest production incidents trace back to architecture decisions made early: request-scoped providers that cascade, circular imports patched with `forwardRef`, global modules hiding coupling, and config read from `process.env` everywhere. This skill owns those decisions. The technology-neutral principles (boundaries, coupling, cohesion) belong to Engineering Mentor's architecture review. This skill applies them to Nest.

## Scope

**In scope:** feature module layout; `imports`/`exports`/`providers`; global modules; custom providers (`useClass`, `useValue`, `useFactory`, `useExisting`), tokens and async providers; injection scopes; circular dependencies; `ModuleRef` and lazy-loaded modules; dynamic modules (`forRoot`, `forRootAsync`, `ConfigurableModuleBuilder`); `@nestjs/config`; lifecycle hooks; middleware, guards, interceptors, pipes, exception filters, and their order; custom decorators; execution context.

**Out of scope:** what validation and auth rules to enforce (`nestjs-security`); data-layer design (`nestjs-data`); shutdown, health and deployment (`nestjs-production`); diagnosing a specific runtime error (`debug-node`, which uses this skill's DI rules); technology-neutral architecture review (`engineering-mentor:architecture-review` when installed).

## When to Use

- Creating a new feature module, or "create a production-ready NestJS module for X".
- "Design a scalable NestJS architecture", splitting a monolith module, or monorepo/library layout.
- `Nest can't resolve dependencies of …`, circular dependency warnings, `undefined` injected values.
- Choosing between middleware, guard, interceptor, pipe or filter for a cross-cutting concern.
- Writing a reusable module with `forRoot`/`forRootAsync`.
- Introducing or restructuring configuration.

## Official Documentation

Retrieve with `node ${CLAUDE_PLUGIN_ROOT}/scripts/nestjs-docs-search.mjs "<terms>" --project .` (see the `nestjs` skill), then read the section you need.

| Topic | v12 | v11 |
|---|---|---|
| Modules, global and dynamic basics | `v12:modules.md` | `v11:modules.md` |
| Providers | `v12:components.md` | `v11:components.md` |
| Custom providers, tokens | `v12:fundamentals/dependency-injection.md` | `v11:fundamentals/dependency-injection.md` |
| Async providers | `v12:fundamentals/async-components.md` | `v11:fundamentals/async-components.md` |
| Injection scopes | `v12:fundamentals/provider-scopes.md` | `v11:fundamentals/provider-scopes.md` |
| Circular dependency | `v12:fundamentals/circular-dependency.md` | `v11:fundamentals/circular-dependency.md` |
| Module reference, lazy loading | `v12:fundamentals/module-reference.md`, `v12:fundamentals/lazy-loading-modules.md` | `v11:fundamentals/module-reference.md` |
| Dynamic modules, `ConfigurableModuleBuilder` | `v12:fundamentals/dynamic-modules.md` | `v11:fundamentals/dynamic-modules.md` |
| Lifecycle hooks | `v12:fundamentals/lifecycle-events.md` | `v11:fundamentals/lifecycle-events.md` |
| Configuration | `v12:application/configuration.md` | `v11:techniques/configuration.md` |
| Middleware | `v12:middlewares.md` | `v11:middlewares.md` |
| Guards, interceptors, pipes, filters | `v12:guards.md`, `v12:interceptors.md`, `v12:pipes.md`, `v12:exception-filters.md` | `v11:guards.md`, `v11:interceptors.md`, `v11:pipes.md`, `v11:exception-filters.md` |
| Request lifecycle order | `v12:faq/request-lifecycle.md` | `v11:faq/request-lifecycle.md` |
| Execution context, custom decorators | `v12:fundamentals/execution-context.md`, `v12:custom-decorators.md` | `v11:fundamentals/execution-context.md`, `v11:custom-decorators.md` |
| Common DI errors | `v12:faq/errors.md` | `v11:faq/errors.md` |
| Async context (request-scoped data without request scope) | `v12:recipes/async-local-storage.md` | `v11:recipes/async-local-storage.md` |
| Workspaces and libraries | `v12:cli/workspaces.md`, `v12:cli/libraries.md` | `v11:cli/workspaces.md` |

## Implementation Guidelines

1. **One module per feature (bounded context), not per layer.** A feature module holds its controller(s), service(s), repository/data access, DTOs and entities. Avoid `ControllersModule`, `ServicesModule`, `EntitiesModule`.
2. **Export the smallest surface.** Export the service other features need, never repositories or internal helpers. Another feature reaching a repository means a missing service method.
3. **Dependencies point one way.** If `Orders` imports `Users` and `Users` imports `Orders`, extract the shared concept into a third module, or invert with an event (`@nestjs/event-emitter`, or a queue for cross-process work). `forwardRef` is a last resort, documented with a reason. Never use it to silence a design cycle.
4. **Default scope is singleton; keep it.** `Scope.REQUEST` propagates up the injection chain. Every consumer becomes request-scoped and is re-created per request. For per-request data (tenant, user, correlation ID), use `AsyncLocalStorage` (the async-local-storage recipe) or pass it explicitly. Use `Scope.TRANSIENT` only for stateful helpers that must not be shared.
5. **Tokens for non-class dependencies.** Use a `Symbol` or exported string constant with `@Inject(TOKEN)` for config objects, clients and interfaces. Never inject by an interface type, which is erased at runtime.
6. **Never `import type` a class you inject**, and run through the Nest CLI or `tsc` (not `tsx`/esbuild without decorator metadata). Type-only imports and metadata-less builds erase the constructor types DI reads, causing `Nest can't resolve dependencies (?)` at startup.
7. **Configuration:** load once through `@nestjs/config` with schema validation at startup, so the app fails fast on a missing or invalid variable. Expose typed, namespaced config (`registerAs` + `ConfigType`) to services instead of `process.env` reads scattered through code. Never ship secrets in defaults.
8. **Reusable modules:** build them with `ConfigurableModuleBuilder` (or `forRoot`/`forRootAsync` by hand), support `useFactory` + `inject` for async options, and make a module `@Global()` only when it is truly infrastructure (config, logger, database connection).
9. **Pick the right pipeline component** (order: middleware → guards → interceptors (before) → pipes → handler → interceptors (after) → exception filters):

   | Concern | Component |
   |---|---|
   | Raw request handling unrelated to routing metadata (body parsing, request ID, Helmet) | Middleware |
   | Allow or deny (authentication, authorization, feature flags) | Guard |
   | Transform or validate input | Pipe |
   | Timing, logging, response mapping, caching, timeouts | Interceptor |
   | Mapping exceptions to responses | Exception filter |

   Bind globally only what applies everywhere. Bind via `APP_GUARD`/`APP_PIPE`/`APP_INTERCEPTOR`/`APP_FILTER` providers (not `app.useGlobal*`) when the component needs injected dependencies or must be active in e2e tests.
10. **Lifecycle:** initialize connections in `onModuleInit`/`onApplicationBootstrap` (async allowed) and release them in `onModuleDestroy`/`beforeApplicationShutdown`. Shutdown hooks run on signals only after `enableShutdownHooks()` (see `nestjs-production`).

## Production Practices

- Keep `AppModule` thin: imports of feature and infrastructure modules, global pipeline providers, nothing else.
- Make the module graph visible. In large apps, check it with Devtools (`v12:devtools/overview.md`) or a dependency-cruiser rule that forbids cross-feature imports of non-exported files.
- Fail at startup, not at the first request: validate config, and await async providers that open connections.
- Shared libraries in a monorepo get their own module and a stable public API (`index.ts`). Never deep-import from another library's internals.

## Security

- Global guards should deny by default. Mark public routes explicitly (a `@Public()` metadata decorator read by the guard), so a forgotten decorator fails closed.
- Exception filters must not leak stack traces, SQL or internal messages to clients. Log server-side with a correlation ID and return a safe body (details in `nestjs-security`).
- Config validation must cover secrets' presence, not their values in logs.

## Performance

- Request-scoped providers add per-request instantiation cost to every dependent. Measure before accepting one on a hot path.
- Interceptors and middleware run on every matching request. Keep them O(1), with no synchronous I/O.
- Lazy-load rarely used, heavy modules (`LazyModuleLoader`) in serverless or CLI contexts to cut cold start.

## Common Mistakes

- A provider used by another module but not in its module's `exports`. Or the consumer doesn't import the module at all and lists the provider in its own `providers` instead, which creates a second instance.
- Registering the same provider in two modules, so state isn't shared (two caches, two clients).
- `@Global()` on feature modules to avoid writing imports, which hides coupling.
- Reading `process.env` at import time, before `ConfigModule` has loaded `.env`.
- `forwardRef` on both sides of a cycle, plus a constructor that uses the injected instance before it exists.
- Putting authorization in an interceptor, which runs after guards and is skipped by some paths. Authorization belongs in guards and service-level ownership checks.

## Anti-patterns

- God `SharedModule` that exports everything.
- Service locator via `ModuleRef.get()` in ordinary code to dodge DI.
- Business logic in controllers, guards or interceptors.
- Request-scoped database connections or repositories.

## Testing

- Unit-test services with `Test.createTestingModule` and `useValue` mocks at I/O boundaries only.
- Add one e2e test that boots the real `AppModule` (with test config). It catches DI wiring, missing exports and global pipeline registration that unit tests can't.
- For dynamic modules, test `forRoot` and `forRootAsync` option paths, including invalid options failing at startup.
- For guards, filters and interceptors, test them in isolation (a mocked `ExecutionContext`) and through one e2e route.

## Governance

Precedence: user request → security/data-integrity floor (Engineering Mentor Mandatory rules when installed, otherwise this plugin's Security sections) → the project's own conventions → official Nest docs for the project's version → Engineering Mentor standards → this skill.

If `engineering-mentor` is installed, run `/engineering-mentor:architecture-review` for structural decisions and `/engineering-mentor:code-review` on the change. Otherwise check the change against this skill's Implementation Guidelines, Common Mistakes and Anti-patterns, and report findings as CRITICAL, HIGH, MEDIUM, LOW or INFO.

## Related Skills

- `nestjs`: version detection and doc retrieval.
- `nestjs-security`: what the guards, pipes and filters must enforce.
- `nestjs-data`, `nestjs-redis-queues`: infrastructure modules this skill structures.
- `nestjs-production`: lifecycle at shutdown, health and scaling.
- `debug-node`: runtime DI errors. `new-endpoint`: adds endpoints inside this structure.
