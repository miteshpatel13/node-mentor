// Integrity of the vendored official NestJS documentation.
// Offline by default. Set NESTJS_DOCS_ONLINE=1 to also compare each snapshot
// against the upstream tree at its pinned commit (needs git + network).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  DOCS_ROOT, internalLinks, listFiles, loadSources, parseHeadings, resolveLink,
} from '../scripts/lib/nestjs-docs.mjs';
import { verifyVersionDir } from '../scripts/nestjs-docs-sync.mjs';

const sources = loadSources();
const versions = Object.keys(sources.versions);
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));

test('sources.json declares the official repository, MIT license, and one default version', () => {
  assert.equal(sources.repository, 'https://github.com/nestjs/docs.nestjs.com');
  assert.equal(sources.license, 'MIT');
  assert.ok(sources.attribution, 'attribution text is required');
  assert.equal(Object.values(sources.versions).filter((v) => v.default).length, 1);
  for (const [k, v] of Object.entries(sources.versions)) {
    assert.match(v.pinnedCommit ?? '', /^[0-9a-f]{40}$/, `${k}: pinnedCommit must be a full SHA`);
    assert.ok(Number.isInteger(v.nestMajor), `${k}: nestMajor`);
  }
});

test('attribution files are present: upstream MIT LICENSE, README, MANIFEST', () => {
  assert.match(readFileSync(join(DOCS_ROOT, 'LICENSE'), 'utf8'), /MIT License/);
  assert.match(readFileSync(join(DOCS_ROOT, 'README.md'), 'utf8'), /MIT License/);
  const manifestMd = readFileSync(join(DOCS_ROOT, 'MANIFEST.md'), 'utf8');
  for (const k of versions) assert.ok(manifestMd.includes(sources.versions[k].pinnedCommit.slice(0, 12)), `MANIFEST.md lists ${k} commit`);
});

for (const key of versions) {
  const dir = join(DOCS_ROOT, key);

  test(`${key}: every vendored file matches its manifest hash; no missing or extra files`, () => {
    assert.deepEqual(verifyVersionDir(dir), []);
  });

  test(`${key}: manifest commit equals the pin in sources.json`, () => {
    const m = readJson(join(dir, 'manifest.json'));
    assert.equal(m.commit, sources.versions[key].pinnedCommit);
    assert.equal(m.nestMajor, sources.versions[key].nestMajor);
    assert.equal(m.repository, sources.repository);
  });

  test(`${key}: only upstream Markdown lives under content/ (no Mentor-authored files)`, () => {
    const files = listFiles(join(dir, 'content'));
    assert.ok(files.length > 100, `${key}: expected a full snapshot, found ${files.length} files`);
    assert.deepEqual(files.filter((f) => !f.endsWith('.md')), []);
    const m = readJson(join(dir, 'manifest.json'));
    assert.equal(files.length, m.stats.files);
    const cats = Object.values(m.stats.categories).reduce((a, b) => a + b, 0);
    assert.equal(cats, m.stats.files, 'category counts add up to the file count');
  });

  test(`${key}: index entries match content (titles, headings, URLs)`, () => {
    const index = readJson(join(dir, 'index.json'));
    const m = readJson(join(dir, 'manifest.json'));
    assert.equal(index.commit, m.commit);
    for (const e of index.entries) {
      const text = readFileSync(join(dir, 'content', e.path), 'utf8');
      assert.deepEqual(e.headings, parseHeadings(text), `${e.path}: stale headings`);
      assert.match(e.url, /^https:\/\/docs\.nestjs\.com(\/|$)/);
    }
  });

  test(`${key}: internal links match the recorded upstream link report`, () => {
    // Recompute to detect drift between content and manifest; upstream-broken links
    // are recorded (we never edit vendored files), Mentor-authored links are tested elsewhere.
    const m = readJson(join(dir, 'manifest.json'));
    const set = new Set(Object.keys(m.files));
    const unresolved = [];
    let total = 0;
    for (const rel of Object.keys(m.files)) {
      for (const l of internalLinks(readFileSync(join(dir, 'content', rel), 'utf8'))) {
        total++;
        if (!resolveLink(l.path, set, m.routes)) unresolved.push({ from: rel, link: l.path + l.anchor });
      }
    }
    assert.equal(total, m.upstreamLinks.total);
    assert.deepEqual(unresolved, m.upstreamLinks.unresolved);
    assert.ok(unresolved.length / Math.max(total, 1) < 0.02, `${key}: more than 2% of upstream links unresolved — check the route map`);
  });
}

test('route map resolves renamed chapters to their public URLs (v12)', () => {
  if (!sources.versions.v12) return;
  const m = readJson(join(DOCS_ROOT, 'v12', 'manifest.json'));
  assert.equal(m.routes['/providers'], 'components.md');
  assert.equal(m.routes['/fundamentals/testing'], 'fundamentals/unit-testing.md');
  assert.equal(m.routes['/fundamentals/custom-providers'], 'fundamentals/dependency-injection.md');
  const idx = readJson(join(DOCS_ROOT, 'v12', 'index.json'));
  assert.equal(idx.entries.find((e) => e.path === 'components.md').url, 'https://docs.nestjs.com/providers');
});

test('upstream completeness at the pinned commits (NESTJS_DOCS_ONLINE=1)', { skip: !process.env.NESTJS_DOCS_ONLINE }, () => {
  for (const key of versions) {
    const tmp = mkdtempSync(join(tmpdir(), 'nestjs-online-'));
    try {
      const git = (...a) => execFileSync('git', a, { cwd: tmp, encoding: 'utf8' });
      git('init', '-q');
      git('fetch', '-q', '--depth', '1', sources.repository, sources.versions[key].pinnedCommit);
      const upstream = git('ls-tree', '-r', '--name-only', 'FETCH_HEAD', 'content')
        .split('\n').filter((p) => p.endsWith('.md')).map((p) => p.replace(/^content\//, '')).sort();
      const m = readJson(join(DOCS_ROOT, key, 'manifest.json'));
      assert.deepEqual(Object.keys(m.files).sort(), upstream, `${key}: snapshot differs from upstream inventory`);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }
});

test('no stray staging or backup directories are left behind', () => {
  for (const name of existsSync(DOCS_ROOT) ? listFiles(DOCS_ROOT).map((p) => p.split('/')[0]) : []) {
    assert.ok(!name.startsWith('.staging-') && !name.startsWith('.backup-'), `leftover ${name}; delete it`);
  }
});
