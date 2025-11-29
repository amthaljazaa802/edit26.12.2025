import os
import django

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'BusTrackingSystem.settings')
django.setup()

from bus_tracking.models import Bus

buses = Bus.objects.all()

print('\n' + '='*60)
print('الباصات الموجودة في قاعدة البيانات')
print('='*60 + '\n')

for bus in buses:
    try:
        route_name = bus.bus_line.name if bus.bus_line else "بدون خط"
    except:
        route_name = "بدون خط"
    
    print(f"Bus ID: {bus.bus_id}")
    print(f"  رقم اللوحة: {bus.license_plate}")
    print(f"  الخط: {route_name}")
    if bus.qr_code_value:
        print(f"  QR Code: {bus.qr_code_value}")
    print('-'*60)

print(f'\nالمجموع: {buses.count()} باص\n')
