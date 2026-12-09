# Node Mentor Skill Standard

Applies to every **`nestjs*`** skill and to any new Node Mentor skill. Skills that existed before this standard (`algorithm-complexity`, `complex-thinking-capacity`, `debug-node`, `new-endpoint`, `quality-gate`, `upgrade-deps`) keep their current shape. `tests/skills.test.mjs` enforces the structural parts below.

## Frontmatter

```yaml
---
name: <kebab-case, equals the directory name>
description: <what it does and the concrete requests that should trigger it; under 1024 characters>
argument-hint: "<optional>"
---
```

Only fields Claude Code already supports. No custom metadata.

## Required sections, in this order

| Section | Content |
|---|---|
| `## Purpose` | The outcome, and why this is its own skill |
| `## Scope` | **In scope** and **Out of scope** lists. Out of scope names the skill or plugin that owns the excluded topic |
| `## When to Use` | Activation conditions a request can be matched against |
| `## Official Documentation` | How to retrieve the docs, then a table of chapter references (format below). Never paste or paraphrase chapter content as a substitute |
| `## Implementation Guidelines` | The Node Mentor guidance: numbered steps or rules |
| `## Production Practices` | Operating it: config, failure handling, observability, rollout |
| `## Security` | Threats specific to this area and the controls |
| `## Performance` | Costs, limits, and how to measure |
| `## Common Mistakes` | Errors people and agents actually make, each with the fix |
| `## Anti-patterns` | Designs to refuse, with the reason |
| `## Testing` | What must be tested, and how |
| `## Governance` | Precedence and Engineering Mentor integration, with a fallback when it is not installed |
| `## Related Skills` | Neighbors and what each one owns |

## Documentation references

Write each reference as inline code: `` `v12:data/typeorm.md` `` or `` `v12:data/typeorm.md#TypeORM Transactions` ``. The part before `:` is a version key from `context/official-documentation/nestjs/sources.json`. The path is relative to that version's `content/`. The optional `#` part is a heading in that chapter. The test suite resolves every reference, so a docs sync that moves or deletes a chapter fails the test that names the skill to update.

Give both versions when the chapter moved between them (`techniques/queues.md` in v11 is `application/queues.md` in v12).

## Separation of sources

- **Official docs** (`context/official-documentation/`): framework facts. Vendored unchanged, updated only by `scripts/nestjs-docs-sync.mjs`.
- **Skills** (`skills/`): Node Mentor's opinions about production practice. When a skill and the matching official docs disagree on framework behavior, the docs win. Fix the skill.
- **Engineering Mentor** (separate plugin): technology-neutral governance. Node Mentor skills never restate it. They point to it, and carry a short fallback checklist for when it is not installed.

## Engineering Mentor references

Write `engineering-mentor:<skill>` references in the form "If `engineering-mentor` is installed, run `/engineering-mentor:<skill>`; otherwise …" and give the fallback. A bare reference with no fallback fails `tests/standalone.test.mjs`.
