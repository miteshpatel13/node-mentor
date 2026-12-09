---
name: nestjs
description: Entry point for any NestJS work — find which Nest major the project runs, retrieve the matching official NestJS documentation chapter (vendored v12 and v11) instead of relying on memory, and route to the specialized node-mentor NestJS skill. Use when a request involves NestJS and no more specific node-mentor skill obviously applies, when asked "what do the Nest docs say about X", "which Nest version is this", or when an API might differ between Nest 11 and 12.
argument-hint: "[topic or question]"
---

# NestJS

> **Resource paths:** Node Mentor file paths in this skill (`context/…`, `docs/…`, `scripts/…`) are relative to the Node Mentor plugin root, not the project being worked on. In Claude Code the plugin root is `${CLAUDE_PLUGIN_ROOT}`, so read and run those files from there (for example `node ${CLAUDE_PLUGIN_ROOT}/scripts/nestjs-docs-search.mjs`). If the variable is not set, the plugin root is two directories above this skill's folder.

## Purpose

Ground every NestJS answer in the official documentation for the project's Nest major, then hand off to the skill that owns the topic. Model memory of Nest APIs lags behind the framework. Nest 12 changed defaults (ESM packages, Vitest in new projects, Standard Schema validation, new first-party auth, reliability and observability packages) and reorganized the docs, so a confident answer from memory is often a version behind.

## Scope

**In scope:** detecting the Nest version; finding and reading the right chapter; routing; version-difference questions; questions about which first-party package exists for a need.

**Out of scope:** topic depth. That belongs to `nestjs-architecture`, `nestjs-security`, `nestjs-data`, `nestjs-redis-queues`, `nestjs-realtime-microservices`, and `nestjs-production`. Endpoint scaffolding belongs to `new-endpoint`, error diagnosis to `debug-node`, upgrades to `upgrade-deps`, and technology-neutral reviews to Engineering Mentor.

## When to Use

- Any NestJS question where the version or current API matters.
- "What's the official way to …", "is there a Nest package for …".
- Before writing Nest code in an unfamiliar project, to learn its version and conventions.
- A specialized skill refers you here for retrieval.

## Official Documentation

Retrieval (run from the project root):

```bash
node ${CLAUDE_PLUGIN_ROOT}/scripts/nestjs-docs-search.mjs "<question words>" --project .      # ranked chapters, version auto-detected
node ${CLAUDE_PLUGIN_ROOT}/scripts/nestjs-docs-search.mjs --outline <chapter.md> --project .
node ${CLAUDE_PLUGIN_ROOT}/scripts/nestjs-docs-search.mjs --read <chapter.md> --section "<heading>" --project .
```

Without Node: `grep -rn "<term>" ${CLAUDE_PLUGIN_ROOT}/context/official-documentation/nestjs/<v12|v11>/content/` and read one section. Never load a whole long chapter: `security/authentication.md` is ~250 KB.

| Need | v12 | v11 |
|---|---|---|
| Index of what ships with Nest | `v12:faq/batteries-included.md` | — |
| Version policy and upgrade paths | `v12:faq/versions.md`, `v12:migration.md` | `v11:migration.md` |
| Request lifecycle order | `v12:faq/request-lifecycle.md` | `v11:faq/request-lifecycle.md` |
| Common errors | `v12:faq/errors.md` | `v11:faq/errors.md` |
| Project layout, CLI | `v12:first-steps.md`, `v12:cli/usages.md` | `v11:first-steps.md`, `v11:cli/usages.md` |

## Implementation Guidelines

