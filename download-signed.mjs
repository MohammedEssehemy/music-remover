// Finishes a release once addons.mozilla.org has signed this version:
//  1. downloads the signed .xpi as web-ext-artifacts/music-remover-latest.xpi
//     (older .xpi files removed),
//  2. commits it and pushes,
//  3. tags the commit v<version> and pushes the tag,
//  4. creates the GitHub release v<version> with the .xpi attached
//     (an unlisted version becomes a pre-release).
// sign.sh runs this itself; run it by hand when a listed version is approved later.
// Every step is skipped when it is already done, so running it again is safe.
//
// Usage: WEB_EXT_API_KEY=... WEB_EXT_API_SECRET=... node download-signed.mjs [version] [--no-release]
import { createHmac, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, readdirSync, unlinkSync, mkdirSync, copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const noRelease = args.includes('--no-release');
const manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
const guid = manifest.browser_specific_settings.gecko.id;
const version = args.find((a) => !a.startsWith('--')) || manifest.version;
const key = process.env.WEB_EXT_API_KEY, secret = process.env.WEB_EXT_API_SECRET;
if (!key || !secret) { console.error('Set WEB_EXT_API_KEY and WEB_EXT_API_SECRET.'); process.exit(1); }

// AMO's API takes a short-lived JWT signed with the API secret (HS256).
function token() {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ iss: key, jti: randomUUID(), iat: now, exp: now + 60 })}`;
  return `${body}.${createHmac('sha256', secret).update(body).digest('base64url')}`;
}
const get = (url) => fetch(url, { headers: { Authorization: `JWT ${token()}` } });

// ---- 1. download ----
const api = `https://addons.mozilla.org/api/v5/addons/addon/${encodeURIComponent(guid)}/versions/v${version}/`;
const res = await get(api);
if (res.status === 404) {
  console.error(`Version ${version} is not on addons.mozilla.org: the upload or its validation did not finish. Run ./sign.sh again.`);
  process.exit(1);
}
if (!res.ok) { console.error(`Version ${version}: ${res.status} ${await res.text()}`); process.exit(1); }
const { file, channel } = await res.json();
if (file?.status !== 'public' || !file.url) {
  console.log(`Version ${version} is not approved yet (file status: ${file?.status ?? 'none'}).`);
  console.log('Once it is approved, run: node download-signed.mjs');
  process.exit(2);
}
const xpi = await get(file.url);
if (!xpi.ok) { console.error(`Download failed: ${xpi.status}`); process.exit(1); }
const dir = join(root, 'web-ext-artifacts');
mkdirSync(dir, { recursive: true });
for (const f of readdirSync(dir)) if (f.endsWith('.xpi')) unlinkSync(join(dir, f));
const latest = 'web-ext-artifacts/music-remover-latest.xpi';
const out = join(root, latest);
writeFileSync(out, Buffer.from(await xpi.arrayBuffer()));
console.log(`Saved ${latest} (version ${version}, ${channel})`);
if (noRelease) process.exit(0);

// ---- 2-4. commit, tag, GitHub release ----
const run = (cmd, ...a) => execFileSync(cmd, a, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();
const quiet = (cmd, ...a) => execFileSync(cmd, a, { cwd: root, encoding: 'utf8', stdio: 'pipe' }).trim();
const ok = (cmd, ...a) => { try { quiet(cmd, ...a); return true; } catch { return false; } };
const tag = `v${version}`;

if (run('git', 'status', '--porcelain', '--', latest)) {
  run('git', 'add', '--', latest);
  run('git', 'commit', '-m', `chore(release): signed xpi ${tag}`, '--', latest);
  console.log(`Committed ${latest}`);
}
if (ok('git', 'rev-parse', '-q', '--verify', `refs/tags/${tag}`)) {
  console.log(`Tag ${tag} already exists`);
} else {
  const headVersion = JSON.parse(run('git', 'show', 'HEAD:manifest.json')).version;
  if (headVersion !== version) {
    console.error(`HEAD is version ${headVersion}, not ${version}: tag ${tag} by hand on the right commit, then run this again.`);
    process.exit(1);
  }
  run('git', 'tag', '-a', tag, '-m', `${manifest.name} ${version}`);
  console.log(`Tagged ${tag}`);
}
run('git', 'push', 'origin', 'HEAD');
run('git', 'push', 'origin', `refs/tags/${tag}`);

// The asset gets a versioned name, so a download says which version it is.
const tmp = mkdtempSync(join(tmpdir(), 'release-'));
const asset = join(tmp, `music-remover-${version}.xpi`);
copyFileSync(out, asset);
try {
  if (ok('gh', 'release', 'view', tag)) {
    run('gh', 'release', 'upload', tag, asset, '--clobber');
    console.log(`Release ${tag} already exists: replaced its .xpi`);
  } else {
    const prev = (() => { try { return quiet('git', 'describe', '--tags', '--abbrev=0', `${tag}^`); } catch { return ''; } })();
    const log = run('git', 'log', '--format=- %s', '--no-merges', prev ? `${prev}..${tag}` : tag)
      .split('\n').filter((l) => !l.startsWith('- chore(release): signed xpi')).join('\n');
    const store = 'https://addons.mozilla.org/firefox/addon/605d041f4fe447d2bfca/';
    const notes = channel === 'listed'
      ? `التسطيب من متجر Firefox: ${store}\nInstall from the Firefox store: ${store}\n\nThe attached .xpi is the same file, signed by Mozilla.`
      : 'Unlisted build, signed by Mozilla but not in the store. See INSTALL-ar.md to install it.';
    run('gh', 'release', 'create', tag, asset, '--verify-tag', '--title', `${manifest.name} ${version}`,
      '--notes', `${notes}\n\n## Changes\n${log || '- (no changes listed)'}`,
      ...(channel === 'listed' ? ['--latest'] : ['--prerelease']));
    console.log(`Created GitHub release ${tag}`);
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
