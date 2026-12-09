#!/usr/bin/env node
// Synchronize the vendored official NestJS documentation from
// https://github.com/nestjs/docs.nestjs.com into
// context/official-documentation/nestjs/<version>/.
//
//   node scripts/nestjs-docs-sync.mjs                    # re-create every version at its pinned commit
//   node scripts/nestjs-docs-sync.mjs --dry-run          # report added/modified/deleted, write nothing
//   node scripts/nestjs-docs-sync.mjs --version v12 --ref master   # advance v12 to the branch tip and re-pin
//   node scripts/nestjs-docs-sync.mjs --check            # offline: verify files on disk match the manifests
//
// Writes only inside context/official-documentation/nestjs/: the version
// directories, sources.json pins, MANIFEST.md and LICENSE. Mentor-authored
// skills, rules and README.md are never touched. A version is built in a
// staging directory, validated, then swapped in; a failed run leaves the
// previous snapshot in place.
import { execFileSync } from 'node:child_process';
import {
  copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DOCS_ROOT, INDEX_SCHEMA_VERSION, MANIFEST_SCHEMA_VERSION, assertInside, buildRouteMap, categoryOf, docUrl,
  firstSentence, internalLinks, listFiles, loadSources, parseHeadings, resolveLink, sha256,
} from './lib/nestjs-docs.mjs';

const USAGE = `Usage: node scripts/nestjs-docs-sync.mjs [options]
  --version <key|all>   version key from sources.json (default: all)
  --ref <sha|branch>    sync this ref instead of the pinned commit and re-pin (single version only)
  --dry-run             show what would change; write nothing
  --check               verify vendored files against manifests (offline); exit 1 on drift
  --source <url|path>   override the repository (mirror or local clone)
  --docs-root <dir>     override the docs directory (tests)
  -h, --help`;

function parseArgs(argv) {
  const a = { version: 'all', ref: null, dryRun: false, check: false, source: null, docsRoot: DOCS_ROOT };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    const val = () => {
      const v = argv[++i];
      if (!v || v.startsWith('--')) throw new Error(`${k} needs a value`);
      return v;
    };
    if (k === '--version') a.version = val();
    else if (k === '--ref') a.ref = val();
    else if (k === '--dry-run') a.dryRun = true;
    else if (k === '--check') a.check = true;
    else if (k === '--source') a.source = val();
    else if (k === '--docs-root') a.docsRoot = resolve(val());
    else if (k === '-h' || k === '--help') { console.log(USAGE); process.exit(0); }
    else throw new Error(`unknown option ${k}\n${USAGE}`);
  }
  if (a.ref && a.version === 'all') throw new Error('--ref needs a single --version');
  return a;
}

const git = (cwd, ...args) => execFileSync('git', args, {
  cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024,
}).trim();

/** Fetch `ref` from `source` into a fresh temp repo and check it out. */
function fetchSource(source, ref) {
  const tmp = mkdtempSync(join(tmpdir(), 'nestjs-docs-'));
  git(tmp, 'init', '-q');
  try {
    git(tmp, 'fetch', '-q', '--depth', '1', source, ref);
    git(tmp, 'checkout', '-q', '--detach', 'FETCH_HEAD');
  } catch {
    // Some servers refuse a shallow fetch of an arbitrary ref: fall back to a full fetch.
    git(tmp, 'fetch', '-q', source, '+refs/heads/*:refs/remotes/src/*', '+refs/tags/*:refs/tags/*');
    let sha = null;
    for (const cand of [ref, `src/${ref}`, `refs/tags/${ref}`]) {
      try { sha = git(tmp, 'rev-parse', '--verify', `${cand}^{commit}`); break; } catch { /* next */ }
    }
    if (!sha) throw new Error(`ref "${ref}" not found in ${source}`);
    git(tmp, 'checkout', '-q', '--detach', sha);
  }
  return {
    dir: tmp,
    commit: git(tmp, 'rev-parse', 'HEAD'),
    commitDate: git(tmp, 'log', '-1', '--format=%cI'),
  };
}

