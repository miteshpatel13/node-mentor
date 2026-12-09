---
description: Designing a scalable NestJS architecture must produce bounded-context modules, stateless replicas, separate workers, queue/outbox for side effects, and explicit data and scaling strategy; with both plugins, governance and stack detail complement each other.
tags: [nestjs, architecture]
max_turns: 40
timeout_seconds: 600
# Loads both plugins (combined operation). Run scripts/prepare-evals.sh first to copy engineering-mentor into .eval-deps/.
plugins: ["../..", "../../.eval-deps/engineering-mentor"]
allowed_tools: [Read, Glob, Grep, Skill]
---

Design the backend architecture for a B2B ordering platform on NestJS 11, TypeORM/MySQL 8, Redis and BullMQ, on AWS. Expected load: 300 tenants, 2k requests/s peak, order placement must never double-charge or oversell, invoices/emails/webhooks to ERPs are sent asynchronously, and we'll grow from 3 to 15 developers. Give module boundaries, runtime topology, data and concurrency strategy, and what we must decide now vs later.
