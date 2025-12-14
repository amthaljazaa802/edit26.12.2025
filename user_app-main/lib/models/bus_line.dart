import 'package:latlong2/latlong.dart';
import 'bus_stop.dart';

class BusLineStop {
  final String stopId;
  final String stopName;
  final double latitude;
  final double longitude;
  final int order;
  final int estimatedMinutesFromStart;
  final bool isMajorStop;

  BusLineStop({
    required this.stopId,
    required this.stopName,
    required this.latitude,
    required this.longitude,
    required this.order,
    required this.estimatedMinutesFromStart,
    required this.isMajorStop,
  });

  factory BusLineStop.fromJson(Map<String, dynamic> json) {
    return BusLineStop(
      stopId: json['stop_id']?.toString() ?? '',
      stopName: json['stop_name']?.toString() ?? '',
      latitude: (json['latitude'] as num?)?.toDouble() ?? 0.0,
      longitude: (json['longitude'] as num?)?.toDouble() ?? 0.0,
      order: json['order'] as int? ?? 0,
      estimatedMinutesFromStart:
          json['estimated_minutes_from_start'] as int? ?? 0,
      isMajorStop: json['is_major_stop'] as bool? ?? false,
    );
  }

  LatLng get position => LatLng(latitude, longitude);
}

class BusLine {
  final String id;
  final String name;
  final String description;
  final List<BusStop> stops; // Deprecated - use orderedStops instead
  final List<LatLng> path;
  final List<BusLineStop> orderedStops; // New: stops with order and timing
  final int stopsCount;

  BusLine({
    required this.id,
    required this.name,
    required this.description,
    required this.stops,
    required this.path,
    List<BusLineStop>? orderedStops,
    int? stopsCount,
  }) : orderedStops = orderedStops ?? [],
       stopsCount = stopsCount ?? orderedStops?.length ?? stops.length;

  // --- دالة جديدة لتحويل بيانات JSON القادمة من الخادم ---
  // Updated to match Django serializer field names
  factory BusLine.fromJson(Map<String, dynamic> json) {
    // Parse route_id as String (Django sends it as int)
    final String routeId = json['route_id']?.toString() ?? '';

    // Parse route_name and route_description (Django uses snake_case)
    final String routeName = json['route_name']?.toString() ?? '';
    final String routeDescription = json['route_description']?.toString() ?? '';

    // Parse stops_count
    final int stopsCount = json['stops_count'] as int? ?? 0;

    // Parse ordered stops (new format from BusLineStopSerializer)
    final List<BusLineStop> orderedStops =
        (json['stops'] as List<dynamic>?)
            ?.map((stopJson) => BusLineStop.fromJson(stopJson))
            .toList() ??
        [];

    // Parse old stops format for backward compatibility
    final stopsList = orderedStops.isEmpty
        ? (json['stops'] as List<dynamic>?)
                  ?.map((stopJson) => BusStop.fromJson(stopJson))
                  .toList() ??
              []
        : orderedStops
              .map(
                (ls) => BusStop(
                  id: ls.stopId,
                  name: ls.stopName,
                  latitude: ls.latitude,
                  longitude: ls.longitude,
                ),
              )
              .toList();

    // Prefer explicit path from API (higher fidelity). Fallback to ordered stops then legacy stops.
    List<LatLng> pathList =
        (json['path'] as List<dynamic>?)
            ?.map((point) => LatLng(point['lat'], point['lng']))
            .toList() ??
        [];

    if (pathList.isEmpty && orderedStops.isNotEmpty) {
      pathList = orderedStops.map((stop) => stop.position).toList();
    } else if (pathList.isEmpty && stopsList.isNotEmpty) {
      pathList = stopsList.map((s) => s.position).toList();
    }

    return BusLine(
      id: routeId,
      name: routeName,
      description: routeDescription,
      stops: stopsList,
      path: pathList,
      orderedStops: orderedStops,
      stopsCount: stopsCount,
    );
  }
}
