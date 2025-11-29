# bus_tracking/views.py

from rest_framework import viewsets, status
from django.shortcuts import get_object_or_404
from rest_framework.decorators import action, api_view # <-- IMPORT ADDED HERE
from rest_framework.response import Response
from django.utils import timezone
from .models import Bus, BusLine, BusStop, Location, BusLocationLog, Alert, BusLineStop, Driver
from .serializers import (BusSerializer, BusLineSerializer, BusStopSerializer,
                          LocationSerializer, BusLocationLogSerializer, AlertSerializer,
                          BusStopWithOrderSerializer, DriverSerializer)
import math
from channels.layers import get_channel_layer
from asgiref.sync import async_to_sync
from typing import List, Dict, Optional, Tuple

# --- Helper function for calculating distance ---
def haversine(lat1, lon1, lat2, lon2):
    R = 6371
    dLat = math.radians(lat2 - lat1)
    dLon = math.radians(lon2 - lon1)
    a = (math.sin(dLat / 2) ** 2 +
         math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) *
         math.sin(dLon / 2) ** 2)
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
    distance = R * c
    return distance

def _point_to_segment_distance(point_lat: float, point_lon: float, 
                                seg_start_lat: float, seg_start_lon: float,
                                seg_end_lat: float, seg_end_lon: float) -> float:
    """
    حساب أقرب مسافة من نقطة إلى مقطع خطي (بين محطتين).
    Calculate the perpendicular distance from a point to a line segment.
    Returns distance in km.
    """
    # Convert to radians for calculation
    p_lat, p_lon = math.radians(point_lat), math.radians(point_lon)
    a_lat, a_lon = math.radians(seg_start_lat), math.radians(seg_start_lon)
    b_lat, b_lon = math.radians(seg_end_lat), math.radians(seg_end_lon)
    
    # Vector from A to B
    ab_lat = b_lat - a_lat
    ab_lon = b_lon - a_lon
    
    # Vector from A to P
    ap_lat = p_lat - a_lat
    ap_lon = p_lon - a_lon
    
    # Project point P onto line AB
    ab_sq = ab_lat * ab_lat + ab_lon * ab_lon
    
    if ab_sq == 0:
        # A and B are the same point
        return haversine(point_lat, point_lon, seg_start_lat, seg_start_lon)
    
    # Parameter t represents position along segment (0=A, 1=B)
    t = max(0, min(1, (ap_lat * ab_lat + ap_lon * ab_lon) / ab_sq))
    
    # Closest point on segment
    closest_lat = math.degrees(a_lat + t * ab_lat)
    closest_lon = math.degrees(a_lon + t * ab_lon)
    
    return haversine(point_lat, point_lon, closest_lat, closest_lon)

def _find_bus_position_on_route(lat: float, lon: float, stops: List) -> Tuple[int, int, float]:
    """
    تحديد موقع الباص على المسار - بين أي محطتين.
    Find which segment the bus is on (between which two stops).
    
    Returns:
        (prev_stop_index, next_stop_index, min_distance_to_segment_km)
    """
    if not stops or len(stops) < 2:
        return (-1, -1, float('inf'))
    
    min_segment_distance = float('inf')
    best_prev_idx = 0
    best_next_idx = 1
    
    # Check distance to each segment between consecutive stops
    for i in range(len(stops) - 1):
        stop_a = stops[i]
        stop_b = stops[i + 1]
        
        if not (stop_a.bus_stop and stop_a.bus_stop.location and 
                stop_b.bus_stop and stop_b.bus_stop.location):
            continue
            
        dist = _point_to_segment_distance(
            lat, lon,
            stop_a.bus_stop.location.latitude, stop_a.bus_stop.location.longitude,
            stop_b.bus_stop.location.latitude, stop_b.bus_stop.location.longitude
        )
        
        if dist < min_segment_distance:
            min_segment_distance = dist
            best_prev_idx = i
            best_next_idx = i + 1
    
    return (best_prev_idx, best_next_idx, min_segment_distance)

