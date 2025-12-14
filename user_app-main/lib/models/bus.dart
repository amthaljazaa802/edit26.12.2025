import 'package:latlong2/latlong.dart';
import 'package:geolocator/geolocator.dart';

enum BusStatus {
  IN_SERVICE,
  DELAYED,
  NOT_IN_SERVICE,
  AT_STOP,
  STOPPED,
  UNKNOWN,
}

class Bus {
  final String id;
  final String licensePlate;
  final LatLng position;
  final String lineId;
  final BusStatus status;
  final bool isActive;
  final DateTime? lastUpdate;
  final double currentSpeed;
  final String? driverName;

  Bus({
    required this.id,
    required this.licensePlate,
    required this.position,
    required this.lineId,
    this.status = BusStatus.UNKNOWN,
    this.isActive = false,
    this.lastUpdate,
    this.currentSpeed = 0,
    this.driverName,
  });

  // دالة لنسخ الكائن مع تغيير بعض الخصائص
  Bus copyWith({
    String? id,
    String? licensePlate,
    LatLng? position,
    String? lineId,
    BusStatus? status,
    bool? isActive,
    DateTime? lastUpdate,
    double? currentSpeed,
    String? driverName,
  }) {
    return Bus(
      id: id ?? this.id,
      licensePlate: licensePlate ?? this.licensePlate,
      position: position ?? this.position,
      lineId: lineId ?? this.lineId,
      status: status ?? this.status,
      isActive: isActive ?? this.isActive,
      lastUpdate: lastUpdate ?? this.lastUpdate,
      currentSpeed: currentSpeed ?? this.currentSpeed,
      driverName: driverName ?? this.driverName,
    );
  }

  // دالة لتحويل JSON إلى كائن Bus
  // Updated to match Django serializer field names
  factory Bus.fromJson(Map<String, dynamic> json) {
    // Parse bus_id as String (Django sends it as int)
    final String busId = json['bus_id']?.toString() ?? '';

    // Parse license_plate (Django uses snake_case)
    final String licensePlate = json['license_plate']?.toString() ?? '';

    // Parse current_location (Django sends {id, latitude, longitude})
    final location = json['current_location'];
    double lat = 0.0;
    double lng = 0.0;

    if (location != null) {
      lat = (location['latitude'] as num?)?.toDouble() ?? 0.0;
      lng = (location['longitude'] as num?)?.toDouble() ?? 0.0;
    }

    // Validate coordinates - ensure they're finite and within valid range
    if (!lat.isFinite ||
        !lng.isFinite ||
        lat.abs() > 90 ||
        lng.abs() > 180 ||
        (lat == 0.0 && lng == 0.0)) {
      // Use default position (Damascus center) if invalid
      lat = 33.5138;
      lng = 36.2765;
    }

    final LatLng position = LatLng(lat, lng);

    // Parse bus_line to get route_id (Django sends nested bus_line object)
    final busLine = json['bus_line'];
    final String lineId = busLine != null
        ? (busLine['route_id']?.toString() ?? '')
        : '';

    // Parse is_active from server (based on real driver app activity)
    final bool isActive = json['is_active'] ?? false;

    // Parse last_update timestamp
    DateTime? lastUpdate;
    if (json['last_update'] != null) {
      try {
        lastUpdate = DateTime.parse(json['last_update']);
      } catch (_) {
        lastUpdate = null;
      }
    }

    // Parse current speed
    final double currentSpeed =
        (json['current_speed'] as num?)?.toDouble() ?? 0;

    // Parse driver name
    final String? driverName = json['current_driver_name'];

    // Status based on is_active from server
    final BusStatus status = isActive
        ? BusStatus.IN_SERVICE
        : BusStatus.NOT_IN_SERVICE;

    return Bus(
      id: busId,
      licensePlate: licensePlate,
      position: position,
      lineId: lineId,
      status: status,
      isActive: isActive,
      lastUpdate: lastUpdate,
      currentSpeed: currentSpeed,
      driverName: driverName,
    );
  }

  /// حساب الحالة الديناميكية للباص بناءً على السرعة والمسافة من أقرب محطة
  /// [nearestStopDistance] - المسافة بالمتر من أقرب محطة
  /// يرجع الحالة الديناميكية:
  /// - AT_STOP: إذا السرعة < 1 والمسافة < 10 متر
  /// - STOPPED: إذا السرعة < 1 لكن بعيد عن المحطة
  /// - IN_SERVICE: إذا متحرك وفعال
  /// - NOT_IN_SERVICE: إذا غير فعال
  BusStatus getDynamicStatus({double? nearestStopDistance}) {
    // إذا الباص غير فعال
    if (!isActive) {
      return BusStatus.NOT_IN_SERVICE;
    }

    // إذا السرعة أقل من 1 كم/ساعة (واقف)
    if (currentSpeed < 1.0) {
      // إذا قريب من محطة (أقل من 10 متر)
      if (nearestStopDistance != null && nearestStopDistance < 10.0) {
        return BusStatus.AT_STOP;
      }
      // واقف لكن بعيد عن المحطة
      return BusStatus.STOPPED;
    }

    // الباص متحرك وفي الخدمة
    return BusStatus.IN_SERVICE;
  }

  /// حساب المسافة من موقع معين
  double distanceFrom(LatLng otherPosition) {
    return Geolocator.distanceBetween(
      position.latitude,
      position.longitude,
      otherPosition.latitude,
      otherPosition.longitude,
    );
  }
}
