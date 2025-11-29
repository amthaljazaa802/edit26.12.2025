# 🚗 دليل ربط تطبيق السائق مع النظام
# Driver App Integration Guide

## 📋 نظرة عامة / Overview

عندما يشغل السائق التطبيق، يحدث التالي:
1. **التطبيق يأخذ موقع GPS** من هاتف السائق كل بضع ثوان
2. **يرسل الموقع للسيرفر** عبر API
3. **السيرفر يحفظ الموقع** في قاعدة البيانات
4. **السيرفر يبث التحديث** عبر WebSocket
5. **الدارشبورد يستقبل التحديث** ويحرك الباص على الخريطة

---

## 🔄 دورة البيانات / Data Flow

```
📱 Driver App (Flutter)
    ↓ GPS Location
    ↓ (latitude, longitude, speed)
    ↓ HTTP POST
🌐 Django API: /api/buses/{bus_id}/update-location/
    ↓ Save to Database
    ↓ Broadcast via WebSocket
📡 WebSocket Channel: 'bus_locations'
    ↓ Real-time update
🖥️ Dashboard (Browser)
    ↓ Receive update
🗺️ Map Animation (Leaflet)
```

---

## ⚙️ الإعداد الحالي / Current Setup

### 1. **Backend API** (✅ جاهز)

**Endpoint:**
```
POST /api/buses/{bus_id}/update-location/
```

**Request Body:**
```json
{
  "latitude": "35.5311",
  "longitude": "35.7795",
  "speed": "45.5"
}
```

**Headers:**
```
Authorization: Token <auth_token>
Content-Type: application/json
```

**Response:**
```json
{
  "status": "success",
  "bus_id": 1,
  "location_updated": true
}
```

---

### 2. **Driver App** (✅ جاهز)

**ملف:** `lib/services/api_service.dart`

```dart
Future<void> updateLocation(
  String busId, 
  double latitude, 
  double longitude, 
  double speed
) async {
  final url = Uri.parse('$_baseUrl/buses/$busId/update-location/');
  final headers = {
    'Authorization': 'Token $_authToken',
    'Content-Type': 'application/json',
  };
  final body = jsonEncode({
    'latitude': latitude.toString(),
    'longitude': longitude.toString(),
    'speed': speed.toString(),
  });
  
  await http.post(url, headers: headers, body: body);
}
```

---

### 3. **WebSocket Broadcasting** (✅ جاهز)

في `views.py` سطر 271-288:
```python
channel_layer = get_channel_layer()
async_to_sync(channel_layer.group_send)(
    'bus_locations',
    {
        'type': 'bus_location_update',
        'data': {
            'bus_id': bus.bus_id,
            'license_plate': bus.license_plate,
            'latitude': lat,
            'longitude': lon,
            'speed': speed,
            'timestamp': timezone.now().isoformat(),
        }
    }
)
```

---

## 🚀 خطوات الربط / Integration Steps

### الخطوة 1: إعداد ملف `.env` في Driver App

في `Driver_APP-main/`, أنشئ ملف `.env`:

```env
# API Configuration
API_BASE_URL=https://recognizable-abbey-untoasted.ngrok-free.dev/api
AUTH_TOKEN=your-actual-token-here

# App Configuration
APP_NAME=Driver App
APP_VERSION=1.0.0
```

**⚠️ مهم:** يجب الحصول على Token صحيح من Django:

```bash
# في Backend Terminal:
cd Buses_BACK_END-main
python manage.py shell

# ثم:
from rest_framework.authtoken.models import Token
from django.contrib.auth.models import User

# إنشاء مستخدم للسائق
user = User.objects.create_user(username='driver1', password='driver123')

# إنشاء Token
token = Token.objects.create(user=user)
print(f"Token: {token.key}")
```

---

### الخطوة 2: ربط السائق بالباص في Django Admin

1. **افتح Django Admin:**
   ```
   https://recognizable-abbey-untoasted.ngrok-free.dev/admin/
   ```

2. **اذهب إلى Drivers**

