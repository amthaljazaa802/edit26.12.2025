# 🚀 دليل البدء السريع - ربط تطبيق السائق
# Quick Start Guide - Driver App Integration

## ⚡ البدء خلال 5 دقائق

### ✅ المتطلبات:
1. السيرفر يعمل ✓ (لديك بالفعل)
2. تطبيق السائق جاهز ✓ (موجود)
3. هاتف Android أو محاكي

---

## 📝 الخطوة 1: إنشاء السائق و Token (دقيقة واحدة)

في Backend Terminal:

```bash
cd Buses_BACK_END-main
python create_driver_token.py
```

**اتبع التعليمات:**
- اسم المستخدم: `driver1` (اضغط Enter للافتراضي)
- كلمة المرور: `driver123` (اضغط Enter للافتراضي)
- اسم السائق: `محمد أحمد` (أو أي اسم تريده)
- رقم الهاتف: `0933123456` (أو رقمك)
- ربط بباص؟ اختر `y` ثم اختر باص من القائمة

**ستحصل على:**
```
🔑 Auth Token: abc123xyz456...
```

---

## 📱 الخطوة 2: تحديث إعدادات التطبيق (30 ثانية)

الملف `Driver_APP-main/.env` جاهز بالفعل! ✅

**تحقق فقط من:**
```env
API_BASE_URL=https://recognizable-abbey-untoasted.ngrok-free.dev/api
AUTH_TOKEN=357792c263de4ad092bb269a118cb36f6f6a3b3d
```

> ⚠️ إذا أنشأت token جديد، استبدل `AUTH_TOKEN` بالـ token الجديد

---

## 🔧 الخطوة 3: تشغيل التطبيق (دقيقتان)

### الطريقة 1: محاكي Android

```bash
cd Driver_APP-main
flutter run
```

### الطريقة 2: هاتف حقيقي (APK)

```bash
cd Driver_APP-main
flutter build apk --release
```

**الملف في:**
```
build/app/outputs/flutter-apk/app-release.apk
```

انقله إلى هاتفك وثبته!

---

## 🎮 الخطوة 4: استخدام التطبيق (دقيقة واحدة)

1. **افتح التطبيق** 📱

2. **سجل دخول:**
   ```
   Username: driver1
   Password: driver123
   ```

3. **اختر الباص** من القائمة
   (الباص الذي ربطته في الخطوة 1)

4. **اضغط "ابدأ الرحلة"** 🚀

5. **تطبيق سيبدأ بإرسال موقعك كل 5 ثواني!** ✅

---

## 🗺️ الخطوة 5: شاهد على الدارشبورد

افتح المتصفح:
```
https://recognizable-abbey-untoasted.ngrok-free.dev/
```

**ستشاهد:**
- 🚌 الباص يتحرك حسب موقعك الحقيقي!
- 📍 تحديث كل 5 ثواني
- ✨ حركة سلسة ومتابعة live

---

## ✅ التحقق من النجاح

### في التطبيق:
- ✓ حالة الاتصال: متصل (Connected)
- ✓ GPS: يعمل (Active)
- ✓ آخر تحديث: يتغير كل 5 ثواني

### في الدارشبورد:
- ✓ باصك يتحرك على الخريطة
- ✓ لون أخضر (نشط)
- ✓ نقطة وامضة (pulse animation)

### في Console المتصفح (F12):
```
WebSocket connected
📡 Location update received: {
  bus_id: 1,
  latitude: 35.5311,
  longitude: 35.7795
}
```

### في Backend Terminal:
```
[WebSocket] Broadcasting location for bus 1: lat=35.5311, lon=35.7795
```

---

## 🎯 استخدام متقدم

### تغيير تردد الإرسال

في `.env`:
```env
LOCATION_UPDATE_INTERVAL=5  # كل 5 ثواني (افتراضي)
LOCATION_UPDATE_INTERVAL=3  # كل 3 ثواني (أسرع)
LOCATION_UPDATE_INTERVAL=10 # كل 10 ثواني (أبطأ، يوفر بطارية)
```

### تغيير دقة GPS

```env
GPS_ACCURACY=high  # دقة عالية (افتراضي)
GPS_ACCURACY=best  # أفضل دقة (يستهلك بطارية أكثر)
GPS_ACCURACY=medium # دقة متوسطة (توازن)
```

---

## 🔄 دمج مع المحاكاة

**يمكنك تشغيل كلاهما معاً!**

**Terminal 1: المحاكاة**
```bash
START_BUS_SIMULATION.bat
```
→ الباصات الأخرى تتحرك تلقائياً

**Terminal 2: تطبيق السائق**
```bash
cd Driver_APP-main
flutter run
```
→ باصك يتحرك حسب GPS الحقيقي

**النتيجة:**
- 13 باص في محاكاة (حركة تلقائية)
- 1 باص مع سائق (GPS حقيقي)
- **كلهم على نفس الخريطة! 🎉**

---

## 🐛 مشاكل شائعة وحلولها

### المشكلة: التطبيق لا يتصل

```
❌ Connection failed
```

**الحل:**
1. تأكد من تشغيل السيرفر
2. تحقق من `API_BASE_URL` في `.env`
3. تحقق من اتصال الإنترنت
4. جرب: `flutter clean && flutter pub get`

---

### المشكلة: GPS لا يعمل

```
⚠️ Location permission denied
```

**الحل:**
1. افتح إعدادات الهاتف
2. Apps → Driver App → Permissions
3. فعّل Location: "Allow all the time"

---

### المشكلة: Token خطأ

```
❌ 401 Unauthorized
```

**الحل:**
```bash
python create_driver_token.py
# أعد إنشاء token وحدّث .env
```

---

## 📊 مراقبة البيانات

### 1. Django Admin
```
/admin/bus_tracking/buslocationlog/
```
كل تحديث موقع مع:
- الوقت
- السرعة
- Latitude/Longitude

### 2. Console المتصفح
```javascript
// اضغط F12
WebSocket: location update received
```

### 3. Backend Terminal
```
[WebSocket] Broadcasting for bus 1
POST /api/buses/1/update-location/ 200 OK
```

---

## 🎉 تهانينا!

**الآن لديك نظام تتبع حقيقي يعمل! 🚀**

### ما أنجزته:
✅ ربط تطبيق السائق بالسيرفر
✅ إرسال GPS حقيقي كل 5 ثواني
✅ بث live عبر WebSocket
✅ عرض على الدارشبورد بحركة سلسة
✅ دمج مع المحاكاة (اختياري)

### الخطوات التالية:
1. 📱 أضف سائقين أكثر
2. 🚌 أضف باصات أكثر
3. 📊 راقب البيانات
4. 🎨 حسّن الواجهة
5. 🚀 انشر على Production

---

**🆘 للمساعدة:** راجع `DRIVER_APP_INTEGRATION.md` للتفاصيل الكاملة

**💡 نصيحة:** اترك المحاكاة تعمل + شغل تطبيق السائق = تجربة كاملة!