/** Build manifest + index in memory from a checked-out source tree. */
function buildSnapshot(srcDir, versionKey, vConf, sources, fetched) {
  const contentDir = join(srcDir, 'content');
  if (!existsSync(contentDir)) throw new Error(`no content/ directory at ${fetched.commit}`);
  const all = listFiles(contentDir);
  const md = all.filter((p) => p.endsWith('.md'));
  if (md.length === 0) throw new Error(`no Markdown chapters at ${fetched.commit}`);
  const excluded = all.filter((p) => !p.endsWith('.md')).map((p) => ({ path: p, reason: 'non-Markdown asset (site data, not documentation)' }));
  const contentSet = new Set(md);
  const { routeToFile, fileToRoute } = buildRouteMap(srcDir, contentSet);

  const files = {};
  const entries = [];
  const categories = {};
  const unresolved = [];
  let totalBytes = 0;
  let totalLinks = 0;
  for (const rel of md) {
    const buf = readFileSync(join(contentDir, rel));
    const text = buf.toString('utf8');
    files[rel] = { sha256: sha256(buf), bytes: buf.length };
    totalBytes += buf.length;
    const cat = categoryOf(rel);
    categories[cat] = (categories[cat] ?? 0) + 1;
    const headings = parseHeadings(text);
    entries.push({
      path: rel,
      url: docUrl(rel, fileToRoute),
      title: headings[0]?.text ?? rel,
      category: cat,
      summary: firstSentence(text),
      bytes: buf.length,
      headings,
    });
    for (const l of internalLinks(text)) {
      totalLinks++;
      if (!resolveLink(l.path, contentSet, routeToFile)) unresolved.push({ from: rel, link: l.path + l.anchor });
    }
  }
  const manifest = {
    schemaVersion: MANIFEST_SCHEMA_VERSION,
    version: versionKey,
    nestMajor: vConf.nestMajor,
    repository: sources.repository,
    ref: vConf.ref,
    commit: fetched.commit,
    commitDate: fetched.commitDate,
    license: sources.license,
    contentRoot: 'content',
    stats: { files: md.length, bytes: totalBytes, categories: Object.fromEntries(Object.entries(categories).sort()) },
    upstreamLinks: { total: totalLinks, unresolved },
    routes: Object.fromEntries(Object.entries(routeToFile).sort()),
    excluded,
    files,
  };
  const index = { schemaVersion: INDEX_SCHEMA_VERSION, version: versionKey, nestMajor: vConf.nestMajor, commit: fetched.commit, entries };
  return { manifest, index, md, contentDir };
}

function diffManifests(oldM, newM) {
  const oldF = oldM?.files ?? {};
  const newF = newM.files;
  const added = Object.keys(newF).filter((p) => !(p in oldF));
  const deleted = Object.keys(oldF).filter((p) => !(p in newF));
  const modified = Object.keys(newF).filter((p) => p in oldF && oldF[p].sha256 !== newF[p].sha256);
  const unchanged = Object.keys(newF).length - added.length - modified.length;
  return { added, modified, deleted, unchanged };
}

function readJson(file) {
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
}

/** Verify a version directory against its manifest. Returns a list of problems. */
export function verifyVersionDir(versionDir) {
  const problems = [];
  const manifest = readJson(join(versionDir, 'manifest.json'));
  const index = readJson(join(versionDir, 'index.json'));
  if (!manifest) return [`missing ${join(versionDir, 'manifest.json')}`];
  if (!index) problems.push('missing index.json');
  const onDisk = new Set(listFiles(join(versionDir, manifest.contentRoot)));
  for (const [rel, meta] of Object.entries(manifest.files)) {
    const p = join(versionDir, manifest.contentRoot, rel);
    if (!onDisk.has(rel)) { problems.push(`missing file ${rel}`); continue; }
    if (sha256(readFileSync(p)) !== meta.sha256) problems.push(`modified file ${rel} (vendored docs must not be edited)`);
    onDisk.delete(rel);
  }
  for (const rel of onDisk) problems.push(`unexpected file ${rel} (not in manifest)`);
  if (manifest.stats.files !== Object.keys(manifest.files).length) problems.push('stats.files does not match files');
  if (index) {
    const idx = new Set(index.entries.map((e) => e.path));
    for (const rel of Object.keys(manifest.files)) if (!idx.has(rel)) problems.push(`index missing ${rel}`);
    if (idx.size !== Object.keys(manifest.files).length) problems.push('index entry count does not match manifest');
    if (index.commit !== manifest.commit) problems.push('index commit does not match manifest commit');
  }
  return problems;
}

