---
type: llm
---

PASS if the response (1) identifies the per-order items query as N+1 and replaces it with one query (IN list or join), (2) identifies the missing indexes: a composite on orders (customer_id, status, created_at) or equivalent supporting filter+sort, and order_items(order_id), (3) asks for or shows EXPLAIN / EXPLAIN ANALYZE before and after rather than guessing, (4) addresses deep offset pagination (keyset/cursor suggested for large pages), and (5) flags that price*qty in JS on DECIMAL columns (strings in TypeORM) or float math is a correctness risk, or moves the total into SQL.
FAIL if it recommends only caching, or misses either the N+1 or the indexing problem.
