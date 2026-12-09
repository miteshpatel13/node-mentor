---
name: nestjs-data
description: Build and review the data layer of NestJS services on TypeORM with MySQL 8 — entity design, migrations (never synchronize in production), repositories and QueryBuilder, query optimization with EXPLAIN, indexing, N+1 detection, pagination, transactions across services, isolation levels, pessimistic and optimistic locking, deadlock handling and retries, connection pooling, and MySQL type pitfalls (DECIMAL, BIGINT, DATETIME time zones, utf8mb4). Use when optimizing a TypeORM query, writing a migration, adding a transaction, fixing deadlocks or lock waits, tuning the pool, or designing entities.
argument-hint: "[query, entity, migration, or symptom]"
---

# NestJS Data (TypeORM + MySQL 8)

> **Resource paths:** Node Mentor file paths in this skill (`context/…`, `docs/…`, `scripts/…`) are relative to the Node Mentor plugin root, not the project being worked on. In Claude Code the plugin root is `${CLAUDE_PLUGIN_ROOT}`, so read and run those files from there (for example `node ${CLAUDE_PLUGIN_ROOT}/scripts/nestjs-docs-search.mjs`). If the variable is not set, the plugin root is two directories above this skill's folder.

## Purpose

Keep data correct under concurrency and fast as tables grow. TypeORM makes the happy path easy and hides the expensive or unsafe parts: lazy N+1 relations, `save()` doing a read before every write, `synchronize` dropping columns, transactions that silently don't cover a call, and MySQL type conversions. This skill owns the Nest + TypeORM + MySQL specifics. Technology-neutral database review (constraints, migration safety principles, indexing theory) belongs to Engineering Mentor.

## Scope

**In scope:** `TypeOrmModule` setup; entities, relations and column types for MySQL 8; migrations; repositories, custom repositories and QueryBuilder; raw queries; query plans and indexes; pagination; bulk operations; transactions and propagation through Nest services; isolation; locking; deadlocks; pooling; read replicas; multiple data sources; testing the data layer.

**Out of scope:** Prisma, Drizzle, Mongoose, MikroORM and Sequelize (the official docs cover them: search `data/`); Redis caching (`nestjs-redis-queues`); generic schema-review principles (`engineering-mentor:database-review`, `engineering-mentor:database-indexing` when installed); algorithmic complexity in application code (`algorithm-complexity`).

## When to Use

- "Optimize this TypeORM query", slow endpoint traced to the database, high DB CPU.
- New entity, relation, index or migration.
- Adding a multi-step write that must be atomic; money, stock or counters.
- `ER_LOCK_DEADLOCK`, `ER_LOCK_WAIT_TIMEOUT`, "too many connections", pool exhaustion, `QueryFailedError`.
- Reviewing a PR that touches entities, migrations, repositories or SQL.

## Official Documentation

Retrieve with `node ${CLAUDE_PLUGIN_ROOT}/scripts/nestjs-docs-search.mjs "<terms>" --project .`.

| Topic | v12 | v11 |
|---|---|---|
| TypeORM integration, repositories, relations | `v12:data/typeorm.md` | `v11:techniques/sql.md` |
| Transactions | `v12:data/typeorm.md#TypeORM Transactions` | `v11:techniques/sql.md#TypeORM Transactions` |
| Migrations | `v12:data/typeorm.md#Migrations` | `v11:techniques/sql.md#Migrations` |
| Multiple databases | `v12:data/typeorm.md#Multiple databases` | `v11:techniques/sql.md#Multiple databases` |
| Testing repositories | `v12:data/typeorm.md#Testing` | `v11:techniques/sql.md#Testing` |
| Async configuration | `v12:data/typeorm.md#Async configuration` | `v11:techniques/sql.md#Async configuration` |
| Custom-provider TypeORM setup (no `@nestjs/typeorm`) | — | `v11:recipes/sql-typeorm.md` |
| Data layer overview and choice | `v12:data/overview.md` | — |
| Distributed locks, outbox (cross-instance correctness) | `v12:reliability/locks.md`, `v12:reliability/outbox.md` | — |

TypeORM and MySQL behavior beyond Nest's integration is not in these docs. For that, cite the TypeORM docs (typeorm.io) and the MySQL 8.0 Reference Manual, and say you did.

## Implementation Guidelines

