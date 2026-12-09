// Plugin packaging, independent operation, and combined operation with engineering-mentor.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { PLUGIN_ROOT, agents, frontmatter, skills } from './lib/plugin-files.mjs';

const manifest = JSON.parse(readFileSync(join(PLUGIN_ROOT, '.claude-plugin', 'plugin.json'), 'utf8'));
// Fields this plugin uses, all documented Claude Code plugin manifest fields. Anything else
// should be a deliberate, documented addition, not speculative metadata.
const ALLOWED_KEYS = new Set(['name', 'description', 'version', 'author', 'homepage', 'repository', 'license', 'keywords']);

test('plugin.json: required fields, semver version, only known keys', () => {
  assert.equal(manifest.name, 'node-mentor');
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
  assert.ok(manifest.description.length > 40);
  const unknown = Object.keys(manifest).filter((k) => !ALLOWED_KEYS.has(k));
  assert.deepEqual(unknown, [], `unexpected manifest keys: ${unknown.join(', ')}`);
});

test('.claude-plugin/ contains only plugin.json', () => {
  assert.deepEqual(readdirSync(join(PLUGIN_ROOT, '.claude-plugin')), ['plugin.json']);
});

test('hooks.json commands point at scripts that exist', () => {
  const hooks = JSON.parse(readFileSync(join(PLUGIN_ROOT, 'hooks', 'hooks.json'), 'utf8')).hooks;
  for (const entries of Object.values(hooks)) {
    for (const e of entries) {
      for (const h of e.hooks) {
        const m = /\$\{CLAUDE_PLUGIN_ROOT\}\/([^"\s]+)/.exec(h.command);
        assert.ok(m, `hook command without plugin-root path: ${h.command}`);
        assert.ok(existsSync(join(PLUGIN_ROOT, m[1])), `missing hook script ${m[1]}`);
      }
    }
  }
});

test('eval cases have a prompt and at least one grader', () => {
  const dir = join(PLUGIN_ROOT, 'evals');
  for (const c of readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory() && d.name !== 'results')) {
    assert.ok(existsSync(join(dir, c.name, 'prompt.md')), `${c.name}: missing prompt.md`);
    const g = join(dir, c.name, 'graders');
    assert.ok(existsSync(g) && readdirSync(g).some((f) => f.endsWith('.md')), `${c.name}: missing graders`);
  }
});

// ---- Independent operation ------------------------------------------------------------

test('standalone: no plugin dependency is declared', () => {
  assert.equal(manifest.dependencies, undefined, 'node-mentor must install without engineering-mentor');
});

test('standalone: every file that references engineering-mentor states a fallback for when it is not installed', () => {
  const files = [
    ...skills().map((s) => s.file),
    ...agents().map((a) => a.file),
    join(PLUGIN_ROOT, 'README.md'),
  ];
  for (const f of files) {
    const text = readFileSync(f, 'utf8');
    if (!/engineering-mentor:/.test(text)) continue;
    assert.match(text, /\binstalled\b/i, `${f}: references engineering-mentor skills without saying what to do when it is not installed`);
  }
});

test('standalone: every skill the plugin needs is shipped inside the plugin (no node-mentor:* reference to a missing skill or agent)', () => {
  const known = new Set([...skills().map((s) => s.dir), ...agents().map((a) => a.name)]);
  for (const f of [...skills().map((s) => s.file), ...agents().map((a) => a.file), join(PLUGIN_ROOT, 'README.md')]) {
    for (const m of readFileSync(f, 'utf8').matchAll(/node-mentor:([a-z][a-z0-9-]+)/g)) {
      assert.ok(known.has(m[1]), `${f}: node-mentor:${m[1]} does not exist`);
    }
  }
});

// ---- Combined operation (runs when engineering-mentor is available) --------------------

const emDir = resolve(process.env.ENGINEERING_MENTOR_DIR ?? join(PLUGIN_ROOT, '..', 'engineering-mentor'));
const emAvailable = existsSync(join(emDir, '.claude-plugin', 'plugin.json'));

test('combined: every engineering-mentor:<skill> node-mentor calls exists in engineering-mentor', { skip: !emAvailable && 'engineering-mentor not found (set ENGINEERING_MENTOR_DIR)' }, () => {
  const emSkills = new Set(readdirSync(join(emDir, 'skills'), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name));
  const emAgents = existsSync(join(emDir, 'agents')) ? readdirSync(join(emDir, 'agents')).map((f) => f.replace(/\.md$/, '')) : [];
  for (const a of emAgents) emSkills.add(a);
  const missing = [];
  for (const f of [...skills().map((s) => s.file), ...agents().map((a) => a.file), join(PLUGIN_ROOT, 'README.md')]) {
    for (const m of readFileSync(f, 'utf8').matchAll(/engineering-mentor:([a-z][a-z0-9-]+)/g)) {
      if (!emSkills.has(m[1])) missing.push(`${f}: engineering-mentor:${m[1]}`);
    }
  }
  assert.deepEqual(missing, []);
});

test('combined: engineering-mentor declares no dependency on node-mentor and names only node-mentor skills that exist', { skip: !emAvailable && 'engineering-mentor not found' }, () => {
  const emManifest = JSON.parse(readFileSync(join(emDir, '.claude-plugin', 'plugin.json'), 'utf8'));
  assert.equal(emManifest.dependencies, undefined, 'no circular dependency');
  const doc = join(emDir, 'docs', 'integrations', 'stack-specialists.md');
  assert.ok(existsSync(doc), 'engineering-mentor documents the specialist integration');
  const known = new Set(skills().map((s) => s.dir));
  for (const m of readFileSync(doc, 'utf8').matchAll(/`(nestjs[a-z0-9-]*)`/g)) {
    assert.ok(known.has(m[1]), `stack-specialists.md names node-mentor skill ${m[1]} which does not exist`);
  }
  assert.ok(!existsSync(join(emDir, 'context', 'official-documentation')), 'no duplicated framework docs in engineering-mentor');
});

test('combined: no skill name collides across the two plugins in an unexpected way', { skip: !emAvailable && 'engineering-mentor not found' }, () => {
  // Plugin skills are namespaced, so collisions are legal; the two shared names are deliberate Node editions.
  const emSkills = new Set(readdirSync(join(emDir, 'skills'), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name));
  const shared = skills().map((s) => s.dir).filter((n) => emSkills.has(n)).sort();
  assert.deepEqual(shared, ['algorithm-complexity', 'complex-thinking-capacity']);
  for (const n of shared) {
    const fm = frontmatter(readFileSync(join(PLUGIN_ROOT, 'skills', n, 'SKILL.md'), 'utf8'));
    assert.match(fm.description, /Node|TypeScript/, `${n}: node-mentor edition must be clearly Node-specific`);
  }
});

test('combined: node-mentor passes engineering-mentor\'s Claude Code packaging validator', { skip: !emAvailable && 'engineering-mentor not found' }, async () => {
  const { spawnSync } = await import('node:child_process');
  const r = spawnSync('python3', [join(emDir, 'scripts', 'validate_claude_plugin.py'), PLUGIN_ROOT], { encoding: 'utf8' });
  if (r.error?.code === 'ENOENT') return; // python3 not installed: nothing to run
  assert.equal(r.status, 0, r.stdout + r.stderr);
});
