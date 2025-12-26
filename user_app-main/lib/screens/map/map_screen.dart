import 'dart:math' as math;
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import '../../repositories/transport_repository.dart';
import 'bloc/map_bloc.dart';

class MapScreen extends StatelessWidget {
  final String lineId;

  const MapScreen({Key? key, required this.lineId}) : super(key: key);

  @override
  Widget build(BuildContext context) {
    return BlocProvider(
      create: (context) =>
          MapBloc(repository: context.read<TransportRepository>())
            ..add(MapStarted(lineId)), // بدء تحميل بيانات الخط المحدد
      child: const MapView(),
    );
  }
}

class MapView extends StatelessWidget {
  const MapView({Key? key}) : super(key: key);

  /// إنشاء مسار دائري محدود لتجنب الخطوط المستقيمة الطويلة
  List<LatLng> _createCircularPath(List<LatLng> originalPath) {
    if (originalPath.length < 3) return originalPath;

    final circularPath = List<LatLng>.from(originalPath);

    // حساب المسافة بين النقطة الأخيرة والأولى
    final lastPoint = originalPath.last;
    final firstPoint = originalPath.first;
    final distance = _calculateDistance(lastPoint, firstPoint);

    // فقط ربط النقاط إذا كانت المسافة قصيرة (أقل من 2 كم)
    // لتجنب رسم خطوط مستقيمة طويلة عبر المدينة
    if (distance < 2000) {
      final steps = (distance / 150)
          .clamp(3, 8)
          .round(); // نقاط انتقالية أقل للمسافات القصيرة

      // نقاط انتقالية ناعمة مع easing
      for (int i = 1; i <= steps; i++) {
        final ratio = i / (steps + 1);
        final smoothRatio = _easeInOutCubic(ratio);
        final lat =
            lastPoint.latitude +
            (firstPoint.latitude - lastPoint.latitude) * smoothRatio;
        final lng =
            lastPoint.longitude +
            (firstPoint.longitude - lastPoint.longitude) * smoothRatio;
        circularPath.add(LatLng(lat, lng));
      }

      // إغلاق الحلقة
      circularPath.add(firstPoint);
    }
    // إذا كانت المسافة كبيرة، لا نربط النقاط لتجنب الخط المستقيم

    return circularPath;
  }

  /// تنظيف المسار من الخطوط الطويلة غير المنطقية
  List<LatLng> _cleanupPath(List<LatLng> rawPath) {
    if (rawPath.length < 3) return rawPath;

    final List<LatLng> cleanedPath = [];

    for (int i = 0; i < rawPath.length; i++) {
      cleanedPath.add(rawPath[i]);

      // تحقق من المسافة إلى النقطة التالية
      if (i < rawPath.length - 1) {
        final distance = _calculateDistance(rawPath[i], rawPath[i + 1]);

        // إذا كانت المسافة كبيرة جداً (أكثر من 5 كم)، قد تكون خط مستقيم غير مرغوب فيه
        if (distance > 5000) {
          debugPrint(
            '[تنظيف المسار] عثر على قطعة طويلة: ${distance.toInt()}م بين النقطتين $i و ${i + 1}',
          );
          // لا نضيف نقاط انتقالية، نقفز للنقطة التالية
        }
      }
    }

    // تحقق خاص من النقطة الأخيرة للأولى (المشكلة الرئيسية)
    if (cleanedPath.length > 2) {
      final lastToFirstDistance = _calculateDistance(
        cleanedPath.last,
        cleanedPath.first,
      );
      if (lastToFirstDistance > 3000) {
        debugPrint(
          '[تنظيف المسار] إزالة الاتصال الدائري: ${lastToFirstDistance.toInt()}م',
        );
        // لا نضيف أي اتصال دائري للمسافات الطويلة
      }
    }

    return cleanedPath;
  }

  /// حساب المسافة بين نقطتين (بالمتر)
  double _calculateDistance(LatLng point1, LatLng point2) {
    const double p = 0.017453292519943295; // Math.PI / 180
    final double a =
        0.5 -
        (0.5 * math.cos((point2.latitude - point1.latitude) * p)) +
        math.cos(point1.latitude * p) *
            math.cos(point2.latitude * p) *
            (1 - math.cos((point2.longitude - point1.longitude) * p)) /
            2;
    return 12742 *
        math.asin(math.sqrt(a)) *
        1000; // 2 * R * asin(sqrt(a)) in meters
  }

