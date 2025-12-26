import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
// ignore: unnecessary_import
import 'package:flutter_map_marker_popup/flutter_map_marker_popup.dart';
import 'package:latlong2/latlong.dart';
import 'package:provider/provider.dart';
import 'package:geolocator/geolocator.dart';
import 'package:http/http.dart' as http;
import '../routes/routes_screen.dart';
import '../complaints/complaints_screen.dart';
import '../payment_screen.dart';
import '../../models/bus.dart';
import '../../models/bus_stop.dart';
import '../../models/upcoming_stop.dart';
import '../../repositories/transport_repository.dart';
import 'widgets/bus_stop_popup.dart';
import 'widgets/upcoming_stops_widget.dart';
import 'widgets/search_overlay.dart';

class MainMapScreen extends StatefulWidget {
  /// خط محدد للفلترة - إذا كان null يعرض كل الباصات والمحطات
  final String? filterByLineId;

  const MainMapScreen({super.key, this.filterByLineId});

  @override
  State<MainMapScreen> createState() => _MainMapScreenState();
}

enum MapStatus { loading, success, failure }

enum MapFilter { all, nearMe, busStops, buses }

class _MainMapScreenState extends State<MainMapScreen>
    with TickerProviderStateMixin {
  // --- Controller جديد للنوافذ المنبثقة ---
  final PopupController _popupLayerController = PopupController();

  // --- كل المتغيرات الأخرى تبقى كما هي ---
  final MapController _mapController = MapController();
  late final TransportRepository _repository;
  List<BusStop> _busStops = [];
  List<Bus> _buses = [];
  // Cached marker lists to reduce per-build allocations
  List<Marker> _cachedStopMarkers = const [];
  List<Marker> _cachedBusMarkers = const [];
  List<LatLng> _selectedLinePolyline = const [];
  final Map<String, List<LatLng>> _lineRouteCache = {};
  bool _isFetchingRoute = false;
  MapStatus _status = MapStatus.loading;
  String _errorMessage = '';
  StreamSubscription? _stopsSubscription;
  StreamSubscription? _busesSubscription;
  StreamSubscription? _busLinesSubscription;
  StreamSubscription? _proximitySubscription;
  Timer? _updateTimer;
  Timer? _loadingTimeoutTimer; // Fallback timer for loading state
  Timer? _pulseTimer;
  Timer? _pulseStopTimer;
  DateTime _lastUiUpdate = DateTime.fromMillisecondsSinceEpoch(0);
  MapFilter _filter = MapFilter.all;
  LatLng? _nearbyCenter;
  final double _nearbyRadiusMeters = 500.0;
  Bus? _nearestBus;
  String? _estimatedTime;
  String? _nearestBusLineName;
  Bus? _selectedBus;
  String? _pulsingBusId;
  bool _pulseOn = false;
  BusStopInfo? _selectedBusStopInfo;
  bool _showUpcomingStops = false;
  LatLng? _userLocation;
  StreamSubscription<Position>? _userLocationSubscription;
  String? _selectedLineId; // For filtering by specific line
  bool _awaitingLineFit = false;
  bool _hasCenteredOnUser = false;

  @override
  void initState() {
    super.initState();
    _repository = Provider.of<TransportRepository>(context, listen: false);

    // تطبيق فلتر الخط إذا تم تمريره
    _selectedLineId = widget.filterByLineId;
    if (_selectedLineId != null) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) {
          _applyLineSelection(_selectedLineId, fitBounds: true);
        }
      });
    }

    // استخدام البيانات الموجودة فوراً إذا كانت متاحة
    if (_repository.buses.isNotEmpty || _repository.busStops.isNotEmpty) {
      _buses = _repository.buses;
      _busStops = _repository.busStops;
      _status = MapStatus.success;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        _rebuildBusMarkers();
        _rebuildStopMarkers();
      });
    }

    // Precache marker image for smoother first render
    WidgetsBinding.instance.addPostFrameCallback((_) {
      precacheImage(
        const AssetImage('lib/assets/images/thumbnail.png'),
        context,
      );
      _startTrackingUserLocation();
    });

    _stopsSubscription = _repository.busStopsStream.listen(
      (stops) {
        if (mounted) setState(() => _busStops = stops);
        _rebuildStopMarkers();
      },
      onError: (error) {
        if (mounted) {
          _loadingTimeoutTimer?.cancel();
          setState(() {
            _errorMessage = 'فشل في جلب بيانات المواقف';
            _status = MapStatus.failure;
          });
        }
      },
    );

    _busesSubscription = _repository.busStream.listen(
      (buses) {
        if (mounted) {
          _loadingTimeoutTimer?.cancel(); // Cancel timeout since we got data
          setState(() {
            _buses = buses;
            _status = MapStatus.success;
            _rebuildBusMarkers(); // Rebuild markers inside setState so UI updates
          });
        }
      },
      onError: (error) {
        if (mounted) {
          _loadingTimeoutTimer?.cancel();
          setState(() {
            _errorMessage = 'فشل في جلب بيانات الحافلات';
            _status = MapStatus.failure;
          });
        }
      },
    );

    _busLinesSubscription = _repository.busLinesStream.listen((_) {
      if (!mounted) return;
      if (_selectedLineId != null) {
        _refreshSelectedLinePolyline();
      }
    });

    // Listen for bus stop proximity notifications
    _proximitySubscription = _repository.busStopProximityStream.listen((event) {
      if (mounted) {
        final message = event['message'] as String;
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(message, style: const TextStyle(fontSize: 16)),
            backgroundColor: Colors.green[700],
            duration: const Duration(seconds: 4),
            behavior: SnackBarBehavior.floating,
          ),
        );
      }
    });

    _repository.fetchInitialData();

    // Fallback: If still loading after 30 seconds, show retry option
    _loadingTimeoutTimer = Timer(const Duration(seconds: 30), () {
      if (mounted && _status == MapStatus.loading) {
        setState(() {
          _status = MapStatus.failure;
          _errorMessage = 'انتهت مهلة الاتصال. تحقق من اتصالك بالإنترنت.';
        });
      }
    });

    _updateTimer = Timer.periodic(const Duration(milliseconds: 500), (timer) {
      final now = DateTime.now();
      // تحديث كل نصف ثانية للحصول على حركة سلسة
      if (now.difference(_lastUiUpdate).inMilliseconds < 400) return;
      _lastUiUpdate = now;
      _updateNearestBusInfo();
    });
  }

  @override
  void dispose() {
    _mapController.dispose();
    _stopsSubscription?.cancel();
    _busesSubscription?.cancel();
    _busLinesSubscription?.cancel();
    _proximitySubscription?.cancel();
    _updateTimer?.cancel();
    _loadingTimeoutTimer?.cancel();
    _pulseTimer?.cancel();
    _pulseStopTimer?.cancel();
    _userLocationSubscription?.cancel();
    super.dispose();
  }

  void _startTrackingUserLocation() async {
    try {
      final serviceEnabled = await Geolocator.isLocationServiceEnabled();
      if (!serviceEnabled) return;

      LocationPermission permission = await Geolocator.checkPermission();
      if (permission == LocationPermission.denied) {
        permission = await Geolocator.requestPermission();
        if (permission == LocationPermission.denied) return;
      }
      if (permission == LocationPermission.deniedForever) return;

      // Get initial position
      final position = await Geolocator.getCurrentPosition();
      if (mounted) {
        setState(() {
          _userLocation = LatLng(position.latitude, position.longitude);
        });
        _centerMapOnUser();
        if (_selectedLineId != null) {
          _rebuildStopMarkers();
        }
      }

      // Start listening to position changes
      _userLocationSubscription =
          Geolocator.getPositionStream(
            locationSettings: const LocationSettings(
              accuracy: LocationAccuracy.high,
              distanceFilter: 10, // Update every 10 meters
            ),
          ).listen((Position position) {
            if (mounted) {
              setState(() {
                _userLocation = LatLng(position.latitude, position.longitude);
              });
              _centerMapOnUser();
              if (_selectedLineId != null) {
                _rebuildStopMarkers();
              }
            }
          });
    } catch (e) {
      debugPrint('Error starting location tracking: $e');
    }
  }

  void _centerMapOnUser({double zoom = 16.0}) {
    if (_userLocation == null || _hasCenteredOnUser || _awaitingLineFit) return;
    try {
      _mapController.move(_userLocation!, zoom);
      _hasCenteredOnUser = true;
    } catch (e) {
      debugPrint('Error centering on user: $e');
    }
  }

  void _focusOnBus(String busId) {
    final busIndex = _buses.indexWhere((b) => b.id == busId);
    if (busIndex == -1) return;

    final bus = _buses[busIndex];
    _mapController.move(bus.position, 16.0);
    _onBusMarkerTapped(bus);
  }

  void _triggerBusPulse(String busId) {
    _pulseTimer?.cancel();
    _pulseStopTimer?.cancel();

    setState(() {
      _pulsingBusId = busId;
      _pulseOn = true;
    });

    _pulseTimer = Timer.periodic(const Duration(milliseconds: 450), (t) {
      if (!mounted) {
        t.cancel();
        return;
      }
      setState(() => _pulseOn = !_pulseOn);
    });

    _pulseStopTimer = Timer(const Duration(seconds: 4), () {
      if (!mounted) return;
      _pulseTimer?.cancel();
      _pulseTimer = null;
      setState(() {
        _pulsingBusId = null;
        _pulseOn = false;
      });
    });
  }

  /// دالة للتحريك السلس على الخريطة مع animation
  void _animatedMapMove(LatLng destLocation, double destZoom) {
    final latTween = Tween<double>(
      begin: _mapController.camera.center.latitude,
      end: destLocation.latitude,
    );
    final lngTween = Tween<double>(
      begin: _mapController.camera.center.longitude,
      end: destLocation.longitude,
    );
    final zoomTween = Tween<double>(
      begin: _mapController.camera.zoom,
      end: destZoom,
    );

    final controller = AnimationController(
      duration: const Duration(milliseconds: 600),
      vsync: this,
    );

    final animation = CurvedAnimation(
      parent: controller,
      curve: Curves.easeInOutCubic,
    );

    controller.addListener(() {
      _mapController.move(
        LatLng(latTween.evaluate(animation), lngTween.evaluate(animation)),
        zoomTween.evaluate(animation),
      );
    });

    controller.addStatusListener((status) {
      if (status == AnimationStatus.completed) {
        controller.dispose();
      }
    });

    controller.forward();
  }

  /// التنقل لنتيجة البحث مع animation وفتح popup
  void _navigateToSearchResult(SearchResult result) {
    if (result.type == SearchResultType.stop) {
      // البحث عن الموقف
      final stopIndex = _busStops.indexWhere((s) => s.id == result.id);
      if (stopIndex == -1) return;

      final stop = _busStops[stopIndex];

      // التحريك السلس للموقع
      _animatedMapMove(stop.position, 17.0);

      // فتح popup بعد انتهاء الانيميشن
      Future.delayed(const Duration(milliseconds: 650), () {
        if (!mounted) return;

        // البحث عن marker الموقف في القائمة
        final stopMarker = _cachedStopMarkers.firstWhere(
          (m) =>
              m.key is ValueKey<String> &&
              (m.key as ValueKey<String>).value == 'stop_${stop.id}',
          orElse: () => Marker(point: stop.position, child: const SizedBox()),
        );

        if (stopMarker.key != null) {
          _popupLayerController.showPopupsOnlyFor([stopMarker]);
        }
      });
    } else if (result.type == SearchResultType.bus) {
      // البحث عن الباص
      final busIndex = _buses.indexWhere((b) => b.id == result.id);
      if (busIndex == -1) return;

      final bus = _buses[busIndex];

      // التحريك السلس للموقع
      _animatedMapMove(bus.position, 17.0);

      // تفعيل pulse effect للباص وفتح تفاصيله
      Future.delayed(const Duration(milliseconds: 650), () {
        if (!mounted) return;
        _triggerBusPulse(bus.id);
        _onBusMarkerTapped(bus);
      });
    } else if (result.type == SearchResultType.line) {
      // تطبيق فلتر الخط مع animation
      _applyLineSelection(result.id, fitBounds: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Stack(
        children: [
          PopupScope(
            popupController: _popupLayerController,
            child: FlutterMap(
              mapController: _mapController,
              options: MapOptions(
                initialCenter: _userLocation ?? const LatLng(33.5138, 36.2765),
                initialZoom: _userLocation != null ? 16.0 : 14.0,
                initialRotation: 0.0, // قفل الشمال - الخريطة تبدأ باتجاه الشمال
                interactionOptions: const InteractionOptions(
                  flags: InteractiveFlag.all & ~InteractiveFlag.rotate,
                ),
                onTap: (tapPosition, point) {
                  debugPrint(
                    '[MapTap] Map tapped at: ${point.latitude}, ${point.longitude}',
                  );

                  // Check if tap is near any bus
                  Bus? tappedBus;
                  for (final bus in _buses) {
                    final distance = const Distance().distance(
                      LatLng(bus.position.latitude, bus.position.longitude),
                      point,
                    );
                    debugPrint(
                      '[MapTap] Distance to bus ${bus.id}: ${distance.toStringAsFixed(2)}m',
                    );
                    if (distance < 50) {
                      tappedBus = bus;
                      break;
                    }
                  }

                  if (tappedBus != null) {
                    debugPrint('[MapTap] Bus ${tappedBus.id} detected!');
                    _onBusMarkerTapped(tappedBus);
                  } else {
                    _popupLayerController.hideAllPopups();
                    if (_nearestBus != null ||
                        _estimatedTime != null ||
                        _nearestBusLineName != null ||
                        _selectedBus != null) {
                      setState(() {
                        _nearestBus = null;
                        _estimatedTime = null;
                        _nearestBusLineName = null;
                        _selectedBus = null;
                        _selectedBusStopInfo = null;
                        _showUpcomingStops = false;
                      });
                    }
                  }
                },
              ),
              children: [
                TileLayer(
                  urlTemplate:
                      'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png',
                  subdomains: const ['a', 'b', 'c', 'd'],
                  userAgentPackageName: 'com.example.bus_tracking_app',
                ),
                if (_selectedLinePolyline.isNotEmpty)
                  PolylineLayer(
                    polylines: [
                      // خط خارجي للحدود مع شفافية أكثر
                      Polyline(
                        points: _createCircularPolyline(_selectedLinePolyline),
                        color: const Color(
                          0xFF1976D2,
                        ).withValues(alpha: 0.4), // أزرق فاتح مع شفافية عالية
                        strokeWidth: 8,
                        strokeCap: StrokeCap.round,
                        strokeJoin: StrokeJoin.round,
                      ),
                      // خط رئيسي مخفف
                      Polyline(
                        points: _createCircularPolyline(_selectedLinePolyline),
                        color: const Color(
                          0xFF42A5F5,
                        ).withValues(alpha: 0.6), // أزرق متوسط شفاف
                        strokeWidth: 5,
                        strokeCap: StrokeCap.round,
                        strokeJoin: StrokeJoin.round,
                      ),
                      // خط داخلي فاتح
                      Polyline(
                        points: _createCircularPolyline(_selectedLinePolyline),
                        color: const Color(
                          0xFF64B5F6,
                        ).withValues(alpha: 0.8), // أزرق فاتح أكثر
                        strokeWidth: 3,
                        strokeCap: StrokeCap.round,
                        strokeJoin: StrokeJoin.round,
                      ),
                    ],
                  ),
                MarkerLayer(markers: _cachedBusMarkers),
                if (_userLocation != null)
                  MarkerLayer(
                    markers: [
                      Marker(
                        width: 60.0,
                        height: 60.0,
                        point: _userLocation!,
                        child: Stack(
                          alignment: Alignment.center,
                          children: [
                            Container(
                              width: 60,
                              height: 60,
                              decoration: BoxDecoration(
                                shape: BoxShape.circle,
                                color: const Color(
                                  0xFF2C3E50,
                                ).withValues(alpha: 0.1),
                              ),
                            ),
                            Container(
                              width: 30,
                              height: 30,
                              decoration: BoxDecoration(
                                shape: BoxShape.circle,
                                color: Colors.white,
                                border: Border.all(
                                  color: const Color(0xFF2C3E50),
                                  width: 3,
                                ),
                              ),
                            ),
                            Container(
                              width: 16,
                              height: 16,
                              decoration: const BoxDecoration(
                                shape: BoxShape.circle,
                                color: Color(0xFF2C3E50),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                PopupMarkerLayer(
                  options: PopupMarkerLayerOptions(
                    markers: _cachedStopMarkers,
                    popupController: _popupLayerController,
                    popupDisplayOptions: PopupDisplayOptions(
                      snap: PopupSnap.markerTop,
                      builder: (BuildContext context, Marker marker) {
                        if (marker.key is ValueKey<String>) {
                          final keyString =
                              (marker.key as ValueKey<String>).value;
                          if (keyString.startsWith('stop_')) {
                            final stopId = keyString.substring(5);
                            final stop = _busStops.firstWhere(
                              (s) => s.id == stopId,
                            );
                            return BusStopPopup(
                              stop: stop,
                              allBuses: _buses,
                              allBusLines: _repository.busLines,
                              popupController: _popupLayerController,
                              onFilterByLine: (lineId) {
                                _applyLineSelection(lineId);
                              },
                              onBusSelected: (busId) {
                                _popupLayerController.hideAllPopups();
                                _triggerBusPulse(busId);
                                _focusOnBus(busId);
                              },
                            );
                          }
                        }
                        return const SizedBox.shrink();
                      },
                    ),
                  ),
                ),
              ],
            ),
          ),
          if (_status == MapStatus.failure)
            Positioned(
              top: 80,
              left: 16,
              right: 16,
              child: Material(
                color: Colors.amber[50],
                elevation: 4,
                borderRadius: BorderRadius.circular(12),
                child: Padding(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 14,
                    vertical: 10,
                  ),
                  child: Row(
                    children: [
                      const Icon(
                        Icons.warning_amber_rounded,
                        color: Colors.orange,
                        size: 20,
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Text(
                          _errorMessage.isNotEmpty
                              ? _errorMessage
                              : 'فشل التحديث. التقط اتصالاً أفضل أو اضغط تحديث.',
                          style: const TextStyle(
                            color: Color(0xFF2C3E50),
                            fontSize: 13,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ),
                      TextButton(
                        onPressed: () {
                          setState(() => _status = MapStatus.loading);
                          _repository.fetchInitialData();
                          _loadingTimeoutTimer?.cancel();
                          _loadingTimeoutTimer = Timer(
                            const Duration(seconds: 30),
                            () {
                              if (mounted && _status == MapStatus.loading) {
                                setState(() {
                                  _status = MapStatus.failure;
                                  _errorMessage =
                                      'انتهت مهلة الاتصال. تحقق من اتصالك بالإنترنت.';
                                });
                              }
                            },
                          );
                        },
                        child: const Text('تحديث'),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          if (_status == MapStatus.success) ...[
            _buildFloatingSearchBar(),
            // شريط يظهر اسم الخط المفلتر
            if (_selectedLineId != null) _buildLineFilterBanner(),
            _buildFloatingActionButtons(),
            _buildBottomInfoSheet(),
            if (_showUpcomingStops) _buildUpcomingStopsSheet(),
          ],
        ],
      ),
    );
  }

  List<Marker> _buildStopMarkers() {
    final stops = _applyStopFilter(_busStops);
    final highlightedStopId = _selectedLineId != null
        ? _findNearestStopId(stops)
        : null;
    return stops.map((stop) {
      final isHighlighted = stop.id == highlightedStopId;
      final gradientColors = isHighlighted
          ? const [Color(0xFF1ABC9C), Color(0xFF16A085)]
          : const [Color(0xFF2C3E50), Color(0xFF34495E)];
      final accentColor = isHighlighted
          ? const Color(0xFF1ABC9C)
          : const Color(0xFF2C3E50);
      return Marker(
        key: ValueKey('stop_${stop.id}'),
        width: 52.0,
        height: 64.0,
        point: stop.position,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            // Stop name label
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(10),
                border: Border.all(color: accentColor.withValues(alpha: 0.2)),
                boxShadow: [
                  BoxShadow(
                    color: accentColor.withValues(alpha: 0.25),
                    blurRadius: 6,
                    offset: const Offset(0, 2),
                  ),
                ],
              ),
              child: Text(
                stop.name,
                style: const TextStyle(
                  fontSize: 9,
                  fontWeight: FontWeight.bold,
                  color: Color(0xFF2C3E50),
                ),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                textAlign: TextAlign.center,
              ),
            ),
            const SizedBox(height: 8),
            // Stop icon
            Stack(
              clipBehavior: Clip.none,
              alignment: Alignment.topCenter,
              children: [
                if (isHighlighted)
                  Container(
                    width: 56,
                    height: 56,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      gradient: RadialGradient(
                        colors: [
                          accentColor.withValues(alpha: 0.35),
                          Colors.transparent,
                        ],
                      ),
                    ),
                  ),
                Column(
                  children: [
                    Container(
                      width: 36,
                      height: 36,
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(10),
                        gradient: LinearGradient(colors: gradientColors),
                        border: Border.all(color: Colors.white, width: 2),
                        boxShadow: [
                          BoxShadow(
                            color: accentColor.withValues(alpha: 0.4),
                            blurRadius: 8,
                            offset: const Offset(0, 3),
                          ),
                        ],
                      ),
                      child: const Icon(
                        Icons.directions_bus_filled,
                        color: Colors.white,
                        size: 20,
                      ),
                    ),
                  ],
                ),
              ],
            ),
            if (isHighlighted)
              Padding(
                padding: const EdgeInsets.only(top: 4),
                child: Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 6,
                    vertical: 2,
                  ),
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(10),
                    boxShadow: [
                      BoxShadow(
                        color: Colors.teal.withValues(alpha: 0.3),
                        blurRadius: 6,
                        offset: const Offset(0, 2),
                      ),
                    ],
                  ),
                  child: const Text(
                    'أقرب موقف إليك',
                    style: TextStyle(
                      fontSize: 9,
                      fontWeight: FontWeight.bold,
                      color: Color(0xFF2C3E50),
                    ),
                  ),
                ),
              ),
          ],
        ),
      );
    }).toList();
  }

  List<Marker> _buildBusMarkers() {
    final buses = _applyBusFilter(_buses);
    return buses.map((bus) {
      final isSelected = _selectedBus?.id == bus.id;
      final lineName = _getLineNameById(bus.lineId) ?? 'غير معروف';
      final accentColor = _getBusColor(bus.status);
      final gradient = _getBusGradient(bus.status);
      final isPulsing = _pulsingBusId == bus.id;

      return Marker(
        key: ValueKey('bus_${bus.id}'),
        width: 56.0,
        height: 100.0, // Increased from 72 to accommodate content
        point: bus.position,
        child: Material(
          color: Colors.transparent,
          child: InkWell(
            onTap: () {
              debugPrint('[BusTap] Raw tap detected on bus ${bus.id}');
              _onBusMarkerTapped(bus);
            },
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 4,
                  ),
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(
                      color: accentColor.withValues(alpha: 0.2),
                    ),
                    boxShadow: [
                      BoxShadow(
                        color: accentColor.withValues(alpha: 0.25),
                        blurRadius: 6,
                        offset: const Offset(0, 3),
                      ),
                    ],
                  ),
                  child: Text(
                    lineName,
                    style: const TextStyle(
                      fontSize: 10,
                      fontWeight: FontWeight.bold,
                      color: Color(0xFF2C3E50),
                    ),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    textAlign: TextAlign.center,
                  ),
                ),
                const SizedBox(height: 4),
                Stack(
                  clipBehavior: Clip.none,
                  alignment: Alignment.center,
                  children: [
                    // Pulse halo
                    AnimatedOpacity(
                      opacity: isPulsing && _pulseOn ? 1.0 : 0.0,
                      duration: const Duration(milliseconds: 280),
                      child: Container(
                        width: 64,
                        height: 64,
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          color: accentColor.withValues(alpha: 0.22),
                          boxShadow: [
                            BoxShadow(
                              color: accentColor.withValues(alpha: 0.35),
                              blurRadius: 16,
                              spreadRadius: 2,
                            ),
                          ],
                        ),
                      ),
                    ),
                    // Keep a subtle glow without changing size
                    Container(
                      width: 52,
                      height: 52,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        gradient: RadialGradient(
                          colors: [
                            accentColor.withValues(
                              alpha: isSelected ? 0.25 : 0.15,
                            ),
                            Colors.transparent,
                          ],
                        ),
                      ),
                    ),
                    Container(
                      padding: const EdgeInsets.all(8),
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        gradient: gradient,
                        border: Border.all(color: Colors.white, width: 2),
                        boxShadow: [
                          BoxShadow(
                            color: accentColor.withValues(alpha: 0.35),
                            blurRadius: 8,
                            offset: const Offset(0, 3),
                          ),
                        ],
                      ),
                      child: const Icon(
                        Icons.directions_bus_rounded,
                        color: Colors.white,
                        size: 20,
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      );
    }).toList();
  }

  void _onBusMarkerTapped(Bus bus) {
    debugPrint('[BusTap] Bus ${bus.id} tapped');

    // Show bus info popup
    showDialog(
      context: context,
      barrierDismissible: true,
      barrierColor: Colors.black.withValues(alpha: 0.3),
      builder: (context) => Dialog(
        backgroundColor: Colors.transparent,
        insetPadding: const EdgeInsets.symmetric(horizontal: 40),
        child: Container(
          constraints: const BoxConstraints(maxWidth: 280),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(16),
            boxShadow: [
              BoxShadow(
                color: Colors.black.withValues(alpha: 0.15),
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
                        Icons.directions_bus,
                        color: Colors.white,
                        size: 24,
                      ),
                    ),
                    const SizedBox(width: 12),
                    const Expanded(
                      child: Text(
                        'معلومات الحافلة',
                        style: TextStyle(
                          color: Colors.white,
                          fontWeight: FontWeight.bold,
                          fontSize: 18,
                        ),
                      ),
                    ),
                    IconButton(
                      icon: const Icon(
                        Icons.close,
                        color: Colors.white,
                        size: 20,
                      ),
                      onPressed: () => Navigator.pop(context),
                      padding: EdgeInsets.zero,
                      constraints: const BoxConstraints(),
                    ),
                  ],
                ),
              ),
              // Content
              Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    // Line Name
                    Container(
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(
                        color: const Color(0xFFF5F7FA),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Row(
                        children: [
                          Container(
                            width: 40,
                            height: 40,
                            decoration: BoxDecoration(
                              color: const Color(
                                0xFF2C3E50,
                              ).withValues(alpha: 0.1),
                              borderRadius: BorderRadius.circular(10),
                            ),
                            child: const Icon(
                              Icons.route,
                              color: Color(0xFF2C3E50),
                              size: 22,
                            ),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  'الخط',
                                  style: TextStyle(
                                    color: Colors.grey[600],
                                    fontSize: 12,
                                  ),
                                ),
                                const SizedBox(height: 2),
                                Text(
                                  _getLineNameById(bus.lineId) ?? 'غير معروف',
                                  style: const TextStyle(
                                    fontSize: 16,
                                    fontWeight: FontWeight.bold,
                                    color: Color(0xFF2C3E50),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 12),
                    // License Plate
                    Container(
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(
                        color: const Color(0xFFF5F7FA),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Row(
                        children: [
                          Container(
                            width: 40,
                            height: 40,
                            decoration: BoxDecoration(
                              color: const Color(
                                0xFF2C3E50,
                              ).withValues(alpha: 0.1),
                              borderRadius: BorderRadius.circular(10),
                            ),
                            child: const Icon(
                              Icons.badge,
                              color: Color(0xFF2C3E50),
                              size: 22,
                            ),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  'رقم اللوحة',
                                  style: TextStyle(
                                    color: Colors.grey[600],
                                    fontSize: 12,
                                  ),
                                ),
                                const SizedBox(height: 2),
                                Text(
                                  bus.licensePlate,
                                  style: const TextStyle(
                                    fontSize: 16,
                                    fontWeight: FontWeight.bold,
                                    color: Color(0xFF2C3E50),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 12),
                    // Status
                    Container(
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(
                        color: _getBusStatusColor(
                          bus.status,
                        ).withValues(alpha: 0.1),
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(
                          color: _getBusStatusColor(
                            bus.status,
                          ).withValues(alpha: 0.3),
                        ),
                      ),
                      child: Row(
                        children: [
                          Icon(
                            bus.status == BusStatus.IN_SERVICE
                                ? Icons.check_circle
                                : bus.status == BusStatus.DELAYED
                                ? Icons.access_time
                                : Icons.cancel,
                            color: _getBusStatusColor(bus.status),
                            size: 28,
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  'حالة الحافلة',
                                  style: TextStyle(
                                    color: Colors.grey[600],
                                    fontSize: 12,
                                  ),
                                ),
                                const SizedBox(height: 2),
                                Text(
                                  _getBusStatusText(bus.status),
                                  style: TextStyle(
                                    fontSize: 16,
                                    fontWeight: FontWeight.bold,
                                    color: _getBusStatusColor(bus.status),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 12),
                    // Next stops section
                    _buildNextStopsSection(bus),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );

    // Just deselect if clicking same bus, no need to show upcoming stops sheet
    setState(() {
      if (_selectedBus?.id == bus.id) {
        debugPrint('[BusTap] Deselecting bus ${bus.id}');
        _selectedBus = null;
        _selectedBusStopInfo = null;
        _showUpcomingStops = false;
      } else {
        debugPrint('[BusTap] Selecting bus ${bus.id}');
        _selectedBus = bus;
        _showUpcomingStops = false; // Don't show the old sheet
      }
      _rebuildBusMarkers();
    });
  }

  String? _getLineNameById(String lineId) {
    try {
      return _repository.busLines.firstWhere((line) => line.id == lineId).name;
    } catch (e) {
      return null;
    }
  }

  String _getBusStatusText(BusStatus status) {
    switch (status) {
      case BusStatus.IN_SERVICE:
        return 'في الخدمة';
      case BusStatus.DELAYED:
        return 'متأخر';
      case BusStatus.NOT_IN_SERVICE:
        return 'خارج الخدمة';
      default:
        return 'غير معروف';
    }
  }

  Color _getBusStatusColor(BusStatus status) {
    switch (status) {
      case BusStatus.IN_SERVICE:
        return Colors.green;
      case BusStatus.DELAYED:
        return Colors.orange;
      case BusStatus.NOT_IN_SERVICE:
        return Colors.red;
      default:
        return Colors.grey;
    }
  }

  Widget _buildEtaPill(int minutes) {
    final bool arrived = minutes == 0;
    final bool stopped = minutes < 0;
    final Color bg = arrived
        ? Colors.green.withValues(alpha: 0.1)
        : stopped
        ? Colors.orange.withValues(alpha: 0.1)
        : const Color(0xFF2C3E50).withValues(alpha: 0.1);
    final Color fg = arrived
        ? Colors.green
        : stopped
        ? Colors.orange
        : const Color(0xFF2C3E50);

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(8),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            arrived ? 'وصل' : (stopped ? 'متوقف' : '$minutes'),
            style: TextStyle(
              fontSize: stopped ? 13 : 16,
              fontWeight: FontWeight.bold,
              color: fg,
            ),
          ),
          if (minutes > 0)
            Text(
              'دقيقة',
              style: TextStyle(fontSize: 9, color: Colors.grey[600]),
            ),
        ],
      ),
    );
  }

  void _rebuildStopMarkers() {
    _cachedStopMarkers = _buildStopMarkers();
  }

  void _rebuildBusMarkers() {
    _cachedBusMarkers = _buildBusMarkers();
  }

  Future<void> _updateNearestBusInfo() async {
    if (_status != MapStatus.success || _buses.isEmpty) return;
    try {
      final userLocationData = await _determinePosition();
      final userLocation = LatLng(
        userLocationData.latitude,
        userLocationData.longitude,
      );
      final nearest = _findNearestBus(userLocation, _buses);
      if (nearest != null) {
        final distance = Geolocator.distanceBetween(
          userLocation.latitude,
          userLocation.longitude,
          nearest.position.latitude,
          nearest.position.longitude,
        );
        final lineName = _getLineNameById(nearest.lineId) ?? 'خط غير معروف';
        // استخدام السرعة الفعلية للباص من GPS
        final newEta = _estimateArrivalTime(
          distance,
          busSpeed: nearest.currentSpeed,
        );
        final shouldUpdate =
            _nearestBus?.id != nearest.id ||
            _estimatedTime != newEta ||
            _nearestBusLineName != lineName;
        if (mounted && shouldUpdate) {
          setState(() {
            _nearestBus = nearest;
            _estimatedTime = newEta;
            _nearestBusLineName = lineName;
          });
        }
      }
    } catch (e) {
      debugPrint('Error updating nearest bus info: $e');
      if (mounted) setState(() => _nearestBus = null);
    }
  }

  Bus? _findNearestBus(LatLng userLocation, List<Bus> buses) {
    if (buses.isEmpty) return null;
    Bus? nearestBus;
    double smallestD2 = double.infinity;
    for (final bus in buses) {
      final d2 = _distance2(userLocation, bus.position);
      if (d2 < smallestD2) {
        smallestD2 = d2;
        nearestBus = bus;
      }
    }
    return nearestBus;
  }

  /// إنشاء polyline دائري محدود لتجنب الخطوط المستقيمة الطويلة
  List<LatLng> _createCircularPolyline(List<LatLng> originalPoints) {
    if (originalPoints.length < 3) return originalPoints;

    final List<LatLng> circularPoints = List.from(originalPoints);

    // حساب المسافة بين النقطة الأخيرة والأولى
    final lastPoint = originalPoints.last;
    final firstPoint = originalPoints.first;
    final distance = _calculateDistance(lastPoint, firstPoint);

    // فقط ربط النقاط إذا كانت المسافة قصيرة (أقل من 2 كم)
    // لتجنب رسم خطوط مستقيمة طويلة عبر المدينة
    if (distance < 2000) {
      final steps = (distance / 150)
          .clamp(3, 8)
          .round(); // نقاط انتقالية أقل للمسافات القصيرة

      // إضافة نقاط انتقالية مع منحنى ناعم
      for (int i = 1; i <= steps; i++) {
        final ratio = i / (steps + 1);
        // استخدام easing function للنعومة
        final smoothRatio = _easeInOutQuad(ratio);
        final interpolatedLat =
            lastPoint.latitude +
            (firstPoint.latitude - lastPoint.latitude) * smoothRatio;
        final interpolatedLng =
            lastPoint.longitude +
            (firstPoint.longitude - lastPoint.longitude) * smoothRatio;
        circularPoints.add(LatLng(interpolatedLat, interpolatedLng));
      }

      // إضافة النقطة الأولى لإغلاق الحلقة
      circularPoints.add(firstPoint);
    }
    // إذا كانت المسافة كبيرة، لا نربط النقاط لتجنب الخط المستقيم

    return circularPoints;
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
            '[Path Cleanup] Detected long segment: ${distance.toInt()}m between points $i and ${i + 1}',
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
          '[Path Cleanup] Removed circular connection: ${lastToFirstDistance.toInt()}m',
        );
        // لا نضيف أي اتصال دائري للمسافات الطويلة
      }
    }

    return cleanedPath;
  }

  /// حساب المسافة بين نقطتين (بالمتر)
  double _calculateDistance(LatLng point1, LatLng point2) {
    return Geolocator.distanceBetween(
      point1.latitude,
      point1.longitude,
      point2.latitude,
      point2.longitude,
    );
  }

  /// دالة easing للحصول على انتقال ناعم
  double _easeInOutQuad(double t) {
    return t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t);
  }

  String? _findNearestStopId(List<BusStop> stops) {
    if (_userLocation == null || stops.isEmpty) return null;
    double smallestDistance = double.infinity;
    String? closestStopId;
    for (final stop in stops) {
      final distance = Geolocator.distanceBetween(
        _userLocation!.latitude,
        _userLocation!.longitude,
        stop.position.latitude,
        stop.position.longitude,
      );
      if (distance < smallestDistance) {
        smallestDistance = distance;
        closestStopId = stop.id;
      }
    }
    return closestStopId;
  }

  // Fast approximate squared distance in degrees (good for nearest comparisons)
  double _distance2(LatLng a, LatLng b) {
    final dx = a.latitude - b.latitude;
    final dy = a.longitude - b.longitude;
    return dx * dx + dy * dy;
  }

  /// حساب الوقت المتوقع للوصول باستخدام السرعة الفعلية للباص فقط
  /// [distanceInMeters] - المسافة بالمتر
  /// [busSpeed] - سرعة الباص الحالية بالكم/ساعة (من GPS)
  String _estimateArrivalTime(double distanceInMeters, {double busSpeed = 0}) {
    // إذا الباص قريب جداً
    if (distanceInMeters < 50) return 'قريب جدًا';

    // إذا السرعة أقل من 1 كم/ساعة - الباص متوقف
    if (busSpeed < 1.0) {
      return 'الباص متوقف';
    }

    // تحويل السرعة من كم/ساعة إلى متر/ثانية
    final speedMps = busSpeed * 1000 / 3600;

    // حساب الوقت
    final timeInSeconds = distanceInMeters / speedMps;
    final timeInMinutes = (timeInSeconds / 60).ceil();

    // تنسيق النتيجة
    if (timeInMinutes < 1) {
      return 'أقل من دقيقة';
    } else if (timeInMinutes == 1) {
      return 'دقيقة واحدة';
    } else if (timeInMinutes == 2) {
      return 'دقيقتان';
    } else if (timeInMinutes <= 10) {
      return '$timeInMinutes دقائق';
    } else {
      return '~ $timeInMinutes دقيقة';
    }
  }

  // --- Filters ---
  List<Bus> _applyBusFilter(List<Bus> list) {
    // If a specific line is selected, only show buses from that line
    if (_selectedLineId != null) {
      list = list.where((b) => b.lineId == _selectedLineId).toList();
    }

    switch (_filter) {
      case MapFilter.busStops:
        // Don't show buses when filtering for stops only
        return const <Bus>[];
      case MapFilter.buses:
        // Show all buses (or filtered by line)
        return list;
      case MapFilter.nearMe:
        if (_nearbyCenter == null) return const <Bus>[];
        return list
            .where(
              (b) =>
                  Geolocator.distanceBetween(
                    _nearbyCenter!.latitude,
                    _nearbyCenter!.longitude,
                    b.position.latitude,
                    b.position.longitude,
                  ) <=
                  _nearbyRadiusMeters,
            )
            .toList();
      case MapFilter.all:
        return list;
    }
  }

  List<BusStop> _applyStopFilter(List<BusStop> list) {
    // If a specific line is selected, only show stops from that line
    if (_selectedLineId != null) {
      final line = _repository.busLines
          .where((l) => l.id == _selectedLineId)
          .firstOrNull;
      if (line != null) {
        final lineStopIds = line.orderedStops.map((s) => s.stopId).toSet();
        list = list.where((s) => lineStopIds.contains(s.id)).toList();
      }
    }

    switch (_filter) {
      case MapFilter.buses:
        // Don't show stops when filtering for buses only
        return const <BusStop>[];
      case MapFilter.busStops:
        // Show all stops (or filtered by line)
        return list;
      case MapFilter.nearMe:
        if (_nearbyCenter == null) return const <BusStop>[];
        return list
            .where(
              (s) =>
                  Geolocator.distanceBetween(
                    _nearbyCenter!.latitude,
                    _nearbyCenter!.longitude,
                    s.position.latitude,
                    s.position.longitude,
                  ) <=
                  _nearbyRadiusMeters,
            )
            .toList();
      default:
        return list;
    }
  }

  Future<void> _centerOnUserLocation() async {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(
        content: Text('جاري تحديد موقعك...'),
        duration: Duration(seconds: 2),
      ),
    );
    try {
      final position = await _determinePosition();
      _mapController.move(LatLng(position.latitude, position.longitude), 15.0);
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('لا يمكن تحديد الموقع: ${e.toString()}')),
      );
    }
  }

  Future<Position> _determinePosition() async {
    bool serviceEnabled;
    LocationPermission permission;
    serviceEnabled = await Geolocator.isLocationServiceEnabled();
    if (!serviceEnabled) return Future.error('خدمات تحديد الموقع معطلة.');
    permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) {
      permission = await Geolocator.requestPermission();
      if (permission == LocationPermission.denied)
        return Future.error('تم رفض صلاحيات الوصول للموقع.');
    }
    if (permission == LocationPermission.deniedForever)
      return Future.error('تم رفض صلاحيات الموقع بشكل دائم.');
    return await Geolocator.getCurrentPosition();
  }

  Color _getBusColor(BusStatus status) {
    switch (status) {
      case BusStatus.IN_SERVICE:
        return Colors.lightBlue;
      case BusStatus.DELAYED:
        return Colors.orange;
      case BusStatus.NOT_IN_SERVICE:
        return Colors.red;
      default:
        return Colors.grey;
    }
  }

  Gradient _getBusGradient(BusStatus status) {
    switch (status) {
      case BusStatus.IN_SERVICE:
        return const LinearGradient(
          colors: [Color(0xFF4FC3F7), Color(0xFF1E88E5)],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        );
      case BusStatus.DELAYED:
        return const LinearGradient(
          colors: [Color(0xFFFFB74D), Color(0xFFF57C00)],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        );
      case BusStatus.NOT_IN_SERVICE:
        return const LinearGradient(
          colors: [Color(0xFFEF9A9A), Color(0xFFE53935)],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        );
      default:
        return const LinearGradient(
          colors: [Color(0xFFB0BEC5), Color(0xFF78909C)],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        );
    }
  }

  Widget _buildVerticalButton({
    required IconData icon,
    required String label,
    required VoidCallback onPressed,
    Color? color,
  }) {
    final buttonColor = color ?? const Color(0xFF2C3E50);
    return GestureDetector(
      onTap: onPressed,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            decoration: BoxDecoration(
              color: buttonColor,
              shape: BoxShape.circle,
              boxShadow: [
                BoxShadow(
                  color: Colors.black.withValues(alpha: 0.2),
                  blurRadius: 6,
                  offset: const Offset(0, 2),
                ),
              ],
            ),
            padding: const EdgeInsets.all(12),
            child: Icon(icon, color: Colors.white, size: 20),
          ),
          const SizedBox(height: 4),
          Text(
            label,
            style: const TextStyle(
              fontSize: 10,
              fontWeight: FontWeight.bold,
              color: Color(0xFF2C3E50),
              shadows: [Shadow(color: Colors.white, blurRadius: 3)],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildFloatingSearchBar() {
    return Positioned(
      top: 50.0,
      left: 15.0,
      right: 15.0,
      child: GestureDetector(
        onTap: () async {
          final result = await Navigator.push(
            context,
            MaterialPageRoute(
              builder: (_) => SearchOverlay(
                currentFilter: _filter,
                repository: _repository,
                userLocation: _userLocation,
                onFilterChanged: (filter) {
                  setState(() {
                    _filter = filter;
                  });
                  _rebuildStopMarkers();
                  _rebuildBusMarkers();
                },
              ),
            ),
          );
          if (!mounted) return;
          if (result is SearchResult) {
            setState(() => _filter = MapFilter.all);
            _rebuildStopMarkers();
            _rebuildBusMarkers();
            // التحريك للموقع المختار مع animation سلس
            _navigateToSearchResult(result);
          }
        },
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 16.0, vertical: 14.0),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(16.0),
            boxShadow: [
              BoxShadow(
                color: Colors.black.withValues(alpha: 0.08),
                blurRadius: 10,
                offset: const Offset(0, 4),
              ),
            ],
          ),
          child: Row(
            children: [
              const Icon(Icons.search, color: Color(0xFF2C3E50), size: 24),
              const SizedBox(width: 12),
              Text(
                'ابحث عن محطة أو حافلة...',
                style: TextStyle(color: Colors.grey[600], fontSize: 16),
              ),
            ],
          ),
        ),
      ),
    );
  }

  /// شريط يظهر اسم الخط المفلتر مع زر إلغاء
  Widget _buildLineFilterBanner() {
    final line = _repository.busLines
        .where((l) => l.id == _selectedLineId)
        .firstOrNull;
    final lineName = line?.name ?? 'خط غير معروف';
    final stopsCount = line?.stopsCount ?? 0;
    final busesCount = _buses.where((b) => b.lineId == _selectedLineId).length;

    return Positioned(
      top: 70,
      left: 16,
      right: 16,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
        decoration: BoxDecoration(
          gradient: const LinearGradient(
            colors: [Color(0xFF2C3E50), Color(0xFF34495E)],
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
          ),
          borderRadius: BorderRadius.circular(16),
          boxShadow: [
            BoxShadow(
              color: const Color(0xFF2C3E50).withValues(alpha: 0.3),
              blurRadius: 12,
              offset: const Offset(0, 4),
            ),
          ],
        ),
        child: Row(
          children: [
            // أيقونة الخط
            Container(
              padding: const EdgeInsets.all(8),
              decoration: BoxDecoration(
                color: Colors.white.withValues(alpha: 0.2),
                borderRadius: BorderRadius.circular(10),
              ),
              child: const Icon(Icons.route, color: Colors.white, size: 20),
            ),
            const SizedBox(width: 12),
            // معلومات الخط
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    lineName,
                    style: const TextStyle(
                      color: Colors.white,
                      fontSize: 15,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Row(
                    children: [
                      Icon(
                        Icons.directions_bus,
                        color: Colors.white.withValues(alpha: 0.8),
                        size: 12,
                      ),
                      const SizedBox(width: 4),
                      Text(
                        '$busesCount باص',
                        style: TextStyle(
                          color: Colors.white.withValues(alpha: 0.8),
                          fontSize: 11,
                        ),
                      ),
                      const SizedBox(width: 12),
                      Icon(
                        Icons.place,
                        color: Colors.white.withValues(alpha: 0.8),
                        size: 12,
                      ),
                      const SizedBox(width: 4),
                      Text(
                        '$stopsCount محطة',
                        style: TextStyle(
                          color: Colors.white.withValues(alpha: 0.8),
                          fontSize: 11,
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
            // زر إلغاء الفلتر
            Material(
              color: Colors.white.withValues(alpha: 0.2),
              borderRadius: BorderRadius.circular(10),
              child: InkWell(
                borderRadius: BorderRadius.circular(10),
                onTap: () {
                  setState(() {
                    _filter = MapFilter.all;
                  });
                  _applyLineSelection(null);
                },
                child: Container(
                  padding: const EdgeInsets.all(8),
                  child: const Icon(Icons.close, color: Colors.white, size: 20),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildFloatingActionButtons() {
    // تعديل موقع الأزرار حسب وجود شريط الفلتر
    final topPosition = _selectedLineId != null ? 150.0 : 120.0;
    return Positioned(
      top: topPosition,
      right: 15.0,
      child: Column(
        children: [
          _buildVerticalButton(
            icon: Icons.my_location,
            label: 'موقعي',
            onPressed: _centerOnUserLocation,
          ),
          const SizedBox(height: 12),
          _buildVerticalButton(
            icon: Icons.refresh,
            label: 'تحديث',
            onPressed: _resetMapView,
          ),
          const SizedBox(height: 12),
          _buildVerticalButton(
            icon: Icons.menu,
            label: 'الخطوط',
            onPressed: () {
              Navigator.of(
                context,
              ).push(MaterialPageRoute(builder: (_) => const RoutesScreen()));
            },
          ),
          const SizedBox(height: 12),
          _buildVerticalButton(
            icon: Icons.qr_code_scanner,
            label: 'دفع',
            onPressed: () {
              Navigator.of(
                context,
              ).push(MaterialPageRoute(builder: (_) => const PaymentScreen()));
            },
          ),
          const SizedBox(height: 12),
          _buildVerticalButton(
            icon: Icons.feedback_outlined,
            label: 'شكاوي',
            onPressed: () {
              Navigator.of(context).push(
                MaterialPageRoute(builder: (_) => const ComplaintsScreen()),
              );
            },
          ),
        ],
      ),
    );
  }

  void _applyLineSelection(String? lineId, {bool fitBounds = true}) {
    // Clear selection immediately when lineId is null
    if (lineId == null) {
      setState(() {
        _selectedLineId = null;
        _selectedLinePolyline = const [];
        _awaitingLineFit = false;
      });
      _rebuildStopMarkers();
      _rebuildBusMarkers();
      return;
    }

    final newPolyline = _buildSelectedLinePolyline(lineIdOverride: lineId);
    final hasRoute = newPolyline.length >= 2;
    setState(() {
      _selectedLineId = lineId;
      _selectedLinePolyline = newPolyline;
      _awaitingLineFit = fitBounds && !hasRoute;
    });
    _rebuildStopMarkers();
    _rebuildBusMarkers();
    if (newPolyline.length >= 2) {
      _loadHighResolutionRoute(lineId, newPolyline);
    }
    if (fitBounds && hasRoute) {
      _fitMapToSelectedLine();
      _awaitingLineFit = false;
    }
  }

  void _refreshSelectedLinePolyline() {
    if (_selectedLineId == null) return;
    final newPolyline = _buildSelectedLinePolyline();
    final hasRoute = newPolyline.length >= 2;
    setState(() {
      _selectedLinePolyline = newPolyline;
    });
    if (_selectedLineId != null && newPolyline.length >= 2) {
      _loadHighResolutionRoute(_selectedLineId!, newPolyline);
    }
    if (hasRoute && _awaitingLineFit) {
      _awaitingLineFit = false;
      _fitMapToSelectedLine();
    }
  }

  List<LatLng> _buildSelectedLinePolyline({String? lineIdOverride}) {
    final targetLineId = lineIdOverride ?? _selectedLineId;
    if (targetLineId == null) return const [];

    final line = _repository.busLines
        .where((l) => l.id == targetLineId)
        .firstOrNull;
    if (line == null) return const [];

    final List<LatLng> points = [];
    if (line.orderedStops.isNotEmpty) {
      for (final stop in line.orderedStops) {
        if (stop.latitude.isFinite && stop.longitude.isFinite) {
          points.add(LatLng(stop.latitude, stop.longitude));
        }
      }
    }

    // Prefer explicit path if provided by backend (higher fidelity than straight segments)
    if (line.path.isNotEmpty) {
      final rawPath = line.path
          .where((p) => p.latitude.isFinite && p.longitude.isFinite)
          .toList();

      // تنظيف المسار من الخطوط المستقيمة الطويلة غير المرغوب فيها
      points.clear();
      points.addAll(_cleanupPath(rawPath));
    } else {
      for (final stop in line.stops) {
        if (stop.position.latitude.isFinite &&
            stop.position.longitude.isFinite) {
          points.add(stop.position);
        }
      }
    }

    return points.length >= 2 ? points : const [];
  }

  void _fitMapToSelectedLine() {
    if (_selectedLinePolyline.length < 2) return;
    try {
      final latitudes = _selectedLinePolyline
          .map((point) => point.latitude)
          .toList();
      final longitudes = _selectedLinePolyline
          .map((point) => point.longitude)
          .toList();

      final minLat = latitudes.reduce((a, b) => a < b ? a : b);
      final maxLat = latitudes.reduce((a, b) => a > b ? a : b);
      final minLng = longitudes.reduce((a, b) => a < b ? a : b);
      final maxLng = longitudes.reduce((a, b) => a > b ? a : b);

      final bounds = LatLngBounds(
        LatLng(minLat, minLng),
        LatLng(maxLat, maxLng),
      );

      _mapController.fitCamera(
        CameraFit.bounds(bounds: bounds, padding: const EdgeInsets.all(60)),
      );
    } catch (e) {
      debugPrint('Error fitting line bounds: $e');
    }
  }

  Future<void> _loadHighResolutionRoute(
    String lineId,
    List<LatLng> baseStops,
  ) async {
    if (_lineRouteCache.containsKey(lineId)) {
      if (!mounted) return;
      setState(() {
        _selectedLinePolyline = _lineRouteCache[lineId]!;
      });
      return;
    }

    if (_isFetchingRoute) return;
    _isFetchingRoute = true;

    try {
      if (baseStops.length < 2) return;

      // Build OSRM request with ordered stop coordinates (lng,lat)
      final coords = baseStops
          .map((p) => '${p.longitude},${p.latitude}')
          .join(';');

      final uri = Uri.parse(
        'https://router.project-osrm.org/route/v1/driving/$coords'
        '?overview=full&geometries=geojson',
      );

      final response = await http.get(uri).timeout(const Duration(seconds: 12));
      if (response.statusCode == 200) {
        final decoded = json.decode(response.body) as Map<String, dynamic>;
        final routes = decoded['routes'] as List?;
        if (routes != null && routes.isNotEmpty) {
          final geometry = routes.first['geometry'] as Map<String, dynamic>?;
          final coordsList = geometry?['coordinates'] as List?;
          if (coordsList != null && coordsList.isNotEmpty) {
            final snapped = coordsList
                .whereType<List>()
                .where((pair) => pair.length >= 2)
                .map(
                  (pair) => LatLng(
                    (pair[1] as num).toDouble(),
                    (pair[0] as num).toDouble(),
                  ),
                )
                .toList();

            if (snapped.length >= 2) {
              _lineRouteCache[lineId] = snapped;
              if (!mounted || _selectedLineId != lineId) return;
              setState(() {
                _selectedLinePolyline = snapped;
              });
              return;
            }
          }
        }
      }
      debugPrint('[RouteSnap] Falling back to base stops for line $lineId');
    } catch (e) {
      debugPrint('[RouteSnap] Error fetching route for $lineId: $e');
    } finally {
      _isFetchingRoute = false;
    }
  }

  void _resetMapView() {
    // Try to fit all stops, fallback to initial center/zoom
    if (_busStops.isNotEmpty) {
      try {
        final latitudes = _busStops.map((s) => s.position.latitude).toList();
        final longitudes = _busStops.map((s) => s.position.longitude).toList();

        // Validate coordinates - ensure they're not NaN or Infinity
        if (latitudes.any((lat) => !lat.isFinite) ||
            longitudes.any((lng) => !lng.isFinite)) {
          // Invalid coordinates, use default view
          _mapController.move(const LatLng(33.5138, 36.2765), 14.0);
          return;
        }

        final minLat = latitudes.reduce((a, b) => a < b ? a : b);
        final maxLat = latitudes.reduce((a, b) => a > b ? a : b);
        final minLng = longitudes.reduce((a, b) => a < b ? a : b);
        final maxLng = longitudes.reduce((a, b) => a > b ? a : b);

        // Additional validation - ensure bounds are valid
        if (!minLat.isFinite ||
            !maxLat.isFinite ||
            !minLng.isFinite ||
            !maxLng.isFinite ||
            minLat == maxLat ||
            minLng == maxLng) {
          _mapController.move(const LatLng(33.5138, 36.2765), 14.0);
          return;
        }

        final bounds = LatLngBounds(
          LatLng(minLat, minLng),
          LatLng(maxLat, maxLng),
        );
        _mapController.fitCamera(
          CameraFit.bounds(bounds: bounds, padding: const EdgeInsets.all(60)),
        );
      } catch (e) {
        debugPrint('Error fitting camera to bounds: $e');
        _mapController.move(const LatLng(33.5138, 36.2765), 14.0);
      }
    } else {
      _mapController.move(const LatLng(33.5138, 36.2765), 14.0);
    }
    // Also clear popups and selection
    _popupLayerController.hideAllPopups();
    if (_nearestBus != null ||
        _estimatedTime != null ||
        _nearestBusLineName != null) {
      setState(() {
        _nearestBus = null;
        _estimatedTime = null;
        _nearestBusLineName = null;
      });
    }
  }

  Widget _buildBottomInfoSheet() {
    if (_nearestBus == null || _estimatedTime == null) {
      return const SizedBox.shrink();
    }
    return Positioned(
      bottom: 20.0,
      left: 20.0,
      right: 20.0,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 20.0, vertical: 15.0),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(15.0),
          boxShadow: [
            BoxShadow(
              color: const Color.fromARGB(26, 0, 0, 0),
              spreadRadius: 2,
              blurRadius: 8,
            ),
          ],
        ),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text(
              _nearestBusLineName ?? '...',
              style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
            ),
            Row(
              children: [
                const Icon(Icons.directions_bus, color: Colors.grey),
                const SizedBox(width: 10),
                Text(
                  _estimatedTime!,
                  style: const TextStyle(
                    fontWeight: FontWeight.bold,
                    fontSize: 16,
                  ),
                ),
                const SizedBox(width: 5),
                const Icon(Icons.access_time, color: Colors.green),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildNextStopsSection(Bus bus) {
    final busStopInfo = _repository.getUpcomingStops(bus.id);

    if (busStopInfo == null || busStopInfo.upcomingStops.isEmpty) {
      return const SizedBox.shrink();
    }

    // Get next 2 stops
    final nextStops = busStopInfo.upcomingStops.take(2).toList();

    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: const Color(0xFFF5F7FA),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                width: 40,
                height: 40,
                decoration: BoxDecoration(
                  color: Colors.blue.withValues(alpha: 0.1),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: const Icon(
                  Icons.location_on,
                  color: Colors.blue,
                  size: 22,
                ),
              ),
              const SizedBox(width: 12),
              Text(
                'المواقف القادمة',
                style: TextStyle(
                  color: Colors.grey[600],
                  fontSize: 12,
                  fontWeight: FontWeight.bold,
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          ...nextStops.asMap().entries.map((entry) {
            final index = entry.key;
            final stop = entry.value;
            return Padding(
              padding: EdgeInsets.only(top: index > 0 ? 10 : 0),
              child: Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: const Color(0xFFF5F7FA),
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(
                    color: const Color(0xFF2C3E50).withValues(alpha: 0.1),
                  ),
                ),
                child: Row(
                  children: [
                    Container(
                      width: 36,
                      height: 36,
                      decoration: BoxDecoration(
                        color: const Color(0xFF2C3E50).withValues(alpha: 0.1),
                        borderRadius: BorderRadius.circular(8),
                      ),
                      child: const Icon(
                        Icons.place,
                        color: Color(0xFF2C3E50),
                        size: 18,
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            stop.stop.name,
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
                            'الموقف ${index + 1}',
                            style: TextStyle(
                              fontSize: 11,
                              color: Colors.grey[600],
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(width: 8),
                    _buildEtaPill(stop.estimatedTimeMinutes),
                  ],
                ),
              ),
            );
          }).toList(),
        ],
      ),
    );
  }

  Widget _buildUpcomingStopsSheet() {
    return Positioned(
      bottom: 100,
      left: 0,
      right: 0,
      child: GestureDetector(
        onTap: () {}, // Prevent tap from propagating to map
        child: Container(
          constraints: const BoxConstraints(maxHeight: 400),
          child: SingleChildScrollView(
            child: UpcomingStopsWidget(busStopInfo: _selectedBusStopInfo),
          ),
        ),
      ),
    );
  }
}
