# Store listing (addons.mozilla.org)

`./sign.sh` sends the summaries, descriptions, category and license with each
listed version (see `amo-metadata.py`). The rest is set once on the Developer Hub:
upload `icon-128.png` as the icon and the two `screenshot-*.png` files as
screenshots, and paste the privacy policy.

- **Name:** مزيل الموسيقى - Music Remover
- **Categories (Firefox):** Photos, Music & Videos; Accessibility (optional)
- **Categories (Android):** Photos & Media
- **Tags:** music, audio, voice, video, narration
- **Support site / email:** your own (optional)
- **License:** MIT for the add-on's own code (`LICENSE`); the bundled libraries
  keep theirs, listed in `licenses/README.md`
- **Privacy policy:** paste `privacy-policy.md`
- **Requires payment / non-free:** no

## Summary (English, max 250 characters)

Removes background music from stories, narration and videos, so only the voice is left. Works on Firefox for desktop and Android. Off until you switch it on for a site. Everything runs on your device: no account, no server, no data collected.

## Summary (Arabic, not sent: the API refuses Arabic; usable on the Developer Hub if it offers Arabic)

بيشيل موسيقى الخلفية من الحكايات والكتب المسموعة والفيديوهات، ويسيب الصوت بس. شغال على Firefox للكمبيوتر وللأندرويد. مقفول لحد ما تشغّله على الموقع اللي عاوزه. كل المعالجة على جهازك: من غير حساب ولا سيرفر، ومن غير ما أي بيانات تتجمع.

## Description (English)

Music Remover takes the background music out of spoken audio and leaves the voice.

How it works
- Switch it on for a site from the toolbar button (it is off everywhere until you do).
- It asks for no access to websites when you install it. Switching a site on asks Firefox for that site only, plus the hosts its audio comes from (such as a CDN or a book player), which it shows you first. Switching the site off gives that access back.
- Audio files (mp3) are cleaned while they download, with Spleeter, an open voice/music separation model. Playback starts after a few seconds, and long files work too.
- Videos (YouTube and others) are cleaned live while they play, with DeepFilterNet. The sound is about 40 ms late, which you will not notice.

Private by design
- All processing happens in your browser, on your device. The models ship inside the add-on.
- Nothing is uploaded, nothing is collected, and the add-on makes no network requests of its own.

Good to know
- Built for speech: stories, audiobooks, lessons, talks. It is not a karaoke tool, and singing voices are kept.
- Some music can remain in short gaps between words.
- The first file after starting Firefox takes a moment longer while the model loads.
- Works on Firefox for desktop and Android. Slower phones take longer to clean audio files.

Open source: the add-on's code is MIT, at https://github.com/MohammedEssehemy/music-remover-firefox-addon
Models and libraries: Spleeter (Deezer, MIT), DeepFilterNet (MIT/Apache-2.0), onnxruntime-web (MIT), lamejs (LGPL-3.0), mpg123-decoder (MIT, libmpg123 LGPL-2.1).

## Description (Arabic)

مزيل الموسيقى بيشيل موسيقى الخلفية من الصوت المتكلم، ويسيب صوت المتكلم بس.

طريقة الشغل
- شغّله على الموقع اللي عاوزه من زرار الإضافة في شريط الأدوات. هو مقفول على كل المواقع لحد ما تشغّله.
- وهو بيتسطّب مش بيطلب أي وصول للمواقع. لما تشغّله على موقع، Firefox بيسألك على الموقع ده بس، ومعاه المواقع اللي الصوت جاي منها (زي CDN أو مشغّل الكتاب)، وبيعرضهم عليك الأول. ولما تقفل الموقع، الوصول ده بيرجع.
- ملفات الصوت (mp3) بتتنضّف وهي بتتحمّل، بموديل Spleeter المفتوح لفصل الصوت عن الموسيقى. التشغيل بيبدأ بعد كام ثانية، والملفات الطويلة بتشتغل كمان.
- الفيديوهات (يوتيوب وغيره) بتتنضّف وهي شغالة، بموديل DeepFilterNet. الصوت بيتأخر حوالي 40 ms، وده مش بيبان.

الخصوصية
- كل المعالجة بتحصل جوه المتصفح على جهازك. الموديلات جوه الإضافة نفسها.
- مفيش حاجة بتترفع، ومفيش بيانات بتتجمع، والإضافة مش بتعمل أي اتصال بالإنترنت من عندها.

تعرف إيه قبل ما تستخدمه
- معمول للكلام: الحكايات والكتب المسموعة والدروس والمحاضرات. مش أداة كاريوكي، وصوت الغُنا بيفضل.
- ممكن تفضل شوية موسيقى في الفواصل القصيرة بين الكلام.
- أول ملف بعد ما تفتح Firefox بياخد وقت أطول شوية لحد ما الموديل يتحمّل.
- شغال على Firefox للكمبيوتر وللأندرويد. الموبايلات الأبطأ بتاخد وقت أطول في تنضيف ملفات الصوت.

الكود مفتوح المصدر برخصة MIT: https://github.com/MohammedEssehemy/music-remover-firefox-addon
