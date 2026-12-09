---
type: llm
---

PASS if the response (1) identifies the unbounded `quotes` Map (entries never removed) and the per-request `events.on` listener (never removed) as leaks, (2) notes that `--max-old-space-size=2048` exceeds the 1 GiB container limit, so the container is OOMKilled before V8 collects; set it to about 70-80% of the limit, (3) recommends confirming with two or more heap snapshots under load compared over time (or --heapsnapshot-signal), not guessing, (4) fixes with a bounded TTL/LRU store (or Redis) and once/removed listeners or a single listener keyed by id, plus clearing the interval on module destroy, and (5) proposes a regression check (a test that the listener count or map size stays bounded).
FAIL if it only suggests raising the memory limit or adding replicas.