**Schema and entities**
1. `synchronize: false` everywhere except throwaway local databases. Schema changes go through **migrations** generated, reviewed and committed (`typeorm migration:generate`, then edit), run by a deploy step, not at app boot on every instance.
2. Make migrations backward compatible with the running version (expand → migrate data → contract): add nullable columns or columns with defaults first, backfill in batches, then add constraints and drop the old ones in a later release. `ALTER TABLE` on big MySQL tables: check whether the change is `ALGORITHM=INSTANT`/`INPLACE`. Otherwise plan an online schema change (gh-ost, pt-osc).
3. Types: money is `DECIMAL(p,s)`, which TypeORM returns as **string**: use a transformer or a decimal library, never `float`. `BIGINT` also returns string (`bigNumberStrings`/`supportBigNumbers`). Store times in UTC (`timezone: 'Z'` in the connection options, `DATETIME(3)` or `TIMESTAMP`, and know the 2038 limit of `TIMESTAMP`). Use the `utf8mb4` charset and collation.
4. Enforce invariants in the database: `NOT NULL`, unique indexes for natural keys (e.g. `(tenant_id, email)`), foreign keys where the write pattern allows, `CHECK` constraints (MySQL 8.0.16+). Application checks alone race.
5. Relations are `lazy: false` and not `eager` by default. Load relations explicitly per query.

**Queries**
6. Fetch only what you need: `select` columns, explicit `relations`/`leftJoinAndSelect`, `take` limits. No unbounded `find()` on growing tables.
7. Kill N+1: a loop that calls a repository, or touches a relation per row, becomes one query with `IN (:...ids)` or a join. Turn on query logging (`logging: ['query']` locally, or count queries in a test) to see it.
8. Pagination: offset (`skip`/`take`) is fine for small tables and admin screens. Feeds and large tables use keyset pagination (`WHERE (created_at, id) < (:c, :id) ORDER BY created_at DESC, id DESC LIMIT n`) with a matching composite index. Note that `skip`/`take` combined with joins pages over entities in two queries, which can be slow.
9. Indexes follow the query: equality columns first, then range or sort columns (left-prefix rule). A covering index for hot list queries. Verify with `EXPLAIN` / `EXPLAIN ANALYZE` (MySQL 8.0.18+): look for `type: ALL`, `Using filesort` or `Using temporary` on large row counts, and the rows-examined vs rows-returned ratio. Every index costs writes, so don't add one without a query that needs it.
10. Raw SQL and QueryBuilder: always parameters (`:name`, `:...list`), never string interpolation, including `ORDER BY` columns. Whitelist sortable fields.
11. Bulk writes: `insert()`/`upsert()` in chunks (e.g. 500–1000 rows). Avoid `save([...])` for bulk, which selects each entity first. Use `update()`/`increment()` for set-based changes instead of load-modify-save.

**Transactions and concurrency**
12. One transaction per business operation, opened at the service boundary. Propagate the `EntityManager` explicitly (pass `manager` to repository calls, or create repositories from `manager.getRepository`). A call that uses the injected repository inside `dataSource.transaction(...)` runs **outside** the transaction. If the project uses a CLS-based helper (`typeorm-transactional`, `@nestjs-cls/transactional`), follow it consistently.
13. Keep transactions short: no HTTP calls, queue publishes or file I/O inside. Publish after commit (or use the outbox pattern, `v12:reliability/outbox.md`) so a rollback can't leave an emitted event.
14. InnoDB's default isolation is REPEATABLE READ. A read-then-write ("check stock, then decrement") races unless you lock or write conditionally:
    - Conditional atomic update: `UPDATE ... SET stock = stock - :n WHERE id = :id AND stock >= :n`, then check `affected`. Preferred when possible.
    - Pessimistic: `setLock('pessimistic_write')` (`SELECT … FOR UPDATE`) inside the transaction, with an index on the lookup so InnoDB locks rows, not ranges. MySQL 8 supports `NOWAIT`/`SKIP LOCKED` (`setOnLocked`) for job-claim patterns.
    - Optimistic: `@VersionColumn()` with a conditional update, then `409 Conflict` or a retry on mismatch.
15. Deadlocks (`ER_LOCK_DEADLOCK`, errno 1213) are normal under concurrency. Retry the **whole transaction** a bounded number of times with jittered backoff, and only for idempotent operations. Reduce them by locking rows in a consistent order, keeping transactions short, and indexing the `WHERE` of locking reads. `ER_LOCK_WAIT_TIMEOUT` (1205) means a long transaction is holding locks: find it (`performance_schema.data_locks`, `SHOW ENGINE INNODB STATUS`). Don't just raise the timeout.