# --- Helper functions for ETA calculation ---
def _latest_speed_kmh(bus: Bus, default_speed_kmh: float = 30.0) -> float:
    """
    Returns the latest reported speed for a bus in km/h.
    Falls back to default_speed_kmh when missing/invalid/too low.
    """
    log = (
        BusLocationLog.objects.filter(bus=bus)
        .order_by('-timestamp')
        .first()
    )
    try:
        speed = float(log.speed) if log and log.speed is not None else default_speed_kmh
    except (TypeError, ValueError):
        speed = default_speed_kmh
    # Treat extremely low speeds as effectively stopped; use default to avoid INF ETA
    if speed < 3.0:  # km/h
        return default_speed_kmh
    return speed

def _ordered_stops_for_line(bus_line: BusLine) -> List[BusLineStop]:
    return list(BusLineStop.objects.filter(bus_line=bus_line).select_related('bus_stop__location').order_by('order'))

def _compute_cumulative_distances_from_point(lat: float, lon: float, stops: List[BusLineStop], arrival_threshold_km: float = 0.1) -> Tuple[int, List[float]]:
    """
    Given a starting point (lat, lon) and an ordered list of BusLineStop, compute cumulative
    distances (in km) from that point to each stop starting from the chosen next stop index.

    Logic:
    - Find nearest stop index by straight-line distance.
    - If within arrival_threshold_km, consider the bus as "at" that stop and start from next stop.
    - Otherwise, start from the nearest stop.
    Returns (start_index, cumulative_distances_from_start_index)
    where cumulative_distances[i] corresponds to distance to stops[start_index + i].
    """
    if not stops:
        return 0, []

    # Find nearest stop
    distances_to_stops = [
        haversine(lat, lon, s.bus_stop.location.latitude, s.bus_stop.location.longitude)
        for s in stops
    ]
    nearest_idx = int(min(range(len(stops)), key=lambda i: distances_to_stops[i]))

    # Decide start index
    if distances_to_stops[nearest_idx] <= arrival_threshold_km and nearest_idx < len(stops) - 1:
        start_idx = nearest_idx + 1
    else:
        start_idx = nearest_idx

    if start_idx >= len(stops):
        return start_idx, []

    # Build cumulative distances from current point to start_idx stop, then along route
    cum_dists: List[float] = []
    # distance from current point to the first target stop
    first_stop_loc = stops[start_idx].bus_stop.location
    total = haversine(lat, lon, first_stop_loc.latitude, first_stop_loc.longitude)
    cum_dists.append(total)

    # then distances between subsequent stops
    for i in range(start_idx + 1, len(stops)):
        prev_loc = stops[i - 1].bus_stop.location
        cur_loc = stops[i].bus_stop.location
        seg = haversine(prev_loc.latitude, prev_loc.longitude, cur_loc.latitude, cur_loc.longitude)
        total += seg
        cum_dists.append(total)

    return start_idx, cum_dists

class LocationViewSet(viewsets.ModelViewSet):
    queryset = Location.objects.all()
    serializer_class = LocationSerializer

class BusStopViewSet(viewsets.ModelViewSet):
    queryset = BusStop.objects.all()
    serializer_class = BusStopSerializer

    def create(self, request, *args, **kwargs):
        stop_name = request.data.get('stop_name')
        latitude = request.data.get('latitude')
        longitude = request.data.get('longitude')
        if not all([stop_name, latitude, longitude]):
            return Response({'error': 'stop_name, latitude, and longitude are required.'}, status=status.HTTP_400_BAD_REQUEST)
        location = Location.objects.create(latitude=latitude, longitude=longitude)
        bus_stop = BusStop.objects.create(stop_name=stop_name, location=location)
        serializer = self.get_serializer(bus_stop)
        return Response(serializer.data, status=status.HTTP_201_CREATED)

    def update(self, request, *args, **kwargs):
        instance = self.get_object()
        instance.stop_name = request.data.get('stop_name', instance.stop_name)
        latitude = request.data.get('latitude')
        longitude = request.data.get('longitude')
        if latitude and longitude:
            location = instance.location
            location.latitude = latitude
            location.longitude = longitude
            location.save()
        instance.save()
        serializer = self.get_serializer(instance)
        return Response(serializer.data)

