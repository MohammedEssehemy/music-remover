// Run by the popup in the current tab when the add-on is switched on or off for it.
// Firefox lets a page that loads an audio file again reuse what an earlier player of the
// same file already downloaded, with no new request: so after switching on, the next
// load would still play the original with its music (and after switching off, the
// cleaned one). Emptying the players here leaves nothing to reuse; the popup then
// offers to reload the page.
for (const media of document.querySelectorAll('audio, video')) {
  const src = media.currentSrc || media.src;
  // Streams (blob:, as on YouTube) are not cleaned through the network: leave them.
  if (!src || src.startsWith('blob:')) continue;
  media.pause();
  media.removeAttribute('src');
  for (const source of media.querySelectorAll('source')) source.remove();
  media.load();
}
