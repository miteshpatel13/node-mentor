#!/usr/bin/env node
// Search and read the vendored official NestJS documentation without loading
// all of it. Node built-ins only.
//
//   node scripts/nestjs-docs-search.mjs "typeorm transaction" --project .
//   node scripts/nestjs-docs-search.mjs --outline security/authentication.md
//   node scripts/nestjs-docs-search.mjs --read data/typeorm.md --section "Transactions"
//   node scripts/nestjs-docs-search.mjs --list reliability
//
// Version: --version v11|v12, or --project <dir> to match the project's
// @nestjs/core major; otherwise the default version in sources.json.
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DOCS_ROOT, defaultVersion, detectNestMajor, extractSection, loadSources, parseHeadings, versionForMajor,
} from './lib/nestjs-docs.mjs';

const USAGE = `Usage:
  nestjs-docs-search.mjs <query words...> [--limit N] [--json]
  nestjs-docs-search.mjs --outline <chapter.md>
  nestjs-docs-search.mjs --read <chapter.md> [--section <heading>] [--full]
  nestjs-docs-search.mjs --list [category]
Common: --version <v11|v12> | --project <dir>   (default: version matching nothing -> sources.json default)
        --docs-root <dir>`;

const LARGE = 40 * 1024;
const STOP = new Set(['a', 'an', 'and', 'the', 'to', 'in', 'of', 'for', 'on', 'with', 'how', 'do', 'i', 'is', 'my', 'nest', 'nestjs', 'use', 'using', 'what', 'when', 'why', 'can', 'it', 'be', 'from', 'or']);

/** Light stemmer: plural/singular folding only, so "queues" matches "queue". */
export function stem(w) {
  if (w.length > 4 && w.endsWith('ies')) return `${w.slice(0, -3)}y`;
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
  return w;
}

function words(s) {
  return s.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length > 1);
}

export function tokenize(s) {
  return [...new Set(words(s).filter((t) => !STOP.has(t)).map(stem))];
}

// Per-version cache of term frequencies so repeated searches in one process are cheap.
const corpusCache = new Map();
function corpus(docsRoot, key, index) {
  const ck = `${docsRoot}:${key}`;
  if (corpusCache.has(ck)) return corpusCache.get(ck);
  const docs = index.entries.map((e) => {
    const tf = new Map();
    let len = 0;
    for (const w of words(readFileSync(join(docsRoot, key, 'content', e.path), 'utf8'))) {
      const s = stem(w);
      tf.set(s, (tf.get(s) ?? 0) + 1);
      len++;
    }
    return { e, tf, len };
  });
  const avgLen = docs.reduce((n, d) => n + d.len, 0) / docs.length;
  const c = { docs, avgLen };
  corpusCache.set(ck, c);
  return c;
}

function parseArgs(argv) {
  const a = { query: [], limit: 8, json: false, version: null, project: null, outline: null, read: null, section: null, full: false, list: null, docsRoot: DOCS_ROOT };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    const val = () => { const v = argv[++i]; if (v === undefined) throw new Error(`${k} needs a value`); return v; };
    if (k === '--limit') a.limit = Number(val());
    else if (k === '--json') a.json = true;
    else if (k === '--version') a.version = val();
    else if (k === '--project') a.project = resolve(val());
    else if (k === '--outline') a.outline = val();
    else if (k === '--read') a.read = val();
    else if (k === '--section') a.section = val();
    else if (k === '--full') a.full = true;
    else if (k === '--list') a.list = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : '';
    else if (k === '--docs-root') a.docsRoot = resolve(val());
    else if (k === '-h' || k === '--help') { console.log(USAGE); process.exit(0); }
    else if (k.startsWith('--')) throw new Error(`unknown option ${k}\n${USAGE}`);
    else a.query.push(k);
  }
  return a;
}

/** Pick the docs version: explicit > project's @nestjs/core major > default. */
export function chooseVersion(sources, { version, project }) {
  if (version) {
    if (!sources.versions[version]) throw new Error(`unknown version ${version}; vendored: ${Object.keys(sources.versions).join(', ')}`);
    return { key: version, reason: 'requested' };
  }
  const def = defaultVersion(sources);
  if (project) {
    const det = detectNestMajor(project);
    if (!det) return { key: def, reason: `no @nestjs/core found in ${project}; using default ${def}` };
    const exact = versionForMajor(sources, det.major);
    if (exact) return { key: exact, reason: `${det.source}` };
    const majors = Object.values(sources.versions).map((v) => v.nestMajor);
    const older = det.major < Math.min(...majors);
    const key = older ? versionForMajor(sources, Math.min(...majors)) : def;
    return { key, reason: `${det.source}: Nest ${det.major} not vendored; using ${key} (${older ? 'newer than the project: check the migration guides' : 'closest'})`, mismatch: true };
  }
  return { key: def, reason: 'default' };
}

function loadIndex(docsRoot, key) {
  const f = join(docsRoot, key, 'index.json');
  if (!existsSync(f)) throw new Error(`${key} is not synced (missing ${f}); run scripts/nestjs-docs-sync.mjs`);
  return JSON.parse(readFileSync(f, 'utf8'));
}

