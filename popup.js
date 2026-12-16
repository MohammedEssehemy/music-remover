import { DEFAULT_SETTINGS, siteOf, isSiteOn, siteRule, setSite } from './lib.js';

const $ = (id) => document.getElementById(id);
const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
const site = siteOf(tab?.url || '');
let settings = await browser.storage.local.get(DEFAULT_SETTINGS);

function render() {
  const on = !!site && isSiteOn(site, settings);
  const rule = site ? siteRule(site, settings) : null;
  $('site').textContent = site || 'Not a web page';
  document.body.classList.toggle('off', !on);
  $('power').disabled = !site;
  $('power').setAttribute('aria-pressed', String(on));
  $('state').textContent = !site ? 'Nothing to do here' : on ? 'Removing music on this site' : 'Off on this site';
  $('why').textContent = !site ? ''
    : rule ? `Your rule for ${rule.domain}`
    : `Default for all sites (${settings.defaultOn ? 'on' : 'off'})`;
  $('global').checked = settings.defaultOn;
}

$('power').addEventListener('click', async () => {
  await browser.storage.local.set(setSite(site, !isSiteOn(site, settings), settings));
  $('reload').hidden = false; // audio already loaded keeps its old version until reload
});

$('global').addEventListener('change', async (e) => {
  await browser.storage.local.set({ defaultOn: e.target.checked });
  $('reload').hidden = false;
});

$('reload').addEventListener('click', () => { browser.tabs.reload(tab.id, { bypassCache: true }); window.close(); });
$('settings').addEventListener('click', () => { browser.runtime.openOptionsPage(); window.close(); });

browser.storage.onChanged.addListener(async () => {
  settings = await browser.storage.local.get(DEFAULT_SETTINGS);
  render();
});

render();
if (tab) {
  const info = await browser.runtime.sendMessage({ type: 'tabInfo', tabId: tab.id }).catch(() => null);
  $('count').textContent = info?.cleaned ?? 0;
}
