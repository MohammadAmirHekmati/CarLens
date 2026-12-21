# CarLens

[فارسی](#فارسی) · [English](#english)

## فارسی

اپ آزمایشی اندروید برای مقایسه قیمت پیشنهادی خودرو در مشهد. بسته نصب از [GitHub Releases](https://github.com/MohammadAmirHekmati/CarLens/releases) قابل دریافت است. نسخه آزمایشی برای گوشی‌های ARM با اندروید ۷ به بالا ساخته می‌شود. امضای آزمایشی ممکن است میان ساخت‌ها تغییر کند و برای نصب نسخه بعد، حذف نسخه قدیمی لازم شود.

### استفاده

دسترسی دوربین را بدهید و خودرو را در مرکز کادر نگه دارید. سه تشخیص پیاپی یکسان باعث نمایش مدل احتمالی و قیمت می‌شود. برای اصلاح نتیجه، آیکون مداد را بزنید و نام مدل را بنویسید. پردازش تصویر روی گوشی انجام می‌شود. درخواست قیمت فقط مسیر مدل را به دیوار می‌فرستد. کلید API لازم نیست.

### تشخیص در نسخه ۲

[SSD MobileNet V1 COCO](https://storage.googleapis.com/download.tensorflow.org/models/tflite/coco_ssd_mobilenet_v1_1.0_quant_2018_06_29.zip) در مربع مرکزی تصویر خودرو را پیدا می‌کند. مدل MobileNetV2 آموزش‌دیده روی [SIVD](https://github.com/Farbod-Siahkali/Iranian-Vehicle-Tracking-and-Recognition) ناحیه خودرو را به یکی از ۲۹ گروه نسبت می‌دهد. برنامه برای پاسخ خودکار به امتیاز حداقل ۸۰٪ و سه نتیجه متوالی یکسان نیاز دارد. این امتیاز احتمال کالیبره‌شده نیست. خودروهای خارج از مجموعه هم ممکن است به اشتباه شناسایی شوند.

فهرست گروه‌ها در labels.json و ۳۳ مسیر قیمت در cars.json قرار دارند. پراید ۱۳۱، صبا و نسیم یک گروه و پراید ۱۱۱ و ۱۳۲ گروه مشترک دیگری هستند. برای این گروه‌ها تیپ را وارد کنید. کمری در مدل SIVD وجود ندارد و از طریق اصلاح متنی در دسترس است.

«اصلاح تشخیص» امکان انتخاب یک‌باره یا ذخیره ویژگی‌های عددی خودرو را فراهم می‌کند. در صورت تأیید، تا ۴۰ بردار در حافظه برنامه روی گوشی ثبت می‌شوند. بردار با شباهت بیش از ۰٫۹۶ می‌تواند برچسب یک تشخیص پذیرفته‌شده را تغییر دهد. این قابلیت برای نماهای بسیار مشابه است. حذف اصلاحات از همان صفحه امکان‌پذیر است.

### ارزیابی

پس از کنار گذاشتن ۷۲ تکرار بایتی در مقایسه با آموزش و تصاویر آزمون قبلی، ۷۲۷۰ عکس از مجموعه آزمون SIVD باقی ماند. روی کل عکس بدون تشخیص محدوده، ۶۲۹۵ مورد درست بود. در نسخه ۲٫۱ امتیازهای خام مدل برای تصویر خودرو و بازتاب افقی آن میانگین‌گیری می‌شوند. در پردازش دومرحله‌ای، آشکارساز ۶۸۸۶ مورد را پیدا کرد، ۶۱۱۷ مورد از آستانه امتیاز گذشتند و ۵۸۶۳ مورد درست بودند. دقت پاسخ‌های پذیرفته‌شده ۹۵٫۸۵٪، پوشش ۸۴٫۱٪ و سهم پاسخ درست از کل ۸۰٫۶٪ بود. این ارزیابی تک‌عکس روی رایانه با مدل‌های APK انجام شد. آزمون زنده دوربین، اصلاحات محلی و شرط سه فریم در این اعداد لحاظ نشده‌اند.

برای بازتولید از [پوشه پژوهشگران](https://drive.google.com/drive/folders/1UaYEfc2DZJ11psUp9iQm0n-mcNiTZmSA) فایل‌های train.zip، test.zip و Trained Weights/mobilenetv2_x1_0/best_attr_net.pth را دریافت کنید. در پایتون با بسته‌های torch، numpy، pillow، flatbuffers و ai-edge-litert اجرا کنید.

```sh
python tools/convert.py best_attr_net.pth android/app/src/main/assets/sivd.tflite
python tools/evaluate.py train.zip test.zip
```

F. Siahkali, S. A. Alavi and M. T. Masouleh, [SIVD, Dataset of Iranian Vehicles for Real-Time Multi-Camera Video Tracking and Recognition](https://doi.org/10.1109/ICSPIS56952.2022.10043932), ICSPIS 2022. The original authors provide the checkpoint and data. Their repository does not specify redistribution terms for the weights.

### قیمت

برنامه صفحه عمومی همان گروه در مشهد را هنگام انتخاب دریافت می‌کند. کش پنج دقیقه اعتبار دارد. نتیجه شامل قیمت پیشنهادی آگهی‌های قابل خواندن از صفحه اول در سال‌ها و کارکردهای مختلف است. فیلترهای عنوان، قیمت‌های بسیار کم و فاصله از میانه بخشی از حواله‌ها و موارد پرت را حذف می‌کنند. حداقل سه نمونه لازم است. تغییر HTML، محدودیت درخواست یا اختلال شبکه می‌تواند دریافت قیمت را متوقف کند. در این حالت لینک مستقیم دیوار در دسترس است.

### توسعه

Node.js 22، JDK 17 و Android SDK 35 لازم است. در ریشه پروژه اجرا کنید.

```sh
npm ci
npm test
npx tsc --noEmit
npm start
```

در ترمینال دیگر با گوشی متصل و USB debugging فعال، `npm run android` را اجرا کنید. برای ساخت مستقل در پوشه android روی ویندوز `gradlew.bat assembleRelease` و روی لینوکس `bash gradlew assembleRelease` را اجرا کنید.

سرویس اختیاری Express با `npm run server` اجرا می‌شود. نمونه درخواست محلی `http://localhost:3000/prices?model=peugeot%2F207i` است. نسخه موبایل مستقیماً از همان منطق مشترک قیمت‌گذاری استفاده می‌کند و به اجرای سرویس روی رایانه وابسته نیست.


اگر آگهی‌ها در پاسخ اولیه نبودند، «خواندن قیمت از صفحه دیوار» را بزنید. وقتی فهرست آگهی‌ها نمایش داده شد، «محاسبه از این صفحه» را انتخاب کنید.

---

## English

CarLens is an experimental Android app that identifies cars through the live camera and compares asking prices on Divar in Mashhad, Iran. Download the APK from [GitHub Releases](https://github.com/MohammadAmirHekmati/CarLens/releases). Preview builds support ARM phones running Android 7 or later. The signing key may change between builds, so you may need to uninstall the previous version before installing an update.

### Using the camera

Allow camera access and keep the car centered in the frame. After three consecutive matches, CarLens shows the likely model and looks up prices. To correct a result, tap the pencil icon and enter the model name.

CarLens processes camera frames on your phone. It sends only the model’s listing path to Divar for the price lookup. You can use the app without an API key.

### Vehicle recognition in version 2

[SSD MobileNet V1 COCO](https://storage.googleapis.com/download.tensorflow.org/models/tflite/coco_ssd_mobilenet_v1_1.0_quant_2018_06_29.zip) locates the vehicle in the central square of the frame. MobileNetV2, trained on [SIVD](https://github.com/Farbod-Siahkali/Iranian-Vehicle-Tracking-and-Recognition), assigns the cropped vehicle to one of 29 groups. Automatic recognition requires a model score of at least 80% and three consecutive matches. The score is uncalibrated, and the model can misidentify vehicles outside its training set.

[labels.json](labels.json) lists the recognition groups. [cars.json](cars.json) maps 33 vehicle names to Divar listing paths. The Pride 131, Saba and Nasim share one group. The Pride 111 and 132 share another. Enter the specific variant for these groups. The Toyota Camry is available through text correction because the SIVD model has no Camry class.

You can apply a correction once or save the vehicle’s numerical features for future matches. With your approval, CarLens stores up to 40 feature vectors on your phone. A saved example can override an accepted prediction when cosine similarity exceeds 0.96. This works best for nearly identical views. You can clear saved corrections from the same screen.

### Evaluation

We excluded 72 byte-for-byte duplicates of training images or previously seen test images, leaving 7,270 SIVD test photos. Classifying the full image without locating the vehicle first produced 6,295 correct predictions.

In version 2.1, CarLens averages the raw model scores for each vehicle crop and its horizontal mirror. The detector located 6,886 vehicles. Of those, 6,117 predictions passed the score threshold and 5,863 were correct.

| Metric | Result |
| --- | ---: |
| Accuracy among accepted predictions | 95.85% |
| Test photos with an accepted prediction | 84.1% |
| Correct predictions across all test photos | 80.6% |

We evaluated individual photos on a computer using the models bundled in the APK. The results exclude live camera operation, local corrections and the three-frame confirmation rule.

To reproduce the evaluation, download `train.zip`, `test.zip` and `Trained Weights/mobilenetv2_x1_0/best_attr_net.pth` from the [researchers’ shared folder](https://drive.google.com/drive/folders/1UaYEfc2DZJ11psUp9iQm0n-mcNiTZmSA). Place the three files in the project root and install `torch`, `numpy`, `pillow`, `flatbuffers` and `ai-edge-litert` in your Python environment.

```sh
python tools/convert.py best_attr_net.pth android/app/src/main/assets/sivd.tflite
python tools/evaluate.py train.zip test.zip
```

F. Siahkali, S. A. Alavi and M. T. Masouleh, [SIVD, Dataset of Iranian Vehicles for Real-Time Multi-Camera Video Tracking and Recognition](https://doi.org/10.1109/ICSPIS56952.2022.10043932), ICSPIS 2022. The authors provide the checkpoint and data. Their repository does not specify redistribution terms for the weights.

### Price estimates

CarLens fetches the public Divar page for the selected vehicle in Mashhad and caches results for five minutes. The range reflects asking prices in tomans from readable first-page listings across different model years and mileages. Filters use listing titles, unusually low prices and distance from the median to exclude some purchase-right transfers and outliers. At least three listings must remain.

Changes to Divar’s HTML, request limits or network problems can interrupt price lookups. You can open Divar directly. If the initial response contains no listings, tap **خواندن قیمت از دیوار** (Read prices from Divar). Once the listings appear, tap **محاسبه از این صفحه** (Calculate from this page).

### Development

Install Node.js 22, JDK 17 and Android SDK 35. Run these commands from the project root.

```sh
npm ci
npm test
npx tsc --noEmit
npm start
```

Connect an Android phone with USB debugging enabled. In another terminal, run `npm run android`. To build a standalone APK, open the `android` directory and run `gradlew.bat assembleRelease` on Windows or `bash gradlew assembleRelease` on Linux.

To start the optional Express service, run `npm run server`. Try a local request at `http://localhost:3000/prices?model=peugeot%2F207i`. The mobile app runs the shared pricing logic directly and works independently of the desktop service.