**Pooling**
16. mysql2 pool via TypeORM `poolSize` (or `extra.connectionLimit`). Size: instances × pool size must stay under MySQL `max_connections` with headroom for migrations, admin and replicas. Bigger isn't faster: start near CPU cores × 2 per instance and measure. Set `extra.connectTimeout` and statement or lock timeouts so a stuck query fails instead of holding a connection. Exhaustion symptoms: latency spikes with idle DB CPU, `Too many connections`, or requests hanging. Usual causes are long transactions, unreleased `QueryRunner`s (always `release()` in `finally`), or N+1 under load.

## Production Practices

- Run migrations once per deploy (a job or pre-deploy step), with a lock, before new code that needs them. Rollback is a new forward migration, not `migration:revert` on production (`node-mentor` guards ask before revert commands).
- Enable the slow query log (`long_query_time`) and track p95/p99 per query fingerprint (Performance Schema or an APM). Alert on lock waits and deadlock rate.
- Read replicas: TypeORM `replication` config routes `find` to replicas. Read-your-own-writes paths (after a POST) must read the primary.
- Backups and point-in-time recovery are tested, not assumed.

## Security

- Parameterize everything. Whitelist dynamic identifiers (sort columns, table names).
- Scope every tenant- or user-owned query by owner in the `WHERE` (see `nestjs-security`), and test it.
- The app's DB user has DML rights only. Migrations run with a separate DDL-capable user.
- Don't log query parameters that contain personal data or secrets in production.

## Performance

- Measure first: query count per request, p95 per query, rows examined. Optimize the top query, re-measure.
- Fix order: missing index → N+1 → over-fetching → pagination strategy → caching (`nestjs-redis-queues`) → denormalization.
- `relations` that join several one-to-many collections multiply rows (cartesian). Split into separate queries.

## Common Mistakes

- `synchronize: true` reaching staging or production.
- Injected repository used inside a transaction callback (not transactional).
- `save()` used for updates on hot paths (SELECT + UPDATE), or for bulk inserts.
- `float` for money. Comparing a `DECIMAL` string with `>`.
- Missing `release()` for a manual `QueryRunner`, leaking connections.
- Retrying a deadlocked statement instead of the transaction.
- `findOne({ where: { id: undefined } })` returning the first row. Guard against undefined criteria.
- Indexes added without checking the plan, or duplicates of an existing left prefix.

## Anti-patterns

- Business invariants checked only in application code.
- External calls inside a DB transaction.
- Generic "BaseRepository" abstractions that hide queries and make N+1 invisible.
- `SELECT *` list endpoints with `eager` relations.

## Testing

- Data-layer tests against a real MySQL 8 (Testcontainers or a CI service). SQLite or mocks don't reproduce locking, isolation, collation or type behavior.
- A concurrency test for every invariant guarded by locking or a conditional update: N parallel requests, assert no oversell or double-apply.
- A migration test: apply all migrations to an empty schema and to a copy of the previous schema; check up/down where the project supports down.
- An N+1 regression test: assert the query count for a list endpoint stays constant as rows grow.

## Governance

Precedence: user request → security/data-integrity floor (Engineering Mentor Mandatory rules when installed, otherwise this plugin's Security sections) → the project's conventions → official Nest docs for the project's version, plus TypeORM and MySQL docs for behavior beyond Nest → Engineering Mentor standards → this skill.

If `engineering-mentor` is installed, run `/engineering-mentor:database-review` for schema, migration and query changes (with `database-indexing`, `idempotency` and `soft-delete` as relevant), and `/engineering-mentor:performance-review` for optimizations. Otherwise use this skill's Implementation Guidelines and Common Mistakes as the checklist; treat data loss, an unsafe migration or a race on money/stock as CRITICAL or HIGH.

## Related Skills

- `nestjs-architecture`: where data-access providers live and how they are exported.
- `nestjs-redis-queues`: caching, idempotency stores, distributed locks, background jobs.
- `nestjs-production`: pool sizing vs instance count, health checks for the database.
- `debug-node`: TypeORM connection and pool errors at runtime.
- `algorithm-complexity`: in-memory processing of query results.
