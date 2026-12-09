# node-mentor

Claude Code plugin for Node.js + TypeScript services built with **NestJS** or **Express**, tested with **Jest** (or Vitest), and managed with **npm**. It holds the **complete official NestJS documentation** (v12 and v11, pinned and searchable), NestJS skills for production backend work, and hooks that shorten the edit → check → fix loop.

Node Mentor works on its own. When [`engineering-mentor`](https://github.com/miteshpatel13/engineering-mentor) is also installed, its engineering governance and review skills combine with Node Mentor's stack expertise. Engineering Mentor covers *how software should be engineered*; Node Mentor covers *how Node.js backends should be implemented*. See [docs/integration-with-engineering-mentor.md](docs/integration-with-engineering-mentor.md).

## What you get

### Hooks (automatic)

| When | What happens | Blocks? |
|---|---|---|
| After Claude edits a `.ts`/`.js` file | Runs the project's Prettier (if configured) and `eslint --fix` on that file only. ESLint 8 (`.eslintrc*`) and 9 (`eslint.config.*`) both work. Errors ESLint can't fix go back to Claude immediately. | Hands errors back to Claude |
| Before Claude finishes | Runs `tsc --noEmit` (incremental) and `jest --findRelatedTests` for the files Claude edited this session. Only type errors **in those files** and failing related tests block; pre-existing errors elsewhere are reported, not blocking. Blocks at most twice in a row, then lets Claude stop and shows you what is still failing. | Yes, up to 2 times |
| Before a shell command | Asks you to confirm force-push, `reset --hard`/`clean -fd`/`checkout -- .`, `npm publish`, `*:prod` migration/seed/deploy scripts, migration revert/reset, `schema:drop`/`schema:sync`, and destructive SQL through a database client. | Asks; you decide |
| Before writing a file | Asks before writing `.env` / `.env.*` (templates such as `.env.example` are allowed). | Asks; you decide |

The hooks use only tools already installed in your project's `node_modules/.bin`. They never run `npx` or download anything. If a tool or config is missing, that check is skipped.

### Official NestJS documentation

`context/official-documentation/nestjs/` holds every Markdown chapter of [nestjs/docs.nestjs.com](https://github.com/nestjs/docs.nestjs.com), unmodified and MIT-licensed with attribution, at pinned commits: **v12** (193 chapters, default) and **v11** (136 chapters). Each version has a SHA-256 manifest and a search index. Skills retrieve only the section they need:

```bash
node scripts/nestjs-docs-search.mjs "typeorm transaction" --project .     # version picked from @nestjs/core
node scripts/nestjs-docs-search.mjs --read data/typeorm.md --section "TypeORM Transactions" --project .
```

Update with `node scripts/nestjs-docs-sync.mjs` (`--dry-run`, `--version v12 --ref master`, `--check`). See the [docs README](context/official-documentation/nestjs/README.md).

### NestJS skills

| Skill | Use it for |
|---|---|
| `/node-mentor:nestjs` | Entry point: detect the Nest major, retrieve the matching official chapter, route to the right skill |
| `/node-mentor:nestjs-architecture` | Modules and boundaries, DI and scopes, dynamic modules, config, lifecycle, middleware/guards/pipes/interceptors/filters |
| `/node-mentor:nestjs-security` | Validation, authentication, authorization and ownership (IDOR), throttling, CORS/Helmet/CSRF, uploads, webhooks, safe errors |
| `/node-mentor:nestjs-data` | TypeORM + MySQL 8: entities, migrations, query optimization, indexes, transactions, locking, deadlocks, pooling |
| `/node-mentor:nestjs-redis-queues` | ioredis and Redis Cluster, caching, BullMQ processors (idempotency, retries, DLQ), scheduling, locks, Redis memory |
| `/node-mentor:nestjs-realtime-microservices` | Socket.IO gateways and scaling, microservice transports, message reliability |
| `/node-mentor:nestjs-production` | Shutdown, health, logging, observability, memory/CPU, scaling, resilience, Docker, AWS/S3 |

### Workflow skills

| Skill | Use it for |
|---|---|
| `/node-mentor:quality-gate` | "Is it done?" — typecheck, lint (without `--fix`), Jest, optional e2e, `npm audit`, one PASS/FAIL summary |
| `/node-mentor:new-endpoint` | Add an endpoint the way your codebase already does it: DTO validation, per-resource authorization, service, errors, OpenAPI, unit and e2e tests, then Mentor API/security review |
| `/node-mentor:debug-node` | Crashes, unhandled rejections, Nest DI errors, ESM/CJS errors, event-loop blocking, memory leaks, TypeORM pool issues, hanging Jest |
| `/node-mentor:upgrade-deps` | Planned, grouped, one-step-at-a-time upgrades (`@nestjs/*`, TypeORM, Jest/ts-jest, ESLint/typescript-eslint, TypeScript) — user-triggered only |
| `/node-mentor:algorithm-complexity` | Understand, analyze, review, and optimize time and space complexity, loops, recursion, and Big-O trade-offs in Node.js/TypeScript code |
| `/node-mentor:complex-thinking-capacity` | Assess how an engineer, QA, on-call or tech lead reasons under realistic Node backend scenarios (blocked event loop, unhandled rejection, risky upgrade, flaky Jest suite): trap, curveball and pressure rounds scored on six dimensions, for hiring, readiness, development, or stress-testing a plan |

### Agents

| Agent | Use it for |
|---|---|
| `node-mentor:test-writer` | Writes Jest tests following your conventions, covering failure and authorization paths; never edits production code |
| `node-mentor:pr-gate` | Read-only pre-PR verdict: quality gate plus the relevant reviews (Engineering Mentor's when installed, Node Mentor's checklists otherwise), combined into Ready / Ready with notes / Blocked |

## Install

```text
/plugin marketplace add miteshpatel13/mentors-marketplace
/plugin install node-mentor@mentors-marketplace
```

Node Mentor no longer installs `engineering-mentor` automatically (since 0.4.0). For engineering governance and reviews alongside the Node expertise, install it too:

```text
/plugin install engineering-mentor@mentors-marketplace
```

Either plugin works without the other.

Machines whose GitHub SSH key isn't set up for `git@github.com` should set `CLAUDE_CODE_PLUGIN_PREFER_HTTPS=1` so installs and updates clone over HTTPS. Develop locally with both plugins:

```bash
claude --plugin-dir /path/to/engineering-mentor --plugin-dir /path/to/node-mentor
```

## Configuration

Set these in your shell or in the project's `.claude/settings.json` `env` block:

| Variable | Effect |
|---|---|
| `NODE_MENTOR_HOOKS=off` | Disable all node-mentor hooks |
| `NODE_MENTOR_LINT=off` | Disable lint/format on edit |
| `NODE_MENTOR_STOP_CHECKS=off` | Disable the typecheck/test check before Claude finishes |
| `NODE_MENTOR_GUARD=off` | Disable the command and `.env` guards |

Per-session state (edited files, block count) and the TypeScript incremental cache live in the plugin's data directory (`${CLAUDE_PLUGIN_DATA}`), never in your repository.

## Performance notes

- Lint on edit runs ESLint on a single file. Typed lint rules (`parserOptions.project`) make that take a few seconds.
- The stop check measured about 4–5 seconds on a small NestJS project with ts-jest. Large projects take longer on the first run; later runs reuse the incremental TypeScript cache.
- If a check times out it's reported, not blocking.

## Releases

Claude Code users receive a new release only when `version` in `.claude-plugin/plugin.json` changes, so bump it on every release (semantic versioning). Optionally tag releases with `claude plugin tag --push` (creates `node-mentor--v<version>`), which lets other plugins depend on a version range.

## Development

```bash
node --test tests/*.test.mjs         # hooks, docs integrity, sync, search, skills, plugin and standalone/combined checks
NESTJS_DOCS_ONLINE=1 node --test tests/docs.test.mjs   # also compare snapshots with upstream at the pinned commits
node scripts/nestjs-docs-sync.mjs --check               # offline integrity check of the vendored docs
claude plugin validate . --strict
```

The combined-operation tests run when `../engineering-mentor` (or `ENGINEERING_MENTOR_DIR`) exists, and are skipped otherwise. New skills follow [docs/skill-standard.md](docs/skill-standard.md). Architecture decisions are recorded in [docs/decisions/](docs/decisions/).

Behavioral evals (`evals/`) cover the representative tasks: production-ready module, DI debugging, TypeORM query optimization, Redis caching, BullMQ processor, API security review, memory leak, scalable architecture, and version-aware docs lookup. Cases whose `plugins:` lists only `../..` prove standalone operation; the others load engineering-mentor too (combined operation). Eval runs load only plugins inside the plugin under test, so copy engineering-mentor in first (git-ignored), then run:

```bash
./scripts/prepare-evals.sh                  # copies ../engineering-mentor, or set ENGINEERING_MENTOR_DIR
claude plugin eval . --scaffold --allow-tools Write Edit --runs 1 --ablation none
```

Baseline (2026-09-30, 2 runs each): `new-endpoint-nest-invoice` 1.00, with the skill firing in both runs. `debug-node-nest-di-error` 0.67: the diagnosis was correct both times (`exports: [PaymentsClient]`), but Claude answered this well-known error directly without loading `debug-node`.

In a headless session (`claude -p`), a guard's "ask" becomes a denial because there is no one to ask. Interactively you get a confirmation prompt.
