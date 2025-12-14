# bus_tracking/admin.py

from django.contrib import admin
from .models import (
    Bus,
    BusLine,
    BusStop,
    Location,
    BusLocationLog,
    Alert,
    BusLineStop,
    Driver,
    Complaint,
    DriverAccessKey,
)

# Inline for BusLineStop to show stops within BusLine admin
class BusLineStopInline(admin.TabularInline):
    model = BusLineStop
    extra = 1
    fields = ('bus_stop', 'order', 'estimated_minutes_from_start', 'is_major_stop')
    ordering = ('order',)
    verbose_name = "موقف"
    verbose_name_plural = "المواقف في هذا الخط"


# Inline for DriverAccessKey to show access info within Driver admin
class DriverAccessKeyInline(admin.StackedInline):
    model = DriverAccessKey
    extra = 0
    max_num = 1
    can_delete = False
    verbose_name = "بيانات الوصول"
    verbose_name_plural = "بيانات الوصول"
    fields = (
        'access_code', 'expires_at', 'is_active', 'device_identifier',
        'last_login_at', 'rotated_at'
    )
    readonly_fields = ('last_login_at', 'device_identifier', 'rotated_at')
    
    def has_add_permission(self, request, obj=None):
        # Allow adding only if driver doesn't have access key yet
        if obj and hasattr(obj, 'access_key'):
            return False
        return True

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
    list_display = ('driver_name', 'phone_number', 'license_number', 'assigned_bus', 'is_active', 'get_access_code')
    list_filter = ('is_active',)
    search_fields = ('driver_name', 'phone_number', 'license_number')
    list_editable = ('is_active',)
    inlines = [DriverAccessKeyInline]
    
    def get_access_code(self, obj):
        if hasattr(obj, 'access_key'):
            return obj.access_key.access_code
        return '—'
    get_access_code.short_description = 'الرمز الرباعي'


@admin.register(DriverAccessKey)
class DriverAccessKeyAdmin(admin.ModelAdmin):
    list_display = ('driver', 'access_code', 'expires_at', 'device_identifier', 'is_active', 'last_login_at')
    search_fields = ('driver__driver_name', 'access_code', 'device_identifier')
    list_filter = ('is_active',)
    actions = ['reset_device_binding']

    @admin.action(description='إعادة تعيين الجهاز الموثوق')
    def reset_device_binding(self, request, queryset):
        updated = queryset.update(device_identifier=None)
        self.message_user(request, f'تمت إعادة تعيين الجهاز لـ {updated} من السائقين.')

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


@admin.register(Complaint)
class ComplaintAdmin(admin.ModelAdmin):
    list_display = ('complaint_id', 'complaint_type', 'status', 'bus_info', 'created_at')
    list_filter = ('complaint_type', 'status', 'created_at')
    search_fields = ('details', 'bus_info', 'contact_info')
    list_editable = ('status',)
    date_hierarchy = 'created_at'
    readonly_fields = ('created_at', 'updated_at')
    fieldsets = (
        ('معلومات الشكوى', {
            'fields': ('complaint_type', 'details', 'bus_info', 'contact_info')
        }),
        ('الحالة', {
            'fields': ('status', 'admin_notes')
        }),
        ('التواريخ', {
            'fields': ('created_at', 'updated_at'),
            'classes': ('collapse',)
        }),
    )