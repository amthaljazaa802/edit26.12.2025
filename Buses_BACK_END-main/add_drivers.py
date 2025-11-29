import os
import django

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'BusTrackingSystem.settings')
django.setup()

from bus_tracking.models import Bus, Driver

# Get first 5 buses
buses = list(Bus.objects.all()[:5])

# Driver data
drivers_data = [
    {'name': 'محمد أحمد', 'phone': '0932123456', 'license': 'LIC001'},
    {'name': 'خالد علي', 'phone': '0933234567', 'license': 'LIC002'},
    {'name': 'أحمد حسن', 'phone': '0934345678', 'license': 'LIC003'},
    {'name': 'عمر يوسف', 'phone': '0935456789', 'license': 'LIC004'},
    {'name': 'سامر محمود', 'phone': '0936567890', 'license': 'LIC005'},
]

print(f"Found {len(buses)} buses")

for i, (driver_data, bus) in enumerate(zip(drivers_data, buses)):
    driver, created = Driver.objects.get_or_create(
        license_number=driver_data['license'],
        defaults={
            'driver_name': driver_data['name'],
            'phone_number': driver_data['phone'],
            'assigned_bus': bus,
            'is_active': True
        }
    )
    if created:
        print(f"✅ Created driver: {driver.driver_name} for bus {bus.license_plate}")
    else:
        # Update existing driver
        driver.assigned_bus = bus
        driver.is_active = True
        driver.save()
        print(f"✅ Updated driver: {driver.driver_name} for bus {bus.license_plate}")

print("\n✅ All drivers added and assigned to buses!")
