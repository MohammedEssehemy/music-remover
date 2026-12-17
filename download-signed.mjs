// Downloads the signed .xpi of this version from addons.mozilla.org once it is
// approved, as web-ext-artifacts/music-remover-latest.xpi (older .xpi files removed).
// Usage: WEB_EXT_API_KEY=... WEB_EXT_API_SECRET=... node download-signed.mjs [version]
import { createHmac, randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync, unlinkSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
const guid = manifest.browser_specific_settings.gecko.id;
const version = process.argv[2] || manifest.version;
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

const api = `https://addons.mozilla.org/api/v5/addons/addon/${encodeURIComponent(guid)}/versions/v${version}/`;
const res = await get(api);
if (!res.ok) { console.error(`Version ${version}: ${res.status} ${await res.text()}`); process.exit(1); }
const { file } = await res.json();
if (file?.status !== 'public' || !file.url) {
  console.log(`Version ${version} is not approved yet (file status: ${file?.status ?? 'none'}). Try again later.`);
  process.exit(2);
}
const xpi = await get(file.url);
if (!xpi.ok) { console.error(`Download failed: ${xpi.status}`); process.exit(1); }
const dir = join(root, 'web-ext-artifacts');
mkdirSync(dir, { recursive: true });
for (const f of readdirSync(dir)) if (f.endsWith('.xpi')) unlinkSync(join(dir, f));
const out = join(dir, 'music-remover-latest.xpi');
writeFileSync(out, Buffer.from(await xpi.arrayBuffer()));
console.log(`Saved ${out} (version ${version})`);
