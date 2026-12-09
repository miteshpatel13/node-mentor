// Helpers shared by the plugin validation tests (no dependencies).
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { PLUGIN_ROOT } from '../../scripts/lib/nestjs-docs.mjs';

export { PLUGIN_ROOT };

/** Minimal YAML frontmatter reader: top-level `key: value` pairs only. */
export function frontmatter(text) {
  const m = /^---\n([\s\S]*?)\n---\n/.exec(text);
  if (!m) return null;
  const out = {};
  for (const line of m[1].split('\n')) {
    const kv = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line);
    if (kv) out[kv[1]] = kv[2].replace(/^["']|["']$/g, '');
  }
  return out;
}

export function skills() {
  const dir = join(PLUGIN_ROOT, 'skills');
  return readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => {
      const file = join(dir, d.name, 'SKILL.md');
      const text = existsSync(file) ? readFileSync(file, 'utf8') : null;
      return { dir: d.name, file, text, fm: text ? frontmatter(text) : null };
    });
}

export function agents() {
  const dir = join(PLUGIN_ROOT, 'agents');
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith('.md')).map((f) => {
    const file = join(dir, f);
    const text = readFileSync(file, 'utf8');
    return { file, name: f.replace(/\.md$/, ''), text, fm: frontmatter(text) };
  });
}

/** `## Heading` titles in document order, ignoring fenced code. */
export function h2s(text) {
  const out = [];
  let fence = false;
  for (const line of text.split('\n')) {
    if (/^\s*```/.test(line)) { fence = !fence; continue; }
    if (!fence && /^## /.test(line)) out.push(line.slice(3).trim());
  }
  return out;
}

/** Body of one `## ` section. */
export function section(text, title) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.trim() === `## ${title}`);
  if (start < 0) return '';
  const end = lines.findIndex((l, i) => i > start && /^## /.test(l));
  return lines.slice(start + 1, end < 0 ? lines.length : end).join('\n');
}

/** Documentation references of the form `v12:path/file.md` or `v12:path/file.md#Heading`. */
export function docRefs(text) {
  return [...text.matchAll(/`(v\d+):([A-Za-z0-9_\-/.]+\.md)(?:#([^`]+))?`/g)]
    .map((m) => ({ version: m[1], path: m[2], heading: m[3] ?? null, raw: m[0] }));
}

export const REQUIRED_SECTIONS = [
  'Purpose', 'Scope', 'When to Use', 'Official Documentation', 'Implementation Guidelines',
  'Production Practices', 'Security', 'Performance', 'Common Mistakes', 'Anti-patterns',
  'Testing', 'Governance', 'Related Skills',
];

/** Skills held to docs/skill-standard.md (the NestJS family). */
export const isStandardSkill = (name) => name === 'nestjs' || name.startsWith('nestjs-');
