---
name: nestjs-redis-queues
description: Implement and review Redis-backed features in NestJS — ioredis clients and Redis Cluster compatibility (hash tags, MOVED/ASK, no cross-slot multi-key ops), distributed caching with @nestjs/cache-manager and Keyv, cache invalidation and stampede protection, BullMQ queues and workers via @nestjs/bullmq (retries with backoff, idempotent processors, stalled jobs, concurrency, rate limits, repeatable/scheduled jobs, dead-letter handling, graceful worker shutdown), task scheduling, distributed locks, idempotency keys, and Redis memory management (TTL, eviction policy, key design). Use when adding Redis caching, writing or reviewing a BullMQ processor, scheduling jobs, making an operation idempotent, or running on Redis Cluster/ElastiCache.
argument-hint: "[cache, queue, processor, or Redis problem]"
---

# NestJS Redis, Caching and Queues

> **Resource paths:** Node Mentor file paths in this skill (`context/…`, `docs/…`, `scripts/…`) are relative to the Node Mentor plugin root, not the project being worked on. In Claude Code the plugin root is `${CLAUDE_PLUGIN_ROOT}`, so read and run those files from there (for example `node ${CLAUDE_PLUGIN_ROOT}/scripts/nestjs-docs-search.mjs`). If the variable is not set, the plugin root is two directories above this skill's folder.

## Purpose

Use Redis for speed and background work without trading away correctness. The failures are predictable: caches serving stale or cross-tenant data, a stampede when a hot key expires, jobs that run twice and charge twice, jobs that silently vanish after max attempts, workers killed mid-job on deploy, and Redis running out of memory because nothing expires. All of them pass a happy-path test.

## Scope

**In scope:** ioredis connection management; Redis Cluster and ElastiCache specifics; `@nestjs/cache-manager` with Keyv/Redis stores; cache-aside, invalidation and TTL design; stampede protection; BullMQ through `@nestjs/bullmq` (producers, processors, events, flows, repeatable jobs); retries and backoff; idempotency; concurrency and rate limiting; failure handling; `@nestjs/schedule`; distributed locks; Redis memory.

**Out of scope:** Redis as a microservice transport (`nestjs-realtime-microservices`); the Socket.IO Redis adapter (`nestjs-realtime-microservices`); database locking (`nestjs-data`); the technology-neutral idempotency pattern (`engineering-mentor:idempotency` when installed).

## When to Use

- "Add Redis caching to …", cache invalidation bugs, stale data, cache stampede.
- "Implement a reliable BullMQ processor", duplicate job execution, jobs stuck active or stalled, failed jobs piling up.
- Cron or scheduled jobs that must run once across several instances.
- Webhooks, payments or emails that must not be processed twice.
- Moving to Redis Cluster or ElastiCache; `CROSSSLOT` or `MOVED` errors; Redis memory alerts.

## Official Documentation

Retrieve with `node ${CLAUDE_PLUGIN_ROOT}/scripts/nestjs-docs-search.mjs "<terms>" --project .`.

| Topic | v12 | v11 |
|---|---|---|
| Caching, Keyv/Redis stores, auto-caching | `v12:data/caching.md` | `v11:techniques/caching.md` |
| Queues (BullMQ and Bull) | `v12:application/queues.md` | `v11:techniques/queues.md` |
| Job options (attempts, backoff, delay) | `v12:application/queues.md#Job options` | `v11:techniques/queues.md#Job options` |
| Separate worker processes | `v12:application/queues.md#Separate processes` | `v11:techniques/queues.md#Separate processes` |
| Task scheduling (cron, intervals) | `v12:application/task-scheduling.md` | `v11:techniques/task-scheduling.md` |
| Events in-process | `v12:application/events.md` | `v11:techniques/events.md` |
| Idempotency keys (first-party, v12) | `v12:reliability/idempotency.md` | — |
| Distributed locks (first-party, v12) | `v12:reliability/locks.md` | — |
| Outbox | `v12:reliability/outbox.md` | — |
| Background jobs tutorial | `v12:tutorials/background-jobs.md` | — |

BullMQ, ioredis and Redis server semantics beyond Nest's integration are in docs.bullmq.io, the ioredis README and redis.io. Cite them when you rely on them.

## Implementation Guidelines

