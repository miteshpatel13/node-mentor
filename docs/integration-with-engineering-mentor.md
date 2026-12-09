# Integration with Engineering Mentor

Node Mentor and [Engineering Mentor](https://github.com/miteshpatel13/engineering-mentor) are independent plugins. Each installs and works alone. When both are installed, they complement each other. Engineering Mentor documents its side in `docs/integrations/stack-specialists.md`.

## Responsibilities

- **Engineering Mentor: how software should be engineered.** Principles, architecture and code review method, security governance and Mandatory rules, testing strategy, database governance, documentation standards, and the severity taxonomy. It is technology-independent and contains no framework documentation.
- **Node Mentor: how Node.js backend systems should be implemented.** Node.js, TypeScript, NestJS, Express, TypeORM/MySQL, Redis/ioredis, BullMQ, Socket.IO, microservices, GraphQL, AWS/S3 and Docker. It is the authoritative source for Node ecosystem implementation guidance, and it holds the official NestJS documentation (v12, v11).

| Area | Engineering Mentor | Node Mentor |
|---|---|---|
| Principles, SOLID, clean architecture, design patterns | Owns | Applies to Nest (`nestjs-architecture`) |
| System design, architecture review | Review method | Nest structure, DI, scaling topology (`nestjs-architecture`, `nestjs-production`) |
| Code review standard, severities | Owns | Uses as-is (`pr-gate` keeps severities) |
| Security governance | Mandatory rules, review method | Nest mechanisms and bypasses (`nestjs-security`) |
| Testing strategy | Owns | Jest/Vitest, `@nestjs/testing`, test writing (`test-writer`, skill Testing sections) |
| Database governance | Owns | TypeORM + MySQL 8 specifics (`nestjs-data`) |
| Performance method | Owns | Event loop, heap, pools, Fastify (`nestjs-production`, `algorithm-complexity`) |
| Idempotency, file storage, third-party patterns | Owns (generic patterns) | BullMQ and Redis implementation, S3 (`nestjs-redis-queues`, `nestjs-production`) |
| Official NestJS docs | Never | Owns: vendored, pinned, searchable |
| Lint/typecheck/test hooks, quality gate | — | Owns |

## Precedence

When recommendations conflict, apply them in this order:

1. The user's explicit request.
2. Security, safety and data integrity: Engineering Mentor's Mandatory rules when installed, otherwise the Security sections of Node Mentor's skills. Nothing below can weaken this tier.
3. The project's own requirements and conventions (`.mentor/` child rules, existing patterns).
4. The official NestJS documentation for the project's Nest major, as the source of facts about framework behavior.
5. Engineering Mentor standards.
6. Node Mentor recommendations.
7. General best practice.

Node Mentor may be stricter than Engineering Mentor for its stack, never weaker. If a Node Mentor skill disagrees with the official docs about framework behavior, the docs win and the skill gets fixed.

## Behavior by installation

| Installed | What happens |
|---|---|
| Node Mentor only | Node Mentor skills and agents run their own review checklists (each skill's Security, Common Mistakes, Anti-patterns and Testing sections) and label findings CRITICAL, HIGH, MEDIUM, LOW or INFO. `pr-gate` says that Engineering Mentor wasn't available and which checklists it used. |
| Engineering Mentor only | Engineering Mentor reviews apply directly to the repository's Node code, as they always have. No NestJS docs or Nest-specific skills are available. |
| Both | Workflows run Engineering Mentor's review skills (`api-review`, `security-review`, `database-review`, `testing-review`, `code-review`, `performance-review`, `architecture-review`). Node Mentor supplies stack-specific checks and framework facts. Engineering Mentor's reviews consult Node Mentor's skills for Node work. |

## How references are written

- Node Mentor → Engineering Mentor: always conditional, with a fallback ("If `engineering-mentor` is installed, run `/engineering-mentor:security-review`; otherwise …"). `tests/plugin.test.mjs` fails on a reference without one.
- Engineering Mentor → Node Mentor: always conditional ("when a stack specialist is installed"). Its `scripts/validate_stack_independence.py` enforces this.
- Neither manifest declares the other as a dependency, so there is no install-time cycle.

## Fallback map

| Engineering Mentor skill | Node Mentor fallback when it is not installed |
|---|---|
| `code-review`, `architecture-review` | `nestjs-architecture` (Common Mistakes, Anti-patterns) |
| `security-review`, `api-review` | `nestjs-security` |
| `database-review`, `database-indexing` | `nestjs-data` |
| `idempotency` | `nestjs-redis-queues` (processors, idempotency keys) and `nestjs-data` (conditional updates) |
| `performance-review` | `nestjs-production` (Performance) and `algorithm-complexity` |
| `testing-review` | The Testing section of the matching skill, and `test-writer` |
| `swagger-openapi` | Official `openapi/` chapters via `nestjs` |
