import 'package:flutter/material.dart';
import 'package:flutter/foundation.dart';
import 'package:geolocator/geolocator.dart';
import 'package:flutter_map_marker_popup/flutter_map_marker_popup.dart';
import '../../../models/bus.dart';
import '../../../models/bus_line.dart';
import '../../../models/bus_stop.dart';

// Helper class to store bus arrival information
class _BusArrivalInfo {
  final Bus bus;
  final String lineName;
  final int arrivalMinutes;
  final double distance;

  _BusArrivalInfo({
    required this.bus,
    required this.lineName,
    required this.arrivalMinutes,
    required this.distance,
  });
}

class BusStopPopup extends StatefulWidget {
  final BusStop stop;
  final List<Bus> allBuses;
  final List<BusLine> allBusLines;
  final PopupController? popupController;
  final Function(String lineId)? onFilterByLine;
  final Function(String busId)? onBusSelected;

  const BusStopPopup({
    Key? key,
    required this.stop,
    required this.allBuses,
    required this.allBusLines,
    this.popupController,
    this.onFilterByLine,
    this.onBusSelected,
  }) : super(key: key);

  @override
  State<BusStopPopup> createState() => _BusStopPopupState();
}

class _BusStopPopupState extends State<BusStopPopup> {
  List<_BusArrivalInfo> _upcomingBuses = [];
  List<BusLine> _linesAtThisStop = [];
  bool _isLoading = true;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _calculateArrivalTimes();
      _findLinesAtStop();
    });
  }

  @override
  void didUpdateWidget(covariant BusStopPopup oldWidget) {
    super.didUpdateWidget(oldWidget);
    final busesChanged = !listEquals(widget.allBuses, oldWidget.allBuses);
    final linesChanged = !listEquals(widget.allBusLines, oldWidget.allBusLines);
    final stopChanged = widget.stop != oldWidget.stop;
    if (busesChanged || linesChanged || stopChanged) {
      if (mounted) {
        setState(() {
          _isLoading = true;
        });
      }
      _calculateArrivalTimes();
      _findLinesAtStop();
    }
  }

  void _findLinesAtStop() {
    // البحث عن الخطوط التي تمر من هذا الموقف
    final linesPassingThrough = widget.allBusLines.where((line) {
      // تحقق من المواقف المرتبة
      if (line.orderedStops.isNotEmpty) {
        return line.orderedStops.any((ls) => ls.stopId == widget.stop.id);
      }
      // تحقق من المواقف العادية
      return line.stops.any((s) => s.id == widget.stop.id);
    }).toList();

    if (mounted) {
      setState(() {
        _linesAtThisStop = linesPassingThrough;
      });
    }
  }

  void _calculateArrivalTimes() {
    final nearestBuses = _findNearestBusesToStop(
      widget.stop,
      widget.allBuses,
      3,
    );

    if (mounted) {
      setState(() {
        _upcomingBuses = nearestBuses;
        _isLoading = false;
      });
    }
  }

  List<_BusArrivalInfo> _findNearestBusesToStop(
    BusStop stop,
    List<Bus> buses,
    int limit,
  ) {
    if (buses.isEmpty) return [];

    // فلترة الباصات: فقط الباصات التي تتبع للخطوط التي تمر من هذا الموقف
    final lineIdsAtThisStop = _linesAtThisStop.map((line) => line.id).toSet();
    final relevantBuses = buses
        .where((bus) => lineIdsAtThisStop.contains(bus.lineId))
        .toList();

    if (relevantBuses.isEmpty) return [];

    // Calculate distance and arrival time for each relevant bus
    final busInfoList = relevantBuses.map((bus) {
      final double directDistance = Geolocator.distanceBetween(
        bus.position.latitude,
        bus.position.longitude,
        stop.position.latitude,
        stop.position.longitude,
      );

      final double distanceAlongRoute = _distanceAlongRouteToStop(
        bus,
        stop,
        directFallback: directDistance,
      );

      // Use actual bus speed if available and distance along the line to keep ordering circular
      final minutes = _estimateArrivalTimeInMinutes(
        distanceAlongRoute,
        busSpeedKmh: bus.currentSpeed,
        directDistance: directDistance,
      );
      final lineName = _getLineNameById(bus.lineId);

      return _BusArrivalInfo(
        bus: bus,
        lineName: lineName ?? 'خط غير معروف',
        arrivalMinutes: minutes,
        distance: distanceAlongRoute,
      );
    }).toList();

    // Sort by distance and take the nearest ones
    busInfoList.sort((a, b) => a.distance.compareTo(b.distance));
    return busInfoList.take(limit).toList();
  }

  int _estimateArrivalTimeInMinutes(
    double distanceInMeters, {
    double busSpeedKmh = 0,
    double directDistance = 0,
  }) {
    // الأولوية للمسافة: إذا الباص قريب من الموقف (< 50 متر) = بالموقف
    if (directDistance < 50) {
      return -2; // بالموقف (سواء متوقف أو متحرك)
    }

    // إذا الباص بعيد ومتوقف
    if (busSpeedKmh < 1.0) return -1; // متوقف

    // حساب عادي للباصات المتحركة البعيدة
    final speedMps = busSpeedKmh * 1000 / 3600;
    final timeInSeconds = distanceInMeters / speedMps;
    return (timeInSeconds / 60).ceil();
  }

  // Keeps route order for circular lines when estimating distance to the target stop
  double _distanceAlongRouteToStop(
    Bus bus,
    BusStop targetStop, {
    required double directFallback,
  }) {
    try {
      BusLine line;
      try {
        line = widget.allBusLines.firstWhere((l) => l.id == bus.lineId);
      } catch (_) {
        return directFallback;
      }

      final List<BusStop> stopsToUse = line.orderedStops.isNotEmpty
          ? line.orderedStops
                .map(
                  (ls) => BusStop(
                    id: ls.stopId,
                    name: ls.stopName,
                    latitude: ls.latitude,
                    longitude: ls.longitude,
                  ),
                )
                .toList()
          : (line.stops.isEmpty ? <BusStop>[] : line.stops);

      if (stopsToUse.isEmpty) return directFallback;

      // Find nearest stop to bus to anchor the direction
      int nearestIndex = 0;
      double nearestDistance = double.infinity;
      for (int i = 0; i < stopsToUse.length; i++) {
        final stop = stopsToUse[i];
        final d = Geolocator.distanceBetween(
          bus.position.latitude,
          bus.position.longitude,
          stop.position.latitude,
          stop.position.longitude,
        );
        if (d < nearestDistance) {
          nearestDistance = d;
          nearestIndex = i;
        }
      }

      final List<BusStop> orderedStops = [
        ...stopsToUse.sublist(nearestIndex),
        ...stopsToUse.sublist(0, nearestIndex),
      ];

      double runningDistance = 0;
      for (int i = 0; i < orderedStops.length; i++) {
        final stop = orderedStops[i];
        if (i == 0) {
          runningDistance = Geolocator.distanceBetween(
            bus.position.latitude,
            bus.position.longitude,
            stop.position.latitude,
            stop.position.longitude,
          );
        } else {
          final prev = orderedStops[i - 1];
          runningDistance += Geolocator.distanceBetween(
            prev.position.latitude,
            prev.position.longitude,
            stop.position.latitude,
            stop.position.longitude,
          );
        }

        if (stop.id == targetStop.id) {
          return runningDistance;
        }
      }

      // If the stop wasn't found for some reason, fallback to direct distance
      return directFallback;
    } catch (_) {
      return directFallback;
    }
  }

  String? _getLineNameById(String lineId) {
    try {
      return widget.allBusLines.firstWhere((line) => line.id == lineId).name;
    } catch (e) {
      return 'خط غير معروف';
    }
  }

  @override
  Widget build(BuildContext context) {
    return Material(
      color: Colors.transparent,
      child: Container(
        width: 300,
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(16),
          boxShadow: [
            BoxShadow(
              color: Colors.black.withValues(alpha: 0.1),
              blurRadius: 20,
              offset: const Offset(0, 8),
            ),
          ],
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            // Header
            Container(
              padding: const EdgeInsets.all(16),
              decoration: const BoxDecoration(
                color: Color(0xFF2C3E50),
                borderRadius: BorderRadius.only(
                  topLeft: Radius.circular(16),
                  topRight: Radius.circular(16),
                ),
              ),
              child: Row(
                children: [
                  Container(
                    width: 40,
                    height: 40,
                    decoration: BoxDecoration(
                      color: Colors.white.withValues(alpha: 0.2),
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: const Icon(
                      Icons.place,
                      color: Colors.white,
                      size: 24,
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'موقف الحافلة',
                          style: TextStyle(color: Colors.white70, fontSize: 12),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          widget.stop.name,
                          style: const TextStyle(
                            color: Colors.white,
                            fontWeight: FontWeight.bold,
                            fontSize: 16,
                          ),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ],
                    ),
                  ),
                  IconButton(
                    icon: const Icon(
                      Icons.close,
                      color: Colors.white,
                      size: 16,
                    ),
                    onPressed: () {
                      if (widget.popupController != null) {
                        widget.popupController!.hideAllPopups();
                      }
                    },
                    padding: EdgeInsets.zero,
                    constraints: const BoxConstraints(),
                  ),
                ],
              ),
            ),
            // Content
            Padding(
              padding: const EdgeInsets.all(12),
              child: _isLoading
                  ? const Center(
                      child: Padding(
                        padding: EdgeInsets.all(16.0),
                        child: CircularProgressIndicator(
                          valueColor: AlwaysStoppedAnimation<Color>(
                            Color(0xFF2C3E50),
                          ),
                        ),
                      ),
                    )
                  : _upcomingBuses.isEmpty
                  ? Center(
                      child: Padding(
                        padding: const EdgeInsets.all(16.0),
                        child: Column(
                          children: [
                            Icon(
                              Icons.directions_bus_outlined,
                              size: 48,
                              color: Colors.grey[400],
                            ),
                            const SizedBox(height: 8),
                            Text(
                              'لا حافلات قريبة',
                              style: TextStyle(
                                color: Colors.grey[600],
                                fontSize: 14,
                              ),
                            ),
                          ],
                        ),
                      ),
                    )
                  : Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const Padding(
                          padding: EdgeInsets.only(bottom: 8),
                          child: Row(
                            children: [
                              Icon(
                                Icons.access_time,
                                size: 16,
                                color: Color(0xFF2C3E50),
                              ),
                              SizedBox(width: 6),
                              Text(
                                'الحافلات القادمة',
                                style: TextStyle(
                                  fontSize: 13,
                                  fontWeight: FontWeight.bold,
                                  color: Color(0xFF2C3E50),
                                ),
                              ),
                            ],
                          ),
                        ),
                        ..._upcomingBuses.map((busInfo) {
                          return InkWell(
                            onTap: () {
                              if (widget.onBusSelected != null) {
                                widget.onBusSelected!(busInfo.bus.id);
                              }
                            },
                            borderRadius: BorderRadius.circular(10),
                            child: Container(
                              margin: const EdgeInsets.only(bottom: 8),
                              padding: const EdgeInsets.all(10),
                              decoration: BoxDecoration(
                                color: const Color(0xFFF5F7FA),
                                borderRadius: BorderRadius.circular(10),
                                border: Border.all(
                                  color: const Color(
                                    0xFF2C3E50,
                                  ).withValues(alpha: 0.1),
                                ),
                              ),
                              child: Row(
                                children: [
                                  Container(
                                    width: 36,
                                    height: 36,
                                    decoration: BoxDecoration(
                                      color: const Color(
                                        0xFF2C3E50,
                                      ).withValues(alpha: 0.1),
                                      borderRadius: BorderRadius.circular(8),
                                    ),
                                    child: const Icon(
                                      Icons.directions_bus,
                                      color: Color(0xFF2C3E50),
                                      size: 18,
                                    ),
                                  ),
                                  const SizedBox(width: 10),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          busInfo.lineName,
                                          style: const TextStyle(
                                            fontSize: 13,
                                            fontWeight: FontWeight.bold,
                                            color: Color(0xFF2C3E50),
                                          ),
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                        ),
                                        const SizedBox(height: 2),
                                        Text(
                                          'رقم: ${busInfo.bus.licensePlate}',
                                          style: TextStyle(
                                            fontSize: 11,
                                            color: Colors.grey[600],
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                  // Filter button
                                  if (widget.onFilterByLine != null)
                                    Column(
                                      mainAxisSize: MainAxisSize.min,
                                      children: [
                                        const Text(
                                          'عزل',
                                          style: TextStyle(
                                            fontSize: 10,
                                            fontWeight: FontWeight.w600,
                                            color: Color(0xFF2C3E50),
                                          ),
                                        ),
                                        const SizedBox(height: 2),
                                        IconButton(
                                          icon: const Icon(
                                            Icons.filter_alt_outlined,
                                            size: 18,
                                          ),
                                          onPressed: () {
                                            widget.onFilterByLine!(
                                              busInfo.bus.lineId,
                                            );
                                            if (widget.popupController !=
                                                null) {
                                              widget.popupController!
                                                  .hideAllPopups();
                                            }
                                          },
                                          tooltip: 'عزل هذا الخط',
                                          color: const Color(0xFF2C3E50),
                                          padding: EdgeInsets.zero,
                                          constraints: const BoxConstraints(
                                            minWidth: 32,
                                            minHeight: 32,
                                          ),
                                        ),
                                      ],
                                    ),
                                  Container(
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: 12,
                                      vertical: 6,
                                    ),
                                    decoration: BoxDecoration(
                                      color: busInfo.arrivalMinutes == -2
                                          ? Colors.blue.withValues(alpha: 0.1)
                                          : busInfo.arrivalMinutes == 0
                                          ? Colors.green.withValues(alpha: 0.1)
                                          : busInfo.arrivalMinutes < 0
                                          ? Colors.orange.withValues(alpha: 0.1)
                                          : const Color(
                                              0xFF2C3E50,
                                            ).withValues(alpha: 0.1),
                                      borderRadius: BorderRadius.circular(8),
                                    ),
                                    child: Column(
                                      children: [
                                        Text(
                                          busInfo.arrivalMinutes == -2
                                              ? 'بالموقف'
                                              : busInfo.arrivalMinutes == 0
                                              ? 'وصل'
                                              : busInfo.arrivalMinutes < 0
                                              ? 'متوقف'
                                              : '${busInfo.arrivalMinutes}',
                                          style: TextStyle(
                                            fontSize:
                                                busInfo.arrivalMinutes < 0 ||
                                                    busInfo.arrivalMinutes == 0
                                                ? 13
                                                : 16,
                                            fontWeight: FontWeight.bold,
                                            color: busInfo.arrivalMinutes == -2
                                                ? Colors.blue
                                                : busInfo.arrivalMinutes == 0
                                                ? Colors.green
                                                : busInfo.arrivalMinutes < 0
                                                ? Colors.orange
                                                : const Color(0xFF2C3E50),
                                          ),
                                        ),
                                        if (busInfo.arrivalMinutes > 0)
                                          Text(
                                            'دقيقة',
                                            style: TextStyle(
                                              fontSize: 9,
                                              color: Colors.grey[600],
                                            ),
                                          ),
                                      ],
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          );
                        }).toList(),
                      ],
                    ),
            ),
          ],
        ),
      ),
    );
  }
}
