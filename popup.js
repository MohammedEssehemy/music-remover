import {
  DEFAULT_SETTINGS, ALL_SITES, siteOf, isSiteOn, siteRule, setSite, coversSite, sitePattern, hostPattern,
} from './lib.js';

const $ = (id) => document.getElementById(id);
const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
const site = siteOf(tab?.url || '');
let settings = await browser.storage.local.get(DEFAULT_SETTINGS);

// What switching this site on needs, worked out when the popup opens: Firefox only
// shows its prompt if the request comes straight from the click, so the click itself
// must not wait for anything.
let missing = [];   // origins this site needs that Firefox has not granted (site + its known hosts)
let offered = [];   // [{ host, kind }]: other hosts this page gets audio from, not allowed yet
const has = (origin) => browser.permissions.contains({ origins: [origin] });

async function refresh() {
  settings = await browser.storage.local.get(DEFAULT_SETTINGS);
  if (!site) return render();
  const known = settings.siteHosts[site] || [];
  const wanted = [sitePattern(site), ...known.map(hostPattern)];
  missing = [];
  for (const o of wanted) if (!(await has(o))) missing.push(o);

  // Hosts seen by the page script on a switched-on site, plus (before the site is
  // switched on, or when nothing is seen yet) a look at the page itself via activeTab.
  const info = await browser.runtime.sendMessage({ type: 'tabInfo', tabId: tab.id }).catch(() => null);
  $('count').textContent = info?.cleaned ?? 0;
  const seen = new Map((info?.hosts || []).map((h) => [h.host, h.kind]));
  const [now] = await browser.tabs.executeScript(tab.id, { file: 'discover.js' }).catch(() => [[]]);
  for (const h of now || []) if (!seen.has(h.host)) seen.set(h.host, h.kind);
  offered = [];
  for (const [host, kind] of seen) {
    if (coversSite(host, site) || known.includes(host) || (await has(hostPattern(host)))) continue;
    offered.push({ host, kind });
  }
  render();
}

function render() {
  const on = !!site && isSiteOn(site, settings);
  const rule = site ? siteRule(site, settings) : null;
  $('site').textContent = site || 'Not a web page';
  document.body.classList.toggle('off', !on);
  $('power').disabled = !site;
  $('power').setAttribute('aria-pressed', String(on));
  const blocked = on && missing.length > 0 && !settings.defaultOn;
  $('state').textContent = !site ? 'Nothing to do here'
    : blocked ? 'On, but Firefox has not allowed it here'
    : on ? 'Removing music on this site' : 'Off on this site';
  $('why').textContent = !site ? ''
    : rule ? `Your rule for ${rule.domain}`
    : `Default for all sites (${settings.defaultOn ? 'on' : 'off'})`;
  $('global').checked = settings.defaultOn;

  // Other hosts: allowed together with the site when switching it on, or on their own.
  $('hosts').hidden = !offered.length || settings.defaultOn;
  $('hostsTitle').textContent = on ? 'Audio here also comes from:' : 'Switching on also allows audio from:';
  $('hostList').replaceChildren(...offered.map(({ host, kind }) => {
    const label = document.createElement('label');
    const box = Object.assign(document.createElement('input'), { type: 'checkbox', checked: true, value: host });
    label.append(box, ` ${host} `, Object.assign(document.createElement('small'), { textContent: kind === 'player' ? '(player)' : '(audio)' }));
    return label;
  }));
  $('grant').hidden = !on || settings.defaultOn || (!blocked && !offered.length);
  $('grant').textContent = blocked ? 'Allow it on this site' : 'Allow these';
}

// After a change, stop this page's players so the reload gets the audio again (see
// release-players.js). Frames the add-on may not enter are left alone.
function releasePlayers() {
  const run = (allFrames) => browser.tabs.executeScript(tab.id, { file: 'release-players.js', allFrames });
  run(true).catch(() => run(false)).catch(() => {});
  $('reload').hidden = false;
}

const checkedHosts = () => [...$('hostList').querySelectorAll('input:checked')].map((b) => b.value);

// Asks Firefox, and tells the background what for: it saves the change once Firefox
// has granted it (also if this popup closes while Firefox asks).
function ask(origins, intent) {
  const asked = origins.length ? browser.permissions.request({ origins }) : Promise.resolve(true);
  browser.runtime.sendMessage({ type: 'intent', intent: { origins, ...intent } }).catch(() => {});
  return asked.catch(() => false).then(async (ok) => {
    if (ok) releasePlayers();
    await refresh();
    return ok;
  });
}

$('power').addEventListener('click', async () => {
  if (isSiteOn(site, settings)) {
    // Off needs no permission; the background gives back the access the site had.
    await browser.storage.local.set(setSite(site, false, settings));
    releasePlayers();
    return refresh();
  }
  const hosts = checkedHosts();
  return ask([...missing, ...hosts.map(hostPattern)], { site, hosts, enable: true });
});

$('grant').addEventListener('click', () => {
  const hosts = checkedHosts();
  ask([...missing, ...hosts.map(hostPattern)], { site, hosts });
});

$('global').addEventListener('change', async (e) => {
  if (e.target.checked) return ask([ALL_SITES], { defaultOn: true });
  await browser.storage.local.set({ defaultOn: false });
  releasePlayers();
  return refresh();
});

$('reload').addEventListener('click', () => { browser.tabs.reload(tab.id, { bypassCache: true }); window.close(); });
$('settings').addEventListener('click', () => { browser.runtime.openOptionsPage(); window.close(); });

browser.storage.onChanged.addListener(refresh);
browser.permissions.onAdded.addListener(refresh);
browser.permissions.onRemoved.addListener(refresh);

render();
refresh();
