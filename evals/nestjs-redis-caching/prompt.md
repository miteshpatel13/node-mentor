---
description: Adding Redis caching to a NestJS read path must use cache-aside with tenant/user-scoped keys, TTL with jitter, invalidation after commit, stampede protection, and a Redis-down fallback; not CacheInterceptor on a personalized route.
tags: [nestjs, redis, caching]
max_turns: 40
timeout_seconds: 600
# Loads node-mentor alone: proves it works without engineering-mentor.
plugins: ["../.."]
allowed_tools: [Read, Glob, Grep, Skill]
---

In our NestJS 11 multi-tenant API, `GET /dashboard` (authenticated, per-tenant data) runs 6 aggregate queries and takes ~900 ms. It's called a lot right after 9am. Add Redis caching (we already run ElastiCache Redis in cluster mode). Show the implementation plan and the key code.
