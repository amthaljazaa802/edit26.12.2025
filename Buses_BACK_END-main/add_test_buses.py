import os
import django

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'BusTrackingSystem.settings')
django.setup()

from bus_tracking.models import Bus, BusLine

# Get or create bus lines
try:
    line1 = BusLine.objects.first()
    if not line1:
        print("No bus lines found. Please add bus lines first.")
        exit()
    
    # Add test buses with GPS coordinates in Damascus  
    test_buses = [
        {'license_plate': 'دمشق 12345', 'lat': 33.5138, 'lng': 36.2765},
        {'license_plate': 'دمشق 67890', 'lat': 33.5200, 'lng': 36.2800},
        {'license_plate': 'دمشق 11223', 'lat': 33.5100, 'lng': 36.2700},
        {'license_plate': 'دمشق 44556', 'lat': 33.5050, 'lng': 36.2850},
        {'license_plate': 'دمشق 77889', 'lat': 33.5250, 'lng': 36.2650},
    ]
    
    from bus_tracking.models import Location
    
    created_count = 0
    updated_count = 0
    
    for bus_data in test_buses:
        license = bus_data['license_plate']
        lat = bus_data['lat']
        lng = bus_data['lng']
        
        # Check if bus exists
        bus = Bus.objects.filter(license_plate=license).first()
        
        if bus:
            # Update existing bus location
            if bus.current_location:
                bus.current_location.latitude = lat
                bus.current_location.longitude = lng
                bus.current_location.save()
            else:
                location = Location.objects.create(latitude=lat, longitude=lng)
                bus.current_location = location
                bus.save()
            updated_count += 1
            print(f"🔄 Updated: {license} at ({lat}, {lng})")
        else:
            # Create new bus with location
            location = Location.objects.create(latitude=lat, longitude=lng)
            bus = Bus.objects.create(
                license_plate=license,
                bus_line=line1,
                current_location=location
            )
            created_count += 1
            print(f"✅ Created: {license} at ({lat}, {lng})")
    
    print(f"\n✅ Done! Created: {created_count}, Updated: {updated_count}")
    total_with_location = Bus.objects.exclude(current_location__isnull=True).count()
    print(f"📍 Total buses with location: {total_with_location}")
    print("\n🗺️ Refresh the dashboard to see buses on the map!")
    
except Exception as e:
    print(f"❌ Error: {e}")
