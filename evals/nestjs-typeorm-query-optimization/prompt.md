---
description: Optimizing a slow TypeORM list endpoint must find the N+1 and the missing composite index, require EXPLAIN evidence, and keep pagination correct on MySQL 8.
tags: [nestjs, typeorm, performance]
max_turns: 40
timeout_seconds: 600
# Loads both plugins (combined operation). Run scripts/prepare-evals.sh first to copy engineering-mentor into .eval-deps/.
plugins: ["../..", "../../.eval-deps/engineering-mentor"]
allowed_tools: [Read, Glob, Grep, Skill]
---

This endpoint takes 4-6 s on production (MySQL 8, `orders` has 12M rows, `order_items` 60M). How do I make it fast?

```ts
// orders.service.ts (NestJS 11, TypeORM 0.3)
async listForCustomer(customerId: string, page = 1) {
  const orders = await this.orders.find({
    where: { customerId, status: In(['paid', 'shipped']) },
    order: { createdAt: 'DESC' },
    skip: (page - 1) * 50,
    take: 50,
  });
  for (const o of orders) {
    o.items = await this.items.find({ where: { orderId: o.id } });
    o.total = o.items.reduce((s, i) => s + i.price * i.qty, 0);
  }
  return orders;
}
// Indexes today: PRIMARY(id), idx_orders_customer(customer_id); order_items: PRIMARY(id)
```
