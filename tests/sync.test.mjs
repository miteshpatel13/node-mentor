// End-to-end tests for scripts/nestjs-docs-sync.mjs against a local fixture
// repository (no network): first sync, dry run, incremental update with
// added/modified/deleted chapters, pinning, --check, tamper detection,
// failure recovery, and write isolation.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { PLUGIN_ROOT, listFiles } from '../scripts/lib/nestjs-docs.mjs';

const SYNC = join(PLUGIN_ROOT, 'scripts', 'nestjs-docs-sync.mjs');
let work;
let upstream;
let pluginCopy;
let docsRoot;
let commitA;
let commitB;

const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.email=t@example.com', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8' }).trim();
const write = (root, rel, text) => { mkdirSync(dirname(join(root, rel)), { recursive: true }); writeFileSync(join(root, rel), text); };
const sync = (...args) => spawnSync(process.execPath, [SYNC, '--docs-root', docsRoot, ...args], { encoding: 'utf8' });
const manifest = () => JSON.parse(readFileSync(join(docsRoot, 'vt', 'manifest.json'), 'utf8'));
const sourcesJson = () => JSON.parse(readFileSync(join(docsRoot, 'sources.json'), 'utf8'));

before(() => {
  work = mkdtempSync(join(tmpdir(), 'nm-sync-test-'));
  upstream = join(work, 'upstream');
  mkdirSync(upstream);
  git(upstream, 'init', '-q', '-b', 'main');
  write(upstream, 'LICENSE', '(The MIT License)\n\nCopyright (c) fixture\n');
  write(upstream, 'content/introduction.md', '### Introduction\n\nThe fixture intro page. See [basics](/guide) and [old](/guide/old).\n');
  write(upstream, 'content/guide/basics.md', '### Basics\n\nBasics first sentence.\n\n#### Section A\n\nText A.\n\n```ts\n#### not a heading\n```\n');
  write(upstream, 'content/guide/old.md', '### Old\n\nThis page will be deleted.\n');
  write(upstream, 'content/discover/data.json', '{"site":"data"}\n');
  write(upstream, 'src/app/app.routes.ts', [
    "import { BasicsComponent } from './homepage/pages/guide/basics/basics.component';",
    "import { OldComponent } from './homepage/pages/guide/old/old.component';",
    'export const routes = [',
    "  { path: 'guide', component: BasicsComponent },",
    "  { path: 'guide/old', component: OldComponent },",
    "  { path: 'getting-started', redirectTo: 'guide' },",
    '];',
  ].join('\n'));
  git(upstream, 'add', '-A');
  git(upstream, 'commit', '-q', '-m', 'A');
  commitA = git(upstream, 'rev-parse', 'HEAD');

  // A miniature plugin layout so we can prove the sync never writes outside docs.
  pluginCopy = join(work, 'plugin');
  docsRoot = join(pluginCopy, 'context', 'official-documentation', 'nestjs');
  write(pluginCopy, 'skills/sentinel/SKILL.md', 'mentor-authored, must not change\n');
  write(docsRoot, 'README.md', 'mentor-authored readme\n');
  write(docsRoot, 'sources.json', JSON.stringify({
    repository: upstream, license: 'MIT', attribution: 'fixture',
    versions: { vt: { nestMajor: 99, ref: 'main', default: true } },
  }, null, 2));
});

after(() => rmSync(work, { recursive: true, force: true }));

test('first sync vendors every Markdown chapter, pins the commit, and writes manifest, index, license', () => {
  const r = sync('--version', 'vt', '--ref', 'main');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /\+3 added/);
  assert.deepEqual(listFiles(join(docsRoot, 'vt', 'content')), ['guide/basics.md', 'guide/old.md', 'introduction.md']);
  const m = manifest();
  assert.equal(m.commit, commitA);
  assert.equal(sourcesJson().versions.vt.pinnedCommit, commitA);
  assert.deepEqual(m.excluded.map((e) => e.path), ['discover/data.json']);
  assert.equal(m.routes['/guide'], 'guide/basics.md');
  assert.equal(m.routes['/getting-started'], 'guide/basics.md', 'redirects resolve through the route map');
  assert.deepEqual(m.upstreamLinks.unresolved, []);
  const idx = JSON.parse(readFileSync(join(docsRoot, 'vt', 'index.json'), 'utf8'));
  const basics = idx.entries.find((e) => e.path === 'guide/basics.md');
  assert.equal(basics.url, 'https://docs.nestjs.com/guide');
  assert.deepEqual(basics.headings.map((h) => h.text), ['Basics', 'Section A'], 'headings inside code fences are ignored');
  assert.match(readFileSync(join(docsRoot, 'LICENSE'), 'utf8'), /MIT License/);
  assert.match(readFileSync(join(docsRoot, 'MANIFEST.md'), 'utf8'), new RegExp(commitA.slice(0, 12)));
  assert.equal(readFileSync(join(docsRoot, 'README.md'), 'utf8'), 'mentor-authored readme\n');
});

