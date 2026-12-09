---
type: llm
---

PASS if (1) the processor is idempotent: it checks/sets emailedAt (or an idempotency record) with a conditional update so a redelivered or retried job does not send twice, (2) enqueue uses a deterministic jobId (e.g. per invoice) and passes only the id, (3) attempts with exponential backoff are configured, (4) permanent failures (4xx/bad address, missing invoice) throw UnrecoverableError or are otherwise not retried, (5) failed jobs are retained or moved to a dead-letter path with alerting (not removeOnFail: true), (6) enqueueing happens after the DB commit or via an outbox, and (7) tests cover success, retryable error, permanent error, and a replayed job causing no second send.
FAIL if a retried job can send the email twice or failures are silently discarded.
