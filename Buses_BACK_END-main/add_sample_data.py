import os
import django

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'BusTrackingSystem.settings')
django.setup()

from bus_tracking.models import Bus, BusLine, BusStop, Location, BusLineStop
from django.contrib.auth.models import User

print("🚀 إضافة بيانات تجريبية...")

# 1. إضافة محطات الباص
print("\n📍 إضافة المحطات...")
stops_data = [
    {"name": "محطة الجامعة", "lat": 31.9454, "lon": 35.9284},
    {"name": "محطة المدينة", "lat": 31.9500, "lon": 35.9330},
    {"name": "محطة الشميساني", "lat": 31.9600, "lon": 35.9100},
    {"name": "محطة عبدون", "lat": 31.9550, "lon": 35.8900},
    {"name": "محطة وسط البلد", "lat": 31.9520, "lon": 35.9350},
]

bus_stops = []
for stop_data in stops_data:
    location = Location.objects.create(
        latitude=stop_data["lat"],
        longitude=stop_data["lon"]
    )
    bus_stop = BusStop.objects.create(
        stop_name=stop_data["name"],
        location=location
    )
    bus_stops.append(bus_stop)
    print(f"   ✅ تم إضافة: {stop_data['name']}")

# 2. إضافة خطوط الباص
print("\n🛣️  إضافة الخطوط...")
line1 = BusLine.objects.create(
    route_name="الخط الأول - جامعة/وسط البلد",
    route_description="خط يربط الجامعة بوسط المدينة"
)
print(f"   ✅ تم إضافة: {line1.route_name}")

line2 = BusLine.objects.create(
    route_name="الخط الثاني - الشميساني/عبدون",
    route_description="خط سريع للمناطق الغربية"
)
print(f"   ✅ تم إضافة: {line2.route_name}")

# 3. ربط المحطات بالخطوط
print("\n🔗 ربط المحطات بالخطوط...")
# الخط الأول
BusLineStop.objects.create(bus_line=line1, bus_stop=bus_stops[0], order=1)  # الجامعة
BusLineStop.objects.create(bus_line=line1, bus_stop=bus_stops[1], order=2)  # المدينة
BusLineStop.objects.create(bus_line=line1, bus_stop=bus_stops[4], order=3)  # وسط البلد
print("   ✅ تم ربط محطات الخط الأول")

# الخط الثاني
BusLineStop.objects.create(bus_line=line2, bus_stop=bus_stops[2], order=1)  # الشميساني
BusLineStop.objects.create(bus_line=line2, bus_stop=bus_stops[3], order=2)  # عبدون
BusLineStop.objects.create(bus_line=line2, bus_stop=bus_stops[1], order=3)  # المدينة
print("   ✅ تم ربط محطات الخط الثاني")

# 4. إضافة باصات
print("\n🚌 إضافة الباصات...")
bus1 = Bus.objects.create(
    license_plate="ABC-101",
    qr_code_value="BUS101QR",
    bus_line=line1
)
print(f"   ✅ تم إضافة باص: {bus1.license_plate}")

bus2 = Bus.objects.create(
    license_plate="ABC-102",
    qr_code_value="BUS102QR",
    bus_line=line1
)
print(f"   ✅ تم إضافة باص: {bus2.license_plate}")

bus3 = Bus.objects.create(
    license_plate="ABC-201",
    qr_code_value="BUS201QR",
    bus_line=line2
)
print(f"   ✅ تم إضافة باص: {bus3.license_plate}")

# 5. إضافة سائقين (مستخدمين فقط)
print("\n👨‍✈️ إضافة السائقين...")
# سائق 1
try:
    driver1_user = User.objects.create_user(
        username='driver1',
        password='driver123',
        first_name='أحمد',
        last_name='محمد'
    )
    print(f"   ✅ تم إضافة سائق: driver1 (باص {bus1.license_plate})")
except Exception as e:
    print(f"   ⚠️  السائق driver1: {e}")

# سائق 2
try:
    driver2_user = User.objects.create_user(
        username='driver2',
        password='driver123',
        first_name='خالد',
        last_name='علي'
    )
    print(f"   ✅ تم إضافة سائق: driver2 (باص {bus2.license_plate})")
except Exception as e:
    print(f"   ⚠️  السائق driver2: {e}")

# سائق 3
try:
    driver3_user = User.objects.create_user(
        username='driver3',
        password='driver123',
        first_name='محمود',
        last_name='حسن'
    )
    print(f"   ✅ تم إضافة سائق: driver3 (باص {bus3.license_plate})")
except Exception as e:
    print(f"   ⚠️  السائق driver3: {e}")

print("\n" + "="*50)
print("✨ تم إضافة جميع البيانات التجريبية بنجاح!")
print("="*50)
print("\n📊 ملخص البيانات:")
print(f"   🚏 المحطات: {BusStop.objects.count()}")
print(f"   🛣️  الخطوط: {BusLine.objects.count()}")
print(f"   🚌 الباصات: {Bus.objects.count()}")
print(f"   👨‍✈️ السائقين: {User.objects.filter(username__startswith='driver').count()}")
print("\n🔐 بيانات تسجيل الدخول للسائقين:")
print("   Username: driver1 | Password: driver123")
print("   Username: driver2 | Password: driver123")
print("   Username: driver3 | Password: driver123")
print("\n🌐 افتح التطبيق الآن وشوف البيانات!")
