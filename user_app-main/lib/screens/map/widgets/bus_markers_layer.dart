// lib/screens/map/widgets/bus_markers_layer.dart
import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_map_marker_popup/flutter_map_marker_popup.dart';
import 'package:geolocator/geolocator.dart';
import 'package:latlong2/latlong.dart';
import '../../../models/bus.dart';
import '../../../models/bus_stop.dart';
import 'bus_info_popup.dart';

/// This widget is compatible with flutter_map_marker_popup v8.
class BusMarkersLayer extends StatelessWidget {
  final List<Bus> buses;
  final List<BusStop>? busStops;
  final void Function(String) onBusTapped;

  const BusMarkersLayer({
    super.key,
    required this.buses,
    required this.onBusTapped,
    this.busStops,
  });

  Color _getBusColor(BusStatus status) {
    switch (status) {
      case BusStatus.IN_SERVICE:
        return Colors.green;
      case BusStatus.NOT_IN_SERVICE:
        return Colors.red;
      case BusStatus.DELAYED:
        return Colors.orange;
      case BusStatus.AT_STOP:
        return Colors.blue;
      case BusStatus.STOPPED:
        return Colors.grey;
      case BusStatus.UNKNOWN:
        return Colors.grey;
    }
  }

  /// حساب الحالة الديناميكية للباص
  BusStatus _getDynamicStatus(Bus bus) {
    if (busStops == null || busStops!.isEmpty) {
      return bus.status;
    }

    // حساب أقرب محطة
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

    return bus.getDynamicStatus(nearestStopDistance: minDistance);
  }

  @override
  Widget build(BuildContext context) {
    return PopupMarkerLayer(
      options: PopupMarkerLayerOptions(
        markers: buses.map((bus) {
          final dynamicStatus = _getDynamicStatus(bus);
          return Marker(
            key: ValueKey(bus.id),
            point: bus.position,
            width: 50,
            height: 50,
            child: Icon(
              Icons.directions_bus_rounded,
              color: _getBusColor(dynamicStatus),
              size: 35,
            ),
          );
        }).toList(),
        popupDisplayOptions: PopupDisplayOptions(
          builder: (BuildContext context, Marker marker) {
            final bus = buses.firstWhere(
              (b) => b.id == (marker.key as ValueKey).value,
              orElse: () => Bus(
                id: '',
                licensePlate: 'N/A',
                position: const LatLng(0, 0),
                lineId: '',
              ),
            );
            return BusInfoPopup(bus: bus, busStops: busStops);
          },
        ),
        onPopupEvent: (_, List<Marker> selectedMarkers) {
          if (selectedMarkers.isNotEmpty) {
            final tappedMarker = selectedMarkers.first;
            if (tappedMarker.key is ValueKey) {
              final busId = (tappedMarker.key as ValueKey).value as String;
              onBusTapped(busId);
            }
          }
        },
      ),
    );
  }
}
