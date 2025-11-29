import os
import sys
import django

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'BusTrackingSystem.settings')
django.setup()

import requests

try:
    r = requests.get('http://127.0.0.1:8000/api/buses/')
    data = r.json()
    print(f'Total buses: {len(data)}')
    print()
    
    active_count = 0
    for bus in data:
        is_active = bus.get('is_active', 'NOT_FOUND')
        last_update = bus.get('last_update', 'NOT_FOUND')
        license_plate = bus.get('license_plate', 'N/A')
        
        if is_active == True:
            active_count += 1
            print(f'✅ ACTIVE: Bus {license_plate}')
            print(f'   last_update: {last_update}')
        else:
            print(f'❌ INACTIVE: Bus {license_plate} - is_active={is_active}')
    
    print()
    print(f'Active buses: {active_count}/{len(data)}')
    
except Exception as e:
    print(f'Error: {e}')
