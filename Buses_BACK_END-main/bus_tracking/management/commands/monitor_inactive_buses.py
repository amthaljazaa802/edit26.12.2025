"""
مراقب الباصات غير النشطة - يرسل bus_inactive عبر WebSocket
Bus Staleness Monitor - Sends bus_inactive via WebSocket when driver app stops

الاستخدام / Usage:
    python manage.py monitor_inactive_buses

هذا الأمر يعمل بشكل مستمر ويفحص كل 10 ثواني:
- إذا لم يرسل باص تحديث موقع خلال 45 ثانية، يُرسل حدث bus_inactive
- يتتبع الباصات التي أُرسل لها الحدث لتجنب التكرار
"""

import time
from datetime import timedelta
from django.core.management.base import BaseCommand
from django.utils import timezone
from channels.layers import get_channel_layer
from asgiref.sync import async_to_sync
from bus_tracking.models import Bus, BusLocationLog


class Command(BaseCommand):
    help = 'مراقب الباصات غير النشطة - يرسل bus_inactive عبر WebSocket'

    def add_arguments(self, parser):
        parser.add_argument(
            '--threshold',
            type=int,
            default=45,
            help='عتبة عدم النشاط بالثواني (افتراضي: 45)'
        )
        parser.add_argument(
            '--interval',
            type=int,
            default=10,
            help='فترة الفحص بالثواني (افتراضي: 10)'
        )

    def handle(self, *args, **options):
        threshold_seconds = options['threshold']
        check_interval = options['interval']
        
        self.stdout.write(self.style.SUCCESS(
            f'🚌 بدء مراقبة الباصات غير النشطة...\n'
            f'   العتبة: {threshold_seconds} ثانية\n'
            f'   فترة الفحص: {check_interval} ثانية\n'
        ))
        
        channel_layer = get_channel_layer()
        if not channel_layer:
            self.stdout.write(self.style.ERROR('❌ Channel layer غير متوفر!'))
            return
        
        # تتبع الباصات التي أُرسل لها bus_inactive
        notified_inactive_buses = set()
        
        try:
            while True:
                self._check_inactive_buses(
                    channel_layer, 
                    threshold_seconds, 
                    notified_inactive_buses
                )
                time.sleep(check_interval)
        except KeyboardInterrupt:
            self.stdout.write(self.style.WARNING('\n⏹️ توقف المراقب'))

    def _check_inactive_buses(self, channel_layer, threshold_seconds, notified_set):
        """فحص الباصات وإرسال bus_inactive للتي توقفت"""
        now = timezone.now()
        threshold = now - timedelta(seconds=threshold_seconds)
        
        # جلب جميع الباصات
        all_buses = Bus.objects.all()
        
        for bus in all_buses:
            bus_id = str(bus.bus_id)
            
            # جلب آخر تحديث موقع
            last_log = BusLocationLog.objects.filter(bus=bus).order_by('-timestamp').first()
            
            if last_log and last_log.timestamp >= threshold:
                # الباص نشط - إزالته من قائمة الإشعارات (للسماح بإشعار مستقبلي)
                if bus_id in notified_set:
                    notified_set.discard(bus_id)
                    self.stdout.write(self.style.SUCCESS(
                        f'✅ الباص {bus_id} ({bus.license_plate}) عاد للنشاط'
                    ))
            else:
                # الباص غير نشط
                if bus_id not in notified_set:
                    # إرسال bus_inactive عبر WebSocket
                    try:
                        async_to_sync(channel_layer.group_send)(
                            'bus_locations',
                            {
                                'type': 'bus_inactive',
                                'data': {
                                    'bus_id': bus_id,
                                    'license_plate': bus.license_plate,
                                    'timestamp': now.isoformat(),
                                }
                            }
                        )
                        notified_set.add(bus_id)
                        
                        last_update = last_log.timestamp.isoformat() if last_log else 'أبداً'
                        self.stdout.write(self.style.WARNING(
                            f'📤 أُرسل bus_inactive للباص {bus_id} ({bus.license_plate}) - آخر تحديث: {last_update}'
                        ))
                    except Exception as e:
                        self.stdout.write(self.style.ERROR(
                            f'❌ خطأ في إرسال bus_inactive للباص {bus_id}: {e}'
                        ))