3. **أنشئ سائق جديد:**
   - Driver Name: محمد أحمد
   - License Number: (اختياري)
   - Contact Number: 0933123456
   - **User:** اختر `driver1` (المستخدم الذي أنشأناه)

4. **اذهب إلى Buses**

5. **اختر باص واربطه بالسائق:**
   - مثلاً: `اللاذقية 12345`
   - Current Driver: اختر السائق
   - احفظ

---

### الخطوة 3: تشغيل تطبيق السائق

#### **3.1 تثبيت المتطلبات:**

```bash
cd Driver_APP-main
flutter pub get
```

#### **3.2 تشغيل على محاكي Android:**

```bash
# تأكد من تشغيل Android Emulator أولاً
flutter run
```

#### **3.3 تشغيل على جهاز فعلي:**

```bash
# توصيل الهاتف عبر USB + تفعيل USB Debugging
flutter run

# أو بناء APK:
flutter build apk --release
# الملف في: build/app/outputs/flutter-apk/app-release.apk
```

---

### الخطوة 4: استخدام التطبيق

1. **افتح التطبيق على الهاتف**

2. **سجل دخول:**
   - Username: driver1
   - Password: driver123

3. **اختر الباص:**
   - اختر باصك من القائمة (مثلاً: اللاذقية 12345)

4. **ابدأ الرحلة (Start Trip):**
   - اضغط على "ابدأ الرحلة"
   - التطبيق سيبدأ بإرسال الموقع تلقائياً

5. **شاهد على الدارشبورد:**
   - افتح: https://recognizable-abbey-untoasted.ngrok-free.dev/
   - **سترى الباص يتحرك حسب موقعك الحقيقي!** 🎉

---

## 🔧 إعدادات متقدمة / Advanced Settings

### تغيير تردد الإرسال

في تطبيق السائق، ابحث عن:
```dart
// lib/screens/driving_screen.dart (مثلاً)
Timer.periodic(Duration(seconds: 5), (timer) {
  // أرسل الموقع كل 5 ثواني
  _sendLocationUpdate();
});
```

**للإرسال الأسرع:**
```dart
Timer.periodic(Duration(seconds: 2), (timer) {
  // كل ثانيتين
});
```

**للإرسال الأبطأ (توفير البطارية):**
```dart
Timer.periodic(Duration(seconds: 10), (timer) {
  // كل 10 ثواني
});
```

---

### تفعيل GPS بدقة عالية

في `android/app/src/main/AndroidManifest.xml`:
```xml
<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />
<uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />
```

في `lib/services/location_service.dart`:
```dart
LocationSettings locationSettings = LocationSettings(
  accuracy: LocationAccuracy.high, // دقة عالية
  distanceFilter: 10, // تحديث كل 10 متر
);
```

---

## 🔀 الانتقال من المحاكاة إلى GPS الحقيقي

### السيناريو 1: استخدام كلاهما معاً

✅ **يمكنك تشغيل المحاكاة + تطبيق السائق معاً!**

- الباصات في المحاكاة ستستمر بالحركة التلقائية
- الباص الذي معه سائق سيتحرك حسب GPS السائق
- كلاهما يظهر على نفس الخريطة

### السيناريو 2: استخدام GPS فقط

**إيقاف المحاكاة:**
```bash
# في Terminal المحاكاة:
Ctrl+C
```

**الآن فقط الباصات مع سائقين سيتحركون**

---

## 📊 مراقبة البيانات / Monitoring

### 1. في Django Admin:

```
/admin/bus_tracking/buslocationlog/
```
ستشاهد:
- كل تحديث موقع
- الوقت
- السرعة
- الموقع (latitude, longitude)

### 2. في Console المتصفح (F12):

```javascript
WebSocket connected for live tracking
📡 Received location update: {
  bus_id: 1,
  license_plate: "اللاذقية 12345",
  latitude: 35.5311,
  longitude: 35.7795,
  speed: 45.5
}
```

### 3. في Backend Terminal:

```
[WebSocket] Broadcasting location update for bus 1: lat=35.5311, lon=35.7795
[WebSocket] Broadcast completed for bus 1
```

---