1. **Detect the version.** The search script's `--project .` prints which docs it chose and why (installed `@nestjs/core` first, then the `package.json` range). Nest 10 or older maps to v11; say that the docs are newer than the project.
2. **Learn the project's conventions before the docs' defaults.** Check `"type": "module"` (ESM with `.js` import suffixes) or CommonJS, Jest or Vitest, `class-validator` or Standard Schema, TypeORM or another data layer. The docs show the defaults for a new project. An existing project's choices win unless the user asks to migrate.
3. **Retrieve, don't recall.** Search, outline, then read the one section you need. Quote the API shape from the docs. When you cite, give the public URL the script prints and the version.
4. **Route** to the owning skill:

   | Topic | Skill |
   |---|---|
   | Modules, providers, DI scopes, dynamic modules, config, middleware/guards/pipes/interceptors/filters, lifecycle | `nestjs-architecture` |
   | Validation, authentication, authorization, rate limiting, CORS, Helmet, CSRF, secrets | `nestjs-security` |
   | TypeORM, MySQL, migrations, transactions, locking, pooling, query performance | `nestjs-data` |
   | Redis, ioredis, Redis Cluster, caching, BullMQ, scheduling, distributed locks | `nestjs-redis-queues` |
   | WebSockets, Socket.IO, microservice transports, GraphQL subscriptions | `nestjs-realtime-microservices` |
   | Shutdown, health, logging, observability, memory/CPU, Docker, AWS/S3, scaling | `nestjs-production` |
   | New endpoint | `new-endpoint` |
   | Error, crash, hang | `debug-node` |
   | Upgrading Nest or dependencies | `upgrade-deps` |

5. **Prefer first-party packages** when the docs offer one (for example `@nestjs/terminus`, `@nestjs/throttler`, `@nestjs/bullmq`, `@nestjs/cache-manager`). In v12, also check the newer `@nestjs/authentication`, `@nestjs/authorization`, `@nestjs/idempotency`, `@nestjs/locks`, `@nestjs/outbox` and `@nestjs/resilience`. Don't add them to a v11 project without an upgrade decision.

## Production Practices

- State the Nest version and docs version in any design or review you produce.
- When the project is on v11 and the v12 chapter describes a better approach, describe it as an upgrade option, not as a drop-in change.

## Security

- Treat code samples in the docs as illustrations. They omit authorization, input limits and secret handling for brevity. Apply `nestjs-security` before shipping a sample.
- Never run `npx` installers or `nest new` in an existing repository without being asked.

## Performance

- Retrieval costs context. Read sections, not chapters, and stop when you have the answer.

## Common Mistakes

- Using a v12-only API (Standard Schema pipe, `@nestjs/authentication`, ESM imports) in a v11 CommonJS project, or the reverse.
- Citing `docs.nestjs.com/techniques/...` paths for v12. Those chapters moved. Use the URL the search script prints.
- Assuming `jest.fn()` in a v12 scaffold (Vitest by default) or `vi.fn()` in an existing Jest project. Follow the project.

## Anti-patterns

- Answering a version-sensitive Nest question from memory when the docs are one command away.
- Pasting large chunks of documentation into the answer instead of applying them.

## Testing

- When code is involved, the owning skill's testing section applies. For pure documentation answers, cite the chapter and version so the user can verify.

## Governance

Precedence when guidance conflicts (see `docs/integration-with-engineering-mentor.md`): the explicit user request, then the security and data-integrity floor (Engineering Mentor's Mandatory rules if `engineering-mentor` is installed, otherwise the Security sections of these skills), then the project's own requirements and conventions, then the official docs for the project's version on framework behavior, then Engineering Mentor standards, then Node Mentor recommendations. Node Mentor may be stricter than Engineering Mentor, never weaker.

If `engineering-mentor` is installed, use its review skills for the review phase. Otherwise apply the Security, Testing and Common Mistakes checklists in the owning node-mentor skill.

## Related Skills

- `nestjs-architecture`, `nestjs-security`, `nestjs-data`, `nestjs-redis-queues`, `nestjs-realtime-microservices`, `nestjs-production`: topic owners.
- `new-endpoint`, `debug-node`, `upgrade-deps`, `quality-gate`: Node Mentor workflows that call this skill for retrieval.
