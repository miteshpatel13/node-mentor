# ADR 0001: Vendor the official NestJS docs into Node Mentor and make both Mentors independent

- **Status:** Accepted (2026-12-09)
- **Scope:** node-mentor 0.4.0, engineering-mentor 2.4.0

## Context

Node Mentor had six workflow skills and no framework knowledge base. Agents answered NestJS questions from training data, which lags the framework. Nest 12 (the docs repository's `master`) changed defaults: ESM packages, Vitest in new projects, Standard Schema validation, new first-party auth, reliability and observability packages, and a reorganized docs tree. Production projects still run Nest 11 or older.

Node Mentor also declared `"dependencies": ["engineering-mentor"]` and called Engineering Mentor's review skills with no fallback, so it wasn't independently usable.

## Decisions

### 1. Vendor the upstream Markdown unmodified, pinned by commit, for v12 and v11

| Option | Result |
|---|---|
| Fetch `docs.nestjs.com/<chapter>.md` live at answer time | Rejected: needs network in every session (often blocked), is not reproducible, and doesn't serve v11 |
| Git submodule of `nestjs/docs.nestjs.com` | Rejected: plugin installs don't initialize submodules reliably; it pulls the whole Angular site; no per-file manifest |
| Summarize or rewrite the docs as skills | Rejected: loses fidelity and goes stale silently; the brief forbids it |
| **Copy `content/**/*.md` at a pinned SHA, with manifest and index** | **Chosen:** offline, reproducible, diffable, tamper-evident (SHA-256 per file) |

Both v12 (`master`, default) and v11 (`11.0.0` branch, frozen upstream since January 2025) are vendored, because production projects on Nest 11 need v11 facts. Together with manifests and indexes they add about 6.7 MB to the repository. Non-Markdown site data (`discover/who-uses.json`) is excluded and listed in the manifest.

Public URLs come from the upstream Angular router, so renamed chapters keep their real URLs (`components.md` → `/providers`). The mapping is verified against the 20 aliases upstream maintains in `tools/generate-llms-txt.ts`. With it, every one of v12's 2,268 internal links resolves. v11 has one upstream link to a page that doesn't exist (`/settings`), which is recorded, not edited.

### 2. Local, dependency-free retrieval (BM25 over a generated index)

The v12 snapshot is about 1M tokens, so loading it is never an option. `scripts/nestjs-docs-search.mjs` ranks chapters with BM25 plus title, path and heading boosts, picks the docs version from the project's `@nestjs/core`, prints outlines, and extracts one section. A search takes about 0.25 s, needs no install, and works in Claude Code and any shell. Embeddings or a vector database were not needed: the corpus is small, the vocabulary is technical, and the test suite's relevance cases pass.

### 3. Seven consolidated skills instead of eighteen

`nestjs` (router and retrieval), `nestjs-architecture`, `nestjs-security`, `nestjs-data`, `nestjs-redis-queues`, `nestjs-realtime-microservices`, `nestjs-production`. Eighteen narrow skills would overlap heavily and compete for automatic selection. Each skill follows `docs/skill-standard.md`, cites chapters in a machine-checked format (`v12:path.md#Heading`), and keeps opinions separate from the official docs.

The official `nestjs/agent-skills` (MIT, v0.1.4, Nest 12 only) were evaluated and not copied. Their approach (fetch the right chapter, list the mistakes agents make) informed the `nestjs` skill and the Common Mistakes sections. Users can still install that plugin alongside Node Mentor.

### 4. Independence with conditional integration

The hard dependency is removed. Every Engineering Mentor reference carries a fallback to a Node Mentor checklist. Engineering Mentor gained a technology-neutral "stack specialists" section and document, with no NestJS content, plus a validator that keeps it that way. The precedence model is documented in `docs/integration-with-engineering-mentor.md`.

### 5. Claude Code only for now

No Antigravity adapter for Node Mentor in this change (decided 2026-12-09). Engineering Mentor's existing Antigravity adapter is unchanged.

## Consequences

- Installing Node Mentor no longer installs Engineering Mentor automatically. The README recommends installing both.
- Docs updates are a deliberate, reviewed step: `nestjs-docs-sync.mjs --version v12 --ref master --dry-run`, then sync, test and commit. A sync that moves a chapter a skill cites fails `tests/skills.test.mjs` and names the skill.
- The repository grows by about 6.7 MB. Plugin clones are shallow, so the cost is paid once per install or update.
- Skills must keep up with docs changes. The reference checks catch moved or deleted chapters and headings, but not changed advice inside a chapter. Re-read the cited sections when a sync reports modified chapters.
