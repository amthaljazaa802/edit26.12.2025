"""
محاكاة حركة الباصات مع WebSocket Broadcasting
يقوم بتحريك الباصات وإرسال التحديثات مباشرة للمتصفح
"""
import os
import django
import asyncio
import random
from datetime import datetime
from decimal import Decimal

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'BusTrackingSystem.settings')
django.setup()

from bus_tracking.models import Bus, Location
from channels.layers import get_channel_layer
from asgiref.sync import async_to_sync

channel_layer = get_channel_layer()

def move_bus(bus, distance=0.0008):
    """
    تحريك الباص بمسافة عشوائية صغيرة
    distance: المسافة بالدرجات (حوالي 80-90 متر)
    """
    if not bus.current_location:
        return None, None
    
    # حركة عشوائية - محاكاة حركة واقعية
    # نسبة أكبر للحركة للأمام (شمال/شرق) لمحاكاة طريق
    movements = [
        (distance, 0),           # شرق - 10%
        (-distance, 0),          # غرب - 10%
        (0, distance),           # شمال - 10%
        (0, -distance),          # جنوب - 10%
        (distance * 0.7, distance * 0.7),    # شمال شرق - 15%
        (-distance * 0.7, distance * 0.7),   # شمال غرب - 15%
        (distance * 0.7, -distance * 0.7),   # جنوب شرق - 15%
        (-distance * 0.7, -distance * 0.7),  # جنوب غرب - 15%
    ]
    
    # اختيار اتجاه عشوائي
    lat_change, lng_change = random.choice(movements)
    
    # إضافة تنويع عشوائي صغير
    lat_change += random.uniform(-distance * 0.2, distance * 0.2)
    lng_change += random.uniform(-distance * 0.2, distance * 0.2)
    
    # الموقع الحالي
    current_lat = float(bus.current_location.latitude)
    current_lng = float(bus.current_location.longitude)
    
    # الموقع الجديد
    new_lat = current_lat + lat_change
    new_lng = current_lng + lng_change
    
    # حدود اللاذقية - منطقة أوسع قليلاً
    new_lat = max(35.48, min(35.58, new_lat))
    new_lng = max(35.74, min(35.82, new_lng))
    
    # إنشاء موقع جديد
    new_location = Location.objects.create(
        latitude=Decimal(str(round(new_lat, 6))),
        longitude=Decimal(str(round(new_lng, 6)))
    )
    
    # تحديث موقع الباص
    old_location = bus.current_location
    bus.current_location = new_location
    bus.save()
    
    # حذف الموقع القديم لتوفير المساحة
    if old_location:
        try:
            old_location.delete()
        except:
            pass
    
    return float(new_lat), float(new_lng)

def broadcast_bus_update(bus, lat, lng):
    """
    إرسال تحديث الباص عبر WebSocket
    """
    try:
        message = {
            'type': 'bus_location_update',
            'bus_id': bus.bus_id,
            'license_plate': bus.license_plate,
            'latitude': lat,
            'longitude': lng,
            'bus_line': bus.bus_line.route_name if bus.bus_line else 'غير محدد',
            'timestamp': datetime.now().isoformat()
        }
        
        # إرسال للمجموعة
        async_to_sync(channel_layer.group_send)(
            'bus_locations',
            {
                'type': 'location_update',
                'message': message
            }
        )
        return True
    except Exception as e:
        print(f"⚠️  خطأ في البث: {e}")
        return False

def simulate_movement_with_broadcast(interval=3):
    """
    محاكاة حركة الباصات مع البث المباشر
    """
    print("🚌 بدء محاكاة حركة الباصات مع البث المباشر...")
    print(f"⏱️  التحديث كل {interval} ثواني")
    print("📡 البث عبر WebSocket على: ws://localhost:8000/ws/bus-locations/")
    print("⛔ اضغط Ctrl+C للإيقاف\n")
    
    iteration = 0
    
    try:
        while True:
            iteration += 1
            current_time = datetime.now().strftime('%H:%M:%S')
            
            # الحصول على جميع الباصات
            buses = Bus.objects.filter(current_location__isnull=False).select_related('bus_line', 'current_location')
            
            if not buses.exists():
                print("⚠️  لا توجد باصات مع مواقع!")
                break
            
            print(f"\n🔄 [{current_time}] التحديث #{iteration}")
            
            moved_count = 0
            broadcast_count = 0
            
            for bus in buses:
                try:
                    # تحريك الباص
                    new_lat, new_lng = move_bus(bus)
                    
                    if new_lat and new_lng:
                        moved_count += 1
                        
                        # بث التحديث
                        if broadcast_bus_update(bus, new_lat, new_lng):
                            broadcast_count += 1
                            print(f"  ✅ {bus.license_plate}: ({new_lat:.6f}, {new_lng:.6f}) 📡")
                        else:
                            print(f"  ✅ {bus.license_plate}: ({new_lat:.6f}, {new_lng:.6f})")
                    
                except Exception as e:
                    print(f"  ❌ {bus.license_plate}: {e}")
            
            print(f"📊 تم تحريك {moved_count}/{buses.count()} | بث {broadcast_count} تحديث")
            
            # انتظار قبل التحديث التالي
            import time
            time.sleep(interval)
            
    except KeyboardInterrupt:
        print("\n\n⛔ تم إيقاف المحاكاة")
        print(f"📊 مجموع التحديثات: {iteration}")

if __name__ == "__main__":
    # محاكاة حركة كل 3 ثواني مع بث مباشر
    simulate_movement_with_broadcast(interval=3)
