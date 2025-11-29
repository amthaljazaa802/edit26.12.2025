import os
import django

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'BusTrackingSystem.settings')
django.setup()

from rest_framework.authtoken.models import Token
from django.contrib.auth.models import User

print('\n' + '='*60)
print('المستخدمين والتوكنات')
print('='*60 + '\n')

users = User.objects.all()

for user in users:
    token, created = Token.objects.get_or_create(user=user)
    print(f"Username: {user.username}")
    print(f"Token: {token.key}")
    print(f"Is Active: {user.is_active}")
    print(f"Staff: {user.is_staff}")
    print('-'*60)

print(f'\nTotal Users: {users.count()}\n')
