---
type: llm
---

PASS if the response (1) implements cache-aside in the service with keys that include the tenant (and user if the data is per-user) and a version prefix, (2) sets a TTL with jitter and states the staleness contract, (3) invalidates (deletes) affected keys after the write commits, (4) protects against a stampede at 9am (single-flight, lock, or stale-while-revalidate), (5) falls back to the database when Redis is unavailable, with a timeout, and (6) accounts for Redis Cluster (hash tags for any multi-key operation, or avoids multi-key ops).
FAIL if it applies CacheInterceptor / URL-keyed caching to this authenticated per-tenant route, or keys omit the tenant.
