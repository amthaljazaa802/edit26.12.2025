import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';
import '../../../models/bus.dart';
import '../../../models/bus_stop.dart';
import '../../../services/tracking_service.dart';

class BusInfoPopup extends StatelessWidget {
  final Bus bus;
  final TrackingService? trackingService;
  final List<BusStop>? busStops;

  const BusInfoPopup({
    Key? key,
    required this.bus,
    this.trackingService,
    this.busStops,
  }) : super(key: key);

  /// حساب المسافة من أقرب محطة
  double? _getNearestStopDistance() {
    if (busStops == null || busStops!.isEmpty) return null;

    double minDistance = double.infinity;
    for (final stop in busStops!) {
      final distance = Geolocator.distanceBetween(
        bus.position.latitude,
        bus.position.longitude,
        stop.position.latitude,
        stop.position.longitude,
      );
      if (distance < minDistance) {
        minDistance = distance;
      }
    }
    return minDistance;
  }

  /// الحصول على الحالة الديناميكية للباص
  BusStatus _getDynamicStatus() {
    final nearestDistance = _getNearestStopDistance();
    return bus.getDynamicStatus(nearestStopDistance: nearestDistance);
  }

  /// الحصول على أيقونة مناسبة للحالة
  IconData _getStatusIcon(BusStatus status) {
    switch (status) {
      case BusStatus.IN_SERVICE:
        return Icons.check_circle;
      case BusStatus.DELAYED:
        return Icons.access_time;
      case BusStatus.NOT_IN_SERVICE:
        return Icons.cancel;
      case BusStatus.AT_STOP:
        return Icons.location_on;
      case BusStatus.STOPPED:
        return Icons.pause_circle;
      case BusStatus.UNKNOWN:
        return Icons.help;
    }
  }

  // دالة مساعدة لترجمة حالة الحافلة إلى نص عربي أنيق
  String _getBusStatusText(BusStatus status) {
    switch (status) {
      case BusStatus.IN_SERVICE:
        return 'في الخدمة';
      case BusStatus.DELAYED:
        return 'متأخر';
      case BusStatus.NOT_IN_SERVICE:
        return 'خارج الخدمة';
      case BusStatus.AT_STOP:
        return 'في الموقف';
      case BusStatus.STOPPED:
        return 'متوقف';
      case BusStatus.UNKNOWN:
        return 'غير معروف';
    }
  }

  // دالة مساعدة لاختيار لون الحالة
  Color _getBusStatusColor(BusStatus status) {
    switch (status) {
      case BusStatus.IN_SERVICE:
        return Colors.green;
      case BusStatus.DELAYED:
        return Colors.orange;
      case BusStatus.NOT_IN_SERVICE:
        return Colors.red;
      case BusStatus.AT_STOP:
        return Colors.blue;
      case BusStatus.STOPPED:
        return Colors.grey;
      case BusStatus.UNKNOWN:
        return Colors.grey;
    }
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      constraints: const BoxConstraints(maxWidth: 240),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(12),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.1),
            blurRadius: 15,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          // Header
          Container(
            padding: const EdgeInsets.all(12),
            decoration: const BoxDecoration(
              color: Color(0xFF2C3E50),
              borderRadius: BorderRadius.only(
                topLeft: Radius.circular(12),
                topRight: Radius.circular(12),
              ),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Container(
                  width: 32,
                  height: 32,
                  decoration: BoxDecoration(
                    color: Colors.white.withValues(alpha: 0.2),
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: const Icon(
                    Icons.directions_bus,
                    color: Colors.white,
                    size: 18,
                  ),
                ),
                const SizedBox(width: 8),
                const Text(
                  'معلومات الحافلة',
                  style: TextStyle(
                    color: Colors.white,
                    fontWeight: FontWeight.bold,
                    fontSize: 14,
                  ),
                ),
              ],
            ),
          ),
          // Content
          Padding(
            padding: const EdgeInsets.all(12),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                // License plate
                Container(
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: const Color(0xFFF5F7FA),
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Container(
                        width: 30,
                        height: 30,
                        decoration: BoxDecoration(
                          color: const Color(0xFF2C3E50).withValues(alpha: 0.1),
                          borderRadius: BorderRadius.circular(8),
                        ),
                        child: const Icon(
                          Icons.badge,
                          color: Color(0xFF2C3E50),
                          size: 16,
                        ),
                      ),
                      const SizedBox(width: 8),
                      Flexible(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Text(
                              'رقم اللوحة',
                              style: TextStyle(
                                color: Colors.grey[600],
                                fontSize: 10,
                              ),
                            ),
                            Text(
                              bus.licensePlate,
                              style: const TextStyle(
                                fontSize: 14,
                                fontWeight: FontWeight.bold,
                                color: Color(0xFF2C3E50),
                              ),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 10),
                // Status - يستخدم الحالة الديناميكية
                Builder(
                  builder: (context) {
                    final dynamicStatus = _getDynamicStatus();
                    return Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: _getBusStatusColor(
                          dynamicStatus,
                        ).withValues(alpha: 0.1),
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(
                          color: _getBusStatusColor(
                            dynamicStatus,
                          ).withValues(alpha: 0.3),
                        ),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(
                            _getStatusIcon(dynamicStatus),
                            color: _getBusStatusColor(dynamicStatus),
                            size: 20,
                          ),
                          const SizedBox(width: 8),
                          Flexible(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Text(
                                  'حالة الحافلة',
                                  style: TextStyle(
                                    color: Colors.grey[600],
                                    fontSize: 10,
                                  ),
                                ),
                                Text(
                                  _getBusStatusText(dynamicStatus),
                                  style: TextStyle(
                                    fontSize: 13,
                                    fontWeight: FontWeight.bold,
                                    color: _getBusStatusColor(dynamicStatus),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                    );
                  },
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
