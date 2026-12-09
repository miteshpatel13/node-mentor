// Skill and agent metadata, structure, duplicates, and documentation references.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { DOCS_ROOT, loadSources, parseHeadings } from '../scripts/lib/nestjs-docs.mjs';
import {
  REQUIRED_SECTIONS, agents, docRefs, h2s, isStandardSkill, section, skills,
} from './lib/plugin-files.mjs';

const all = skills();
const sources = loadSources();

test('every skill directory has a SKILL.md with name matching the directory and a description', () => {
  for (const s of all) {
    assert.ok(s.text, `${s.dir}: missing SKILL.md`);
    assert.ok(s.fm, `${s.dir}: missing frontmatter`);
    assert.equal(s.fm.name, s.dir, `${s.dir}: frontmatter name "${s.fm.name}" must equal directory`);
    assert.ok(s.fm.description && s.fm.description.length >= 40, `${s.dir}: description missing or too short`);
    assert.ok(s.fm.description.length <= 1024, `${s.dir}: description over 1024 characters`);
  }
});

test('agents have name and description frontmatter', () => {
  for (const a of agents()) {
    assert.ok(a.fm, `${a.file}: missing frontmatter`);
    assert.equal(a.fm.name, a.name, `${a.file}: name must equal file name`);
    assert.ok(a.fm.description, `${a.file}: missing description`);
  }
});

test('no duplicate skill or agent names', () => {
  const names = [...all.map((s) => s.fm?.name), ...agents().map((a) => a.fm?.name)];
  const dupes = names.filter((n, i) => names.indexOf(n) !== i);
  assert.deepEqual(dupes, [], `duplicate names: ${dupes.join(', ')}`);
});

test('NestJS skills have every required section, in order', () => {
  const nest = all.filter((s) => isStandardSkill(s.dir));
  assert.ok(nest.length >= 7, `expected the 7 NestJS skills, found ${nest.length}`);
  for (const s of nest) {
    const present = h2s(s.text).filter((h) => REQUIRED_SECTIONS.includes(h));
    assert.deepEqual(present, REQUIRED_SECTIONS, `${s.dir}: sections must be ${REQUIRED_SECTIONS.join(' > ')}`);
    for (const title of REQUIRED_SECTIONS) {
      assert.ok(section(s.text, title).trim().length > 0, `${s.dir}: section "${title}" is empty`);
    }
    assert.match(section(s.text, 'Scope'), /\*\*In scope:?\*\*/, `${s.dir}: Scope needs an In scope list`);
    assert.match(section(s.text, 'Scope'), /\*\*Out of scope:?\*\*/, `${s.dir}: Scope needs an Out of scope list`);
  }
});

test('NestJS skills cite at least one chapter of the default docs version', () => {
  const def = Object.entries(sources.versions).find(([, v]) => v.default)[0];
  for (const s of all.filter((x) => isStandardSkill(x.dir))) {
    assert.ok(docRefs(section(s.text, 'Official Documentation')).some((r) => r.version === def),
      `${s.dir}: Official Documentation must reference ${def} chapters`);
  }
});

test('every documentation reference in skills, agents and docs resolves to a vendored chapter and heading', () => {
  const files = [
    ...all.map((s) => s.file),
    ...agents().map((a) => a.file),
    join(DOCS_ROOT, '..', '..', '..', 'docs', 'skill-standard.md'),
  ].filter(existsSync);
  const problems = [];
  const headingCache = new Map();
  for (const file of files) {
    for (const ref of docRefs(readFileSync(file, 'utf8'))) {
      if (file.endsWith('skill-standard.md')) continue; // the standard shows the syntax with examples
      if (!sources.versions[ref.version]) { problems.push(`${file}: ${ref.raw} unknown version`); continue; }
      const chapter = join(DOCS_ROOT, ref.version, 'content', ref.path);
      if (!existsSync(chapter)) { problems.push(`${file}: ${ref.raw} chapter not found`); continue; }
      if (ref.heading) {
        if (!headingCache.has(chapter)) headingCache.set(chapter, parseHeadings(readFileSync(chapter, 'utf8')).map((h) => h.text));
        if (!headingCache.get(chapter).includes(ref.heading)) problems.push(`${file}: ${ref.raw} heading not found`);
      }
    }
  }
  assert.deepEqual(problems, [], `unresolved documentation references:\n${problems.join('\n')}`);
});

test('Related Skills sections only name skills or agents that exist', () => {
  const known = new Set([...all.map((s) => s.dir), ...agents().map((a) => a.name)]);
  for (const s of all.filter((x) => isStandardSkill(x.dir))) {
    const names = [...section(s.text, 'Related Skills').matchAll(/`([a-z][a-z0-9-]+)`/g)].map((m) => m[1]);
    for (const n of names) assert.ok(known.has(n), `${s.dir}: Related Skills names unknown skill "${n}"`);
  }
});

test('skills reference retrieval tooling that exists', () => {
  for (const s of all.filter((x) => isStandardSkill(x.dir))) {
    if (s.text.includes('nestjs-docs-search.mjs')) {
      assert.ok(existsSync(join(DOCS_ROOT, '..', '..', '..', 'scripts', 'nestjs-docs-search.mjs')));
    }
  }
});