function chapterPath(docsRoot, key, rel) {
  const clean = rel.replace(/^\/+/, '').replace(/^content\//, '');
  const p = join(docsRoot, key, 'content', clean.endsWith('.md') ? clean : `${clean}.md`);
  if (!resolve(p).startsWith(resolve(docsRoot, key, 'content'))) throw new Error('path escapes the docs directory');
  if (!existsSync(p)) throw new Error(`no chapter ${rel} in ${key} (try --list or a search)`);
  return p;
}

export function search(docsRoot, key, query, limit = 8) {
  const index = loadIndex(docsRoot, key);
  const tokens = tokenize(query);
  if (!tokens.length) return { tokens, results: [] };
  // BM25 over chapter bodies plus field boosts for title, path, headings and summary.
  const { docs, avgLen } = corpus(docsRoot, key, index);
  const N = docs.length;
  const k1 = 1.2;
  const b = 0.75;
  const idf = Object.fromEntries(tokens.map((t) => {
    const df = docs.filter((d) => d.tf.has(t)).length;
    return [t, Math.log(1 + (N - df + 0.5) / (df + 0.5))];
  }));
  const has = (text, t) => tokenize(text).includes(t);
  const results = [];
  for (const { e, tf, len } of docs) {
    let score = 0;
    let matched = 0;
    const headingHits = new Map();
    for (const t of tokens) {
      const f = tf.get(t) ?? 0;
      let s = idf[t] * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * len) / avgLen)));
      if (has(e.title, t)) s += 3 * idf[t];
      if (has(e.path.replace(/\.md$/, ''), t)) s += 2 * idf[t];
      if (has(e.summary, t)) s += idf[t];
      let hcount = 0;
      for (const h of e.headings.slice(1)) {
        if (has(h.text, t)) { hcount++; headingHits.set(h, (headingHits.get(h) ?? 0) + 1); }
      }
      s += Math.min(3, hcount) * 0.7 * idf[t];
      if (f || s) matched++;
      score += s;
    }
    if (!matched) continue;
    score *= (matched / tokens.length) ** 2;
    const sections = [...headingHits.entries()].sort((a, b) => b[1] - a[1] || a[0].line - b[0].line).slice(0, 3)
      .map(([h]) => ({ text: h.text, line: h.line }));
    results.push({ score: Math.round(score * 10) / 10, path: e.path, url: e.url, title: e.title, kb: Math.round(e.bytes / 1024), sections });
  }
  results.sort((a, b) => b.score - a.score);
  return { tokens, results: results.slice(0, limit) };
}

function outline(text) {
  const hs = parseHeadings(text);
  const lines = text.split('\n');
  return hs.map((h, i) => {
    const next = hs.slice(i + 1).find((n) => n.level <= h.level);
    const end = next ? next.line - 1 : lines.length;
    const bytes = Buffer.byteLength(lines.slice(h.line - 1, end).join('\n'));
    return { ...h, bytes };
  });
}

function main() {
  const a = parseArgs(process.argv.slice(2));
  const sources = loadSources(a.docsRoot);
  const v = chooseVersion(sources, a);
  const header = `[NestJS docs ${v.key} @ ${sources.versions[v.key].pinnedCommit?.slice(0, 12)} — ${v.reason}]`;

  if (a.list !== null) {
    const idx = loadIndex(a.docsRoot, v.key);
    console.log(header);
    for (const e of idx.entries.filter((x) => !a.list || x.category === a.list)) {
      console.log(`${e.path.padEnd(48)} ${String(Math.round(e.bytes / 1024)).padStart(4)} KB  ${e.title}`);
    }
    return 0;
  }
  if (a.outline) {
    const text = readFileSync(chapterPath(a.docsRoot, v.key, a.outline), 'utf8');
    console.log(header);
    for (const h of outline(text)) console.log(`${'  '.repeat(Math.max(0, h.level - 3))}${h.text}  (line ${h.line}, ${(h.bytes / 1024).toFixed(1)} KB)`);
    return 0;
  }
  if (a.read) {
    const p = chapterPath(a.docsRoot, v.key, a.read);
    const text = readFileSync(p, 'utf8');
    const entry = loadIndex(a.docsRoot, v.key).entries.find((e) => p.endsWith(e.path));
    console.log(`${header}\n[source: ${entry?.url ?? a.read}]`);
    if (a.section) {
      const s = extractSection(text, a.section);
      if (!s) { console.error(`no heading matching "${a.section}"; headings:\n${outline(text).map((h) => `  ${h.text}`).join('\n')}`); return 1; }
      console.log(s);
      return 0;
    }
    if (Buffer.byteLength(text) > LARGE && !a.full) {
      console.log(`Chapter is ${(Buffer.byteLength(text) / 1024).toFixed(0)} KB; read one section with --section "<heading>" (or --full). Outline:`);
      for (const h of outline(text)) console.log(`${'  '.repeat(Math.max(0, h.level - 3))}${h.text}  (${(h.bytes / 1024).toFixed(1)} KB)`);
      return 0;
    }
    console.log(text);
    return 0;
  }
  if (!a.query.length) { console.log(USAGE); return 1; }
  const { tokens, results } = search(a.docsRoot, v.key, a.query.join(' '), a.limit);
  if (a.json) { console.log(JSON.stringify({ version: v.key, reason: v.reason, tokens, results }, null, 2)); return 0; }
  console.log(header);
  if (!results.length) { console.log(`no matches for: ${tokens.join(' ')}`); return 1; }
  for (const [i, r] of results.entries()) {
    console.log(`${i + 1}. ${r.path}  (${r.kb} KB, score ${r.score})  ${r.title}\n   ${r.url}`);
    for (const s of r.sections) console.log(`   - ${s.text}  (line ${s.line})`);
  }
  console.log('\nNext: --outline <path> or --read <path> --section "<heading>"');
  return 0;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  try { process.exitCode = main(); } catch (e) { console.error(`error: ${e.message}`); process.exitCode = 2; }
}
