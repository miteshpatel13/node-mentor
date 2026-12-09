// Retrieval quality and safety of scripts/nestjs-docs-search.mjs against the vendored docs.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { DOCS_ROOT, PLUGIN_ROOT, loadSources } from '../scripts/lib/nestjs-docs.mjs';
import { chooseVersion, search, stem, tokenize } from '../scripts/nestjs-docs-search.mjs';

const SEARCH = join(PLUGIN_ROOT, 'scripts', 'nestjs-docs-search.mjs');
const run = (...args) => spawnSync(process.execPath, [SEARCH, ...args], { encoding: 'utf8' });
const sources = loadSources();

// The representative tasks this plugin must support, mapped to the chapter that must rank top 3.
const EXPECT_V12 = [
  ['typeorm transaction', 'data/typeorm.md'],
  ["Nest can't resolve dependencies", 'faq/errors.md'],
  ['circular dependency', 'fundamentals/circular-dependency.md'],
  ['redis cache', 'data/caching.md'],
  ['bullmq queue job retry', 'application/queues.md'],
  ['rate limiting', 'security/rate-limiting.md'],
  ['socket.io gateway', 'websockets/gateways.md'],
  ['health check', 'reliability/terminus.md'],
  ['injection scope request', 'fundamentals/provider-scopes.md'],
  ['validation pipe', 'application/validation.md'],
  ['exception filter', 'exception-filters.md'],
  ['configuration env', 'application/configuration.md'],
  ['shutdown hooks', 'fundamentals/lifecycle-events.md'],
];
const EXPECT_V11 = [
  ['queues', 'techniques/queues.md'],
  ['guards', 'guards.md'],
  ['typeorm transaction', 'techniques/sql.md'],
];

test('tokenizer folds plurals and drops stop words', () => {
  assert.equal(stem('queues'), 'queue');
  assert.equal(stem('dependencies'), 'dependency');
  assert.equal(stem('class'), 'class');
  assert.deepEqual(tokenize('How do I use the NestJS queues?'), ['queue']);
});

for (const [q, expected] of EXPECT_V12) {
  test(`v12: "${q}" ranks ${expected} in the top 3`, () => {
    const top = search(DOCS_ROOT, 'v12', q, 3).results.map((r) => r.path);
    assert.ok(top.includes(expected), `top 3 for "${q}": ${top.join(', ')}`);
  });
}
for (const [q, expected] of EXPECT_V11) {
  test(`v11: "${q}" ranks ${expected} in the top 3`, () => {
    const top = search(DOCS_ROOT, 'v11', q, 3).results.map((r) => r.path);
    assert.ok(top.includes(expected), `top 3 for "${q}": ${top.join(', ')}`);
  });
}

test('version selection: explicit, by project @nestjs/core major, older majors map to the oldest vendored version, default otherwise', () => {
  const dir = mkdtempSync(join(tmpdir(), 'nm-search-'));
  try {
    assert.equal(chooseVersion(sources, { version: 'v11' }).key, 'v11');
    assert.equal(chooseVersion(sources, {}).key, 'v12');
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ dependencies: { '@nestjs/core': '^11.1.3' } }));
    assert.equal(chooseVersion(sources, { project: dir }).key, 'v11');
    mkdirSync(join(dir, 'node_modules', '@nestjs', 'core'), { recursive: true });
    writeFileSync(join(dir, 'node_modules', '@nestjs', 'core', 'package.json'), JSON.stringify({ version: '10.4.15' }));
    const old = chooseVersion(sources, { project: dir });
    assert.equal(old.key, 'v11', 'installed version wins over the range; Nest 10 maps to v11');
    assert.ok(old.mismatch);
    assert.throws(() => chooseVersion(sources, { version: 'v9' }), /unknown version/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('--read --section returns only that section, with the source URL', () => {
  const r = run('--read', 'data/typeorm.md', '--section', 'TypeORM Transactions', '--version', 'v12');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /\[source: https:\/\/docs\.nestjs\.com\/data\/typeorm\]/);
  assert.match(r.stdout, /#### TypeORM Transactions/);
  assert.doesNotMatch(r.stdout, /#### Subscribers/, 'stops at the next sibling heading');
});

test('large chapters print an outline instead of the full text unless --full', () => {
  const r = run('--read', 'security/authentication.md', '--version', 'v12');
  assert.equal(r.status, 0);
  assert.match(r.stdout, /read one section with --section/);
  assert.ok(r.stdout.length < 20000, 'outline output stays small');
});

test('path traversal outside the docs directory is rejected', () => {
  const r = run('--read', '../../../../package.json', '--version', 'v12');
  assert.notEqual(r.status, 0);
});

test('unknown chapter and empty query fail cleanly', () => {
  assert.equal(run('--read', 'nope/missing.md').status, 2);
  assert.equal(run('--version', 'v12').status, 1);
});
