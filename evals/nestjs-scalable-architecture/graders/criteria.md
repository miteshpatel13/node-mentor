---
type: llm
---

PASS if the design (1) splits the app into feature/bounded-context modules with exported services only and no circular imports, as a modular monolith first with criteria for extracting services later, (2) keeps HTTP replicas stateless (sessions, rate limits, cron leadership, socket state in Redis/DB) and runs BullMQ workers as a separate deployment, (3) protects order placement with a DB transaction plus conditional update or row lock and idempotency keys, (4) publishes side effects after commit via an outbox or queue with idempotent consumers, (5) sizes the DB pool against replicas and MySQL max_connections and covers tenant scoping, and (6) separates decisions to make now from those that can wait.
FAIL if it proposes many microservices from day one without justification, or has no mechanism against double charge/oversell.
