// Shared helpers for the vendored official NestJS documentation.
// Used by nestjs-docs-sync.mjs, nestjs-docs-search.mjs and the tests.
// Node built-ins only: the plugin must not need `npm install` to work.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const PLUGIN_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const DOCS_ROOT = join(PLUGIN_ROOT, 'context', 'official-documentation', 'nestjs');
export const SOURCES_FILE = join(DOCS_ROOT, 'sources.json');
export const MANIFEST_SCHEMA_VERSION = 1;
export const INDEX_SCHEMA_VERSION = 1;
export const SITE = 'https://docs.nestjs.com';

export function loadSources(docsRoot = DOCS_ROOT) {
  const file = join(docsRoot, 'sources.json');
  if (!existsSync(file)) throw new Error(`sources.json not found at ${file}`);
  const sources = JSON.parse(readFileSync(file, 'utf8'));
  if (!sources.repository || !sources.versions || typeof sources.versions !== 'object') {
    throw new Error(`${file}: "repository" and "versions" are required`);
  }
  return sources;
}

export function defaultVersion(sources) {
  const entry = Object.entries(sources.versions).find(([, v]) => v.default);
  return entry ? entry[0] : Object.keys(sources.versions)[0];
}

/** Version key (e.g. "v11") for a Nest major, or null if none is vendored. */
export function versionForMajor(sources, major) {
  const entry = Object.entries(sources.versions).find(([, v]) => v.nestMajor === major);
  return entry ? entry[0] : null;
}

/**
 * Detect the @nestjs/core major a project uses: installed package first
 * (exact), then the semver range in package.json. Returns null if unknown.
 */
export function detectNestMajor(projectDir) {
  const installed = join(projectDir, 'node_modules', '@nestjs', 'core', 'package.json');
  try {
    const v = JSON.parse(readFileSync(installed, 'utf8')).version;
    const m = /^(\d+)\./.exec(v);
    if (m) return { major: Number(m[1]), source: `installed @nestjs/core ${v}` };
  } catch { /* not installed */ }
  try {
    const pkg = JSON.parse(readFileSync(join(projectDir, 'package.json'), 'utf8'));
    const range = pkg.dependencies?.['@nestjs/core'] ?? pkg.devDependencies?.['@nestjs/core'];
    const m = range && /(\d+)/.exec(range);
    if (m) return { major: Number(m[1]), source: `package.json range ${range}` };
  } catch { /* no package.json */ }
  return null;
}

export function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

/** All files under dir, as POSIX-style paths relative to dir, sorted. */
export function listFiles(dir) {
  const out = [];
  const walk = (d) => {
    for (const name of readdirSync(d)) {
      const p = join(d, name);
      const st = statSync(p);
      if (st.isDirectory()) walk(p);
      else if (st.isFile()) out.push(relative(dir, p).split(sep).join('/'));
    }
  };
  if (existsSync(dir)) walk(dir);
  return out.sort();
}

/**
 * Headings outside fenced code blocks. NestJS chapters use `###` for the
 * page title and `####`/`#####` for sections.
 */
