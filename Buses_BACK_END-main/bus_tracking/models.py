# bus_tracking/models.py

from django.db import models
from django.utils import timezone
import secrets
from datetime import timedelta

class Location(models.Model):
    """
    Represents geographic coordinates (latitude and longitude).
    """
    latitude = models.FloatField()
    longitude = models.FloatField()

    def __str__(self):
        return f"({self.latitude}, {self.longitude})"

class BusLine(models.Model):
    """
    Represents bus routes.
    """
    # FIX: Removed the duplicate bus_line_id. A model can only have one primary key.
    route_id = models.AutoField(primary_key=True)
    route_name = models.CharField(max_length=255)
    route_description = models.TextField(blank=True)
    estimated_travel_time = models.DurationField(null=True, blank=True)
    
    def __str__(self):
        return self.route_name

class BusStop(models.Model):
    """
    Represents bus stops.
    """
    stop_id = models.AutoField(primary_key=True)
    stop_name = models.CharField(max_length=255)
    location = models.ForeignKey(Location, on_delete=models.CASCADE)

    def __str__(self):
        return self.stop_name
    
class BusLineStop(models.Model):
    """
    Intermediate model to link bus lines to stops with a specific order.
    """
    bus_line = models.ForeignKey(BusLine, on_delete=models.CASCADE, related_name='line_stops')
    bus_stop = models.ForeignKey(BusStop, on_delete=models.CASCADE, related_name='stop_lines')
    order = models.PositiveIntegerField(help_text="ترتيب الموقف في الخط (1، 2، 3...)")
    estimated_minutes_from_start = models.PositiveIntegerField(
        default=0,
        help_text="الوقت المتوقع بالدقائق من بداية الخط"
    )
    is_major_stop = models.BooleanField(
        default=False,
        help_text="هل هذا موقف رئيسي؟"
    )

    class Meta:
        ordering = ['bus_line', 'order']
        unique_together = ('bus_line', 'order')
        verbose_name = "موقف في خط"
        verbose_name_plural = "مواقف الخطوط"

    def __str__(self):
        return f"{self.bus_line.route_name} - {self.bus_stop.stop_name} (#{self.order})"

class Bus(models.Model):
    """
    Represents individual buses in the system.
    """
    bus_id = models.AutoField(primary_key=True)
    license_plate = models.CharField(max_length=50, unique=True)
    qr_code_value = models.CharField(max_length=255, unique=True, blank=True, null=True)
    bus_line = models.ForeignKey(BusLine, on_delete=models.SET_NULL, null=True, blank=True)
    
    # Field to store the last known location for quick access
    current_location = models.ForeignKey(Location, on_delete=models.SET_NULL, null=True, blank=True, related_name='bus_current_location')

    def __str__(self):
        return f"Bus {self.license_plate}"

class Driver(models.Model):
    """
    Represents bus drivers in the system.
    """
    driver_id = models.AutoField(primary_key=True)
    driver_name = models.CharField(max_length=255)
    phone_number = models.CharField(max_length=20)
    license_number = models.CharField(max_length=50, unique=True, null=True, blank=True)
    assigned_bus = models.ForeignKey(Bus, on_delete=models.SET_NULL, null=True, blank=True, related_name='current_driver')
    is_active = models.BooleanField(default=True)

    def __str__(self):
        return f"{self.driver_name}" if not self.license_number else f"{self.driver_name} - {self.license_number}"