function writeVersion(docsRoot, versionKey, snap) {
  const target = join(docsRoot, versionKey);
  const staging = join(docsRoot, `.staging-${versionKey}`);
  const backup = join(docsRoot, `.backup-${versionKey}-${Date.now()}`);
  for (const p of [target, staging, backup]) assertInside(docsRoot, p);

  rmSync(staging, { recursive: true, force: true });
  for (const rel of snap.md) {
    const dest = join(staging, 'content', rel);
    mkdirSync(dirname(dest), { recursive: true });
    copyFileSync(join(snap.contentDir, rel), dest);
  }
  writeFileSync(join(staging, 'manifest.json'), `${JSON.stringify(snap.manifest, null, 2)}\n`);
  writeFileSync(join(staging, 'index.json'), `${JSON.stringify(snap.index)}\n`);

  const problems = verifyVersionDir(staging);
  if (problems.length) {
    throw new Error(`validation of staged ${versionKey} failed:\n  ${problems.slice(0, 20).join('\n  ')}`);
  }

  const hadTarget = existsSync(target);
  if (hadTarget) renameSync(target, backup);
  try {
    renameSync(staging, target);
  } catch (e) {
    if (hadTarget) renameSync(backup, target);
    throw e;
  }
  if (hadTarget) {
    try { rmSync(backup, { recursive: true, force: true }); } catch (e) {
      console.warn(`warning: could not remove ${backup} (${e.code}); delete it manually`);
    }
  }
}