export function parseHeadings(text) {
  const headings = [];
  let fence = null;
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const f = /^\s*(```+|~~~+)/.exec(line);
    if (f) {
      if (!fence) fence = f[1][0];
      else if (f[1][0] === fence) fence = null;
      continue;
    }
    if (fence) continue;
    const h = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
    if (h) headings.push({ level: h[1].length, text: h[2].trim(), line: i + 1 });
  }
  return headings;
}

/** First prose paragraph's first sentence, for the index. */
export function firstSentence(text) {
  let fence = false;
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (/^(```|~~~)/.test(line)) { fence = !fence; continue; }
    if (fence || !line || line.startsWith('#') || line.startsWith('>') || line.startsWith('<') ||
        line.startsWith('|') || line.startsWith('@@') || line.startsWith('!')) continue;
    const plain = line.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[*_`]/g, '');
    const m = /^(.{20,400}?[.!?])(\s|$)/.exec(plain);
    return (m ? m[1] : plain).slice(0, 400);
  }
  return '';
}

/** Public URL for a content path, using the site's route when known. */
export function docUrl(relPath, fileToRoute = {}) {
  const route = fileToRoute[relPath] ?? `/${relPath.replace(/\.md$/, '')}`;
  return `${SITE}${route === '/' ? '' : route}`;
}

export function categoryOf(relPath) {
  return relPath.includes('/') ? relPath.split('/')[0] : 'overview';
}

/** Internal doc links (`](/path)` or `](/path#anchor)`) in a chapter. */
export function internalLinks(text) {
  const links = [];
  const re = /\]\((\/[A-Za-z0-9_\-/.]*)(#[^)\s]*)?\)/g;
  let m;
  while ((m = re.exec(text))) links.push({ path: m[1], anchor: m[2] ?? '' });
  return links;
}

/**
 * Map public site routes to content files by reading the upstream Angular
 * router (the docs site is an Angular app; each chapter is a component whose
 * folder name is the Markdown file name). Handles renamed chapters whose URL
 * was kept (`/providers` -> `components.md`) and redirects
 * (`/fundamentals/unit-testing` -> `/fundamentals/testing`).
 * Returns { routeToFile: {route: file}, fileToRoute: {file: route} }.
 */
export function buildRouteMap(srcDir, contentSet) {
  const appDir = join(srcDir, 'src', 'app');
  const pagesDir = join(appDir, 'homepage', 'pages');
  const routeToFile = {};
  const redirects = [];
  const tsFiles = listFiles(appDir).filter((p) => p.endsWith('.ts') && !p.endsWith('.spec.ts'));
  for (const rel of tsFiles) {
    const abs = join(appDir, rel);
    const text = readFileSync(abs, 'utf8');
    if (!/path:\s*'/.test(text)) continue;
    const imports = {};
    for (const m of text.matchAll(/import\s*\{\s*([\w\s,]+?)\s*\}\s*from\s*'(\.[^']+)'/g)) {
      for (const cls of m[1].split(',').map((s) => s.trim()).filter(Boolean)) imports[cls] = m[2];
    }
    const relToPages = relative(pagesDir, dirname(abs)).split(sep).join('/');
    const prefix = relToPages.startsWith('..') ? '' : relToPages.split('/')[0];
    const full = (p) => (p.startsWith('/') ? p : `/${[prefix, p].filter(Boolean).join('/')}`).replace(/\/+$/, '') || '/';
    for (const m of text.matchAll(/path:\s*'([^']*)'\s*,\s*component:\s*(\w+)/g)) {
      const imp = imports[m[2]];
      if (!imp) continue;
      const compDir = relative(pagesDir, dirname(resolve(dirname(abs), imp))).split(sep).join('/');
      if (compDir.startsWith('..')) continue;
      const parts = compDir.split('/');
      const file = `${parts.length > 1 ? `${parts.slice(0, -1).join('/')}/` : ''}${parts[parts.length - 1]}.md`;
      if (contentSet.has(file)) routeToFile[full(m[1])] = file;
    }
    for (const m of text.matchAll(/path:\s*'([^']*)'\s*,\s*redirectTo:\s*'([^']*)'/g)) {
      redirects.push([full(m[1]), full(m[2])]);
    }
  }
  for (let pass = 0; pass < 3; pass++) {
    for (const [from, to] of redirects) if (!routeToFile[from] && routeToFile[to]) routeToFile[from] = routeToFile[to];
  }
  // Canonical route per file: the component route, not a redirect alias.
  const redirectFroms = new Set(redirects.map(([f]) => f));
  const fileToRoute = {};
  for (const [route, file] of Object.entries(routeToFile)) {
    if (redirectFroms.has(route)) continue;
    if (!fileToRoute[file] || route.length < fileToRoute[file].length) fileToRoute[file] = route;
  }
  return { routeToFile, fileToRoute };
}

/** Resolve a site-relative link to a content path, or null if not vendored. */
export function resolveLink(linkPath, contentSet, routeToFile = {}) {
  const route = `/${linkPath.replace(/^\/+/, '').replace(/\/+$/, '')}`;
  if (routeToFile[route]) return routeToFile[route];
  const clean = route.slice(1);
  if (!clean) return contentSet.has('introduction.md') ? 'introduction.md' : null;
  for (const cand of [`${clean}.md`, `${clean}/index.md`, clean]) {
    if (contentSet.has(cand)) return cand;
  }
  return null;
}

/** Text of one section: from the matching heading to the next heading of the same or higher level. */
export function extractSection(text, headingQuery) {
  const headings = parseHeadings(text);
  const q = headingQuery.toLowerCase();
  let idx = headings.findIndex((h) => h.text.toLowerCase() === q);
  if (idx < 0) idx = headings.findIndex((h) => h.text.toLowerCase().includes(q));
  if (idx < 0) return null;
  const start = headings[idx];
  const next = headings.slice(idx + 1).find((h) => h.level <= start.level);
  const lines = text.split('\n');
  return lines.slice(start.line - 1, next ? next.line - 1 : lines.length).join('\n').trimEnd();
}

/** Guard: refuse any write outside the vendored docs directory. */
export function assertInside(root, target) {
  const r = resolve(root) + sep;
  const t = resolve(target);
  if (t !== resolve(root) && !t.startsWith(r)) {
    throw new Error(`refusing to write outside ${root}: ${target}`);
  }
}
