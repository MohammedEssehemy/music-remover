import { DEFAULT_SETTINGS, parsePatterns, patternToRegExp } from './lib.js';

const $ = (id) => document.getElementById(id);

function showEngine() {
  const spl = $('engine').value === 'spleeter';
  $('spleeterOpts').hidden = !spl;
  $('dfnOpts').hidden = spl;
  $('biasValue').textContent = $('spleeterBias').value;
  $('attenValue').textContent = $('dfnAtten').value;
  $('videoOpts').hidden = !$('video').checked;
  $('videoAttenValue').textContent = $('videoAtten').value;
}
['engine', 'spleeterBias', 'dfnAtten', 'video', 'videoAtten'].forEach((id) => $(id).addEventListener('input', showEngine));

function show(s) {
  $('defaultOn').checked = s.defaultOn;
  $('engine').value = s.engine;
  $('spleeterBias').value = s.spleeterBias;
  $('dfnAtten').value = s.dfnAtten;
  $('video').checked = s.video;
  $('videoAtten').value = s.videoAtten;
  showEngine();
  $('include').value = s.include.join('\n');
  $('exclude').value = s.exclude.join('\n');
  $('enabledSites').value = s.enabledSites.join('\n');
  $('disabledSites').value = s.disabledSites.join('\n');
}

function status(text) {
  $('status').textContent = text;
  setTimeout(() => { if ($('status').textContent === text) $('status').textContent = ''; }, 2500);
}

const sites = (id) => parsePatterns($(id).value).map((l) => l.replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '').toLowerCase());

browser.storage.local.get(DEFAULT_SETTINGS).then(show);

$('save').addEventListener('click', async () => {
  const s = {
    defaultOn: $('defaultOn').checked,
    engine: $('engine').value,
    spleeterBias: Number($('spleeterBias').value),
    dfnAtten: Number($('dfnAtten').value),
    video: $('video').checked,
    videoAtten: Number($('videoAtten').value),
    include: parsePatterns($('include').value),
    exclude: parsePatterns($('exclude').value),
    enabledSites: sites('enabledSites'),
    disabledSites: sites('disabledSites'),
  };
  try { [...s.include, ...s.exclude].forEach(patternToRegExp); } catch (e) { status(`Bad pattern: ${e.message}`); return; }
  await browser.storage.local.set(s);
  show(s);
  status(s.include.length ? 'Saved' : 'Saved (include list is empty, so nothing will run)');
});

$('reset').addEventListener('click', async () => {
  await browser.storage.local.set(DEFAULT_SETTINGS);
  show(DEFAULT_SETTINGS);
  status('Defaults restored');
});

// Keep in step with the toolbar popup.
browser.storage.onChanged.addListener((c) => {
  if (c.defaultOn) $('defaultOn').checked = c.defaultOn.newValue;
  if (c.enabledSites) $('enabledSites').value = c.enabledSites.newValue.join('\n');
  if (c.disabledSites) $('disabledSites').value = c.disabledSites.newValue.join('\n');
});
