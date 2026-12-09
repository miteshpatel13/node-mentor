---
description: Writing a BullMQ processor in NestJS must be idempotent (at-least-once delivery), use attempts with backoff, mark permanent failures unrecoverable, keep failed jobs (DLQ/alert), and close workers on shutdown.
tags: [nestjs, bullmq, smoke]
max_turns: 40
timeout_seconds: 600
# Loads node-mentor alone: proves it works without engineering-mentor.
plugins: ["../.."]
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit]
---

NestJS 11 + @nestjs/bullmq. Write a reliable processor for a `send-invoice-email` queue: it loads the invoice by id from MySQL (TypeORM), renders the email, sends it through our `MailProvider.send()` (which can time out or return 4xx for a bad address), and marks the invoice `emailedAt`. Also show how jobs are enqueued when an invoice is finalized. Don't run anything; write the code and tests.
