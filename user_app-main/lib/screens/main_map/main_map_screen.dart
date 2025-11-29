import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_map_marker_cluster/flutter_map_marker_cluster.dart';
import 'package:latlong2/latlong.dart';
import 'package:provider/provider.dart';
import 'package:geolocator/geolocator.dart';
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

class _MainMapScreenState extends State<MainMapScreen> {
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
  MapStatus _status = MapStatus.loading;
  String _errorMessage = '';
  StreamSubscription? _stopsSubscription;
  StreamSubscription? _busesSubscription;
  StreamSubscription? _proximitySubscription;
  Timer? _updateTimer;
  DateTime _lastUiUpdate = DateTime.fromMillisecondsSinceEpoch(0);
  MapFilter _filter = MapFilter.all;
  LatLng? _nearbyCenter;
  final double _nearbyRadiusMeters = 500.0;
  Bus? _nearestBus;
  String? _estimatedTime;
  String? _nearestBusLineName;
  Bus? _selectedBus;
  BusStopInfo? _selectedBusStopInfo;
  bool _showUpcomingStops = false;
  LatLng? _userLocation;
  StreamSubscription<Position>? _userLocationSubscription;
  String? _selectedLineId; // For filtering by specific line

  @override
  void initState() {
    super.initState();
    _repository = Provider.of<TransportRepository>(context, listen: false);
    
    // تطبيق فلتر الخط إذا تم تمريره
    _selectedLineId = widget.filterByLineId;
    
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
          setState(() {
            _buses = buses;
            _status = MapStatus.success;
            _rebuildBusMarkers(); // Rebuild markers inside setState so UI updates
          });
        }
      },
      onError: (error) {
        if (mounted) {
          setState(() {
            _errorMessage = 'فشل في جلب بيانات الحافلات';
            _status = MapStatus.failure;
          });
        }
      },
    );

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
    _proximitySubscription?.cancel();
    _updateTimer?.cancel();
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
            }
          });
    } catch (e) {
      debugPrint('Error starting location tracking: $e');
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Stack(
        children: [
          FlutterMap(
            mapController: _mapController,
            options: MapOptions(
              initialCenter: const LatLng(33.5138, 36.2765),
              initialZoom: 14.0,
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
                  // If tap is within 50 meters of bus position, consider it a tap on that bus
                  if (distance < 50) {
                    tappedBus = bus;
                    break;
                  }
                }

                if (tappedBus != null) {
                  // Bus was tapped
                  debugPrint('[MapTap] Bus ${tappedBus.id} detected!');
                  _onBusMarkerTapped(tappedBus);
                } else {
                  // Empty map area tapped
                  _popupLayerController.hideAllPopups();
                  // Clear any selection state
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
                subdomains: ['a', 'b', 'c', 'd'],
                userAgentPackageName: 'com.example.bus_tracking_app',
              ),
              // طبقة الحافلات بدون تجميع للسماح بالنقر
              MarkerLayer(markers: _cachedBusMarkers),
              // User location marker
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
                          // Outer pulsing circle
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
                          // Middle circle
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
                          // Inner dot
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
              // الكود الجديد الصحيح
              RepaintBoundary(
                child: PopupMarkerLayer(
                  options: PopupMarkerLayerOptions(
                    popupController: _popupLayerController,
                    // أظهر النوافذ المنبثقة لمواقف الحافلات فقط
                    markers: _cachedStopMarkers,
                    // --- بداية الإصلاح ---
                    popupDisplayOptions: PopupDisplayOptions(
                      builder: (BuildContext context, Marker marker) {
                        // كل منطق بناء النافذة المنبثقة يأتي هنا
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
                                setState(() {
                                  _selectedLineId = lineId;
                                });
                                _rebuildStopMarkers();
                                _rebuildBusMarkers();
                              },
                            );
                          }
                        }
                        return const SizedBox.shrink();
                      },
                    ),
                    // --- نهاية الإصلاح ---
                  ),
                ),
              ),
            ],
          ),
          if (_status == MapStatus.loading)
            Container(
              color: const Color.fromARGB(204, 255, 255, 255),
              child: const Center(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    CircularProgressIndicator(),
                    SizedBox(height: 12),
                    Text('جارٍ التحديث…'),
                  ],
                ),
              ),
            ),
          if (_status == MapStatus.failure)
            Container(
              color: const Color.fromARGB(204, 255, 255, 255),
              child: Center(
                child: Padding(
                  padding: const EdgeInsets.all(16.0),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const Icon(
                        Icons.error_outline,
                        color: Colors.red,
                        size: 50,
                      ),
                      const SizedBox(height: 16),
                      const Text(
                        'حدث خطأ',
                        style: TextStyle(
                          fontSize: 22,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                      const SizedBox(height: 8),
                      Text(_errorMessage, textAlign: TextAlign.center),
                      const SizedBox(height: 20),
                      ElevatedButton.icon(
                        icon: const Icon(Icons.refresh),
                        onPressed: () {
                          setState(() => _status = MapStatus.loading);
                          _repository.fetchInitialData();
                        },
                        label: const Text('حاول مرة أخرى'),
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
    return stops.map((stop) {
      return Marker(
        key: ValueKey('stop_${stop.id}'),
        width: 80.0,
        height: 65.0,
        point: stop.position,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            // Stop name label
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(8),
                boxShadow: [
                  BoxShadow(
                    color: Colors.black.withValues(alpha: 0.15),
                    blurRadius: 4,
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
            const SizedBox(height: 4),
            // Stop icon
            Image.asset(
              'lib/assets/images/thumbnail.png',
              width: 40,
              height: 40,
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

      return Marker(
        key: ValueKey('bus_${bus.id}'),
        width: 90.0,
        height: 75.0,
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
                // Line name label
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 6,
                    vertical: 2,
                  ),
                  decoration: BoxDecoration(
                    color: _getBusColor(bus.status),
                    borderRadius: BorderRadius.circular(8),
                    boxShadow: [
                      BoxShadow(
                        color: Colors.black.withValues(alpha: 0.2),
                        blurRadius: 4,
                        offset: const Offset(0, 2),
                      ),
                    ],
                  ),
                  child: Text(
                    lineName,
                    style: const TextStyle(
                      fontSize: 9,
                      fontWeight: FontWeight.bold,
                      color: Colors.white,
                    ),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    textAlign: TextAlign.center,
                  ),
                ),
                const SizedBox(height: 4),
                // Bus icon
                Container(
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    color: isSelected
                        ? Colors.blue.withValues(alpha: 0.3)
                        : Colors.transparent,
                    border: isSelected
                        ? Border.all(color: Colors.white, width: 3)
                        : null,
                  ),
                  child: Icon(
                    Icons.directions_bus_rounded,
                    color: _getBusColor(bus.status),
                    size: isSelected ? 40 : 35,
                    shadows: const [
                      Shadow(color: Colors.black54, blurRadius: 2.0),
                    ],
                  ),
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
        final newEta = _estimateArrivalTime(distance);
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

  // Fast approximate squared distance in degrees (good for nearest comparisons)
  double _distance2(LatLng a, LatLng b) {
    final dx = a.latitude - b.latitude;
    final dy = a.longitude - b.longitude;
    return dx * dx + dy * dy;
  }

  String _estimateArrivalTime(double distanceInMeters) {
    const averageBusSpeedKmh = 25.0;
    final speedMps = averageBusSpeedKmh * 1000 / 3600;
    if (distanceInMeters < 50) return 'قريب جدًا';
    final timeInSeconds = distanceInMeters / speedMps;
    final timeInMinutes = (timeInSeconds / 60).ceil();
    return ' ~ $timeInMinutes دقائق';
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
          await Navigator.push(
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
              child: const Icon(
                Icons.route,
                color: Colors.white,
                size: 20,
              ),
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
                    _selectedLineId = null;
                    _filter = MapFilter.all;
                  });
                  _rebuildStopMarkers();
                  _rebuildBusMarkers();
                },
                child: Container(
                  padding: const EdgeInsets.all(8),
                  child: const Icon(
                    Icons.close,
                    color: Colors.white,
                    size: 20,
                  ),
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
              child: Row(
                children: [
                  Container(
                    width: 28,
                    height: 28,
                    decoration: BoxDecoration(
                      color: index == 0
                          ? Colors.green.withValues(alpha: 0.2)
                          : Colors.grey.withValues(alpha: 0.2),
                      shape: BoxShape.circle,
                      border: Border.all(
                        color: index == 0 ? Colors.green : Colors.grey,
                        width: 2,
                      ),
                    ),
                    child: Center(
                      child: Text(
                        '${index + 1}',
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.bold,
                          color: index == 0 ? Colors.green : Colors.grey[700],
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          stop.stop.name,
                          style: const TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.w600,
                            color: Color(0xFF2C3E50),
                          ),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                        if (stop.estimatedTimeMinutes > 0)
                          Text(
                            '${stop.estimatedTimeMinutes} دقيقة',
                            style: TextStyle(
                              fontSize: 12,
                              color: Colors.grey[600],
                            ),
                          ),
                      ],
                    ),
                  ),
                ],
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
