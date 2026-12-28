#!/usr/bin/env node
/**
 * Copies only the public website into dist/ so hosts never serve the backend code, tests, tools,
 * docs or original artwork. No dependencies: runs on the default Node of Cloudflare Pages and Vercel.
 *
 *   node tools/build.mjs            -> dist/
 *   node tools/build.mjs out/dir    -> custom output folder (used by the tests)
 */
import { cpSync, rmSync, mkdirSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeFileSync } from 'node:fs';
import { ORIGIN, PAGES } from './site.config.mjs';

const ROOT = resolve(fileURLToPath(import.meta.url), '..', '..');
const OUT = resolve(ROOT, process.argv[2] || 'dist');

// Top-level entries that are never published.
const PRIVATE_TOP = new Set(['.git', '.github', '.vercel', '.wrangler', 'node_modules', 'dist', 'apps-script', 'tests', 'tools', 'docs', 'README.md', 'vercel.json', 'wrangler.jsonc', 'wrangler.toml', '.gitignore', '.gitattributes']);
// Any folder with one of these names is skipped wherever it appears (e.g. assets/images/branding/originals).
const PRIVATE_DIRS = new Set(['originals']);
const PRIVATE_FILES = /(^\.|\.(md|mjs|gs|log)$)/i; // dotfiles, notes, scripts, logs

// Never wipe the repository itself or a folder that contains it.
const up = relative(OUT, ROOT);
if (OUT === ROOT || up === '' || !(up.startsWith('..') || resolve(up) === up)) {
  throw new Error('Refusing to build into the repository or one of its parent folders: ' + OUT);
}
if (existsSync(OUT)) rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

let files = 0;
function copyDir(src, dst, top) {
  for (const name of readdirSync(src)) {
    if (top && PRIVATE_TOP.has(name)) continue;
    const from = join(src, name), to = join(dst, name);
    if (from === OUT) continue;
    if (statSync(from).isDirectory()) {
      if (PRIVATE_DIRS.has(name)) continue;
      mkdirSync(to, { recursive: true });
      copyDir(from, to, false);
    } else {
      // _headers is a host config file and must be kept; other dotfiles and notes are not published.
      if (name !== '_headers' && name !== '_redirects' && PRIVATE_FILES.test(name)) continue;
      cpSync(from, to);
      files++;
    }
  }
}
copyDir(ROOT, OUT, true);

// sitemap.xml for search engines: every indexable page plus the Journey page (not a stamped page).
const urls = [...PAGES.filter((p) => !p.noindex).map((p) => p.path), '/journeys/journey-with-purpose/'];
writeFileSync(join(OUT, 'sitemap.xml'), '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
  urls.map((u) => `  <url><loc>${ORIGIN}${u}</loc></url>`).join('\n') + '\n</urlset>\n');
files++;
console.log(`built ${files} files into ${relative(ROOT, OUT) || OUT}`);
