# Official NestJS documentation (vendored)

This directory holds the official NestJS documentation, copied **unmodified** from [`nestjs/docs.nestjs.com`](https://github.com/nestjs/docs.nestjs.com) at pinned commits. It is the source of truth for NestJS framework behavior inside Node Mentor. Node Mentor's own opinions live in `skills/`, never here.

## Attribution and license

The documentation is © 2017-present Kamil Myśliwiec and the NestJS contributors and is distributed under the MIT License. The upstream license text is in [LICENSE](LICENSE). The files under `*/content/` are byte-identical to upstream; `manifest.json` records each file's SHA-256 so any local edit is detected by `--check` and the test suite.

## Layout

| Path | Owner | What it is |
|---|---|---|
| `sources.json` | Mentor (pins updated by sync) | Upstream repository, versions, refs, pinned commit SHAs |
| `v12/content/**.md` | Upstream | Nest 12 docs (`master`), default |
| `v11/content/**.md` | Upstream | Nest 11 docs (`11.0.0` branch, frozen upstream in January 2025) |
| `<version>/manifest.json` | Generated | Commit, per-file SHA-256 and size, category counts, upstream links that don't resolve, excluded files |
| `<version>/index.json` | Generated | Search index: path, public URL, title, category, first sentence, headings with line numbers |
| `MANIFEST.md` | Generated | Human-readable summary of the above |
| `LICENSE` | Upstream | Copied by sync |
| `README.md` | Mentor | This file; never touched by sync |

## Which version applies

Use the version that matches the project's `@nestjs/core` major (installed package first, then the `package.json` range). Nest 12 changed defaults (ESM packages, Vitest in new projects, Standard Schema validation, new `@nestjs/authentication`/`@nestjs/authorization` packages, a reorganized docs tree where `techniques/` was split up), so advice from one version can be wrong for the other. `nestjs-docs-search.mjs --project <dir>` picks the version automatically. For Nest 10 or older, use v11 and say that the docs are newer than the project.

## Retrieval: never load everything

The v12 snapshot is about 4.4 MB (~1M tokens); `security/authentication.md` alone is about 250 KB. Retrieve selectively:

```bash
node scripts/nestjs-docs-search.mjs "transaction typeorm" --project .     # ranked chapters + matching headings
node scripts/nestjs-docs-search.mjs --outline data/typeorm.md --version v12  # headings with sizes
node scripts/nestjs-docs-search.mjs --read data/typeorm.md --section "Transactions" --version v12
```

Without Node, `grep -rn` over `<version>/content/` and reading the one section you need works too.

When you cite these docs, cite the public URL from `index.json` (for example `https://docs.nestjs.com/fundamentals/testing`) and say which version you used.

## Updating

```bash
node scripts/nestjs-docs-sync.mjs --dry-run                       # what would change at the pinned commits
node scripts/nestjs-docs-sync.mjs --version v12 --ref master --dry-run   # what changed upstream since the pin
node scripts/nestjs-docs-sync.mjs --version v12 --ref master       # advance and re-pin v12
node scripts/nestjs-docs-sync.mjs --check                          # offline integrity check (CI)
```

Review the diff, run `node --test tests/`, then commit the snapshot, `sources.json`, and `MANIFEST.md` together. Skills that cite a chapter that was moved or deleted fail `tests/skills.test.mjs`, which tells you which skill to update.
