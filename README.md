<!-- TANA-LAB-BRAND-V2-START -->
<p align="center">
  <img src="https://raw.githubusercontent.com/tareknahas85-star/tareknahas85-star/main/assets/banners/studybuddy.png" alt="StudyBuddy — TaNa Lab" width="100%">
</p>

<p align="center">
  <a href="https://github.com/tareknahas85-star"><img src="https://img.shields.io/badge/TaNa_Lab-Open_Source-0B192C?style=for-the-badge&logo=github&logoColor=00B4D8" alt="TaNa Lab"></a>
  <a href="https://www.youtube.com/playlist?list=PLHJcXfNrbOl4"><img src="https://img.shields.io/badge/YouTube-Playlist-F15A24?style=for-the-badge&logo=youtube&logoColor=white" alt="YouTube Playlist"></a>
  <a href="https://github.com/tareknahas85-star/studybuddy/releases/latest"><img src="https://img.shields.io/badge/Download-Latest_Release-00B4D8?style=for-the-badge&logo=github&logoColor=white" alt="Latest Release"></a>
</p>
<!-- TANA-LAB-BRAND-V2-END -->

# StudyBuddy: رفيقك بالدراسة 📒

تطبيق أندرويد عربي لدراسة الأولاد. كل طالب إلو **رفيق** بيختاره، وكتب حقيقية بتنحط عالرف، ودروس بتنعمل من صور صفحات كتابو المدرسي بمساعدة جيميني. بلا إعلانات وبلا تتبّع، وكل الداتا على تلفون الطفل.

## شو فيه

- **رفقاء بيتفتحوا بالنجوم**: بودي وياسمينة من البداية، وبعدين سلحفوش وروبو وفانوس وميمي (قطة) ولولو (أرنب) وبندق (باندا) ودينو وبوبو (بومة). ومعهم إضافات وثيمات.
- **مكتب وكتب حقيقية**: واجهة طالب بـ ٣ تبويبات (المكتب، تدرّب، جوائزي)، رف كتب، غلاف بينفتح، **خريطة رحلة بالمحطات** وفهرس بحث مع تصوير لحد ٣ صفحات لدرس واحد.
- **ركن الرفيق التفاعلي**: تفاعل حي وضيافة للرفيق بتتفاعل مع ثيمو وإكسسواراتو بدون ما تنقص النجوم.
- **الدرس صفحة بصفحة + امتحان إتقان ١٠٠٪**: شرح قصير، "اشرح غير شكل"، **لوح مسودة باللمس للحل بالإيد**، أسئلة تدريب، وفي النهاية **امتحان فهم إجباري ١٠٠٪** قبل فتح النجوم والستيكرات.
- **تحدّي البرق (٦٠ ثانية)**، ومراجعة متباعدة، وعلّم رفيقك، واقرا بصوتك.
- **اسأل الكتاب**: إجابة محصورة بصفحات الكتاب مع بحث ذكي بكل الدروس، وبودكاست الدرس بصوتين، وقصة من الدرس.
- **قسم الأهل بقفل رمز** (٤ لـ ٦ أرقام) وبـ ٤ تبويبات: المتابعة، الذاكرة والكتب، التحكّم (مع قفل زر يوتيوب)، والنظام والنسخ (مفتاح جيميني وعدّاد الطلبات).
- **نسخة احتياطية ZIP** لكل بيانات الطالب، وبترجّعها على أي تلفون.
- **تحديث فوري من التطبيق**: بانر "في نسخة جديدة" عند الفتح أو الرجوع للتطبيق، وزر فحص وتنزيل فوري بضغطة وحدة من قسم الأهل. التحديث بيتثبّت فوق النسخة الحالية وبياناتك بتضل.

## التثبيت

1. نزّل الـAPK من صفحة [Releases](../../releases/latest) وثبّتو على تلفون الطفل.
2. أول تشغيل: اختار رمز الأهل، وبعدين أدخل الطفل (اسمو، رفيقو، صورتو).
3. من قسم الأهل (القفل فوق يسار): حط حد الوقت، والواجبات، وهدف الأسبوع، ومفتاح جيميني الخاص فيك من [Google AI Studio](https://aistudio.google.com/app/apikey) (حساب مجاني أو مدفوع — كل مستخدم بحسابو وحصتو المستقلة، مع دليل خطوة بخطوة جوّا التطبيق).

## نقل البيانات لتلفون جديد

1. من قسم الأهل ← نسخة احتياطية ← صدّر (ZIP).
2. على التلفون الجديد: ثبّت التطبيق ← قسم الأهل ← استيراد نسخة.

## للمطوّر

```bash
npm ci --include=dev
npm run dev        # http://localhost:5173
npm test           # اختبارات المنطق
npm run build      # typecheck + vite build
```

- كل push على `main` بيشغّل GitHub Actions: فحص الأنواع، الاختبارات، البناء، وAPK موقّع، وبينشر Release تلقائياً (وبيزيد رقم الإصدار تلقائياً إذا النسخة نفسها موجودة مسبقاً لتوصل كل إضافة جديدة دغري للتطبيق).
- التوقيع بمفتاح ثابت من أسرار المستودع. ما بينحط مفتاح بالكود أبداً.
- على ويندوز لا تبني من مجلد Google Drive.

```
src/
  App.tsx            # الحالة والتنقل
  lib/               # store، ai (جيميني)، starter، search، exam، flash، sfx، companions، rewards، security (الرمز)، notify، backup، update، usage
  components/        # Setup، Who، Desk، BookView، LessonPlayer، Scratchpad، FlashDuel، CompanionCare، LessonExtras، LessonChat، ApiKeyBox، Album، Game، Review، Teach، ReadAloud، Missions، Parent، Sheets
tests/               # اختبارات المنطق
```

## المساهمين

Tarek Nahas، AI