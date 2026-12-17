# مزيل الموسيقى - Music Remover

إضافة لمتصفح Firefox بتشيل موسيقى الخلفية من الحكايات والكتب المسموعة والفيديوهات، وبتسيب الصوت المتكلم بس. كل المعالجة بتحصل على جهازك، من غير سيرفر ومن غير ما أي بيانات تتجمع.

- **التسطيب:** من [متجر إضافات Firefox](https://addons.mozilla.org/firefox/addon/605d041f4fe447d2bfca/) (بعد ما Mozilla تخلّص مراجعة أول نسخة). شغالة على Firefox للكمبيوتر وللأندرويد.
- **لحد ما المتجر يوافق:** نزّل آخر ملف `.xpi` من [صفحة الـ Releases](https://github.com/MohammedEssehemy/music-remover-firefox-addon/releases) (نسخ التجربة عليها علامة Pre-release)، وسطّبه بخطوات [INSTALL-ar.md](INSTALL-ar.md). النسخ دي موقّعة من Mozilla بس لسه ما اتراجعتش، ومش بتتحدث لوحدها: لما تحب تحدّث نزّل الأحدث وسطّبه فوقها.
- **مقفولة على كل المواقع في الأول:** شغّلها على الموقع اللي عاوزه من زرارها في شريط الأدوات. وهي بتتسطّب مش بتطلب أي وصول للمواقع، ولما تشغّلها على موقع بتطلب الموقع ده بس، ومعاه المواقع اللي الصوت بتاعه جاي منها.
- **ملفات الصوت (mp3):** بتتنضّف وهي بتتحمّل، بموديل **Spleeter** (من Deezer) اللي بيفصل الصوت عن الموسيقى.
- **الفيديوهات (يوتيوب وغيره):** بتتنضّف وهي شغالة، بموديل **DeepFilterNet**.

![الإضافة على موقع حكايات](store/screenshot-popup.png)

## In English

**Music Remover** is a Firefox add-on (desktop and Android) that removes background music from spoken audio and leaves the voice: stories, audiobooks, lessons, and videos.

- **Off by default:** it runs only on the sites you switch on from its toolbar button. It asks for no access to websites at install. Switching a site on asks Firefox for that site only, plus the hosts its audio comes from (a CDN, a player in a frame), which you can see and untick.
- **Audio files (mp3):** cleaned while they download with Spleeter (Deezer's voice/music separation model, via onnxruntime-web), then re-encoded to an mp3 of the same size. Playback starts after a few seconds, and long files work too.
- **Videos (YouTube and others):** cleaned live while they play with DeepFilterNet3 in an AudioWorklet, about 40 ms late.
- **Private:** everything runs in the browser on your device. The models ship inside the add-on; it collects no data and makes no network requests of its own ([privacy policy](store/privacy-policy.md)).
- **Install:** from [addons.mozilla.org](https://addons.mozilla.org/firefox/addon/605d041f4fe447d2bfca/).
- **Until the store approves it:** download the newest `.xpi` from the [Releases page](https://github.com/MohammedEssehemy/music-remover-firefox-addon/releases) (test builds are marked Pre-release) and install it from the file ([steps, in Arabic](INSTALL-ar.md)). These builds are signed by Mozilla but not reviewed yet, and they don't update themselves: install a newer one over it when you want to update.
- **Releases (developers):** signed `.xpi` files are not in the code; they are attached to GitHub releases. `./sign.sh` uploads a store version and, once Mozilla approves it, tags `v<version>` and makes a release. `./sign-test.sh` makes a test build `<version>.N` (unlisted, signed within minutes, outside the store's review queue) and publishes it as a pre-release. Details in Arabic under "النشر على متجر Firefox".
- **For reviewers and developers:** how the parts fit and how to rebuild the compiled engine are in [store/reviewer-notes.md](store/reviewer-notes.md); third-party code and licenses in [licenses/README.md](licenses/README.md). The add-on's own code is MIT ([LICENSE](LICENSE)).

The rest of this page (in Arabic) explains how it works and how to build, test and publish it.

## التفاصيل التقنية

### طريقة الشغل

1. لما صفحة تطلب ملف صوت من رابط داخل في الباترنات (من الإعدادات)، الإضافة بتمسك الملف وهو جاي.
2. بتفك الـ mp3 حتة حتة وهو بيتحمّل (بـ mpg123-decoder)، وتعدّيه على الموديل كل ما يتجمّع جزء كفاية.
3. بترجّع للكتاب ملف mp3 نضيف بدل الأصلي، والكتاب بيشغّله عادي.
   - **ليه mp3:** Firefox بيسيب الـ Content-Type والـ Content-Length بتوع السيرفر زي ما هما حتى لو الإضافة غيّرتهم. فالملف الجديد لازم يفضل mp3 وبنفس حجم الأصلي بالظبط.
   - **الشكل:** الإضافة بتاخد من الملف الأصلي أوله (الـ ID3 وفريم الـ Xing اللي فيه المدة)، وبعده الصوت النضيف متشفّر mp3، وفي الآخر أصفار لحد ما يوصل لنفس الحجم.
   - **ملفات الصوت التانية:** الإضافة بتعالج ملفات mp3 بس. أي صيغة تانية بتعدّي زي ما هي.
4. **الصوت بيتبعت أول بأول (streaming):** مع Spleeter كل 12 ثانية بتتبعت أول ما تتعالج، ومع DeepFilterNet كل حتة بتوصل. التشغيل بيبدأ قبل ما الملف كله يتحمّل.
   - **الملفات الطويلة:** الذاكرة ثابتة مهما كان طول الملف. ملف 30 دقيقة اشتغل أول صوت فيه بعد 2.5 ثانية على الماك.
   - **لو السيرفر مابعتش الحجم (Content-Length):** الإضافة بتستنى الملف كله الأول، علشان الملف النضيف يطلع بنفس الحجم.
   - **لو الصفحة لغت الطلب (قلبت الصفحة مثلًا):** المعالجة بتقف، والملف اللي بعده بيبدأ على طول.
5. لو حصل خطأ قبل أول byte، بتشغّل الملف الأصلي.

### الفيديوهات (يوتيوب وغيره)

الفيديو مش ملف mp3 واحد، فمش بيتنضّف على الشبكة. بدل كده، على المواقع اللي الإضافة شغالة عليها، صوت الفيديو بيعدّي على DeepFilterNet وهو بيتشغّل (live):

- **الكود:** `video/content.js` بيمسك أي `<video>` أول ما يشتغل، ويوصّل صوته بـ AudioWorklet في `video/worklet.js` بيشغّل DeepFilterNet على كل 10 ms.
- **التأخير:** الصوت بيتأخر حوالي 40 ms عن الصورة، وده مش بيبان.
- **ليه DeepFilterNet مش Spleeter:** Spleeter محتاج 12 ثانية مرة واحدة، فمينفعش live.
- **السرعة:** على الماك (M4) كل 10 ms صوت بتاخد 0.7 ms معالجة.
- **أول كام ثانية:** بتشتغل من غير تنضيف، لحد ما الموديل يتحمّل (حوالي 2 لـ 3 ثواني في أول فيديو في الصفحة).
- **الصوت بيبقى mono:** القناتين بيتجمعوا قبل المعالجة.
- **فيديوهات من موقع تاني من غير CORS:** بتتساب زي ما هي، لأن المتصفح بيدّي الإضافة صمت بدل صوتها.
- **الإعداد:** في Settings: "Also clean the sound of videos" وقوة الإزالة بتاعته لوحدها.

## التطوير

### الخطوة 1: تجهيز الموديلات (مرة واحدة)

**Spleeter ومشفّر وفكّاك الـ mp3:** السكريبت بينزّل 4 حاجات، حوالي 55 MB:

- **onnxruntime-web:** في فولدر `ort`.
- **موديلين Spleeter بنسخة fp16:** في فولدر `model/spleeter`.
- **lamejs (مشفّر mp3):** في فولدر `lame`.
- **mpg123-decoder (فكّاك mp3 بيشتغل حتة حتة):** في فولدر `mpeg`.

```bash
cd music-remover
./setup.sh
```

**DeepFilterNet:** محركه مكتوب بلغة Rust، ولازم يتبني WebAssembly من المصدر الرسمي:

```bash
./build-wasm.sh
```

أو جوه Docker على أي جهاز، من غير ما تسطّب Rust (الصورة في `build/Dockerfile`):

```bash
./build-wasm-docker.sh
```

- **أول مرة:** لو Rust مش متسطب، السكريبت هيقولك تسطّبه بـ `brew install rustup && rustup-init -y`.
- **الوقت:** حوالي 5 لـ 10 دقايق أول مرة.
- **الناتج:** ملفين في فولدر `df`، هما `df.js` و`df_bg.wasm`.
- **الملفات اللي في الإضافة متبنية بـ Docker:** `build-wasm-docker.sh` بيطلّعها مطابقة بالظبط. البناء على الماك مباشرة بيشتغل، بس الملف بيطلع مختلف شوية، لأن أدوات wasm-pack بتاعة الماك مختلفة.

### الخطوة 2: التجربة على Firefox الكمبيوتر

1. افتح `about:debugging#/runtime/this-firefox`.
2. اضغط Load Temporary Add-on، واختار ملف `manifest.json`.
3. **صفحة التجربة المحلية:** فيها ملف mp3 وفيديو، صوت متكلم فوق موسيقى، وكلهم متولّدين بـ `test-page/make-samples.sh`:
   ```bash
   python3 -m http.server -d test-page 8000
   ```
   افتح http://localhost:8000 وشغّل الإضافة على الموقع. فيها كمان ملف صوت ومشغّل جوه iframe جايين من 127.0.0.1، علشان تجرّب حالة الصوت اللي جاي من موقع تاني.
4. أو افتح رابط ملف صوت مباشرة، زي:
   `https://online.fliphtml5.com/mmlor/oewb/files/pageConfig/3e27effa5307732eea1340814cb09458.mp3`
   لازم تسمع الكلام من غير موسيقى.
5. افتح الكتاب على الموقع وجرب.
6. **الإضافة مقفولة على كل المواقع افتراضيًا.** اضغط أيقونتها في شريط الأدوات، هيفتح popup زي uBlock:
   - **زرار الـ power:** بيشغّل الإضافة أو يقفلها على الموقع اللي انت فيه، وكمان على الـ subdomains بتاعته. لو الصوت كان اتحمّل، اضغط Reload page to apply.
   - **الوصول للمواقع:** الإضافة بتتسطّب من غير ما تطلب أي وصول للمواقع. لما تشغّلها على موقع، Firefox بيسألك مرة واحدة على الموقع ده (والـ subdomains بتاعته)، ومعاه المواقع اللي الصوت بتاعه جاي منها، زي CDN أو مشغّل جوه iframe. الـ popup بيعرض المواقع دي قبل ما تشغّل، وتقدر تشيل العلامة من أي واحد. لو الصفحة جابت صوت بعدين من موقع جديد، الأيقونة بيظهر عليها "+"، والـ popup بيعرضه مع زرار Allow these. ولما تقفل الموقع، الإضافة بترجّع الوصول للموقع ده وللمواقع اللي كانت تبعه. السماح بيفضل محفوظ، فمش هيتطلب تاني غير لو ظهر موقع جديد.
   - **On for all sites:** بيخليها شغالة افتراضيًا على كل المواقع. المواقع اللي قفلتها بزرار الـ power بتفضل مقفولة.
   - **السطر الصغير تحت الحالة:** بيقولك الحالة دي جاية منين: قاعدة إنت عملتها للموقع، ولا الافتراضي.
   - **الرقم:** عدد ملفات الصوت اللي اتنضفت في الصفحة، وبيظهر برضه على الأيقونة.
   - **الأيقونة نفسها:** زرقا لما الإضافة شغالة على الموقع، ورمادي عليها شَرطة لما تكون مقفولة.

**لو مش شغالة:** في نفس صفحة about:debugging اضغط Inspect جنب الإضافة، وشوف الـ Console. كل ملف بيطبع سطر فيه مدة الصوت ووقت المعالجة.

### الخطوة 3: التجربة على Firefox للأندرويد

- **من غير توقيع:** وصّل الموبايل بالكمبيوتر، وشغّل `npx web-ext run -t firefox-android`.
- **بملف موقّع خاص (unlisted):** `./sign-test.sh` بيطلّع نسخة تجربة `.xpi` موقّعة من Mozilla من غير ما الإضافة تظهر في المتجر، وبينشرها pre-release على GitHub (التفاصيل تحت في "النشر على متجر Firefox"). طريقة تسطيبه على الموبايل في [INSTALL-ar.md](INSTALL-ar.md).

## الإعدادات

- **صفحة الإعدادات:** من about:addons ← مزيل الموسيقى ← Preferences (على الموبايل: Add-ons ← الإضافة ← Settings).
  - **On for all sites by default:** نفس الاختيار اللي في الـ popup.
  - **Switched on / Switched off for these sites:** المواقع اللي شغّلتها أو قفلتها من الـ popup، وتقدر تعدّلها من هنا. القاعدة الأدق هي اللي بتكسب، يعني لو `kids.example.com` مقفول و`example.com` شغال، فالـ subdomain هيفضل مقفول.
  - **Never clean these files (advanced):** ملفات صوت تفضل زي ما هي حتى على المواقع الشغالة، زي أصوات الأزرار القصيرة. باترن في كل سطر، `*` معناها أي نص، والباترن بيتطابق مع أي جزء من الرابط، زي `/sfx/` أو `*.example.com/*click*.mp3`. بيتقارن برابط ملف الصوت وبرابط الصفحة.
  - الإضافة بتلمس ملفات الصوت بس: لو الـ Content-Type بتاعها audio، أو الرابط بينتهي بـ .mp3 أو .m4a أو .ogg أو .wav أو غيرهم.
  - **Model:** تختار فيه Spleeter أو DeepFilterNet.
  - **قوة الإزالة في Spleeter (bias):** الافتراضي 6. القيمة 1 هي إعداد الموديل الأصلي وبتسيب موسيقى أكتر، والقيم الأعلى بتشيل موسيقى أكتر بس ممكن تخلي الصوت أرفع.
  - **DeepFilterNet:** حد الإزالة بالـ dB، والافتراضي 30. القيمة 100 إزالة كاملة بس الصوت بيبقى مكتوم أكتر.

## حدود معروفة

- **Spleeter بيسيب شوية موسيقى في الفواصل القصيرة بين الكلام:** لأنه بيحكم على فترات طويلة نسبيًا.
- **DeepFilterNet مدرّب على الضوضاء مش الموسيقى:** بيكتم الصوت شوية، وممكن يسيب بقايا خصوصًا لو فيها غُنا.
- **أول صفحة أبطأ:** لأن الموديل بيتحمّل أول مرة. بعد كده كل صفحة بتتعالج في ثواني قليلة.
- **السرعة على الماك (M4):** Spleeter أسرع من مدة الصوت بحوالي 8 مرات، وDeepFilterNet بحوالي 7 مرات.
- **على الموبايل:** وقت المعالجة أطول من الكمبيوتر. قيسه من الـ Console أول مرة.
- **صوت من غير امتداد في الرابط:** لو المشغّل طلب جزء من الملف (Range) والسيرفر رد بـ 206، الملف بيعدّي زي ما هو من غير معالجة.
- **فيديو جوه iframe من موقع تاني (زي فيديو يوتيوب متضمّن في صفحة):** بيشتغل بعد ما تسمح بموقع الـ iframe، والـ popup بيعرضه عليك لو كان كبير كفاية يبان إنه مشغّل.
- **أصوات قصيرة زي أصوات الأزرار:** هتتعالج هي كمان. لو مش عاوز كده، ضيفها في Never clean these files.

## الرخص

- **موديل ومحرك DeepFilterNet:** من Hendrik Schröter، برخصة MIT أو Apache-2.0 ([المصدر](https://github.com/Rikorose/DeepFilterNet)). نصوص كل الرخص في فولدر `licenses`، وتفاصيلها في `licenses/README.md`.
- **موديل Spleeter:** من Deezer، برخصة MIT ([المصدر](https://github.com/deezer/spleeter)). نسخة ONNX من مشروع sherpa-onnx.
- **onnxruntime-web:** من Microsoft، برخصة MIT.
- **lamejs:** مشفّر mp3، برخصة LGPL-3.0.
- **mpg123-decoder:** فكّاك mp3 من Ethan Halsall برخصة MIT، ومبني على libmpg123 اللي رخصتها LGPL-2.1 ([المصدر](https://github.com/eshaz/wasm-audio-decoders)).
- **كود الإضافة نفسه:** برخصة MIT (`LICENSE`).
- **الصوت اللي بيتنضّف:** للاستخدام الشخصي بس. المحتوى ملك أصحابه.

## النشر على متجر Firefox

- **الفكرة:** الملفات الموقّعة (`.xpi`) مش في الكود، بتتحط في [الـ Releases](https://github.com/MohammedEssehemy/music-remover-firefox-addon/releases) على GitHub بس. نسخة المتجر (`./sign.sh`) بتبقى release عادي بعد موافقة Mozilla، ونسخة التجربة (`./sign-test.sh`) بتبقى pre-release على طول. الاتنين بيعملوا tag موقّع `v<version>` على الـ commit اللي اتبنوا منه. لحد ما المتجر يوافق، المستخدمين بيسطّبوا آخر pre-release.
- **صفحة المتجر:** النصوص بالعربي والإنجليزي والأيقونة والصور في فولدر `store`، وسياسة الخصوصية في `store/privacy-policy.md`.
- **ملاحظات المراجِع:** في `store/reviewer-notes.md`، تتلزق في خانة "Notes to Reviewer" مع كل نسخة.
- **التوقيع والرفع:** `./sign.sh` (أو `./sign.sh unlisted`) بيرفع النسخة، ومع النسخة العامة بيبعت كود المصدر ونصوص المتجر وملاحظات المراجِع. بعدها بيشغّل `node download-signed.mjs` لوحده، واللي بيسأل Mozilla إذا كانت النسخة اتوافق عليها. لو اتوافق عليها: بينزّل الملف الموقّع باسم `web-ext-artifacts/music-remover-<version>.xpi` (الفولدر ده مش في git، والنسخ القديمة بتفضل فيه)، ويعمل tag `v<version>`، ويعمل push، ويعمل GitHub release والملف متعلّق فيه (النسخة الـ unlisted بتبقى pre-release). الملفات الموقّعة بتتنزّل من [صفحة الـ Releases](https://github.com/MohammedEssehemy/music-remover-firefox-addon/releases) بس، مش من الكود. النسخة الـ unlisted بيتوافق عليها على طول، أما العامة فبتستنى مراجعة Mozilla (من ساعات لأيام)، فبعد الموافقة شغّل `node download-signed.mjs` تاني. ممكن تشغّله أكتر من مرة من غير مشاكل، وبيعدّي أي خطوة اتعملت قبل كده، و`--no-release` بينزّل الملف بس. المفاتيح بتتحط في متغيرات البيئة `WEB_EXT_API_KEY` و`WEB_EXT_API_SECRET`.
- **نسخة تجربة موقّعة وانت مستني المراجعة:** `./sign-test.sh` بيعمل نسخة موقّعة من الكود الحالي تسطّبها بإيدك (على الكمبيوتر أو الموبايل، بخطوات [INSTALL-ar.md](INSTALL-ar.md)). بيزوّد رقم رابع على النسخة (1.0.2 تبقى 1.0.2.1، وبعدها 1.0.2.2…)، ويوقّعها unlisted، وده بيخلص في دقايق ومش بيدخل طابور مراجعة المتجر. الملف بيتحفظ باسم رقمه `web-ext-artifacts/music-remover-<version>.xpi`، وبعدين زي `./sign.sh` بالظبط: بيتعمل tag وpush، وبيتعمل GitHub pre-release مكتوب عليه إنه نسخة تجربة (`--no-release` لو عاوز الملفات بس من غير ما ينشر حاجة). الرقم الجديد بيتحط في نسخة مؤقتة من الإضافة بس، فـ فولدر المشروع و`manifest.json` مش بيتغيّروا خالص. نسخة المتجر الجاية لازم تبقى أعلى، يعني 1.0.3 بعد 1.0.2.x.
- **حالة النسخ على Mozilla:** `node amo-api.mjs versions` بيعرض كل النسخ وحالة كل واحدة، من غير ما يغيّر حاجة.
- **كود المصدر:** Mozilla بتطلبه علشان ملف `df/df_bg.wasm` متجمّع من Rust. `./make-source.sh` بيعمله من آخر commit.
- **بناء DeepFilterNet:** `build-wasm.sh` مثبّت على نفس الـ commit والـ Cargo.lock ونسخة Rust، والملفات اللي في الإضافة متبنية بـ `build-wasm-docker.sh`، اللي بيطلّعها مطابقة بالظبط كل مرة، ومن غير أي مسارات من جهازك جواها.
- **ملفات المكتبات:** نفس ملفات npm من غير أي تعديل، وبصماتها (sha256) في `store/reviewer-notes.md`. من onnxruntime-web بنستخدم النسخة المقروءة `ort.wasm.mjs` مش المضغوطة.