## 🐛 حل المشاكل / Troubleshooting

### المشكلة 1: التطبيق لا يرسل الموقع

**الحلول:**
1. تأكد من تفعيل GPS على الهاتف
2. تأكد من إعطاء صلاحية الموقع للتطبيق
3. تحقق من اتصال الإنترنت
4. تحقق من Token في `.env`

### المشكلة 2: الموقع لا يظهر على الخريطة

**الحلول:**
1. تحقق من Console - هل هناك أخطاء؟
2. تحقق من WebSocket - هل متصل؟
3. أعد تحميل الدارشبورد (Ctrl+Shift+R)
4. تحقق من Backend Terminal - هل يصل الطلب؟

### المشكلة 3: Token خطأ (401 Unauthorized)

**الحل:**
```bash
# أعد إنشاء Token
python manage.py shell
from rest_framework.authtoken.models import Token
Token.objects.filter(user__username='driver1').delete()
token = Token.objects.create(user=User.objects.get(username='driver1'))
print(token.key)
```

---

## 🎯 مثال عملي / Practical Example

### تجربة كاملة:

1. **شغل السيرفر:**
   ```
   START_SERVER_NETWORK.bat
   ```

2. **شغل المحاكاة للباصات الأخرى:**
   ```
   START_BUS_SIMULATION.bat
   ```

3. **شغل تطبيق السائق:**
   ```
   cd Driver_APP-main
   flutter run
   ```

4. **سجل دخول في التطبيق:**
   - Username: driver1
   - Password: driver123

5. **اختر الباص وابدأ الرحلة**

6. **افتح الدارشبورد:**
   ```
   https://recognizable-abbey-untoasted.ngrok-free.dev/
   ```

7. **شاهد السحر! 🎉**
   - 13 باص يتحركون تلقائياً (المحاكاة)
   - 1 باص يتحرك حسب موقعك (GPS حقيقي)

---

## 📱 ميزات إضافية في التطبيق

### 1. حالة الباص (Bus Status)

في التطبيق، يمكن تغيير حالة الباص:
- 🟢 نشط (Active)
- 🟡 متأخر (Delayed)  
- 🔴 خارج المسار (Off Route)
- ⚪ متوقف (Stopped)

### 2. تنبيهات تلقائية

السيرفر يرسل تنبيهات إذا:
- الباص خارج المسار (> 500 متر من أقرب محطة)
- السرعة مرتفعة جداً
- توقف طويل

### 3. سجل الرحلات

كل رحلة تُسجل مع:
- وقت البداية والنهاية
- المسافة المقطوعة
- متوسط السرعة
- عدد الركاب (إن وجد)

---

## 🔐 الأمان / Security

### في الإنتاج (Production):

1. **استخدم HTTPS دائماً** ✅
2. **فعّل التحقق من SSL Certificate** ✅
3. **غيّر Token بشكل دوري**
4. **استخدم JWT بدلاً من Token** (اختياري)
5. **حدّد معدل الطلبات (Rate Limiting)**

---

## 📈 الخطوات التالية / Next Steps

1. ✅ **اختبر النظام** - تأكد أن كل شيء يعمل
2. 🔗 **أضف باصات أكثر** - سجل سائقين جدد
3. 📊 **راقب الأداء** - شاهد البيانات في Admin
4. 🎨 **حسّن الواجهة** - أضف ميزات جديدة
5. 🚀 **انشر على Production** - استخدم سيرفر حقيقي

---

## ✨ الخلاصة

**الآن لديك نظام متكامل:**

🚗 **تطبيق السائق** → يأخذ GPS
📡 **Django API** → يستقبل ويحفظ
🌐 **WebSocket** → يبث live
🗺️ **Dashboard** → يعرض بحركة سلسة

**كل ما عليك:**
1. شغل السيرفر
2. شغل تطبيق السائق
3. شاهد الباص يتحرك على الخريطة! 🎉

---

**🆘 للمساعدة:** إذا واجهت أي مشكلة، تحقق من:
- Console المتصفح (F12)
- Backend Terminal
- تطبيق السائق logs
