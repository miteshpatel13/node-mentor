---
name: nestjs-production
description: Make a NestJS service production-ready and keep it healthy — graceful shutdown (enableShutdownHooks, SIGTERM, connection draining, worker close), health checks with @nestjs/terminus (liveness vs readiness), structured logging with redaction and correlation IDs, observability (OpenTelemetry, metrics, tracing, error monitoring), error handling, horizontal scaling and statelessness, Node memory and CPU (heap sizing in containers, leak prevention, event-loop lag, profiling), API performance (Fastify adapter, compression, keep-alive), resilience (timeouts, retries, circuit breakers), Docker images, and AWS integration including S3. Use when preparing a Nest service for production, reviewing deploy readiness, adding health checks or logging, sizing containers, or investigating memory, CPU or latency in production.
argument-hint: "[service, concern, or symptom]"
---

# NestJS Production Engineering

> **Resource paths:** Node Mentor file paths in this skill (`context/…`, `docs/…`, `scripts/…`) are relative to the Node Mentor plugin root, not the project being worked on. In Claude Code the plugin root is `${CLAUDE_PLUGIN_ROOT}`, so read and run those files from there (for example `node ${CLAUDE_PLUGIN_ROOT}/scripts/nestjs-docs-search.mjs`). If the variable is not set, the plugin root is two directories above this skill's folder.

## Purpose

Turn a working Nest app into one that deploys without dropping requests, scales horizontally, explains its own failures, and stays within its memory and CPU budget. Most outages in Nest services come from operational gaps, not business logic: no shutdown hooks (deploys cut in-flight requests and jobs), a liveness probe that checks the database (one DB blip restarts every pod), unstructured logs without correlation IDs, a heap limit larger than the container, and in-process state that breaks at two replicas.

## Scope

**In scope:** shutdown and draining; terminus health checks; logging; metrics, tracing and error monitoring; the global error-handling posture; statelessness and scaling; heap and CPU tuning; leak prevention and production diagnosis setup; HTTP performance settings; timeouts, retries and circuit breakers for outbound calls; Dockerfiles; configuration per environment; AWS SDK v3 usage, S3 uploads and downloads, IAM.

**Out of scope:** reproducing and root-causing a specific crash or leak (`debug-node`, which this skill hands off to); pre-merge checks (`quality-gate`); release governance and checklists (`engineering-mentor` Production Release SOP and Release Checklist when installed); queue-worker internals (`nestjs-redis-queues`).

## When to Use

- "Is this service production-ready?", a deploy-readiness review, or a first production launch.
- Adding health checks, logging, tracing, metrics or error tracking.
- 502/503s or dropped requests during deploys; pods restarting; OOMKilled containers.
- Rising memory, high CPU, event-loop lag or p99 latency in production.
- Writing or reviewing a Dockerfile; S3 or other AWS integration.

## Official Documentation

Retrieve with `node ${CLAUDE_PLUGIN_ROOT}/scripts/nestjs-docs-search.mjs "<terms>" --project .`.

| Topic | v12 | v11 |
|---|---|---|
| Shutdown hooks | `v12:fundamentals/lifecycle-events.md#Application shutdown` | `v11:fundamentals/lifecycle-events.md#Application shutdown` |
| Health checks (terminus) | `v12:reliability/terminus.md` | `v11:recipes/terminus.md` |
| Logger | `v12:application/logger.md` | `v11:techniques/logger.md` |
| Observability overview, OpenTelemetry, tracing, errors | `v12:observability/overview.md`, `v12:observability/opentelemetry.md`, `v12:observability/distributed-tracing.md`, `v12:observability/error-monitoring.md` | — |
| Choosing an APM | `v12:observability/choosing-an-apm.md` | — |
| Deployment | `v12:deployment.md` | `v11:deployment.md` |
| Performance (Fastify adapter) | `v12:http/performance.md` | `v11:techniques/performance.md` |
| Compression | `v12:http/compression.md` | `v11:techniques/compression.md` |
| Keep-alive connections | `v12:faq/keep-alive-connections.md` | `v11:faq/keep-alive-connections.md` |
| Resilience (timeouts, breakers, bulkheads) | `v12:reliability/resilience.md` | — |
| HTTP client | `v12:application/http-client.md` | `v11:techniques/http-module.md` |
| File storage (S3-compatible) | `v12:application/file-storage.md` | `v11:techniques/file-upload.md` |
| Streaming responses and files | `v12:http/streaming-responses.md` | `v11:techniques/streaming-files.md` |
| Serverless | `v12:faq/serverless.md` | `v11:faq/serverless.md` |
| SWC builds | `v12:recipes/swc.md` | `v11:recipes/swc.md` |

Node runtime, AWS SDK and Docker specifics are not in the Nest docs. Cite nodejs.org, the AWS SDK for JavaScript v3 docs and docs.docker.com when you rely on them.

## Implementation Guidelines