class BusLineViewSet(viewsets.ModelViewSet):
    queryset = BusLine.objects.all()
    serializer_class = BusLineSerializer
    
    @action(detail=True, methods=['post'], url_path='add-stop')
    def add_stop(self, request, pk=None):
        bus_line = self.get_object()
        stop_id = request.data.get('stop_id')
        order = request.data.get('order')

        if not stop_id or order is None:
            return Response(
                {'detail': 'A stop_id and an order are required.'},
                status=status.HTTP_400_BAD_REQUEST
            )
        bus_stop = get_object_or_404(BusStop, stop_id=stop_id)
        BusLineStop.objects.create(
            bus_line=bus_line,
            bus_stop=bus_stop,
            order=order
        )
        return Response({'status': 'stop added successfully'}, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['post'], url_path='update-stops')
    def update_stops(self, request, pk=None):
        """
        Update all stops for a bus line - replaces existing stops with new ordered list.
        Expects: { "stops": [{"stop_id": 1}, {"stop_id": 2}, ...] }
        """
        bus_line = self.get_object()
        stops_data = request.data.get('stops', [])
        
        # Delete all existing stops for this line
        BusLineStop.objects.filter(bus_line=bus_line).delete()
        
        # Add new stops with order
        for index, stop_info in enumerate(stops_data):
            stop_id = stop_info.get('stop_id')
            if stop_id:
                try:
                    bus_stop = BusStop.objects.get(stop_id=stop_id)
                    BusLineStop.objects.create(
                        bus_line=bus_line,
                        bus_stop=bus_stop,
                        order=index + 1
                    )
                except BusStop.DoesNotExist:
                    continue
        
        # Return updated route with stops
        serializer = self.get_serializer(bus_line)
        return Response({
            'status': 'stops updated successfully',
            'route': serializer.data
        }, status=status.HTTP_200_OK)

    @action(detail=True, methods=['get'])
    def stops_with_order(self, request, pk=None):
        try:
            bus_line = BusLine.objects.get(pk=pk)
            bus_line_stops = BusLineStop.objects.filter(bus_line=bus_line).order_by('order')
            serializer = BusStopWithOrderSerializer(bus_line_stops, many=True)
            return Response(serializer.data, status=status.HTTP_200_OK)
        except BusLine.DoesNotExist:
            return Response(status=status.HTTP_404_NOT_FOUND)

    @action(detail=True, methods=['get'], url_path='stops-with-eta')
    def stops_with_eta(self, request, pk=None):
        """
        Returns ordered stops for the route including ETA for a specific bus passed via ?bus_id=.
        If bus_id is missing or invalid, returns stops without ETA info.
        """
        try:
            bus_line = BusLine.objects.get(pk=pk)
        except BusLine.DoesNotExist:
            return Response(status=status.HTTP_404_NOT_FOUND)

        stops = _ordered_stops_for_line(bus_line)
        if not stops:
            return Response({'stops': [], 'eta_source': None}, status=status.HTTP_200_OK)

        bus_id = request.query_params.get('bus_id')
        if not bus_id:
            data = [
                {
                    'stop_id': s.bus_stop.stop_id,
                    'stop_name': s.bus_stop.stop_name,
                    'order': s.order,
                    'eta_seconds': None
                }
                for s in stops
            ]
            return Response({'stops': data, 'eta_source': None}, status=status.HTTP_200_OK)

        bus = get_object_or_404(Bus, pk=bus_id)
        if bus.bus_line_id != bus_line.route_id or not bus.current_location:
            data = [
                {
                    'stop_id': s.bus_stop.stop_id,
                    'stop_name': s.bus_stop.stop_name,
                    'order': s.order,
                    'eta_seconds': None
                }
                for s in stops
            ]
            return Response({'stops': data, 'eta_source': 'bus_mismatch_or_no_location'}, status=status.HTTP_200_OK)

        arrival_threshold_km = 0.1
        speed_kmh = _latest_speed_kmh(bus)
        lat = bus.current_location.latitude
        lon = bus.current_location.longitude
        start_idx, cum_dists_km = _compute_cumulative_distances_from_point(lat, lon, stops, arrival_threshold_km)

        def hours_to_seconds(h: float) -> int:
            return int(h * 3600)

        # Prepare baseline list with None ETAs
        data = [
            {
                'stop_id': s.bus_stop.stop_id,
                'stop_name': s.bus_stop.stop_name,
                'order': s.order,
                'eta_seconds': None
            }
            for s in stops
        ]

        # Fill ETA from start_idx onward
        for i, dist_km in enumerate(cum_dists_km):
            idx = start_idx + i
            if 0 <= idx < len(data):
                eta_seconds = hours_to_seconds(dist_km / speed_kmh) if speed_kmh > 0 else None
                data[idx]['eta_seconds'] = eta_seconds
                data[idx]['eta_minutes'] = eta_seconds / 60 if eta_seconds is not None else None

        return Response({
            'stops': data,
            'eta_source': 'latest_speed_log',
            'speed_kmh': speed_kmh,
            'arrival_threshold_km': arrival_threshold_km,
            'start_index': start_idx
        }, status=status.HTTP_200_OK)