function renderManifestMd(docsRoot, sources) {
  const lines = [
    '# NestJS documentation manifest',
    '',
    '> Generated by `scripts/nestjs-docs-sync.mjs`. Do not edit by hand. Per-file SHA-256 hashes are in each version\'s `manifest.json`.',
    '',
    `Source: ${sources.repository} (license: ${sources.license}, copy in [LICENSE](LICENSE))`,
    '',
    '| Version | Nest major | Upstream ref | Pinned commit | Commit date | Chapters | Size |',
    '|---|---|---|---|---|---|---|',
  ];
  const details = [];
  for (const key of Object.keys(sources.versions)) {
    const m = readJson(join(docsRoot, key, 'manifest.json'));
    if (!m) { lines.push(`| ${key} | ${sources.versions[key].nestMajor} | ${sources.versions[key].ref} | _not synced_ | | | |`); continue; }
    lines.push(`| \`${key}\`${sources.versions[key].default ? ' (default)' : ''} | ${m.nestMajor} | \`${m.ref}\` | [\`${m.commit.slice(0, 12)}\`](${sources.repository}/tree/${m.commit}) | ${m.commitDate.slice(0, 10)} | ${m.stats.files} | ${(m.stats.bytes / 1024 / 1024).toFixed(1)} MB |`);
    details.push('', `## ${key}`, '', `Full commit: \`${m.commit}\``, '', '| Category | Chapters |', '|---|---|');
    for (const [c, n] of Object.entries(m.stats.categories)) details.push(`| \`${c}\` | ${n} |`);
    details.push('', `Internal links: ${m.upstreamLinks.total}, of which ${m.upstreamLinks.unresolved.length} point to pages that are not in this snapshot (upstream redirects or removed pages; listed in \`manifest.json\` under \`upstreamLinks.unresolved\`).`);
    if (m.excluded.length) details.push('', `Excluded non-Markdown files: ${m.excluded.map((e) => `\`${e.path}\``).join(', ')}`);
  }
  return `${[...lines, ...details].join('\n')}\n`;
}

function runCheck(args, sources) {
  const keys = args.version === 'all' ? Object.keys(sources.versions) : [args.version];
  let failed = false;
  for (const key of keys) {
    const conf = sources.versions[key];
    if (!conf) throw new Error(`unknown version ${key}`);
    const dir = join(args.docsRoot, key);
    const problems = verifyVersionDir(dir);
    const m = readJson(join(dir, 'manifest.json'));
    if (m && conf.pinnedCommit && m.commit !== conf.pinnedCommit) problems.push(`manifest commit ${m.commit} != sources.json pinnedCommit ${conf.pinnedCommit}`);
    if (problems.length) { failed = true; console.log(`FAIL ${key}\n  ${problems.slice(0, 50).join('\n  ')}`); }
    else console.log(`OK   ${key}  ${m.stats.files} chapters @ ${m.commit.slice(0, 12)}`);
  }
  return failed ? 1 : 0;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const sources = loadSources(args.docsRoot);
  if (args.check) return runCheck(args, sources);

  const keys = args.version === 'all' ? Object.keys(sources.versions) : [args.version];
  const source = args.source ?? sources.repository;
  let changedAny = false;
  for (const key of keys) {
    const conf = sources.versions[key];
    if (!conf) throw new Error(`unknown version ${key}; known: ${Object.keys(sources.versions).join(', ')}`);
    const ref = args.ref ?? conf.pinnedCommit ?? conf.ref;
    console.log(`\n== ${key} (Nest ${conf.nestMajor}) from ${source} @ ${ref}`);
    let fetched;
    try {
      fetched = fetchSource(source, ref);
      const snap = buildSnapshot(fetched.dir, key, conf, sources, fetched);
      const oldM = readJson(join(args.docsRoot, key, 'manifest.json'));
      const d = diffManifests(oldM, snap.manifest);
      const sameCommit = oldM?.commit === fetched.commit;
      console.log(`commit ${fetched.commit} (${fetched.commitDate})${oldM ? `, was ${oldM.commit.slice(0, 12)}` : ', first sync'}`);
      console.log(`chapters ${snap.md.length}: +${d.added.length} added, ~${d.modified.length} modified, -${d.deleted.length} deleted, ${d.unchanged} unchanged`);
      for (const [label, list] of [['+', d.added], ['~', d.modified], ['-', d.deleted]]) {
        for (const p of list.slice(0, 200)) console.log(`  ${label} ${p}`);
      }
      // Up to date only if content AND generated metadata are identical (a sync-tool
      // upgrade that changes manifest/index output must rewrite them).
      const oldIndex = readJson(join(args.docsRoot, key, 'index.json'));
      const upToDate = sameCommit && !d.added.length && !d.modified.length && !d.deleted.length &&
        JSON.stringify(oldM) === JSON.stringify(snap.manifest) &&
        JSON.stringify(oldIndex) === JSON.stringify(snap.index) &&
        verifyVersionDir(join(args.docsRoot, key)).length === 0;
      if (sameCommit && !upToDate && !d.added.length && !d.modified.length && !d.deleted.length) {
        console.log('content unchanged; regenerating manifest/index');
      }
      if (args.dryRun) { console.log('dry run: nothing written'); continue; }
      if (upToDate) { console.log('up to date'); continue; }

      writeVersion(args.docsRoot, key, snap);
      const licenseSrc = join(fetched.dir, 'LICENSE');
      if (existsSync(licenseSrc)) {
        const text = readFileSync(licenseSrc, 'utf8');
        if (!/MIT License/i.test(text)) console.warn('warning: upstream LICENSE is no longer MIT; review before publishing');
        writeFileSync(join(args.docsRoot, 'LICENSE'), text);
      }
      conf.pinnedCommit = fetched.commit;
      conf.commitDate = fetched.commitDate;
      if (args.ref) conf.ref = args.ref;
      changedAny = true;
      console.log(`wrote ${key}`);
    } finally {
      if (fetched?.dir) rmSync(fetched.dir, { recursive: true, force: true });
    }
  }
  if (changedAny) {
    writeFileSync(join(args.docsRoot, 'sources.json'), `${JSON.stringify(sources, null, 2)}\n`);
    writeFileSync(join(args.docsRoot, 'MANIFEST.md'), renderManifestMd(args.docsRoot, sources));
    const failed = runCheck({ ...args, version: args.version }, sources);
    if (failed) return 1;
  }
  return 0;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  try {
    process.exitCode = main();
  } catch (e) {
    console.error(`error: ${e.message}`);
    process.exitCode = 2;
  }
}