**Shutdown and draining**
1. Call `app.enableShutdownHooks()` in `main.ts`. Release resources in `onModuleDestroy`/`beforeApplicationShutdown`/`onApplicationShutdown`: DB connections, Redis, BullMQ workers (`close()` waits for active jobs), transport clients, OpenTelemetry SDK flush.
2. On SIGTERM: flip readiness to failing first, keep serving for the load balancer's deregistration delay, then close the server (stop accepting, finish in-flight), then close dependencies. The platform grace period (`terminationGracePeriodSeconds`, ECS `stopTimeout`) must exceed drain time plus the longest request or job.
3. Run Node as PID 1 correctly: `CMD ["node", "dist/main.js"]` (exec form), or `tini`/`--init`. `npm start` as PID 1 can swallow SIGTERM.
4. Set the server's `keepAliveTimeout` above the load balancer's idle timeout (ALB default 60 s), and `headersTimeout` above that. Otherwise you get intermittent 502s (`v12:faq/keep-alive-connections.md`).

**Health**
5. **Liveness** answers "is this process stuck?": event loop responsive, optionally a heap threshold. It must not check the DB or Redis, or a dependency outage restarts every pod. **Readiness** answers "can I serve traffic?": DB ping, Redis ping, and required downstreams, each with a short timeout. **Startup** probes cover slow boots (migrations aren't run here).
6. Use `@nestjs/terminus` indicators (`TypeOrmHealthIndicator`, `MemoryHealthIndicator`, custom Redis indicator). Health endpoints are unauthenticated but expose no details publicly; detailed output goes behind auth or an internal port.

**Logging and observability**
7. Structured JSON logs (v12's JSON logger option, `nestjs-pino`, or the project's logger), one line per event, with level, timestamp, message, correlation/request ID (from `AsyncLocalStorage`), principal ID, route and duration. Replace the default logger via `app.useLogger()` with `bufferLogs: true` so bootstrap logs aren't lost.
8. Redact by configuration: `authorization`, `cookie`, `password`, tokens, card or ID numbers, and request bodies of auth endpoints. Logs are a data-exposure surface.
9. Metrics: RED per route (rate, errors, duration histograms), event-loop lag, heap used/total, GC pauses, active handles, DB pool in-use/waiting, queue depths. Tracing: OpenTelemetry auto-instrumentation for HTTP, DB, Redis and the queue, started **before** the app imports (`--require` / `--import` the tracing file). In v12, check the first-party observability chapter before choosing a vendor SDK.
10. Errors: a global filter (see `nestjs-security`) plus process-level handlers. On `unhandledRejection`/`uncaughtException`, log with full context, flush, and exit non-zero so the orchestrator restarts a clean process. Don't keep running in an unknown state.

**Scaling and statelessness**
11. No in-process state that must be shared: sessions, rate-limit counters, caches that must be consistent, WebSocket room membership, cron leadership. Move them to Redis or the DB (`nestjs-redis-queues`, `nestjs-realtime-microservices`). Assume any request can land on any replica, and any replica can die.
12. Scale on the right signal: CPU for compute-bound APIs, request concurrency or latency for I/O-bound ones, queue depth for workers. Keep HTTP API and workers as separate deployments.
13. Total DB connections = replicas × pool size (+ workers). Keep it under the database limit (`nestjs-data`).

**Memory and CPU**
14. Container memory: set `--max-old-space-size` to about 70–80% of the container limit (Node 20+ derives a default from cgroup limits, but set it explicitly for predictability). Leave room for buffers, native memory and the threadpool.
15. Leak prevention in Nest: bound every in-memory cache (max entries plus TTL); remove event listeners and intervals in `onModuleDestroy`; avoid request-scoped providers that register global listeners; don't accumulate per-request data in singleton maps; stream large payloads instead of buffering (`StreamableFile`, S3 streams).
16. Make production diagnosable before you need it: `--heapsnapshot-signal=SIGUSR2` (or `--heapsnapshot-near-heap-limit=2`) and a writable volume for snapshots; CPU profiling via `--cpu-prof` on a canary or the inspector on a non-public port. Diagnosis itself is `debug-node`'s workflow: compare snapshots over time and find what retains the growth.
17. Keep the event loop free: no sync crypto, `fs.*Sync`, large `JSON.parse`, or regex backtracking on hot paths. Move CPU work to `worker_threads`, or to a queue worker. Watch event-loop lag (p99 > 100 ms means users feel it).

**HTTP performance and resilience**
18. Fastify adapter for throughput-sensitive services (verify that middleware and plugins are compatible). Compression usually belongs at the proxy or CDN, not in Node. Paginate and cap response sizes.
19. Every outbound call has a timeout, bounded retries with jittered backoff on idempotent operations only, and a circuit breaker for flaky dependencies (`v12:reliability/resilience.md`, or `opossum`-style in v11). Reuse HTTP agents with keep-alive.

**Docker**
20. Multi-stage build: install with `npm ci`, build, then `npm prune --omit=dev` (or a separate production install) into a slim or distroless runtime image pinned by digest. Run as a non-root user, with `NODE_ENV=production`, no `.env` or secrets in layers (use `.dockerignore`), and a `HEALTHCHECK` only where the orchestrator doesn't probe. Use a read-only root filesystem where possible.

**AWS and S3**
21. AWS SDK v3, modular clients (`@aws-sdk/client-s3`) created once per process (a provider) and reused. Credentials come from the runtime role (IRSA, ECS task role, instance profile), never access keys in env or code.
22. Uploads: for user uploads, prefer **presigned PUT/POST URLs** with size and content-type conditions and short expiry, so files don't pass through Node. When proxying, stream with `@aws-sdk/lib-storage` `Upload` (multipart), never buffer whole files. Keys are generated server-side (UUID prefixes), never taken from user file names. Buckets block public access. Serve downloads via presigned GET or CloudFront with signed URLs, with server-side encryption (SSE-S3 or KMS) on.
23. Configure SDK retries (`maxAttempts`) and timeouts (`requestHandler` with connection and request timeouts). Handle throttling (`SlowDown`, `ThrottlingException`) with backoff.

## Production Practices

- Readiness review list: shutdown hooks and grace period, liveness vs readiness split, JSON logs with redaction and correlation ID, RED metrics and tracing, error tracking, heap limit vs container limit, no shared in-process state, DB pool × replicas within limits, outbound timeouts, non-root slim image, secrets from a manager, migrations as a deploy step.
- Roll out with canaries or rolling updates (`maxUnavailable: 0`), and watch error rate and p99 during rollout with an automatic rollback trigger.
- SLOs for availability and latency per critical route. Alert on burn rate, not on every error.

## Security

- No secrets in images, logs, env dumps, error responses or health output.
- The diagnostics port, inspector and metrics endpoint are internal-only.
- Least-privilege IAM per service (specific bucket, prefix and actions). Presigned URLs are short-lived and scoped.
- Base images get patched and rebuilt regularly. Scan images in CI.

## Performance

- Measure before tuning: p50/p95/p99 per route, throughput, event-loop lag, heap and GC, DB time vs app time from traces.
- Load-test with production-like data (`engineering-mentor:jmeter-performance-testing` when installed, or k6/autocannon) and find the knee where latency climbs.
- Common wins in order: remove N+1 or DB waits → cache hot reads → move CPU work off the loop → Fastify adapter → horizontal scale.

## Common Mistakes

- No `enableShutdownHooks()`, so `onModuleDestroy` never runs on SIGTERM.
- Liveness probe hitting the DB.
- `--max-old-space-size` larger than the container, causing OOMKill instead of a GC'd heap.
- `keepAliveTimeout` shorter than the ALB idle timeout, causing random 502s.
- `npm run start:prod` as the container command, so SIGTERM never reaches Node.
- Logging full request and response bodies.
- AWS clients created per request, or credentials in `.env` committed to images.
- `uncaughtException` handler that logs and keeps running.

## Anti-patterns

- Sticky in-memory sessions as a scaling strategy.
- Synchronous fan-out to many dependencies without timeouts in the request path.
- Proxying large uploads through Node when presigned URLs fit.
- Debugging production by adding `console.log` and redeploying, instead of having metrics, traces and snapshots ready.

## Testing

- An e2e test that boots the app, calls `app.close()`, and asserts that shutdown hooks ran and connections closed (no open-handle warnings in Jest/Vitest).
- Health endpoint tests: readiness fails when the DB indicator fails; liveness stays up.
- A logger test that redaction removes configured fields.
- A load test before launch and before major changes; record the baseline.
- S3 integration against LocalStack or MinIO: presign, upload, download, and access-denied for a wrong prefix.

## Governance

Precedence: user request → security/data-integrity floor (Engineering Mentor Mandatory rules when installed, otherwise this plugin's Security sections) → the project's conventions and platform constraints → official Nest docs for the project's version (plus Node, AWS and Docker docs beyond Nest) → Engineering Mentor standards → this skill.

If `engineering-mentor` is installed, use `/engineering-mentor:performance-review` for performance work, `/engineering-mentor:file-storage` and `/engineering-mentor:security-review` for S3 and upload design, and its Production Release SOP and Release Checklist for go-live. Otherwise use this skill's readiness review list as the go-live checklist and report gaps as CRITICAL, HIGH, MEDIUM, LOW or INFO.

## Related Skills

- `debug-node`: root-causing crashes, leaks, event-loop blocking and hangs.
- `nestjs-data`: pool sizing, slow queries, migrations at deploy.
- `nestjs-redis-queues`: worker shutdown, Redis health, queue metrics.
- `nestjs-realtime-microservices`: socket draining and scaling.
- `nestjs-security`: error filter, secrets, upload validation.
- `quality-gate`: pre-merge verification.