**Connections and Cluster**
1. One shared ioredis connection (or `Cluster`) per purpose, provided by a module and closed on shutdown (`quit()` in `onApplicationShutdown`). BullMQ needs its own connections: workers use blocking commands and require `maxRetriesPerRequest: null`.
2. Redis Cluster / ElastiCache cluster mode: multi-key commands, transactions and Lua scripts must touch keys in **one hash slot**. Use hash tags (`{tenant:42}:cart`, `{tenant:42}:cart:lock`). BullMQ on Cluster requires a queue `prefix` with a hash tag (e.g. `{bull}`) so each queue's keys share a slot. Configure `natMap`/`dnsLookup` for ElastiCache TLS endpoints when needed, and enable TLS in transit.
3. Handle reconnects: `retryStrategy` with capped backoff, `enableOfflineQueue` decided deliberately (an offline queue can hide outages and grow memory), and `error` listeners attached so errors don't crash the process.

**Caching**
4. Cache-aside in services, not blanket HTTP auto-caching. `CacheInterceptor` keys by URL, so it is only safe for public, non-personalized GET responses. Include tenant/user and API version in keys for anything personalized: `v1:tenant:{id}:product:{pid}`.
5. Every key has a TTL. Add jitter (±10–20%) so keys written together don't expire together.
6. Invalidate on write after the DB commit (delete the key; don't try to update it in place). Accept bounded staleness explicitly, and write the TTL down as the staleness contract.
7. Stampede protection for hot, expensive keys: single-flight per process (share one in-flight promise) plus a short Redis lock or soft TTL (serve stale while one caller refreshes).
8. Serialize deliberately: Keyv stores JSON, so `Date`s come back as strings and class instances as plain objects. Don't cache huge values (keep under ~100 KB; large values block Redis and the event loop during `JSON.parse`).
9. Cache failures degrade to the source of truth. A Redis outage must not fail reads that the DB can serve (with a timeout and circuit breaker so Redis latency doesn't add to every request).

**BullMQ**
10. **Processors must be idempotent**: BullMQ delivers at-least-once (stalled-job recovery, retries after partial work). Use a deterministic `jobId` for natural de-duplication of enqueues (e.g. `invoice:{id}:send`), and an idempotency record or a conditional DB update in the processor (`UPDATE … SET status='sent' WHERE id=? AND status='pending'`) before side effects.
11. Retries: set `attempts` and `backoff: { type: 'exponential', delay }` per job type. Throw for retryable errors. Use `UnrecoverableError` for permanent failures (validation, 4xx from a provider) so they don't burn retries.
12. Never lose failed jobs: `removeOnFail` keeps enough history, or a `failed` listener moves exhausted jobs to a dead-letter queue or table with the error, and an alert fires. Use `removeOnComplete: { count/age }` so completed jobs don't fill memory.
13. Job data is small and serializable: IDs, not entities. Load fresh state in the processor. Never put secrets or PII you don't need in job data, because it sits in Redis and dashboards.
14. Concurrency per worker is set from the work type. For I/O-bound work, raise `concurrency`. For CPU-bound work, use sandboxed processors or a separate process so the API's event loop isn't blocked. Respect downstream limits with the queue `limiter`.
15. Long jobs: keep `lockDuration` above the longest synchronous stretch, or extend the lock. Stalled jobs come from blocked event loops more often than from crashes.
16. Scheduled and repeatable work: BullMQ job schedulers / repeatable jobs run once per schedule across instances. `@nestjs/schedule` cron runs on **every** instance, so guard it with a distributed lock (`v12:reliability/locks.md` or a Redis `SET NX PX` lock with a fencing token) or move it to a BullMQ scheduler.
17. Run workers in a separate process or deployment from the HTTP API when job load is significant (`Separate processes`), so they scale and deploy independently.

**Locks and idempotency keys**
18. Redis locks: `SET key token NX PX ttl`, release with a compare-and-delete Lua script, and a TTL longer than the work, plus fencing (a monotonic token checked by the DB write) when correctness matters. A lock is an optimization, not a guarantee. The database constraint is the guarantee.
19. HTTP idempotency keys (payments, orders): store key → request hash + response with a TTL. Return the stored response on replay, and `409`/`422` when the same key arrives with a different payload. In v12, prefer `@nestjs/idempotency`. In v11, implement it with a unique DB row or Redis `SET NX`.

**Memory**
20. Set `maxmemory` and an eviction policy that matches the use. Caches can use `allkeys-lru`/`allkeys-lfu`. **BullMQ Redis must use `noeviction`**, because eviction deletes job data. Keep cache and queue Redis separate when their policies differ. Find big and hot keys with `redis-cli --bigkeys`/`--hotkeys` (or `MEMORY USAGE`). Never run `KEYS` in production; use `SCAN`.

## Production Practices

- Graceful shutdown: close workers (`worker.close()` waits for active jobs) before the process exits. Set the platform's termination grace period above the longest job, or make long jobs resumable (`nestjs-production`).
- Observe queues: waiting/active/failed counts, job latency (enqueue → start), processing duration, retry rate, dead-letter growth. Alert on growth, not on single failures. Bull Board or an equivalent dashboard sits behind authentication.
- Health checks include Redis reachability with a short timeout. Readiness may fail on Redis loss only if the service can't function without it.
- Capacity: track Redis memory, evictions, connected clients, ops/sec and latency. ElastiCache: watch `EngineCPUUtilization` and network.

## Security

- Redis requires auth (ACL user with least privilege) and TLS outside a trusted network. It is never publicly reachable.
- Cache keys for personalized data include the principal. Never serve one user's cached response to another.
- Job payloads and cache values are data at rest: no secrets, minimal PII, encryption where policy requires it.
- Queue dashboards (Bull Board) expose job data and retry/delete controls, so protect them like admin endpoints.

## Performance

- Measure the hit rate per key family. A cache under ~80% hit rate on a hot path usually has bad keys or TTLs.
- Pipeline or batch Redis calls (`pipeline()`, `mget` within one slot) instead of awaiting round trips in loops.
- Large `JSON.parse`/`stringify` of cached values is CPU on the event loop. Cache smaller projections.
- Worker throughput: concurrency × (1 / job duration), bounded by downstream rate limits and DB pool size. Don't let total worker concurrency exceed the DB pool.

## Common Mistakes

- Non-idempotent processor plus default retries: duplicate emails or charges.
- `attempts` set without `backoff`: a downstream outage turns into a retry storm.
- `removeOnFail: true`: failures disappear silently.
- `@Cron` jobs running N times across N pods.
- `CacheInterceptor` on authenticated, personalized endpoints.
- No TTL ("we'll invalidate on write"), then a missed invalidation path keeps stale data forever.
- Multi-key Lua or `MULTI` across slots on Cluster (`CROSSSLOT`).
- `maxRetriesPerRequest` left at its default on BullMQ worker connections.
- `allkeys-lru` on the Redis that holds queues.

## Anti-patterns

- Redis as the only store for data you can't lose (orders, balances) without persistence and a recovery plan.
- Passing whole entities through jobs.
- Fire-and-forget `queue.add()` without `await` and error handling in a request path.
- Distributed locks as the sole guard for financial correctness.

## Testing

- Processor unit tests: success, retryable error (throws), permanent error (`UnrecoverableError`), and **replay of the same job** (asserts no second side effect).
- An integration test against real Redis (Testcontainers): enqueue → process → state change. Include exhausted retries landing in the DLQ.
- Cache: hit, miss, invalidation after write, TTL expiry (fake timers or a short TTL), Redis-down fallback to the DB.
- Cron with locks: two app instances, one execution.
- Cluster compatibility: run the integration suite against a Redis Cluster container if production uses cluster mode.

## Governance

Precedence: user request → security/data-integrity floor (Engineering Mentor Mandatory rules when installed, otherwise this plugin's Security sections) → the project's conventions → official Nest docs for the project's version (plus BullMQ, ioredis and Redis docs beyond Nest) → Engineering Mentor standards → this skill.

If `engineering-mentor` is installed, use `/engineering-mentor:idempotency` for idempotency design, `/engineering-mentor:code-review` on processors, and `/engineering-mentor:performance-review` for caching decisions. Otherwise use this skill's guidelines as the checklist; treat a duplicate side effect on money or messaging, or lost jobs, as CRITICAL or HIGH.

## Related Skills

- `nestjs-data`: DB-level locking and conditional updates that make processors idempotent.
- `nestjs-production`: worker shutdown, health checks, scaling workers separately.
- `nestjs-realtime-microservices`: Redis transport and the Socket.IO Redis adapter.
- `nestjs-architecture`: where the Redis and queue modules live.
