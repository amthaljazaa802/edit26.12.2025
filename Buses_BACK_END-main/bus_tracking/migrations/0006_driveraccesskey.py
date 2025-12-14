# Generated manually to introduce DriverAccessKey for secure driver logins
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):

    dependencies = [
        ('bus_tracking', '0005_complaint'),
    ]

    operations = [
        migrations.CreateModel(
            name='DriverAccessKey',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('access_code', models.CharField(help_text='رمز دخول السائق (PIN)', max_length=12, unique=True)),
                ('api_token', models.CharField(blank=True, max_length=64, null=True, unique=True)),
                ('device_identifier', models.CharField(blank=True, max_length=255, null=True)),
                ('is_active', models.BooleanField(default=True)),
                ('last_login_at', models.DateTimeField(blank=True, null=True)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('driver', models.OneToOneField(on_delete=django.db.models.deletion.CASCADE, related_name='access_key', to='bus_tracking.driver')),
            ],
        ),
    ]
