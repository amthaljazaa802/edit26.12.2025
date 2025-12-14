# bus_tracking/urls.py

from . import views
from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import (BusViewSet, BusLineViewSet, BusStopViewSet,
                    LocationViewSet, BusLocationLogViewSet, AlertViewSet, DriverViewSet,
                    ComplaintViewSet, submit_complaint)
from .frontend_views import (admin_dashboard, manage_buses_view, manage_routes_view, 
                             manage_stops_view, manage_drivers_view, route_detail_view,
                             dashboard_test_view, manage_complaints_view)
from django.views.generic import TemplateView
from django.contrib.auth import logout
from django.shortcuts import redirect

# Custom logout view that accepts GET
def custom_logout(request):
    logout(request)
    return redirect('login')

router = DefaultRouter()
# ... (router registrations remain the same) ...
router.register('locations', LocationViewSet)
router.register('bus-stops', BusStopViewSet)
router.register('bus-lines', BusLineViewSet)
router.register('buses', BusViewSet)
router.register('location-logs', BusLocationLogViewSet)
router.register('alerts', AlertViewSet)
router.register('drivers', DriverViewSet)
router.register('complaints', ComplaintViewSet)

urlpatterns = [
    path('accounts/logout/', custom_logout, name='logout'),  # Custom logout before auth.urls
    path('accounts/', include('django.contrib.auth.urls')), 
    path('api/driver-auth/login/', views.DriverAuthView.as_view(), name='driver-auth-login'),
    path('api/', include(router.urls)),
    path('', admin_dashboard, name='admin-dashboard'),
    path('buses/', manage_buses_view, name='manage-buses'),
    path('routes/', manage_routes_view, name='manage-routes'),
    path('stops/', manage_stops_view, name='manage-stops'),
    path('drivers/', manage_drivers_view, name='manage-drivers'),
    path('complaints/', manage_complaints_view, name='manage-complaints'),
    path('routes/<int:pk>/', route_detail_view, name='route-detail'),
    path('api/bus-line-stops/<int:pk>/', views.bus_line_stop_detail_view, name='bus-line-stop-detail'),
    path('api/submit-complaint/', submit_complaint, name='submit-complaint'),
    path('websocket-test/', TemplateView.as_view(template_name='websocket_test.html'), name='websocket-test'),
    path('dashboard-test/', dashboard_test_view, name='dashboard-test'),
]