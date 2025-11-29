# 🚌 دليل محاكاة حركة الباصات
# Bus Movement Simulation Guide

## ✨ الميزات الجديدة / New Features

### 1. **محاكاة الحركة التلقائية** / Automatic Movement Simulation
- الباصات تتحرك تلقائياً على الخريطة كل 3 ثواني
- حركة واقعية مع تنويع عشوائي في الاتجاهات
- الباصات تبقى ضمن حدود اللاذقية

### 2. **حركة سلسة (Smooth Animation)**
- انتقال سلس بين المواقع بدون قفزات
- مدة الانتقال: 1 ثانية
- استخدام easing function للحركة الطبيعية

### 3. **بث مباشر عبر WebSocket**
- التحديثات ترسل مباشرة للمتصفح
- لا حاجة لإعادة تحميل الصفحة
- تحديث فوري لجميع المستخدمين

---

## 🚀 كيفية الاستخدام / How to Use

### الطريقة 1: استخدام ملف Batch (أسهل)

1. **شغل السيرفر أولاً:**
   ```
   START_SERVER_NETWORK.bat
   ```

2. **شغل محاكاة الحركة:**
   ```
   START_BUS_SIMULATION.bat
   ```

3. **افتح الدارشبورد في المتصفح:**
   ```
   https://recognizable-abbey-untoasted.ngrok-free.dev/
   ```

4. **شاهد الباصات تتحرك! 🎉**

---

### الطريقة 2: استخدام Command Line

```bash
# في Terminal منفصل:
cd Buses_BACK_END-main
python simulate_live_movement.py
```

---

## 📊 ماذا يحدث؟ / What's Happening?

```
🚌 بدء محاكاة حركة الباصات مع البث المباشر...
⏱️  التحديث كل 3 ثواني
📡 البث عبر WebSocket على: ws://localhost:8000/ws/bus-locations/
⛔ اضغط Ctrl+C للإيقاف

🔄 [12:34:56] التحديث #1
  ✅ اللاذقية 12345: (35.531100, 35.779500) 📡
  ✅ اللاذقية 67890: (35.535000, 35.785000) 📡
  ✅ اللاذقية 11223: (35.528000, 35.775000) 📡
  ...
📊 تم تحريك 8/8 | بث 8 تحديث
```

---

## 🎮 التحكم بالمحاكاة / Simulation Control

### تغيير سرعة التحديث:

في `simulate_live_movement.py`:
```python
# سطر 150:
simulate_movement_with_broadcast(interval=3)  # 3 ثواني

# للتحديث كل ثانية واحدة:
simulate_movement_with_broadcast(interval=1)

# للتحديث كل 10 ثواني:
simulate_movement_with_broadcast(interval=10)
```

### تغيير سرعة الحركة:

```python
# سطر 20:
def move_bus(bus, distance=0.0008):  # 80-90 متر

# للحركة أسرع:
def move_bus(bus, distance=0.002)    # ~200 متر

# للحركة أبطأ:
def move_bus(bus, distance=0.0003)   # ~30 متر
```

---

## 🔍 التحقق من عمل النظام / Verify System Working

### 1. في Console المتصفح (F12):
```
✅ Emergency map ready!
🚌 Loading buses...
📡 Fetching bus locations...
📦 Received buses: [8 buses]
✅ Bus اللاذقية 12345 has location: {latitude: 35.5311, ...}
WebSocket connected for live tracking
```

### 2. في Terminal المحاكاة:
```
✅ اللاذقية 12345: (35.531100, 35.779500) 📡
📊 تم تحريك 8/8 | بث 8 تحديث
```

### 3. على الخريطة:
- يجب أن ترى 8 باصات خضراء 🚌
- كل باص له نقطة خضراء وامضة (pulse animation)
- الباصات تتحرك بسلاسة كل 3 ثواني

---

## ⚙️ الإعدادات المتقدمة / Advanced Settings

### حدود اللاذقية (في `simulate_live_movement.py`):
```python
# سطر 50-51:
new_lat = max(35.48, min(35.58, new_lat))
new_lng = max(35.74, min(35.82, new_lng))

# لتوسيع المنطقة:
new_lat = max(35.40, min(35.65, new_lat))
new_lng = max(35.70, min(35.85, new_lng))
```

### مدة الحركة السلسة (في `dashboard.js`):
```javascript
// سطر 453:
animateMarker(busMarkers[busId], currentLatLng, newLatLng, 1000);
                                                            ^^^^
                                                            1 ثانية

// للحركة أسرع:
animateMarker(..., 500);   // نصف ثانية

// للحركة أبطأ:
animateMarker(..., 2000);  // ثانيتين
```

---

## 🐛 حل المشاكل / Troubleshooting

### المشكلة: الباصات لا تتحرك

**الحل:**
1. تأكد من تشغيل `START_BUS_SIMULATION.bat`
2. تحقق من Console للأخطاء
3. أعد تشغيل السيرفر

### المشكلة: الحركة متقطعة

**الحل:**
1. تحقق من سرعة الإنترنت
2. قلل عدد الباصات
3. زد interval في المحاكاة

### المشكلة: WebSocket غير متصل

**الحل:**
1. تأكد من تشغيل Daphne/ASGI server
2. تحقق من `START_ASGI_SERVER.bat`
3. راجع `routing.py` و `consumers.py`

---

## 📝 ملاحظات مهمة / Important Notes

⚠️ **المحاكاة للتطوير فقط**
- هذه محاكاة للاختبار والتطوير
- في الإنتاج، استخدم GPS حقيقي من تطبيق السائق

🔋 **استهلاك الموارد**
- المحاكاة تستهلك CPU بشكل معتدل
- تأكد من إيقافها عند عدم الحاجة

💾 **قاعدة البيانات**
- المواقع القديمة تُحذف تلقائياً لتوفير المساحة
- يتم الاحتفاظ بالموقع الأخير فقط

---

## 🎯 الخطوات التالية / Next Steps

1. ✅ **تجربة المحاكاة** - شغل النظام وشوف الباصات تتحرك
2. 🔗 **ربط مع تطبيق السائق** - استخدام GPS حقيقي
3. 📱 **تحسين الأداء** - optimizing WebSocket connections
4. 🗺️ **إضافة طرق** - رسم مسارات الباصات
5. 📊 **إحصائيات** - تتبع سرعة ومسافة الباصات

---

## 🆘 للمساعدة / Support

إذا واجهت أي مشكلة:
1. تحقق من Console (F12)
2. راجع Terminal للأخطاء
3. أعد تشغيل السيرفر والمحاكاة

**كل شيء جاهز! 🎉 شغل المحاكاة وشوف الباصات تتحرك على الخريطة! 🚌**
