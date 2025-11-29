"""
سكريبت سريع لإنشاء سائق و Token للتطبيق
Quick script to create driver and auth token
"""
import os
import django

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'BusTrackingSystem.settings')
django.setup()

from django.contrib.auth.models import User
from rest_framework.authtoken.models import Token
from bus_tracking.models import Driver, Bus

def create_driver_and_token():
    """
    إنشاء مستخدم، سائق، و Token للتطبيق
    """
    print("=" * 60)
    print("🚗 إنشاء سائق و Token للتطبيق")
    print("   Create Driver & Auth Token")
    print("=" * 60)
    print()
    
    # 1. إدخال البيانات
    username = input("📝 اسم المستخدم (Username) [driver1]: ").strip() or "driver1"
    password = input("🔒 كلمة المرور (Password) [driver123]: ").strip() or "driver123"
    driver_name = input("👤 اسم السائق (Driver Name) [محمد أحمد]: ").strip() or "محمد أحمد"
    contact = input("📞 رقم الهاتف (Contact) [0933123456]: ").strip() or "0933123456"
    
    print("\n" + "=" * 60)
    
    # 2. إنشاء أو الحصول على المستخدم
    user, user_created = User.objects.get_or_create(
        username=username,
        defaults={'is_staff': False, 'is_superuser': False}
    )
    
    if user_created:
        user.set_password(password)
        user.save()
        print(f"✅ تم إنشاء مستخدم جديد: {username}")
    else:
        print(f"ℹ️  المستخدم موجود مسبقاً: {username}")
        update_pwd = input("   تحديث كلمة المرور؟ (y/n) [n]: ").strip().lower()
        if update_pwd == 'y':
            user.set_password(password)
            user.save()
            print("   ✅ تم تحديث كلمة المرور")
    
    # 3. إنشاء أو الحصول على Token
    token, token_created = Token.objects.get_or_create(user=user)
    
    if token_created:
        print(f"✅ تم إنشاء Token جديد")
    else:
        print(f"ℹ️  Token موجود مسبقاً")
        regenerate = input("   إعادة إنشاء Token؟ (y/n) [n]: ").strip().lower()
        if regenerate == 'y':
            token.delete()
            token = Token.objects.create(user=user)
            print("   ✅ تم إعادة إنشاء Token")
    
    # 4. إنشاء أو تحديث السائق
    driver, driver_created = Driver.objects.get_or_create(
        user=user,
        defaults={
            'driver_name': driver_name,
            'contact_number': contact,
            'license_number': None
        }
    )
    
    if driver_created:
        print(f"✅ تم إنشاء سائق جديد: {driver_name}")
    else:
        print(f"ℹ️  السائق موجود مسبقاً: {driver.driver_name}")
        driver.driver_name = driver_name
        driver.contact_number = contact
        driver.save()
        print("   ✅ تم تحديث بيانات السائق")
    
    # 5. ربط بباص (اختياري)
    print("\n" + "=" * 60)
    link_bus = input("🚌 هل تريد ربط السائق بباص؟ (y/n) [n]: ").strip().lower()
    
    if link_bus == 'y':
        buses = Bus.objects.all()
        if not buses.exists():
            print("⚠️  لا توجد باصات في النظام!")
        else:
            print("\n📋 الباصات المتاحة:")
            for i, bus in enumerate(buses, 1):
                print(f"   {i}. {bus.license_plate} (ID: {bus.bus_id})")
            
            try:
                choice = int(input("\nاختر رقم الباص: ").strip())
                if 1 <= choice <= len(buses):
                    selected_bus = list(buses)[choice - 1]
                    
                    # فك ربط السائق القديم إن وجد
                    if selected_bus.current_driver:
                        print(f"   ⚠️  الباص مرتبط حالياً بـ: {selected_bus.current_driver.driver_name}")
                    
                    selected_bus.current_driver = driver
                    selected_bus.save()
                    print(f"   ✅ تم ربط {driver_name} بالباص {selected_bus.license_plate}")
                else:
                    print("   ⚠️  اختيار غير صحيح")
            except ValueError:
                print("   ⚠️  اختيار غير صحيح")
    
    # 6. عرض النتائج
    print("\n" + "=" * 60)
    print("🎉 تم الإنشاء بنجاح!")
    print("=" * 60)
    print()
    print("📱 معلومات تطبيق السائق:")
    print("-" * 60)
    print(f"👤 اسم المستخدم:    {username}")
    print(f"🔒 كلمة المرور:      {password}")
    print(f"🔑 Auth Token:       {token.key}")
    print()
    print("🚗 معلومات السائق:")
    print("-" * 60)
    print(f"👤 الاسم:           {driver.driver_name}")
    print(f"📞 الهاتف:          {driver.contact_number}")
    print(f"🪪 رقم الرخصة:      {driver.license_number or 'غير محدد'}")
    
    # عرض الباص المرتبط
    driver_buses = Bus.objects.filter(current_driver=driver)
    if driver_buses.exists():
        print(f"🚌 الباص:           {driver_buses.first().license_plate}")
    else:
        print(f"🚌 الباص:           غير مرتبط")
    
    print()
    print("=" * 60)
    print("📝 خطوات التشغيل:")
    print("=" * 60)
    print()
    print("1. في Driver_APP-main/.env، أضف:")
    print(f"   API_BASE_URL=https://recognizable-abbey-untoasted.ngrok-free.dev/api")
    print(f"   AUTH_TOKEN={token.key}")
    print()
    print("2. شغل التطبيق:")
    print("   cd Driver_APP-main")
    print("   flutter run")
    print()
    print("3. سجل دخول:")
    print(f"   Username: {username}")
    print(f"   Password: {password}")
    print()
    print("4. ابدأ الرحلة وشاهد الباص يتحرك على الخريطة! 🎉")
    print()
    print("=" * 60)

if __name__ == "__main__":
    try:
        create_driver_and_token()
    except KeyboardInterrupt:
        print("\n\n⛔ تم الإلغاء")
    except Exception as e:
        print(f"\n❌ خطأ: {e}")
        import traceback
        traceback.print_exc()
