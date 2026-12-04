/**
 * Expo's static web export writes one file per route: dist/reminders.html.
 * Static hosts differ on whether a request for /reminders falls back to
 * /reminders.html, but every one of them serves /reminders/index.html for
 * /reminders. This mirrors each exported page into that directory form so
 * deep links and page refreshes work without a host-specific rewrite rule.
 */
import fs from 'node:fs';
import path from 'node:path';

const dist = path.resolve(process.cwd(), 'dist');

if (!fs.existsSync(dist)) {
  console.error('postexport: dist/ not found — run the export first.');
  process.exit(1);
}

let mirrored = 0;

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);

    if (entry.isDirectory()) {
      walk(full);
      continue;
    }
    if (!entry.name.endsWith('.html')) continue;

    const base = entry.name.slice(0, -'.html'.length);
    // index.html already is the directory form; +not-found and _sitemap are
    // Expo's own pages and have no clean URL.
    if (base === 'index' || base.startsWith('+') || base.startsWith('_')) continue;

    const target = path.join(dir, base, 'index.html');
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(full, target);
    mirrored += 1;
  }
}

walk(dist);

// A host that falls back to a single document on unknown paths should get the
// app shell rather than Expo's not-found page.
const notFound = path.join(dist, '+not-found.html');
const index = path.join(dist, 'index.html');
if (fs.existsSync(index) && !fs.existsSync(path.join(dist, '404.html'))) {
  fs.copyFileSync(fs.existsSync(notFound) ? notFound : index, path.join(dist, '404.html'));
}

console.log(`postexport: mirrored ${mirrored} route(s) to directory form`);
