"""
Script to setup bus line stops with proper order and timing.
Run: python setup_line_stops.py
"""

import os
import django

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'BusTrackingSystem.settings')
django.setup()

from bus_tracking.models import BusLine, BusStop, BusLineStop

def setup_line_stops():
    """
    إعداد ترتيب المواقف لكل خط مع الأوقات المتوقعة
    """
    
    print("🚌 Setting up bus line stops...")
    
    # حذف البيانات القديمة
    BusLineStop.objects.all().delete()
    print("✓ Cleared existing line stops")
    
    # الحصول على الخطوط والمواقف
    lines = BusLine.objects.all()
    stops = list(BusStop.objects.all())
    
    if not lines.exists():
        print("❌ No bus lines found. Please create bus lines first.")
        return
    
    if not stops:
        print("❌ No bus stops found. Please create bus stops first.")
        return
    
    # إعداد مواقف لكل خط
    for line in lines:
        print(f"\n📍 Setting up stops for: {line.route_name}")
        
        # اختيار 5-8 مواقف لكل خط
        import random
        num_stops = min(random.randint(5, 8), len(stops))
        selected_stops = random.sample(stops, num_stops)
        
        # إضافة المواقف بالترتيب
        cumulative_minutes = 0
        for order, stop in enumerate(selected_stops, start=1):
            # كل موقف يبعد 5-10 دقائق عن اللي قبله
            if order > 1:
                cumulative_minutes += random.randint(5, 10)
            
            # كل موقف ثالث يكون رئيسي
            is_major = (order % 3 == 0)
            
            BusLineStop.objects.create(
                bus_line=line,
                bus_stop=stop,
                order=order,
                estimated_minutes_from_start=cumulative_minutes,
                is_major_stop=is_major
            )
            
            status = "⭐ رئيسي" if is_major else "  عادي"
            print(f"  {order}. {stop.stop_name} - {cumulative_minutes} دقيقة {status}")
        
        print(f"✓ Added {num_stops} stops to {line.route_name}")
    
    print("\n" + "="*50)
    print(f"✅ Successfully setup stops for {lines.count()} bus lines!")
    print("="*50)
    
    # عرض ملخص
    print("\n📊 Summary:")
    for line in lines:
        stops_count = line.line_stops.count()
        major_count = line.line_stops.filter(is_major_stop=True).count()
        total_time = line.line_stops.order_by('-order').first()
        duration = total_time.estimated_minutes_from_start if total_time else 0
        print(f"  • {line.route_name}: {stops_count} مواقف ({major_count} رئيسية) - مدة: {duration} دقيقة")

if __name__ == '__main__':
    setup_line_stops()
