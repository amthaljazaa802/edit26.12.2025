"""
محاكاة حركة الباصات - Simulate Bus Movement
يقوم بتحديث مواقع الباصات كل بضع ثوان لمحاكاة الحركة الحقيقية
"""
import os
import django
import time
import random
from datetime import datetime

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'BusTrackingSystem.settings')
django.setup()

from bus_tracking.models import Bus, Location

def move_bus(bus, distance=0.001):
    """
    تحريك الباص بمسافة عشوائية صغيرة
    distance: المسافة بالدرجات (حوالي 100 متر)
    """
    if not bus.current_location:
        return
    
    # حركة عشوائية في 8 اتجاهات
    directions = [
        (distance, 0),      # شرق
        (-distance, 0),     # غرب
        (0, distance),      # شمال
        (0, -distance),     # جنوب
        (distance, distance),    # شمال شرق
        (-distance, distance),   # شمال غرب
        (distance, -distance),   # جنوب شرق
        (-distance, -distance),  # جنوب غرب
    ]
    
    # اختيار اتجاه عشوائي
    lat_change, lng_change = random.choice(directions)
    
    # الموقع الحالي
    current_lat = float(bus.current_location.latitude)
    current_lng = float(bus.current_location.longitude)
    
    # الموقع الجديد
    new_lat = current_lat + lat_change
    new_lng = current_lng + lng_change
    
    # حدود اللاذقية لمنع الباصات من الخروج عن المدينة
    # Lattakia bounds: lat (35.50 - 35.56), lng (35.76 - 35.80)
    new_lat = max(35.50, min(35.56, new_lat))
    new_lng = max(35.76, min(35.80, new_lng))
    
    # إنشاء موقع جديد
    new_location = Location.objects.create(
        latitude=new_lat,
        longitude=new_lng
    )
    
    # تحديث موقع الباص
    bus.current_location = new_location
    bus.save()
    
    return new_lat, new_lng

def simulate_movement(interval=5, duration=None):
    """
    محاكاة حركة جميع الباصات
    interval: الوقت بين كل تحديث بالثواني (افتراضي 5 ثواني)
    duration: مدة المحاكاة بالثواني (None = لانهائي)
    """
    print("🚌 بدء محاكاة حركة الباصات...")
    print(f"⏱️  التحديث كل {interval} ثواني")
    print("⛔ اضغط Ctrl+C للإيقاف\n")
    
    start_time = time.time()
    iteration = 0
    
    try:
        while True:
            iteration += 1
            print(f"\n{'='*60}")
            print(f"🔄 التحديث #{iteration} - {datetime.now().strftime('%H:%M:%S')}")
            print(f"{'='*60}")
            
            # الحصول على جميع الباصات التي لها مواقع
            buses = Bus.objects.filter(current_location__isnull=False)
            
            if not buses.exists():
                print("⚠️  لا توجد باصات مع مواقع!")
                break
            
            # تحريك كل باص
            for bus in buses:
                try:
                    new_lat, new_lng = move_bus(bus)
                    print(f"✅ {bus.license_plate}: ({new_lat:.6f}, {new_lng:.6f})")
                except Exception as e:
                    print(f"❌ خطأ في تحريك {bus.license_plate}: {e}")
            
            print(f"\n✨ تم تحديث {buses.count()} باص")
            
            # التحقق من المدة
            if duration and (time.time() - start_time) >= duration:
                print(f"\n⏰ انتهت المدة المحددة ({duration} ثانية)")
                break
            
            # الانتظار قبل التحديث التالي
            time.sleep(interval)
            
    except KeyboardInterrupt:
        print("\n\n⛔ تم إيقاف المحاكاة بواسطة المستخدم")
    
    print(f"\n📊 الإحصائيات:")
    print(f"   - عدد التحديثات: {iteration}")
    print(f"   - المدة الكلية: {int(time.time() - start_time)} ثانية")
    print(f"   - عدد الباصات: {buses.count()}")

if __name__ == "__main__":
    # محاكاة الحركة كل 5 ثواني
    simulate_movement(interval=5)
