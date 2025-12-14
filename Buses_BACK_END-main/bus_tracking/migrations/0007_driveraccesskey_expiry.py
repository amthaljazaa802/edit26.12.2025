# Generated manually to add expiry/rotation metadata to DriverAccessKey
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('bus_tracking', '0006_driveraccesskey'),
    ]

    operations = [
        migrations.AddField(
            model_name='driveraccesskey',
            name='expires_at',
            field=models.DateTimeField(blank=True, null=True, help_text='تاريخ انتهاء الرمز'),
        ),
        migrations.AddField(
            model_name='driveraccesskey',
            name='rotated_at',
            field=models.DateTimeField(blank=True, null=True, help_text='تاريخ إصدار آخر رمز'),
        ),
    ]
