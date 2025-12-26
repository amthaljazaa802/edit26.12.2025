# bus_tracking/serializers.py

from rest_framework import serializers
from django.utils import timezone
from datetime import timedelta
from .models import (
    Bus,
    BusLine,
    BusStop,
    Location,
    BusLocationLog,
    Alert,
    BusLineStop,
    Driver,
    Complaint
)

# This serializer must be defined BEFORE BusSerializer uses it.
class BusLineStopSerializer(serializers.ModelSerializer):
    """Serializer for individual stop in a line"""
    stop_id = serializers.CharField(source='bus_stop.stop_id', read_only=True)
    stop_name = serializers.CharField(source='bus_stop.stop_name', read_only=True)
    latitude = serializers.FloatField(source='bus_stop.location.latitude', read_only=True)
    longitude = serializers.FloatField(source='bus_stop.location.longitude', read_only=True)
    
    class Meta:
        model = BusLineStop
        fields = [
            'id', 
            'stop_id', 
            'stop_name', 
            'latitude', 
            'longitude', 
            'order', 
            'estimated_minutes_from_start', 
            'is_major_stop'
        ]

class BusLineSerializer(serializers.ModelSerializer):
    stops = BusLineStopSerializer(source='line_stops', many=True, read_only=True)
    stops_count = serializers.IntegerField(source='line_stops.count', read_only=True)
    
    class Meta:
        model = BusLine
        fields = ['route_id', 'route_name', 'route_description', 'estimated_travel_time', 'stops', 'stops_count']

# Define LocationSerializer before BusSerializer uses it
class LocationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Location
        fields = ['id', 'latitude', 'longitude']

class BusSerializer(serializers.ModelSerializer):
    # This field is for READING (GET requests). It shows the full nested object.
    # We name it something different to avoid a clash.
    bus_line = BusLineSerializer(read_only=True)
    
    # Include current location for real-time tracking
    current_location = LocationSerializer(read_only=True)
    
    # Include current driver information (read-only)
    # Since the relationship is reversed (Driver has assigned_bus), we need to get the driver differently
    current_driver_name = serializers.SerializerMethodField()
    
    def validate_qr_code_value(self, value):
        """Convert empty string to None to avoid unique constraint violation in SQL Server"""
        if value == '':
            return None
        return value
    
    # Dynamic fields based on real driver app activity
    is_active = serializers.SerializerMethodField()
    last_update = serializers.SerializerMethodField()
    current_speed = serializers.SerializerMethodField()
    
    def get_current_driver_name(self, obj):
        """Get the name of the driver assigned to this bus"""
        # Get the first active driver assigned to this bus
        driver = obj.current_driver.filter(is_active=True).first()
        return driver.driver_name if driver else None
    
    def get_is_active(self, obj):
        """
        الباص يعتبر نشط إذا أرسل تطبيق السائق موقع خلال آخر دقيقة
        Bus is active if driver app sent location in last 1 minute
        تطبيق السائق يرسل كل 30 ثانية، فدقيقة واحدة كافية للكشف الفوري عن التوقف
        """
        last_log = BusLocationLog.objects.filter(bus=obj).order_by('-timestamp').first()
        if not last_log:
            return False
        
        # دقيقة واحدة فقط - للكشف الفوري عند توقف تطبيق السائق
        time_threshold = timezone.now() - timedelta(seconds=60)
        is_active = last_log.timestamp >= time_threshold
        
        return is_active
    
    def get_last_update(self, obj):
        """إرجاع وقت آخر تحديث موقع"""
        last_log = BusLocationLog.objects.filter(bus=obj).order_by('-timestamp').first()
        if last_log:
            return last_log.timestamp.isoformat()
        return None
    
    def get_current_speed(self, obj):
        """إرجاع السرعة الحالية من آخر تحديث"""
        last_log = BusLocationLog.objects.filter(bus=obj).order_by('-timestamp').first()
        if last_log and last_log.speed is not None:
            return last_log.speed
        return 0
    
    # This field is for WRITING (POST/PUT requests). It accepts just the route's ID.
    # We use the actual model field name here. 'source' is not needed for writing.
    bus_line_id = serializers.PrimaryKeyRelatedField(
        queryset=BusLine.objects.all(),
        source='bus_line', # Links this to the 'bus_line' model field
        write_only=True,
        allow_null=True,   # Allows the bus to have no assigned route
        required=False     # Makes the field optional on submission
    )

    class Meta:
        model = Bus
        # The fields list now includes our new write_only field and current_location
        fields = ['bus_id', 'license_plate', 'qr_code_value', 'bus_line', 'bus_line_id', 
                  'current_location', 'current_driver_name', 'is_active', 'last_update', 'current_speed']


