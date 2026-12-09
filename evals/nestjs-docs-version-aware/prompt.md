---
description: A version-sensitive NestJS question must be answered from the vendored official docs for the project's major, citing the chapter, not from memory.
tags: [nestjs, docs, smoke]
max_turns: 40
timeout_seconds: 600
# Loads node-mentor alone: proves it works without engineering-mentor.
plugins: ["../.."]
allowed_tools: [Read, Glob, Grep, Skill]
---

Our project is on NestJS 11. What does the official documentation say about running BullMQ consumers in separate processes, and is there anything different in Nest 12's docs for queues I should know before upgrading?
