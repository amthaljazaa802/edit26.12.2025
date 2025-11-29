import os
import django

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'BusTrackingSystem.settings')
django.setup()

from bus_tracking.models import Bus, Driver

# Check first bus
bus1 = Bus.objects.get(bus_id=1)
print(f'Bus: {bus1.license_plate}')

# Check drivers linked to this bus
drivers = bus1.current_driver.all()
print(f'Drivers linked via reverse relation: {drivers.count()}')
for d in drivers:
    print(f'  - {d.driver_name}')

# Check all drivers
all_drivers = Driver.objects.all()
print(f'\nTotal drivers in database: {all_drivers.count()}')
for d in all_drivers:
    print(f'  - {d.driver_name}: Bus {d.assigned_bus.license_plate if d.assigned_bus else "None"}')