class DriverAccessKey(models.Model):
    """Stores secure login/access data for each driver including device binding."""
    driver = models.OneToOneField(Driver, on_delete=models.CASCADE, related_name='access_key')
    access_code = models.CharField(max_length=12, unique=True, help_text="رمز دخول السائق (PIN)")
    api_token = models.CharField(max_length=64, unique=True, blank=True, null=True)
    device_identifier = models.CharField(max_length=255, blank=True, null=True)
    is_active = models.BooleanField(default=True)
    last_login_at = models.DateTimeField(blank=True, null=True)
    expires_at = models.DateTimeField(blank=True, null=True, help_text="تاريخ انتهاء الرمز")
    rotated_at = models.DateTimeField(blank=True, null=True, help_text="تاريخ إصدار آخر رمز")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    SIMPLE_SEQUENCES = {
        "0123", "1234", "2345", "3456", "4567", "5678", "6789", "7890",
        "0987", "9876", "8765", "7654", "6543", "5432", "4321", "3210",
    }

    @classmethod
    def _is_simple_pattern(cls, code: str) -> bool:
        if len(set(code)) == 1:
            return True
        return code in cls.SIMPLE_SEQUENCES

    @classmethod
    def _generate_code(cls, length: int = 4) -> str:
        digits = '0123456789'
        return ''.join(secrets.choice(digits) for _ in range(length))

    @classmethod
    def issue_for_driver(cls, driver: Driver, validity_hours: int = 24) -> "DriverAccessKey":
        """Generate a driver access code once; keep it stable afterwards."""
        max_attempts = 20
        code = None
        for _ in range(max_attempts):
            candidate = cls._generate_code(4)
            if cls._is_simple_pattern(candidate):
                continue
            if not cls.objects.filter(access_code=candidate).exists():
                code = candidate
                break
        if not code:
            raise ValueError("لم يتمكن النظام من إنشاء رمز فريد، حاول مرة أخرى.")

        access_key, created = cls.objects.get_or_create(
            driver=driver,
            defaults={
                'access_code': code,
                'expires_at': None,
                'rotated_at': None,
                'is_active': True,
            },
        )

        if created:
            return access_key

        return access_key

    @property
    def is_expired(self) -> bool:
        return False

    def issue_token(self) -> str:
        """Ensure the driver has a stable API token."""
        if not self.api_token:
            self.api_token = secrets.token_hex(32)
            self.save(update_fields=['api_token'])
        return self.api_token

    def touch_login(self, device_id: str = None):
        """Update last login timestamp and optionally bind/update the device ID."""
        fields = ['last_login_at']
        self.last_login_at = timezone.now()
        if device_id and not self.device_identifier:
            self.device_identifier = device_id
            fields.append('device_identifier')
        elif device_id and self.device_identifier != device_id:
            # Don't update automatically; caller should validate before calling
            pass
        self.save(update_fields=fields)

    def regenerate_code(self) -> str:
        """
        إعادة توليد رمز الدخول الرباعي للسائق.
        يُلغي الرمز القديم ويُنشئ رمزاً جديداً فريداً.
        يُسجل تاريخ التغيير في rotated_at.
        
        Returns:
            str: الرمز الجديد
        """
        max_attempts = 20
        new_code = None
        
        for _ in range(max_attempts):
            candidate = self._generate_code(4)
            if self._is_simple_pattern(candidate):
                continue
            # تأكد أن الرمز غير مستخدم من سائق آخر
            if not DriverAccessKey.objects.filter(access_code=candidate).exclude(pk=self.pk).exists():
                new_code = candidate
                break
        
        if not new_code:
            raise ValueError("لم يتمكن النظام من إنشاء رمز فريد، حاول مرة أخرى.")
        
        # تحديث الرمز وتسجيل وقت التغيير
        self.access_code = new_code
        self.rotated_at = timezone.now()
        # إعادة تعيين ربط الجهاز لإجبار السائق على تسجيل الدخول مجدداً
        self.device_identifier = None
        self.save(update_fields=['access_code', 'rotated_at', 'device_identifier'])
        
        return new_code

    def __str__(self):
        return f"AccessKey for {self.driver.driver_name}"

class BusLocationLog(models.Model):
    """
    Represents a historical log of bus locations.
    """
    bus = models.ForeignKey(Bus, on_delete=models.CASCADE)
    location = models.ForeignKey(Location, on_delete=models.CASCADE)
    timestamp = models.DateTimeField(auto_now_add=True)
    speed = models.FloatField(null=True, blank=True)

    def __str__(self):
        return f"Log for Bus {self.bus} at {self.timestamp}"

class Alert(models.Model):
    """
    Represents alerts generated by the system.
    """
    ALERT_TYPES = (
        ('DELAY', 'Delay'),
        ('OFF_ROUTE', 'Off Route'),
        ('TECHNICAL', 'Technical Issue'),
        ('OTHER', 'Other'),
    )
    alert_id = models.AutoField(primary_key=True)
    bus = models.ForeignKey(Bus, on_delete=models.SET_NULL, null=True, blank=True)
    alert_type = models.CharField(max_length=20, choices=ALERT_TYPES, default='OTHER')
    message = models.TextField()
    timestamp = models.DateTimeField(auto_now_add=True)
    is_resolved = models.BooleanField(default=False)

    def __str__(self):
        return f"Alert for Bus {self.bus}: {self.message}"


class Complaint(models.Model):
    """
    Represents user complaints about buses or drivers.
    شكاوي المستخدمين
    """
    COMPLAINT_TYPES = (
        ('DRIVER_BEHAVIOR', 'سلوك السائق'),
        ('BUS_DELAY', 'تأخر الحافلة'),
        ('BUS_CLEANLINESS', 'نظافة الحافلة'),
        ('RECKLESS_DRIVING', 'قيادة متهورة'),
        ('ROUTE_ISSUE', 'مشكلة في مسار الخط'),
        ('OTHER', 'أخرى'),
    )
    
    STATUS_CHOICES = (
        ('PENDING', 'قيد المراجعة'),
        ('IN_PROGRESS', 'قيد المعالجة'),
        ('RESOLVED', 'تم الحل'),
        ('REJECTED', 'مرفوضة'),
    )
    
    complaint_id = models.AutoField(primary_key=True)
    complaint_type = models.CharField(max_length=50, choices=COMPLAINT_TYPES, default='OTHER')
    details = models.TextField(verbose_name="تفاصيل الشكوى")
    bus_info = models.CharField(max_length=255, blank=True, verbose_name="معلومات الحافلة")
    contact_info = models.CharField(max_length=255, blank=True, verbose_name="معلومات التواصل")
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='PENDING')
    admin_notes = models.TextField(blank=True, verbose_name="ملاحظات الإدارة")
    created_at = models.DateTimeField(auto_now_add=True, verbose_name="تاريخ الإنشاء")
    updated_at = models.DateTimeField(auto_now=True, verbose_name="تاريخ التحديث")
    
    class Meta:
        ordering = ['-created_at']
        verbose_name = "شكوى"
        verbose_name_plural = "الشكاوي"
    
    def __str__(self):
        return f"شكوى #{self.complaint_id} - {self.get_complaint_type_display()}"