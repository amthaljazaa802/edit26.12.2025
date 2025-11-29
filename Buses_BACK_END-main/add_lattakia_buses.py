import os
import django

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'BusTrackingSystem.settings')
django.setup()

from bus_tracking.models import Bus, BusLine, Location

# إحداثيات اللاذقية
lattakia_coords = [
    {'license_plate': 'اللاذقية 12345', 'lat': 35.5311, 'lng': 35.7795, 'name': 'باص اللاذقية 1'},
    {'license_plate': 'اللاذقية 67890', 'lat': 35.5350, 'lng': 35.7850, 'name': 'باص اللاذقية 2'},
    {'license_plate': 'اللاذقية 11223', 'lat': 35.5280, 'lng': 35.7750, 'name': 'باص اللاذقية 3'},
    {'license_plate': 'اللاذقية 44556', 'lat': 35.5400, 'lng': 35.7900, 'name': 'باص اللاذقية 4'},
    {'license_plate': 'اللاذقية 77889', 'lat': 35.5250, 'lng': 35.7700, 'name': 'باص اللاذقية 5'},
    {'license_plate': 'اللاذقية 99001', 'lat': 35.5380, 'lng': 35.7820, 'name': 'باص اللاذقية 6'},
    {'license_plate': 'اللاذقية 22334', 'lat': 35.5320, 'lng': 35.7780, 'name': 'باص اللاذقية 7'},
    {'license_plate': 'اللاذقية 55667', 'lat': 35.5360, 'lng': 35.7830, 'name': 'باص اللاذقية 8'},
]

# الحصول على خط باصات أو إنشاء واحد جديد
bus_line, created = BusLine.objects.get_or_create(
    route_name='خط اللاذقية',
    defaults={
        'route_description': 'اللاذقية - الكورنيش الأزرق',
        'estimated_travel_time': None
    }
)

created_count = 0
updated_count = 0

for bus_data in lattakia_coords:
    # إنشاء أو تحديث الموقع
    location, _ = Location.objects.get_or_create(
        latitude=bus_data['lat'],
        longitude=bus_data['lng']
    )
    
    # إنشاء أو تحديث الباص
    bus, bus_created = Bus.objects.update_or_create(
        license_plate=bus_data['license_plate'],
        defaults={
            'bus_line': bus_line,
            'current_location': location
        }
    )
    
    if bus_created:
        created_count += 1
        print(f"✅ تم إنشاء: {bus_data['license_plate']} في ({bus_data['lat']}, {bus_data['lng']})")
    else:
        updated_count += 1
        print(f"🔄 تم تحديث: {bus_data['license_plate']} في ({bus_data['lat']}, {bus_data['lng']})")

print(f"\n✅ تم! تم الإنشاء: {created_count}, تم التحديث: {updated_count}")

# عرض مجموع الباصات مع المواقع
total_buses = Bus.objects.filter(current_location__isnull=False).count()
print(f"📍 مجموع الباصات مع المواقع: {total_buses}")