  /// دالة easing متقدمة للنعومة
  double _easeInOutCubic(double t) {
    return t < 0.5 ? 4 * t * t * t : 1 - 4 * (1 - t) * (1 - t) * (1 - t);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: BlocBuilder<MapBloc, MapState>(
        builder: (context, state) {
          if (state is MapLoadInProgress || state is MapInitial) {
            return const Center(child: CircularProgressIndicator());
          }

          if (state is MapLoadSuccess) {
            return FlutterMap(
              options: MapOptions(
                // اجعل الخريطة تتمركز على أول موقف في الخط
                initialCenter: state.line.stops.isNotEmpty
                    ? state.line.stops.first.position
                    : const LatLng(33.5138, 36.2765),
                initialZoom: 14.0,
                initialRotation: 0.0, // قفل الشمال
                interactionOptions: const InteractionOptions(
                  flags:
                      InteractiveFlag.all &
                      ~InteractiveFlag.rotate, // منع الدوران
                ),
              ),
              children: [
                TileLayer(
                  urlTemplate:
                      'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png',
                  subdomains: ['a', 'b', 'c', 'd'],
                ),
                // --- 1. عرض مسار الخط (إذا كان متوفرًا) ---
                if (state.line.path.isNotEmpty)
                  PolylineLayer(
                    polylines: [
                      // طبقة خارجية فاتحة مع شفافية
                      Polyline(
                        points: _createCircularPath(
                          _cleanupPath(state.line.path),
                        ),
                        strokeWidth: 8.0,
                        color: const Color(0xFF1976D2).withValues(alpha: 0.4),
                        strokeCap: StrokeCap.round,
                        strokeJoin: StrokeJoin.round,
                      ),
                      // طبقة وسط متوسطة
                      Polyline(
                        points: _createCircularPath(
                          _cleanupPath(state.line.path),
                        ),
                        strokeWidth: 5.0,
                        color: const Color(0xFF42A5F5).withValues(alpha: 0.6),
                        strokeCap: StrokeCap.round,
                        strokeJoin: StrokeJoin.round,
                      ),
                      // طبقة داخلية فاتحة
                      Polyline(
                        points: _createCircularPath(
                          _cleanupPath(state.line.path),
                        ),
                        strokeWidth: 3.0,
                        color: const Color(0xFF64B5F6).withValues(alpha: 0.8),
                        strokeCap: StrokeCap.round,
                        strokeJoin: StrokeJoin.round,
                      ),
                    ],
                  ),
                // --- 2. عرض مواقف الخط ---
                MarkerLayer(
                  markers: state.line.stops.map((stop) {
                    return Marker(
                      point: stop.position,
                      width: 40,
                      height: 40,
                      child: Image.asset(
                        'lib/assets/images/thumbnail.png',
                      ), // استخدم أيقونتك المخصصة
                    );
                  }).toList(),
                ),
                // --- 3. عرض حافلات الخط ---
                MarkerLayer(
                  markers: state.buses.map((bus) {
                    return Marker(
                      width: 40.0,
                      height: 40.0,
                      point: bus.position,
                      child: Icon(
                        Icons.directions_bus_rounded,
                        color: Colors.green, // يمكنك تخصيص اللون لاحقًا
                        size: 35,
                      ),
                    );
                  }).toList(),
                ),
                // --- AppBar مخصص عائم فوق الخريطة ---
                Positioned(
                  top: 0,
                  left: 0,
                  right: 0,
                  child: AppBar(
                    title: Text(state.line.name), // عرض اسم الخط المحدد
                    backgroundColor: Colors.transparent,
                    elevation: 0,
                  ),
                ),
              ],
            );
          }

          if (state is MapLoadFailure) {
            return Center(child: Text('حدث خطأ: ${state.errorMessage}'));
          }

          return const Center(child: Text('حالة غير معروفة'));
        },
      ),
    );
  }
}