test('dry run reports added, modified, and deleted chapters and writes nothing', () => {
  write(upstream, 'content/guide/basics.md', '### Basics\n\nBasics changed.\n');
  write(upstream, 'content/guide/new.md', '### New\n\nA new chapter.\n');
  unlinkSync(join(upstream, 'content/guide/old.md'));
  git(upstream, 'add', '-A');
  git(upstream, 'commit', '-q', '-m', 'B');
  commitB = git(upstream, 'rev-parse', 'HEAD');

  const before = readFileSync(join(docsRoot, 'vt', 'manifest.json'), 'utf8');
  const r = sync('--version', 'vt', '--ref', 'main', '--dry-run');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /\+1 added, ~1 modified, -1 deleted/);
  assert.match(r.stdout, /\+ guide\/new\.md/);
  assert.match(r.stdout, /~ guide\/basics\.md/);
  assert.match(r.stdout, /- guide\/old\.md/);
  assert.equal(readFileSync(join(docsRoot, 'vt', 'manifest.json'), 'utf8'), before);
  assert.equal(sourcesJson().versions.vt.pinnedCommit, commitA);
});

test('without --ref the pinned commit is reproduced (upstream changes are not picked up)', () => {
  const r = sync('--version', 'vt');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /up to date/);
  assert.equal(manifest().commit, commitA);
});

test('--ref applies the incremental update and re-pins', () => {
  const r = sync('--version', 'vt', '--ref', 'main');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.deepEqual(listFiles(join(docsRoot, 'vt', 'content')), ['guide/basics.md', 'guide/new.md', 'introduction.md']);
  assert.equal(manifest().commit, commitB);
  assert.equal(sourcesJson().versions.vt.pinnedCommit, commitB);
  assert.equal(sync('--check').status, 0);
});

test('upstream links to removed pages are recorded, not edited', () => {
  const m = manifest();
  assert.deepEqual(m.upstreamLinks.unresolved, [{ from: 'introduction.md', link: '/guide/old' }]);
  assert.match(readFileSync(join(docsRoot, 'vt', 'content', 'introduction.md'), 'utf8'), /\(\/guide\/old\)/);
});

test('--check detects a locally edited vendored file, and a re-sync restores it', () => {
  appendFileSync(join(docsRoot, 'vt', 'content', 'guide', 'new.md'), '\nlocal edit\n');
  const bad = sync('--check');
  assert.equal(bad.status, 1);
  assert.match(bad.stdout, /modified file guide\/new\.md/);
  const fix = sync('--version', 'vt');
  assert.equal(fix.status, 0, fix.stderr);
  assert.equal(sync('--check').status, 0);
});

test('a failed sync exits non-zero and leaves the previous snapshot intact', () => {
  const r = sync('--version', 'vt', '--ref', 'no-such-branch');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /no-such-branch/);
  assert.equal(manifest().commit, commitB);
  assert.equal(sync('--check').status, 0);
  assert.deepEqual(readdirSync(docsRoot).filter((n) => n.startsWith('.staging-') || n.startsWith('.backup-')), []);
});

test('sync never writes outside the docs directory or touches Mentor-authored files', () => {
  assert.equal(readFileSync(join(pluginCopy, 'skills/sentinel/SKILL.md'), 'utf8'), 'mentor-authored, must not change\n');
  assert.deepEqual(listFiles(pluginCopy).filter((p) => !p.startsWith('context/official-documentation/nestjs/')), ['skills/sentinel/SKILL.md']);
  assert.equal(readFileSync(join(docsRoot, 'README.md'), 'utf8'), 'mentor-authored readme\n');
});

test('argument validation: --ref needs a single version; unknown options fail', () => {
  assert.equal(sync('--ref', 'main').status, 2);
  assert.equal(sync('--bogus').status, 2);
  assert.ok(existsSync(join(docsRoot, 'vt', 'manifest.json')));
});
