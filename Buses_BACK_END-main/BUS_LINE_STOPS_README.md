# 🚌 نظام ترتيب مواقف الباصات

## ما تم إضافته:

### 1️⃣ Model Updates (models.py)
تم تحديث `BusLineStop` ليشمل:
- ✅ `order`: ترتيب الموقف في الخط (1، 2، 3...)
- ✅ `estimated_minutes_from_start`: الوقت المتوقع بالدقائق من بداية الخط
- ✅ `is_major_stop`: هل هذا موقف رئيسي؟
- ✅ `related_name` للعلاقات: `line_stops` و `stop_lines`

### 2️⃣ Admin Dashboard Enhancements (admin.py)
#### واجهة احترافية للإدارة:

**BusLineAdmin:**
- عرض عدد المواقف لكل خط
- Inline editing للمواقف مباشرة من صفحة الخط
- يمكن إضافة/حذف/تعديل ترتيب المواقف

**BusLineStopAdmin:**
- تعديل سريع للترتيب والأوقات
- فلترة حسب الخط والمواقف الرئيسية
- تعديل مباشر من الجدول (list_editable)

**BusStopAdmin:**
- عرض عدد الخطوط التي تمر بكل موقف

### 3️⃣ API Enhancements (serializers.py)

#### BusLineStopSerializer - جديد:
```json
{
  "id": 1,
  "stop_id": "stop_123",
  "stop_name": "محطة الجامعة",
  "latitude": 33.5138,
  "longitude": 36.2765,
  "order": 3,
  "estimated_minutes_from_start": 15,
  "is_major_stop": true
}
```

#### BusLineSerializer - محدث:
```json
{
  "route_id": 1,
  "route_name": "الخط الأول",
  "route_description": "جامعة - وسط البلد",
  "estimated_travel_time": "01:00:00",
  "stops_count": 8,
  "stops": [
    {
      "id": 1,
      "stop_id": "stop_1",
      "stop_name": "محطة البداية",
      "order": 1,
      "estimated_minutes_from_start": 0,
      "is_major_stop": true
    },
    ...
  ]
}
```

#### BusStopSerializer - محدث:
```json
{
  "stop_id": "stop_123",
  "stop_name": "محطة الجامعة",
  "location": {
    "latitude": 33.5138,
    "longitude": 36.2765
  },
  "lines": [
    {
      "route_id": 1,
      "route_name": "الخط الأول",
      "order": 3,
      "estimated_minutes": 15,
      "is_major_stop": true
    }
  ]
}
```

## 📝 كيفية الاستخدام:

### 1. إدارة المواقف من Dashboard:

```
1. افتح: http://localhost:8000/admin
2. اختر "Bus lines"
3. اضغط على أي خط
4. شوف قسم "المواقف في هذا الخط" تحت
5. أضف مواقف جديدة مع:
   - اختيار الموقف
   - ترتيبه
   - الوقت المتوقع
   - هل هو رئيسي؟
```

### 2. استخدام Script التلقائي:

```bash
python setup_line_stops.py
```

هذا الـscript رح:
- ✅ يحذف البيانات القديمة
- ✅ يضيف 5-8 مواقف لكل خط
- ✅ يحدد الترتيب والأوقات تلقائياً
- ✅ يعلم المواقف الرئيسية

### 3. API Endpoints:

#### الحصول على خط مع مواقفه:
```
GET /api/bus-lines/<route_id>/
```

#### الحصول على كل الخطوط مع مواقفها:
```
GET /api/bus-lines/
```

#### الحصول على موقف مع الخطوط اللي تمر فيه:
```
GET /api/bus-stops/<stop_id>/
```

## 🎯 الفوائد:

1. **للمستخدمين:**
   - معرفة ترتيب المواقف
   - الوقت المتوقع للوصول
   - معرفة المواقف الرئيسية

2. **للسائقين:**
   - معرفة المسار الصحيح
   - الالتزام بالجدول الزمني

3. **للإدارة:**
   - تنظيم الخطوط بسهولة
   - تحديث الجداول الزمنية
   - تحليل الأداء

## 🔄 Migration:

```bash
python manage.py makemigrations
python manage.py migrate
```

## ✅ Testing:

```bash
# Setup test data
python setup_line_stops.py

# Start server
python manage.py runserver

# Test API
curl http://localhost:8000/api/bus-lines/
```

## 📊 Database Schema:

```
BusLineStop:
├── id (PK)
├── bus_line_id (FK -> BusLine)
├── bus_stop_id (FK -> BusStop)  
├── order (Integer) - ترتيب الموقف
├── estimated_minutes_from_start (Integer) - الوقت من البداية
└── is_major_stop (Boolean) - موقف رئيسي؟

Unique Constraint: (bus_line, order)
```

## 🎨 في التطبيق Flutter:

البيانات جاهزة للاستخدام في:
- عرض مسار الخط على الخريطة
- حساب وقت الوصول
- إظهار المواقف القادمة
- تمييز المواقف الرئيسية

---
✨ **النظام جاهز للاستخدام الكامل!**
