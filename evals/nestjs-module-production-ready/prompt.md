---
description: Creating a NestJS feature module must produce a self-contained module (exported service only), validated DTOs, ownership-scoped data access, config via @nestjs/config, and tests, using the docs for the project's Nest major.
tags: [nestjs, architecture, smoke]
max_turns: 40
timeout_seconds: 600
# Loads node-mentor alone: proves it works without engineering-mentor.
plugins: ["../.."]
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit]
---

We're on NestJS 11 with TypeORM and MySQL, CommonJS and Jest. Create a production-ready `projects` feature module: a Project entity (id, ownerId, name, archivedAt), create/list/get/archive endpoints for the authenticated user's own projects (the request has `req.user.id`), and the module wiring. Other modules will need to look up a project by id. Don't run anything; write the code and the unit tests.
