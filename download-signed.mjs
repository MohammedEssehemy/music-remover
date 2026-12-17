// Finishes a release once addons.mozilla.org has signed this version:
//  1. downloads the signed .xpi as web-ext-artifacts/music-remover-<version>.xpi
//     (that folder is not in git: signed files live in the GitHub releases),
//  2. tags the current commit v<version> and pushes it and the tag,
//  3. creates the GitHub release v<version> with the .xpi attached
//     (an unlisted version becomes a pre-release).
// sign.sh runs this itself; run it by hand when a listed version is approved later.
// Every step is skipped when it is already done, so running it again is safe.
// --no-release: only step 1.
// --test: for test builds (sign-test.sh): the release is a pre-release marked as a test
//   build, and the tagged commit only has to be version 1.0.2 for test build 1.0.2.N.
//
// Usage: WEB_EXT_API_KEY=... WEB_EXT_API_SECRET=... node download-signed.mjs [version] [--no-release] [--test]
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { root, manifest, amoGet, requireKeys } from './amo-api.mjs';

const args = process.argv.slice(2);
const test = args.includes('--test');
const noRelease = args.includes('--no-release');
const unknown = args.filter((a) => a.startsWith('--') && !['--test', '--no-release'].includes(a));
if (unknown.length) { console.error(`Unknown option: ${unknown.join(' ')}`); process.exit(1); }
const version = args.find((a) => !a.startsWith('--')) || manifest.version;
requireKeys();

// ---- 1. download ----
const res = await amoGet(`versions/v${version}/`);
if (res.status === 404) {
  console.error(`Version ${version} is not on addons.mozilla.org: the upload or its validation did not finish. Run ./sign.sh again.`);
  process.exit(1);
}
if (!res.ok) { console.error(`Version ${version}: ${res.status} ${await res.text()}`); process.exit(1); }
const { file, channel } = await res.json();
if (file?.status !== 'public' || !file.url) {
  console.log(`Version ${version} is not approved yet (file status: ${file?.status ?? 'none'}).`);
  console.log(`Once it is approved, run: node download-signed.mjs${test ? ` ${version} --test` : ''}${noRelease ? ' --no-release' : ''}`);
  process.exit(2);
}
const xpi = await amoGet(file.url);
if (!xpi.ok) { console.error(`Download failed: ${xpi.status}`); process.exit(1); }
const dir = join(root, 'web-ext-artifacts');
mkdirSync(dir, { recursive: true });
// Every version is kept under its own name. Test builds have four numbers (1.0.2.1),
// so their names never clash with store versions.
const versioned = join(dir, `music-remover-${version}.xpi`);
writeFileSync(versioned, Buffer.from(await xpi.arrayBuffer()));
console.log(`Saved web-ext-artifacts/music-remover-${version}.xpi (${channel})`);
const run = (cmd, ...a) => execFileSync(cmd, a, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();
const quiet = (cmd, ...a) => execFileSync(cmd, a, { cwd: root, encoding: 'utf8', stdio: 'pipe' }).trim();
const ok = (cmd, ...a) => { try { quiet(cmd, ...a); return true; } catch { return false; } };
if (noRelease) process.exit(0);

// ---- 2-3. tag, GitHub release ----
const tag = `v${version}`;

if (ok('git', 'rev-parse', '-q', '--verify', `refs/tags/${tag}`)) {
  console.log(`Tag ${tag} already exists`);
} else {
  // A test build 1.0.2.N is made from the code of version 1.0.2.
  const headVersion = JSON.parse(run('git', 'show', 'HEAD:manifest.json')).version;
  const codeVersion = test ? version.replace(/\.\d+$/, '') : version;
  if (headVersion !== codeVersion) {
    console.error(`HEAD is version ${headVersion}, not ${codeVersion}: tag ${tag} by hand on the right commit, then run this again.`);
    process.exit(1);
  }
  run('git', 'tag', '-a', tag, '-m', `${manifest.name} ${version}`);
  console.log(`Tagged ${tag}`);
}
run('git', 'push', 'origin', 'HEAD');
run('git', 'push', 'origin', `refs/tags/${tag}`);

// The asset is the versioned file, so a download says which version it is.
const asset = versioned;
{
  if (ok('gh', 'release', 'view', tag)) {
    run('gh', 'release', 'upload', tag, asset, '--clobber');
    console.log(`Release ${tag} already exists: replaced its .xpi`);
  } else {
    const prev = (() => { try { return quiet('git', 'describe', '--tags', '--abbrev=0', `${tag}^`); } catch { return ''; } })();
    const log = run('git', 'log', '--format=- %s', '--no-merges', prev ? `${prev}..${tag}` : tag)
      .split('\n').filter((l) => !/^- chore\((release|test)\): signed /.test(l)).join('\n'); // old file commits
    const store = 'https://addons.mozilla.org/firefox/addon/605d041f4fe447d2bfca/';
    const notes = test
      ? 'نسخة تجربة: موقّعة من Mozilla بس لسه ما اتراجعتش ومش في المتجر. التسطيب بخطوات INSTALL-ar.md.\n'
        + 'Test build: signed by Mozilla, but not reviewed and not in the store. See INSTALL-ar.md to install it.'
      : channel === 'listed'
        ? `التسطيب من متجر Firefox: ${store}\nInstall from the Firefox store: ${store}\n\nThe attached .xpi is the same file, signed by Mozilla.`
        : 'Unlisted build, signed by Mozilla but not in the store. See INSTALL-ar.md to install it.';
    run('gh', 'release', 'create', tag, asset, '--verify-tag', '--title', `${manifest.name} ${version}${test ? ' (test)' : ''}`,
      '--notes', `${notes}\n\n## Changes\n${log || '- (no changes listed)'}`,
      ...(channel === 'listed' && !test ? ['--latest'] : ['--prerelease']));
    console.log(`Created GitHub release ${tag}`);
  }
}
