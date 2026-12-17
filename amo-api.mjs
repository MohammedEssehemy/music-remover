// Shared access to the addons.mozilla.org API, with the keys from the environment
// (WEB_EXT_API_KEY / WEB_EXT_API_SECRET), for download-signed.mjs and sign-test.sh.
// Also a small command line, read-only:
//   node amo-api.mjs versions                 every version of this add-on, with its state
//   node amo-api.mjs next-test-version 1.0.2  the next free test version, e.g. 1.0.2.3
import { createHmac, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = dirname(fileURLToPath(import.meta.url));
export const manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
export const guid = manifest.browser_specific_settings.gecko.id;
const addonApi = `https://addons.mozilla.org/api/v5/addons/addon/${encodeURIComponent(guid)}/`;

const key = process.env.WEB_EXT_API_KEY, secret = process.env.WEB_EXT_API_SECRET;
export function requireKeys() {
  if (!key || !secret) { console.error('Set WEB_EXT_API_KEY and WEB_EXT_API_SECRET.'); process.exit(1); }
}

// The API takes a short-lived JWT signed with the API secret (HS256).
function token() {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ iss: key, jti: randomUUID(), iat: now, exp: now + 60 })}`;
  return `${body}.${createHmac('sha256', secret).update(body).digest('base64url')}`;
}

// GET with the keys. `path` is relative to this add-on's API address, or a full URL.
export function amoGet(path = '') {
  requireKeys();
  return fetch(new URL(path, addonApi), { headers: { Authorization: `JWT ${token()}`, Accept: 'application/json' } });
}

async function amoJson(path) {
  const res = await amoGet(path);
  if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

// Every version the developer can see (listed and unlisted; deleted ones are hidden).
export async function listVersions() {
  const all = [];
  for (let url = 'versions/?filter=all_with_unlisted&page_size=50'; url;) {
    const page = await amoJson(url);
    all.push(...page.results);
    url = page.next;
  }
  return all;
}

// Test builds add a fourth number to the store version: 1.0.2 -> 1.0.2.1, 1.0.2.2, ...
// The next store version (1.0.3) stays higher than all of them.
export async function nextTestVersion(base) {
  if (!/^\d+\.\d+\.\d+$/.test(base)) throw new Error(`The version in manifest.json (${base}) must have three numbers`);
  const used = (await listVersions()).map((v) => v.version)
    .filter((v) => v.startsWith(`${base}.`)).map((v) => Number(v.slice(base.length + 1)));
  return `${base}.${Math.max(0, ...used) + 1}`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [cmd, arg] = process.argv.slice(2);
  if (cmd === 'versions') {
    const addon = await amoJson('');
    console.log(`Add-on status: ${addon.status} | listed version: ${addon.current_version?.version ?? 'none yet'}`);
    for (const v of await listVersions()) {
      console.log(`  ${v.version.padEnd(10)} ${v.channel.padEnd(9)} file: ${v.file?.status ?? '-'}${v.is_disabled ? ' (disabled)' : ''}`);
    }
  } else if (cmd === 'next-test-version') {
    console.log(await nextTestVersion(arg || manifest.version));
  } else {
    console.error('Usage: node amo-api.mjs versions | next-test-version [base]');
    process.exit(1);
  }
}