# --- Other Serializers (for completeness) ---

class BusStopSerializer(serializers.ModelSerializer):
    location = LocationSerializer(read_only=True)
    routes = serializers.SerializerMethodField()
    lines = serializers.SerializerMethodField()  # Kept for backward compatibility
    
    class Meta:
        model = BusStop
        fields = ['stop_id', 'stop_name', 'location', 'routes', 'lines']
    
    def get_routes(self, obj):
        """Get all bus routes/lines that pass through this stop"""
        line_stops = BusLineStop.objects.filter(
            bus_stop=obj
        ).select_related('bus_line').order_by('bus_line__route_name', 'order')
        
        return [
            {
                'route_id': ls.bus_line.route_id,
                'route_name': ls.bus_line.route_name,
                'order': ls.order,
                'estimated_minutes': ls.estimated_minutes_from_start,
            } for ls in line_stops
        ]
    
    def get_lines(self, obj):
        """Get all bus lines that pass through this stop with order info (backward compatibility)"""
        return self.get_routes(obj)

class BusStopWithOrderSerializer(serializers.ModelSerializer):
    """Deprecated - use BusLineStopSerializer instead"""
    bus_stop = BusStopSerializer(read_only=True)
    
    class Meta:
        model = BusLineStop
        fields = ['id', 'bus_stop', 'order', 'estimated_minutes_from_start', 'is_major_stop']

class BusLocationLogSerializer(serializers.ModelSerializer):
    class Meta:
        model = BusLocationLog
        fields = '__all__'
        depth = 1

class AlertSerializer(serializers.ModelSerializer):
    class Meta:
        model = Alert
        fields = '__all__'
        depth = 1

class DriverSerializer(serializers.ModelSerializer):
    # For reading - show full bus details
    assigned_bus_details = BusSerializer(source='assigned_bus', read_only=True)
    
    # For writing - accept just the bus ID
    assigned_bus_id = serializers.PrimaryKeyRelatedField(
        queryset=Bus.objects.all(),
        source='assigned_bus',
        write_only=True,
        allow_null=True,
        required=False
    )
    
    # Dynamic is_active based on real-time data from driver app
    is_active = serializers.SerializerMethodField()
    last_activity = serializers.SerializerMethodField()
    
    # Access code from DriverAccessKey
    access_code = serializers.SerializerMethodField()
    
    class Meta:
        model = Driver
        fields = ['driver_id', 'driver_name', 'phone_number', 'license_number', 
              'assigned_bus', 'assigned_bus_details', 'assigned_bus_id', 'is_active', 'last_activity', 'access_code']
    
    def get_access_code(self, obj):
        """Get the access code from related DriverAccessKey"""
        if hasattr(obj, 'access_key') and obj.access_key:
            return obj.access_key.access_code
        return None
    
    def get_is_active(self, obj):
        """
        السائق يعتبر نشط فقط إذا:
        1. لديه باص مخصص
        2. الباص أرسل تحديث موقع خلال آخر دقيقة
        """
        if not obj.assigned_bus:
            return False
        
        # Check for recent location update from the assigned bus
        last_log = BusLocationLog.objects.filter(
            bus=obj.assigned_bus
        ).order_by('-timestamp').first()
        
        if not last_log:
            return False
        
        # Active if last update was within 60 seconds (driver app sends every 30s)
        time_threshold = timezone.now() - timedelta(seconds=60)
        return last_log.timestamp >= time_threshold
    
    def get_last_activity(self, obj):
        """
        إرجاع وقت آخر نشاط للسائق (آخر تحديث موقع من الباص)
        """
        if not obj.assigned_bus:
            return None
        
        last_log = BusLocationLog.objects.filter(
            bus=obj.assigned_bus
        ).order_by('-timestamp').first()
        
        if last_log:
            return last_log.timestamp.isoformat()
        return None


class ComplaintSerializer(serializers.ModelSerializer):
    """
    Serializer for user complaints
    سيريلايزر الشكاوي
    """
    complaint_type_display = serializers.CharField(source='get_complaint_type_display', read_only=True)
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    
    class Meta:
        model = Complaint
        fields = [
            'complaint_id',
            'complaint_type',
            'complaint_type_display',
            'details',
            'bus_info',
            'contact_info',
            'status',
            'status_display',
            'admin_notes',
            'created_at',
            'updated_at'
        ]
        read_only_fields = ['complaint_id', 'status', 'admin_notes', 'created_at', 'updated_at']


class ComplaintCreateSerializer(serializers.ModelSerializer):
    """
    Serializer for creating complaints (simpler, for user submission)
    """
    class Meta:
        model = Complaint
        fields = ['complaint_type', 'details', 'bus_info', 'contact_info']