# bus_tracking/admin.py

from django.contrib import admin
from .models import Bus, BusLine, BusStop, Location, BusLocationLog, Alert, BusLineStop, Driver

# Inline for BusLineStop to show stops within BusLine admin
class BusLineStopInline(admin.TabularInline):
    model = BusLineStop
    extra = 1
    fields = ('bus_stop', 'order', 'estimated_minutes_from_start', 'is_major_stop')
    ordering = ('order',)
    verbose_name = "موقف"
    verbose_name_plural = "المواقف في هذا الخط"

@admin.register(BusLine)
class BusLineAdmin(admin.ModelAdmin):
    list_display = ('route_name', 'route_description', 'estimated_travel_time', 'get_stops_count')
    search_fields = ('route_name', 'route_description')
    inlines = [BusLineStopInline]
    
    def get_stops_count(self, obj):
        return obj.line_stops.count()
    get_stops_count.short_description = 'عدد المواقف'

@admin.register(BusLineStop)
class BusLineStopAdmin(admin.ModelAdmin):
    list_display = ('bus_line', 'bus_stop', 'order', 'estimated_minutes_from_start', 'is_major_stop')
    list_filter = ('bus_line', 'is_major_stop')
    search_fields = ('bus_line__route_name', 'bus_stop__stop_name')
    ordering = ('bus_line', 'order')
    list_editable = ('order', 'estimated_minutes_from_start', 'is_major_stop')

@admin.register(BusStop)
class BusStopAdmin(admin.ModelAdmin):
    list_display = ('stop_name', 'location', 'get_lines_count')
    search_fields = ('stop_name',)
    
    def get_lines_count(self, obj):
        return obj.stop_lines.count()
    get_lines_count.short_description = 'عدد الخطوط'

@admin.register(Bus)
class BusAdmin(admin.ModelAdmin):
    list_display = ('license_plate', 'bus_line', 'current_location', 'qr_code_value')
    list_filter = ('bus_line',)
    search_fields = ('license_plate', 'qr_code_value')

@admin.register(Driver)
class DriverAdmin(admin.ModelAdmin):
    list_display = ('driver_name', 'phone_number', 'license_number', 'assigned_bus', 'is_active')
    list_filter = ('is_active',)
    search_fields = ('driver_name', 'phone_number', 'license_number')
    list_editable = ('is_active',)

@admin.register(Location)
class LocationAdmin(admin.ModelAdmin):
    list_display = ('latitude', 'longitude')
    search_fields = ('latitude', 'longitude')

@admin.register(BusLocationLog)
class BusLocationLogAdmin(admin.ModelAdmin):
    list_display = ('bus', 'location', 'timestamp', 'speed')
    list_filter = ('bus', 'timestamp')
    search_fields = ('bus__license_plate',)
    date_hierarchy = 'timestamp'

@admin.register(Alert)
class AlertAdmin(admin.ModelAdmin):
    list_display = ('alert_type', 'bus', 'timestamp', 'is_resolved')
    list_filter = ('alert_type', 'is_resolved', 'timestamp')
    search_fields = ('bus__license_plate', 'description')
    list_editable = ('is_resolved',)
    date_hierarchy = 'timestamp'