class BusViewSet(viewsets.ModelViewSet):
    queryset = Bus.objects.all()
    serializer_class = BusSerializer

    @action(detail=False, methods=['get'], url_path='active')
    def active_buses(self, request):
        """
        إرجاع الباصات النشطة فقط - التي أرسل تطبيق السائق موقعها خلال آخر 5 دقائق
        Returns only active buses - those with location updates in last 5 minutes
        """
        from datetime import timedelta
        time_threshold = timezone.now() - timedelta(minutes=5)
        
        # Get buses that have recent location logs
        active_bus_ids = BusLocationLog.objects.filter(
            timestamp__gte=time_threshold
        ).values_list('bus_id', flat=True).distinct()
        
        active_buses = Bus.objects.filter(bus_id__in=active_bus_ids)
        serializer = self.get_serializer(active_buses, many=True)
        
        return Response(serializer.data)

    @action(detail=True, methods=['post'], url_path='update-location')
    def update_location(self, request, pk=None):
        bus = self.get_object()
        latitude = request.data.get('latitude')
        longitude = request.data.get('longitude')
        speed = request.data.get('speed')

        if latitude is None or longitude is None:
            return Response({'error': 'Latitude and longitude are required.'}, status=status.HTTP_400_BAD_REQUEST)
        
        try:
            lat = float(latitude)
            lon = float(longitude)
        except (ValueError, TypeError):
            return Response({'error': 'Invalid latitude or longitude format.'}, status=status.HTTP_400_BAD_REQUEST)

        location = Location.objects.create(latitude=lat, longitude=lon)
        bus.current_location = location
        bus.save()
        
        BusLocationLog.objects.create(
            bus=bus, location=location, speed=speed, timestamp=timezone.now()
        )
        
        # Broadcast the location update via WebSocket
        try:
            channel_layer = get_channel_layer()
            if channel_layer:
                print(f"[WebSocket] Broadcasting location update for bus {bus.bus_id}: lat={lat}, lon={lon}")
                async_to_sync(channel_layer.group_send)(
                    'bus_locations',
                    {
                        'type': 'bus_location_update',
                        'data': {
                            'bus_id': bus.bus_id,
                            'license_plate': bus.license_plate,
                            'latitude': lat,
                            'longitude': lon,
                            'speed': speed,
                            'timestamp': timezone.now().isoformat(),
                        }
                    }
                )
                print(f"[WebSocket] Broadcast completed for bus {bus.bus_id}")
        except Exception as e:
            # Log the error but don't fail the request
            print(f"WebSocket broadcast error: {e}")
        
        # Check if bus is off route - using segment-based detection (respects stop order)
        try:
            if bus.bus_line:
                # Get ordered stops for the line
                ordered_stops = _ordered_stops_for_line(bus.bus_line)
                
                if len(ordered_stops) >= 2:
                    # Find the bus position on the route (which segment it's on)
                    prev_idx, next_idx, segment_distance = _find_bus_position_on_route(
                        lat, lon, ordered_stops
                    )
                    
                    # ALERT_DISTANCE_THRESHOLD_KM = distance from the route segment
                    ALERT_DISTANCE_THRESHOLD_KM = 0.5  # 500 meters from the route path
                    
                    if segment_distance > ALERT_DISTANCE_THRESHOLD_KM:
                        # Bus is off route
                        prev_stop_name = ordered_stops[prev_idx].bus_stop.stop_name if prev_idx >= 0 else "بداية الخط"
                        next_stop_name = ordered_stops[next_idx].bus_stop.stop_name if next_idx < len(ordered_stops) else "نهاية الخط"
                        
                        Alert.objects.update_or_create(
                            bus=bus,
                            alert_type='OFF_ROUTE',
                            is_resolved=False,
                            defaults={
                                'message': f'الباص {bus.license_plate} خارج المسار! المسافة: {segment_distance:.2f} كم. كان يجب أن يكون بين محطة "{prev_stop_name}" ومحطة "{next_stop_name}".',
                                'timestamp': timezone.now()
                            }
                        )
                        print(f"[Alert] Bus {bus.license_plate} is OFF_ROUTE. Distance from segment: {segment_distance:.2f} km")
                    else:
                        # Bus is on route - resolve any active off-route alerts
                        active_off_route_alerts = Alert.objects.filter(
                            bus=bus, 
                            alert_type='OFF_ROUTE', 
                            is_resolved=False
                        )
                        if active_off_route_alerts.exists():
                            active_off_route_alerts.update(is_resolved=True)
                            print(f"[Alert] Bus {bus.license_plate} back on route. Alerts resolved.")
                elif len(ordered_stops) == 1:
                    # Single stop - just check distance to that stop
                    single_stop = ordered_stops[0]
                    if single_stop.bus_stop and single_stop.bus_stop.location:
                        distance = haversine(
                            lat, lon, 
                            single_stop.bus_stop.location.latitude, 
                            single_stop.bus_stop.location.longitude
                        )
                        ALERT_DISTANCE_THRESHOLD_KM = 0.5
                        if distance > ALERT_DISTANCE_THRESHOLD_KM:
                            Alert.objects.update_or_create(
                                bus=bus,
                                alert_type='OFF_ROUTE',
                                is_resolved=False,
                                defaults={
                                    'message': f'الباص {bus.license_plate} بعيد عن المحطة الوحيدة "{single_stop.bus_stop.stop_name}" بمسافة {distance:.2f} كم.',
                                    'timestamp': timezone.now()
                                }
                            )
                        else:
                            Alert.objects.filter(
                                bus=bus, 
                                alert_type='OFF_ROUTE', 
                                is_resolved=False
                            ).update(is_resolved=True)
        except Exception as e:
            # Log the error but don't fail the request
            print(f"Alert checking error: {e}")
        
        return Response({'status': f'Location updated for bus {bus.license_plate}'})

    @action(detail=True, methods=['get'], url_path='eta')
    def eta(self, request, pk=None):
        """
        Returns ETA information for the bus to its next and subsequent stops on the assigned route.
        Response shape:
        {
          "speed_kmh": float,
          "arrival_threshold_km": float,
          "next_stop": { stop_id, stop_name, order } | null,
          "eta_to_next_stop_seconds": int | null,
          "eta_to_each_stop": [ { stop_id, stop_name, order, eta_seconds } ]
        }
        """
        bus = self.get_object()
        if not bus.bus_line:
            return Response({
                'detail': 'Bus is not assigned to a route.',
                'speed_kmh': None,
                'arrival_threshold_km': None,
                'next_stop': None,
                'eta_to_next_stop_seconds': None,
                'eta_to_each_stop': []
            }, status=status.HTTP_200_OK)

        if not bus.current_location:
            return Response({
                'detail': 'Bus has no current location.',
                'speed_kmh': None,
                'arrival_threshold_km': None,
                'next_stop': None,
                'eta_to_next_stop_seconds': None,
                'eta_to_each_stop': []
            }, status=status.HTTP_200_OK)

        stops = _ordered_stops_for_line(bus.bus_line)
        if not stops:
            return Response({
                'detail': 'Route has no stops.',
                'speed_kmh': None,
                'arrival_threshold_km': None,
                'next_stop': None,
                'eta_to_next_stop_seconds': None,
                'eta_to_each_stop': []
            }, status=status.HTTP_200_OK)

        arrival_threshold_km = 0.1
        speed_kmh = _latest_speed_kmh(bus)

        lat = bus.current_location.latitude
        lon = bus.current_location.longitude

        start_idx, cum_dists_km = _compute_cumulative_distances_from_point(lat, lon, stops, arrival_threshold_km)

        if start_idx >= len(stops) or not cum_dists_km:
            # Either at/after last stop
            return Response({
                'detail': 'Bus is at the last stop or beyond route end.',
                'speed_kmh': speed_kmh,
                'arrival_threshold_km': arrival_threshold_km,
                'next_stop': None,
                'eta_to_next_stop_seconds': None,
                'eta_to_each_stop': []
            }, status=status.HTTP_200_OK)

        def hours_to_seconds(h: float) -> int:
            return int(h * 3600)

        # Build ETA list from start_idx
        eta_list = []
        for i, dist_km in enumerate(cum_dists_km):
            stop = stops[start_idx + i]
            eta_seconds = hours_to_seconds(dist_km / speed_kmh) if speed_kmh > 0 else None
            eta_minutes = eta_seconds / 60 if eta_seconds is not None else None
            eta_list.append({
                'stop_id': stop.bus_stop.stop_id,
                'stop_name': stop.bus_stop.stop_name,
                'order': stop.order,
                'eta_seconds': eta_seconds,
                'eta_minutes': eta_minutes
            })

        next_stop = stops[start_idx]
        next_eta_seconds = eta_list[0]['eta_seconds'] if eta_list else None
        next_eta_minutes = eta_list[0]['eta_minutes'] if eta_list else None

        return Response({
            'speed_kmh': speed_kmh,
            'arrival_threshold_km': arrival_threshold_km,
            'next_stop': {
                'stop_id': next_stop.bus_stop.stop_id,
                'stop_name': next_stop.bus_stop.stop_name,
                'order': next_stop.order
            },
            'eta_to_next_stop_seconds': next_eta_seconds,
            'eta_to_next_stop_minutes': next_eta_minutes,
            'eta_to_each_stop': eta_list
        }, status=status.HTTP_200_OK)

class BusLocationLogViewSet(viewsets.ModelViewSet):
    queryset = BusLocationLog.objects.all()
    serializer_class = BusLocationLogSerializer

class AlertViewSet(viewsets.ModelViewSet):
    queryset = Alert.objects.all()
    serializer_class = AlertSerializer

class DriverViewSet(viewsets.ModelViewSet):
    queryset = Driver.objects.all()
    serializer_class = DriverSerializer

    

# --- NEW VIEW FOR DELETING A BUS LINE STOP ---
@api_view(['DELETE'])
def bus_line_stop_detail_view(request, pk):
    """
    Handles deleting a specific BusLineStop entry.
    """
    try:
        # Find the specific stop relationship entry by its primary key (pk)
        bus_line_stop = BusLineStop.objects.get(pk=pk)
    except BusLineStop.DoesNotExist:
        return Response(status=status.HTTP_404_NOT_FOUND)

    if request.method == 'DELETE':
        bus_line_stop.delete()
        # A 204 response means success but no content to return
        return Response(status=status.HTTP_204_NO_CONTENT)