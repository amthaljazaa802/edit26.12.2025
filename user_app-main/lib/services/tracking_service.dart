import 'dart:async';
import 'package:flutter/foundation.dart';
import 'dart:convert';
import 'dart:math' as math;
import 'package:http/http.dart' as http;
import 'package:latlong2/latlong.dart';
import 'package:geolocator/geolocator.dart';
import 'package:web_socket_channel/web_socket_channel.dart';
import '../models/bus.dart';
import '../models/bus_line.dart';
import '../models/bus_stop.dart';
import '../models/upcoming_stop.dart';
import '../config/app_config.dart';
import 'mock_data_provider.dart';

class TrackingService {
  // ميزاتك الحالية تبقى كما هي
  final bool _useMockData = AppConfig.useMockData;

  // --- WebSocket Connection ---
  WebSocketChannel? _channel;
  StreamSubscription? _webSocketSubscription;
  bool _isWebSocketConnected = false;

  // --- 1. إضافة ذاكرة تخزين مؤقت (Cache) لكل نوع من البيانات ---
  final List<Bus> _buses = [];
  final List<BusStop> _busStops = [];
  final List<BusLine> _busLines = [];

  // Simple content signatures to avoid emitting identical data repeatedly
  int _busesSig = 0;
  int _busStopsSig = 0;
  int _busLinesSig = 0;

  // Bus stop proximity notification
  final StreamController<Map<String, dynamic>> _busStopProximityController =
      StreamController<Map<String, dynamic>>.broadcast();
  Stream<Map<String, dynamic>> get busStopProximityStream =>
      _busStopProximityController.stream;

  // Track which buses have been notified for which stops (to avoid spam)
  final Map<String, Set<String>> _notifiedBusStops =
      {}; // busId -> Set of stopIds

  // Server-provided ETAs from WebSocket: busId -> {stopId -> etaMinutes}
  final Map<String, Map<String, int>> _serverEtaByBus = {};

  // Track last passed stop index for each bus (for search window optimization)
  final Map<String, int> _lastPassedStopIndex = {};

  // ETA smoothing: track smoothed speed for each bus (EMA - Exponential Moving Average)
  final Map<String, double> _smoothedSpeeds = {};

  // Position smoothing: track smoothed positions for smooth bus movement animation
  final Map<String, LatLng> _smoothedPositions = {};

  // ETA rate limiting: track previous ETA for each stop to prevent sudden jumps
  final Map<String, Map<String, int>> _previousEtas =
      {}; // busId -> {stopId -> eta}

  // Movement-based throttling for bus updates
  final Map<String, LatLng> _lastBusPositions = <String, LatLng>{};
  DateTime _lastBusEmit = DateTime.fromMillisecondsSinceEpoch(0);
  static const Duration _busEmitCooldown = Duration(
    milliseconds: 600,
  ); // Faster updates for smoother animation
  static const Duration _busEmitMaxInterval = Duration(seconds: 5);
  static const double _busMovementThresholdMeters =
      20.0; // Lower threshold for more responsive updates

  // --- 2. إضافة Getters للوصول الفوري للبيانات المخزنة ---
  //    هذا يسمح لأي شاشة بسؤال الخدمة عن آخر بيانات لديها.
  List<Bus> get buses => _buses;
  List<BusStop> get busStops => _busStops;
  List<BusLine> get busLines => _busLines;

  // Controllers and Streams (تبقى كما هي للتحديثات الحية)
  final StreamController<List<Bus>> _busController =
      StreamController.broadcast();
  final StreamController<List<BusStop>> _busStopsController =
      StreamController.broadcast();
  final StreamController<List<BusLine>> _busLinesController =
      StreamController.broadcast();

  Stream<List<Bus>> get busStream => _busController.stream;
  Stream<List<BusStop>> get busStopsStream => _busStopsController.stream;
  Stream<List<BusLine>> get busLinesStream => _busLinesController.stream;

  final String _apiUrl = AppConfig.baseUrl;

  // --- Staleness detection (remove buses that stopped sending updates) ---
  Timer? _stalenessTimer;
  final Duration _stalenessThreshold = const Duration(seconds: 45);
  final Duration _stalenessCheckInterval = const Duration(seconds: 3);
  // Debounce: require N consecutive stale checks before removal
  final Map<String, int> _staleCounters = {};
  static const int _staleCountThreshold =
      2; // Remove after 2 consecutive stale checks

  // --- WebSocket Configuration ---
  // لا نحتاج متغير منفصل لـ WebSocket URL لأننا نستخدمه مباشرة من AppConfig

  /// الاتصال بـ Secure WebSocket (wss://) للحصول على تحديثات مباشرة لمواقع الحافلات
  ///
  /// الاتصال: User app ↔ Server عبر WebSocket الآمن (wss://)
  /// المصادقة: Token-based authentication
  ///
  /// عند الاتصال بـ wss://:
  /// 1. تأكد من وجود شهادة SSL صحيحة على الخادم
  /// 2. في Debug mode: قد يتطلب تخطي التحقق من الشهادة (للـ self-signed certs)
  /// 3. في Release: يجب استخدام شهادة SSL صحيحة من جهة موثوقة
  void connectToWebSocket() {
    if (_isWebSocketConnected) {
      debugPrint('[WebSocket] Already connected');
      return;
    }

    try {
      final wsUrl = AppConfig.websocketUrl;
      debugPrint('[WebSocket] Connecting to $wsUrl');

      // بناء اتصال WebSocket آمن (wss://)
      final uri = Uri.parse(wsUrl);
      _channel = WebSocketChannel.connect(uri);
      _isWebSocketConnected = true;

      _webSocketSubscription = _channel!.stream.listen(
        (message) {
          debugPrint('[WebSocket] Raw message received: $message');
          _handleWebSocketMessage(message);
        },
        onError: (error) {
          debugPrint('[WebSocket] Error: $error');
          _isWebSocketConnected = false;
          _reconnectWebSocket();
        },
        onDone: () {
          debugPrint('[WebSocket] Connection closed');
          _isWebSocketConnected = false;
          _reconnectWebSocket();
        },
      );

      debugPrint('[WebSocket] Connected successfully to wss://');
    } catch (e) {
      debugPrint('[WebSocket] Connection failed: $e');
      _isWebSocketConnected = false;
      _reconnectWebSocket();
    }
  }

  /// معالجة الرسائل الواردة من WebSocket
  void _handleWebSocketMessage(dynamic message) {
    try {
      final decoded = json.decode(message);
      debugPrint('[WebSocket] Received: $decoded');

      if (decoded is! Map<String, dynamic>) {
        debugPrint('[WebSocket] Ignoring non-map payload');
        return;
      }

      // Backend sends {type: 'bus_location_update', data: {bus_id, latitude, longitude, ...}}
      // Extract the actual data from the nested structure
      final messageType = decoded['type'];
      final dynamic payload =
          decoded['data'] ?? decoded; // Support both formats

      if (payload is! Map<String, dynamic>) {
        debugPrint('[WebSocket] Ignoring payload without map data');
        return;
      }
      final Map<String, dynamic> data = payload;

      // Handle bus_inactive event from server (driver app stopped)
      if (messageType == 'bus_inactive') {
        final busId = data['bus_id']?.toString();
        if (busId != null) {
          _clearEtaForBus(busId);
          _removeBusById(busId);
          debugPrint(
            '[WebSocket] Received bus_inactive for bus $busId - removed from map',
          );
        }
        return;
      }

      if (messageType == 'bus_location_update' || data['bus_id'] != null) {
        // تحديث موقع الحافلة في القائمة
        final busId = data['bus_id']?.toString();
        final latitude = data['latitude'];
        final longitude = data['longitude'];
        final lineIdFromPayload = _extractLineId(data);
        final double? reportedSpeed = _parseSpeedValue(
          data['speed'] ?? data['current_speed'],
        );

        debugPrint(
          '[WebSocket] Processing update: busId=$busId, lat=$latitude, lon=$longitude',
        );
        debugPrint(
          '[WebSocket] Current buses in cache: ${_buses.length}, IDs: ${_buses.map((b) => b.id).join(", ")}',
        );

        if (busId != null && latitude != null && longitude != null) {
          // Reset stale counter for this bus (it's active)
          _staleCounters.remove(busId);

          // Capture server-provided ETAs (if present) for real-time stop updates
          _storeServerEtaFromPayload(busId, data);

          final busIndex = _buses.indexWhere((bus) => bus.id == busId);
          final newPosition = LatLng(
            (latitude as num).toDouble(),
            (longitude as num).toDouble(),
          );

          // Get current speed for smoothing calculations
          final currentSpeed =
              reportedSpeed ??
              (_buses.isNotEmpty && busIndex != -1
                  ? _buses[busIndex].currentSpeed
                  : 0);

          // === POSITION SMOOTHING: Apply EMA to position for smooth animation ===
          final smoothedPosition = _getSmoothedPosition(
            busId,
            newPosition,
            currentSpeed,
          );

          if (busIndex != -1) {
            // تحديث موقع الحافلة الموجودة
            // عند استلام موقع جديد = الباص نشط حتماً
            final String resolvedLineId =
                (lineIdFromPayload != null && lineIdFromPayload.isNotEmpty)
                ? lineIdFromPayload
                : _buses[busIndex].lineId;
            _buses[busIndex] = _buses[busIndex].copyWith(
              position:
                  smoothedPosition, // ← Use smoothed position instead of raw
              isActive: true,
              status: BusStatus.IN_SERVICE,
              lastUpdate: DateTime.now(),
              lineId: resolvedLineId,
              currentSpeed: reportedSpeed ?? _buses[busIndex].currentSpeed,
              driverName:
                  data['driver_name']?.toString() ??
                  _buses[busIndex].driverName,
            );
            debugPrint(
              '[WebSocket] Updated bus $busId to smoothed position (${smoothedPosition.latitude}, ${smoothedPosition.longitude})',
            );
          } else {
            // Auto-add new bus from WebSocket (wasn't in initial fetch)
            final newBus = Bus(
              id: busId,
              licensePlate: data['license_plate']?.toString() ?? 'Unknown',
              position:
                  smoothedPosition, // ← Use smoothed position for new bus too
              lineId: lineIdFromPayload ?? '',
              status: BusStatus.IN_SERVICE,
              isActive: true,
              lastUpdate: DateTime.now(),
              driverName: data['driver_name']?.toString(),
              currentSpeed: reportedSpeed ?? 0,
            );
            _buses.add(newBus);
            debugPrint('[WebSocket] Auto-added new bus $busId to cache');
          }

          // Force immediate emission for WebSocket updates (bypass throttling)
          _updateLastBusPositions(_buses);
          _lastBusEmit = DateTime.now();
          _busesSig = _hashList<Bus>(
            _buses,
            (b) => _hashValues([
              b.id.hashCode,
              (b.position.latitude * 10000).round(),
              (b.position.longitude * 10000).round(),
              b.lineId.hashCode,
              b.status.index,
            ]),
          );
          _busController.add(List<Bus>.unmodifiable(_buses));

          // Check if bus is near any stops
          _checkBusStopProximity(busId, newPosition);
        }
      }
    } catch (e) {
      debugPrint('[WebSocket] Error parsing message: $e');
    }
  }

  String? _extractLineId(Map<String, dynamic> data) {
    final rawLineId =
        data['line_id'] ?? data['bus_line_id'] ?? data['route_id'];
    if (rawLineId == null) {
      return null;
    }
    final value = rawLineId.toString().trim();
    return value.isEmpty ? null : value;
  }

  double? _parseSpeedValue(dynamic value) {
    if (value == null) {
      return null;
    }
    if (value is num) {
      return value.toDouble();
    }
    if (value is String) {
      return double.tryParse(value);
    }
    return null;
  }

  int? _normalizeEtaMinutes(dynamic minutesValue, dynamic secondsValue) {
    int? minutes;
    if (minutesValue is num && minutesValue.isFinite) {
      minutes = minutesValue.ceil();
    } else if (minutesValue is String) {
      final parsed = double.tryParse(minutesValue);
      if (parsed != null && parsed.isFinite) {
        minutes = parsed.ceil();
      }
    }

    if (minutes == null && secondsValue != null) {
      double? seconds;
      if (secondsValue is num && secondsValue.isFinite) {
        seconds = secondsValue.toDouble();
      } else if (secondsValue is String) {
        seconds = double.tryParse(secondsValue);
      }
      if (seconds != null && seconds.isFinite) {
        minutes = (seconds / 60).ceil();
      }
    }

    return minutes;
  }

  void _storeServerEtaFromPayload(String busId, Map<String, dynamic> data) {
    final dynamic container = data['eta'] is Map<String, dynamic>
        ? data['eta']
        : data;
    if (container is! Map<String, dynamic>) {
      _serverEtaByBus.remove(busId);
      return;
    }

    final dynamic etaList = container['eta_to_each_stop'];
    if (etaList is! List) {
      _serverEtaByBus.remove(busId);
      return;
    }

    final Map<String, int> etaByStop = {};
    for (final entry in etaList) {
      if (entry is Map) {
        final stopId = entry['stop_id']?.toString();
        if (stopId == null || stopId.isEmpty) continue;

        final minutes = _normalizeEtaMinutes(
          entry['eta_minutes'],
          entry['eta_seconds'],
        );
        if (minutes != null) {
          etaByStop[stopId] = minutes;
        }
      }
    }

    if (etaByStop.isNotEmpty) {
      _serverEtaByBus[busId] = etaByStop;
    } else {
      _serverEtaByBus.remove(busId);
    }
  }

  void _clearEtaForBus(String busId) {
    _serverEtaByBus.remove(busId);
  }

  /// Check if bus is near any stops and notify
  void _checkBusStopProximity(String busId, LatLng busPosition) {
    const double proximityThreshold = 15.0; // 15 meters

    // Initialize notification tracking for this bus if not exists
    _notifiedBusStops.putIfAbsent(busId, () => <String>{});

    // Check each stop
    for (final stop in _busStops) {
      final distance = Geolocator.distanceBetween(
        busPosition.latitude,
        busPosition.longitude,
        stop.position.latitude,
        stop.position.longitude,
      );

      if (distance <= proximityThreshold) {
        // Bus is near this stop
        if (!_notifiedBusStops[busId]!.contains(stop.id)) {
          // Haven't notified for this stop yet
          _notifiedBusStops[busId]!.add(stop.id);

          // Emit notification event
          _busStopProximityController.add({
            'busId': busId,
            'stopId': stop.id,
            'stopName': stop.name,
            'distance': distance,
            'message': 'الحافلة على المحطة: ${stop.name}',
          });

          debugPrint(
            '[Proximity] Bus $busId is at stop ${stop.name} (${distance.toStringAsFixed(1)}m)',
          );
        }
      } else {
        // Bus moved away from this stop, allow re-notification
        _notifiedBusStops[busId]?.remove(stop.id);
      }
    }
  }

  /// إعادة الاتصال بـ WebSocket بعد فترة انتظار
  void _reconnectWebSocket() {
    Future.delayed(const Duration(seconds: 5), () {
      if (!_isWebSocketConnected) {
        debugPrint('[WebSocket] Attempting to reconnect...');
        connectToWebSocket();
      }
    });
  }

  /// قطع الاتصال بـ WebSocket
  void disconnectWebSocket() {
    debugPrint('[WebSocket] Disconnecting...');
    _webSocketSubscription?.cancel();
    _channel?.sink.close();
    _isWebSocketConnected = false;
  }

  // الدالة الرئيسية الذكية (تبقى كما هي)
  Future<void> fetchInitialData() async {
    debugPrint(
      '[TrackingService] ⚡ fetchInitialData() started, useMockData=$_useMockData',
    );
    if (_useMockData) {
      debugPrint('[log] Using Mock Data mode. Loading all fake data...');
      await _loadMockData();
    } else {
      debugPrint(
        '[log] Using Real Data mode. Fetching all data from server...',
      );
      await _loadRealDataFromServer();
      // الاتصال بـ WebSocket للحصول على تحديثات مباشرة
      connectToWebSocket();
      // Start periodic staleness checks to remove buses that stopped reporting
      _startStalenessTimer();
    }
    debugPrint('[TrackingService] ✅ fetchInitialData() completed');
  }

  // دالة البيانات الوهمية (تم تحديثها لتعبئة الذاكرة)
  Future<void> _loadMockData() async {
    await Future.delayed(const Duration(seconds: 1));

    // --- 3. تخزين البيانات في الذاكرة المؤقتة (Cache) ---
    _busStops.clear(); // مسح البيانات القديمة قبل إضافة الجديدة
    _busStops.addAll(MockDataProvider.getMockStops());

    _buses.clear();
    _buses.addAll(MockDataProvider.getMockBuses());

    _busLines.clear();
    _busLines.addAll(MockDataProvider.getMockBusLines());

    // --- 4. بث البيانات عبر الـ Streams كما كان ---
    _emitBusStopsIfChanged();
    _emitBusesIfChanged();
    _emitBusLinesIfChanged();

    debugPrint('[log] Mock data cached and broadcasted successfully.');
  }

  // دالة البيانات الحقيقية (تم تحديثها لتعبئة الذاكرة)
  Future<void> _loadRealDataFromServer() async {
    debugPrint('[API] 🔍 Starting to load data from server: $_apiUrl');
    try {
      // إعداد Headers مع Token للمصادقة
      final headers = {
        'Content-Type': 'application/json',
        'Authorization': 'Token ${AppConfig.authToken}',
        'ngrok-skip-browser-warning': 'true', // Required for ngrok
      };

      debugPrint(
        '[API] Headers prepared with token: ${AppConfig.authToken.substring(0, 10)}...',
      );

      // Timeout for API requests to prevent hanging
      const timeout = Duration(seconds: 20);

      debugPrint('[API] 📍 Fetching bus stops...');
      final stopsResponse = await http
          .get(Uri.parse('$_apiUrl/api/bus-stops/'), headers: headers)
          .timeout(
            timeout,
            onTimeout: () {
              throw Exception('Request timeout - bus stops');
            },
          );
      debugPrint('[API] Bus stops response: ${stopsResponse.statusCode}');
      if (stopsResponse.statusCode == 200) {
        final List<dynamic> stopsJson = json.decode(stopsResponse.body);
        final List<BusStop> stops = stopsJson
            .map((json) => BusStop.fromJson(json))
            .toList();
        _busStops.clear();
        _busStops.addAll(stops);
        _emitBusStopsIfChanged();
        debugPrint('[API] ✅ Loaded ${stops.length} bus stops');
      } else {
        throw Exception(
          'Failed to load bus stops: ${stopsResponse.statusCode}',
        );
      }

      // جلب الباصات - API يرجع is_active لكل باص
      // Fetch buses - API returns is_active for each bus
      debugPrint('[API] 🚌 Fetching buses...');
      final busesResponse = await http
          .get(Uri.parse('$_apiUrl/api/buses/'), headers: headers)
          .timeout(
            timeout,
            onTimeout: () {
              throw Exception('Request timeout - buses');
            },
          );
      debugPrint('[API] Buses response: ${busesResponse.statusCode}');
      if (busesResponse.statusCode == 200) {
        final List<dynamic> busesJson = json.decode(busesResponse.body);
        // عرض فقط الباصات النشطة (تطبيق السائق شغال)
        final List<Bus> allBuses = busesJson
            .map((json) => Bus.fromJson(json))
            .toList();
        final List<Bus> activeBuses = allBuses
            .where((bus) => bus.isActive)
            .toList();
        _buses.clear();
        _buses.addAll(activeBuses);
        _emitBusesIfChanged();
        debugPrint(
          '[API] ✅ Loaded ${activeBuses.length} active buses (${allBuses.length} total)',
        );
      } else {
        throw Exception('Failed to load buses: ${busesResponse.statusCode}');
      }

      debugPrint('[API] 🛣️ Fetching bus lines...');
      final linesResponse = await http
          .get(Uri.parse('$_apiUrl/api/bus-lines/'), headers: headers)
          .timeout(
            timeout,
            onTimeout: () {
              throw Exception('Request timeout - bus lines');
            },
          );
      debugPrint('[API] Bus lines response: ${linesResponse.statusCode}');
      if (linesResponse.statusCode == 200) {
        final List<dynamic> linesJson = json.decode(linesResponse.body);
        final List<BusLine> lines = linesJson
            .map((json) => BusLine.fromJson(json))
            .toList();
        _busLines.clear();
        _busLines.addAll(lines);
        _emitBusLinesIfChanged();
        debugPrint('[API] ✅ Loaded ${lines.length} bus lines');
      } else {
        throw Exception(
          'Failed to load bus lines: ${linesResponse.statusCode}',
        );
      }

      debugPrint(
        '[API] ✅ Successfully loaded all data from server with authentication',
      );
    } catch (e) {
      debugPrint('[API] ❌ Error loading data: $e');
      _busStopsController.addError('Failed to fetch stops: $e');
      _busController.addError('Failed to fetch buses: $e');
      _busLinesController.addError('Failed to fetch lines: $e');
    }
  }

  // دالة dispose (تبقى كما هي)
  void dispose() {
    disconnectWebSocket();
    _stopStalenessTimer();
    _busController.close();
    _busStopsController.close();
    _busLinesController.close();
    _busStopProximityController.close();
    debugPrint('[log] TrackingService disposed and all streams closed.');
  }

  // --- Staleness timer control ---
  void _startStalenessTimer() {
    _stalenessTimer ??= Timer.periodic(_stalenessCheckInterval, (_) {
      try {
        _removeStaleBuses();
      } catch (e) {
        debugPrint('[Staleness] Error during stale check: $e');
      }
    });
    debugPrint(
      '[Staleness] Started staleness timer (${_stalenessCheckInterval.inSeconds}s)',
    );
  }

  void _stopStalenessTimer() {
    _stalenessTimer?.cancel();
    _stalenessTimer = null;
    debugPrint('[Staleness] Stopped staleness timer');
  }

  void _removeStaleBuses() {
    if (_buses.isEmpty) return;

    final now = DateTime.now();
    final List<String> toRemove = [];

    // Check each bus for staleness with debounce
    for (final bus in _buses) {
      final isStale =
          bus.lastUpdate == null ||
          now.difference(bus.lastUpdate!).compareTo(_stalenessThreshold) > 0;

      if (isStale) {
        // Increment stale counter
        _staleCounters[bus.id] = (_staleCounters[bus.id] ?? 0) + 1;
        debugPrint(
          '[Staleness] Bus ${bus.id} stale count: ${_staleCounters[bus.id]}/$_staleCountThreshold',
        );

        // Only remove if exceeded threshold
        if (_staleCounters[bus.id]! >= _staleCountThreshold) {
          toRemove.add(bus.id);
        }
      } else {
        // Reset counter if bus is fresh
        _staleCounters.remove(bus.id);
      }
    }

    if (toRemove.isNotEmpty) {
      _buses.removeWhere((b) => toRemove.contains(b.id));
      // Clean up counters for removed buses
      for (final id in toRemove) {
        _staleCounters.remove(id);
        _clearEtaForBus(id);
      }

      // Clean up ETA smoothing data
      _cleanupOldEtaData();

      // Force immediate emission so UI updates to remove stale buses
      _lastBusEmit = DateTime.fromMillisecondsSinceEpoch(0);
      _busesSig = _hashList<Bus>(
        _buses,
        (b) => _hashValues([
          b.id.hashCode,
          (b.position.latitude * 10000).round(),
          (b.position.longitude * 10000).round(),
          b.lineId.hashCode,
          b.status.index,
        ]),
      );
      _busController.add(List<Bus>.unmodifiable(_buses));
      debugPrint(
        '[Staleness] Removed ${toRemove.length} stale buses (${toRemove.join(", ")}); ${_buses.length} remain',
      );
    }
  }

  /// Remove a specific bus by ID (used for bus_inactive events)
  void _removeBusById(String busId) {
    final removed = _buses.any((b) => b.id == busId);
    if (removed) {
      _buses.removeWhere((b) => b.id == busId);
      _staleCounters.remove(busId);
      _clearEtaForBus(busId);

      // Force immediate emission
      _lastBusEmit = DateTime.fromMillisecondsSinceEpoch(0);
      _busesSig = _hashList<Bus>(
        _buses,
        (b) => _hashValues([
          b.id.hashCode,
          (b.position.latitude * 10000).round(),
          (b.position.longitude * 10000).round(),
          b.lineId.hashCode,
          b.status.index,
        ]),
      );
      _busController.add(List<Bus>.unmodifiable(_buses));
      debugPrint('[RemoveBus] Removed bus $busId; ${_buses.length} remain');
    }
  }

  // --- Helpers: emit only when content changed (cheap signatures) ---
  void _emitBusesIfChanged() {
    // Higher precision to detect smaller movements (~11m per 1e-4 deg latitude)
    final sig = _hashList<Bus>(
      _buses,
      (b) => _hashValues([
        b.id.hashCode,
        (b.position.latitude * 10000).round(),
        (b.position.longitude * 10000).round(),
        b.lineId.hashCode,
        b.status.index,
      ]),
    );

    final now = DateTime.now();
    final cooldownOk = now.difference(_lastBusEmit) >= _busEmitCooldown;
    final maxMove = _computeMaxFleetMovementMeters(_buses);
    final movedSignificantly = maxMove >= _busMovementThresholdMeters;
    final maxIntervalElapsed =
        now.difference(_lastBusEmit) >= _busEmitMaxInterval;

    // Only emit if content changed and either we moved enough, cooldown passed, or a safety interval elapsed
    if (sig != _busesSig &&
        cooldownOk &&
        (movedSignificantly || maxIntervalElapsed)) {
      _busesSig = sig;
      _lastBusEmit = now;
      _updateLastBusPositions(_buses);
      _busController.add(List<Bus>.unmodifiable(_buses));
    }
  }

  void _emitBusStopsIfChanged() {
    final sig = _hashList<BusStop>(
      _busStops,
      (s) => _hashValues([
        s.id.hashCode,
        (s.latitude * 10000).round(),
        (s.longitude * 10000).round(),
        s.name.hashCode,
      ]),
    );
    if (sig != _busStopsSig) {
      _busStopsSig = sig;
      _busStopsController.add(List<BusStop>.unmodifiable(_busStops));
    }
  }

  void _emitBusLinesIfChanged() {
    final sig = _hashList<BusLine>(
      _busLines,
      (l) =>
          _hashValues([l.id.hashCode, l.name.hashCode, l.description.hashCode]),
    );
    if (sig != _busLinesSig) {
      _busLinesSig = sig;
      _busLinesController.add(List<BusLine>.unmodifiable(_busLines));
    }
  }

  int _hashList<T>(List<T> items, int Function(T) itemHash) {
    var hash = items.length;
    for (final item in items) {
      hash = _combine(hash, itemHash(item));
    }
    return _finish(hash);
  }

  int _hashValues(List<Object?> values) {
    var hash = 0;
    for (final v in values) {
      hash = _combine(hash, v?.hashCode ?? 0);
    }
    return _finish(hash);
  }

  int _combine(int hash, int value) {
    hash = 0x1fffffff & (hash + value);
    hash = 0x1fffffff & (hash + ((0x0007ffff & hash) << 10));
    return hash ^ (hash >> 6);
  }

  int _finish(int hash) {
    hash = 0x1fffffff & (hash + ((0x03ffffff & hash) << 3));
    hash = hash ^ (hash >> 11);
    return 0x1fffffff & (hash + ((0x00003fff & hash) << 15));
  }

  // --- Movement helpers ---
  double _computeMaxFleetMovementMeters(List<Bus> buses) {
    double maxMeters = 0.0;
    for (final b in buses) {
      final prev = _lastBusPositions[b.id];
      if (prev == null) {
        // First time seeing this bus; treat as moved to allow initial emission
        maxMeters = _busMovementThresholdMeters;
        continue;
      }
      final meters = _distanceMetersApprox(prev, b.position);
      if (meters > maxMeters) maxMeters = meters;
    }
    return maxMeters;
  }

  void _updateLastBusPositions(List<Bus> buses) {
    for (final b in buses) {
      _lastBusPositions[b.id] = b.position;
    }
  }

  // Haversine approximation to avoid extra deps in service layer
  double _distanceMetersApprox(LatLng a, LatLng b) {
    const double R = 6371000.0; // meters
    final double dLat = _deg2rad(b.latitude - a.latitude);
    final double dLon = _deg2rad(b.longitude - a.longitude);
    final double lat1 = _deg2rad(a.latitude);
    final double lat2 = _deg2rad(b.latitude);
    final double s =
        (math.sin(dLat / 2) * math.sin(dLat / 2)) +
        (math.sin(dLon / 2) * math.sin(dLon / 2)) *
            math.cos(lat1) *
            math.cos(lat2);
    final double c = 2 * math.atan2(math.sqrt(s), math.sqrt(1 - s));
    return R * c;
  }

  double _deg2rad(double deg) => deg * (3.141592653589793 / 180.0);

  /// Calculate bearing (direction) from one point to another in degrees (0-360)
  /// Returns the compass direction from 'from' position to 'to' position
  double _calculateBearing(LatLng from, LatLng to) {
    final lat1 = _deg2rad(from.latitude);
    final lat2 = _deg2rad(to.latitude);
    final dLon = _deg2rad(to.longitude - from.longitude);

    final y = math.sin(dLon) * math.cos(lat2);
    final x =
        math.cos(lat1) * math.sin(lat2) -
        math.sin(lat1) * math.cos(lat2) * math.cos(dLon);

    final bearing = math.atan2(y, x) * 180 / math.pi;
    return (bearing + 360) % 360; // Normalize to 0-360
  }

  /// Calculate angular difference between two bearings (0-180 degrees)
  double _bearingDifference(double bearing1, double bearing2) {
    final diff = (bearing1 - bearing2).abs() % 360;
    return diff > 180 ? 360 - diff : diff;
  }

  /// Get smoothed position using Exponential Moving Average (EMA)
  /// This creates smooth movement animation by interpolating between positions
  LatLng _getSmoothedPosition(
    String busId,
    LatLng newPosition,
    double currentSpeed,
  ) {
    final previousSmoothed = _smoothedPositions[busId];

    if (previousSmoothed == null) {
      // First time seeing this bus - use actual position
      _smoothedPositions[busId] = newPosition;
      debugPrint('[Position-Smoothing] Bus $busId: initial position');
      return newPosition;
    }

    // Check if this is a GPS jump (distance > 200m)
    final jumpDistance = Geolocator.distanceBetween(
      previousSmoothed.latitude,
      previousSmoothed.longitude,
      newPosition.latitude,
      newPosition.longitude,
    );

    if (jumpDistance > 200) {
      // Large jump - likely GPS error, teleport immediately
      _smoothedPositions[busId] = newPosition;
      debugPrint(
        '[Position-Smoothing] Bus $busId: GPS jump (${jumpDistance.toStringAsFixed(0)}m) - teleporting',
      );
      return newPosition;
    }

    // Dynamic alpha based on speed and distance:
    // - High speed = more responsive (alpha 0.4)
    // - Low speed = more smoothing (alpha 0.2)
    // - Very close to target = jump to exact position
    double alpha;

    if (jumpDistance < 5) {
      // Very close - snap to exact position
      alpha = 1.0;
    } else if (currentSpeed > 40) {
      alpha = 0.4; // Fast moving bus - more responsive
    } else if (currentSpeed > 20) {
      alpha = 0.3; // Medium speed
    } else {
      alpha = 0.2; // Slow or stationary - smooth movement
    }

    // EMA formula for position
    final smoothedLat =
        (alpha * newPosition.latitude) +
        ((1 - alpha) * previousSmoothed.latitude);
    final smoothedLng =
        (alpha * newPosition.longitude) +
        ((1 - alpha) * previousSmoothed.longitude);

    final smoothed = LatLng(smoothedLat, smoothedLng);
    _smoothedPositions[busId] = smoothed;

    debugPrint(
      '[Position-Smoothing] Bus $busId: jump=${jumpDistance.toStringAsFixed(1)}m, '
      'speed=${currentSpeed.toStringAsFixed(1)} km/h, α=$alpha',
    );

    return smoothed;
  }

  /// Get smoothed speed for a bus using Exponential Moving Average (EMA)
  /// This prevents sudden jumps in ETA calculations when speed changes
  double _getSmoothedSpeed(String busId, double currentSpeed) {
    // Special case: bus is completely stopped - immediate response
    if (currentSpeed < 1.0) {
      _smoothedSpeeds[busId] = 0.0;
      return 0.0;
    }

    // Get previous smoothed speed or initialize with current speed
    final previousSmoothed = _smoothedSpeeds[busId];

    if (previousSmoothed == null) {
      // First time seeing this bus - start with current speed
      _smoothedSpeeds[busId] = currentSpeed;
      debugPrint(
        '[ETA-Smoothing] Bus $busId: initial speed ${currentSpeed.toStringAsFixed(1)} km/h',
      );
      return currentSpeed;
    }

    // Dynamic alpha based on current speed:
    // - Higher speed = more responsive (alpha 0.3)
    // - Lower speed = more smoothing (alpha 0.2)
    final double alpha = currentSpeed > 50 ? 0.3 : 0.2;

    // EMA formula: smoothed = (alpha × current) + ((1 - alpha) × previous)
    final smoothed = (alpha * currentSpeed) + ((1 - alpha) * previousSmoothed);
    _smoothedSpeeds[busId] = smoothed;

    debugPrint(
      '[ETA-Smoothing] Bus $busId: current=${currentSpeed.toStringAsFixed(1)} km/h, '
      'smoothed=${smoothed.toStringAsFixed(1)} km/h (α=$alpha)',
    );

    return smoothed;
  }

  /// Apply rate limiting to ETA to prevent sudden large changes
  int _applyRateLimiting(
    String busId,
    String stopId,
    int newEta,
    double currentSpeed,
  ) {
    // Get previous ETA for this specific stop
    final stopEtas = _previousEtas[busId];
    if (stopEtas == null) {
      // First time calculating ETA for this bus
      _previousEtas[busId] = {stopId: newEta};
      return newEta;
    }

    final previousEta = stopEtas[stopId];
    if (previousEta == null) {
      // First time calculating ETA for this stop
      stopEtas[stopId] = newEta;
      return newEta;
    }

    // Dynamic max change based on speed:
    // - High speed (>40 km/h) = allow ±2 minutes change
    // - Normal/low speed = allow ±1 minute change
    final int maxChange = currentSpeed > 40 ? 2 : 1;

    final int change = newEta - previousEta;

    // Check if change exceeds limit
    if (change.abs() > maxChange) {
      // Limit the change
      final limitedEta = previousEta + (change > 0 ? maxChange : -maxChange);
      stopEtas[stopId] = limitedEta;

      debugPrint(
        '[ETA-RateLimit] Bus $busId, Stop $stopId: '
        'new=$newEta, prev=$previousEta, limited=$limitedEta (max±$maxChange min)',
      );

      return limitedEta;
    } else {
      // Change is within acceptable range
      stopEtas[stopId] = newEta;
      return newEta;
    }
  }

  /// Clean up old ETA data for buses that are no longer active
  void _cleanupOldEtaData() {
    final activeBusIds = _buses.map((b) => b.id).toSet();

    // Remove smoothed speeds for inactive buses
    _smoothedSpeeds.removeWhere((busId, _) => !activeBusIds.contains(busId));

    // Remove smoothed positions for inactive buses
    _smoothedPositions.removeWhere((busId, _) => !activeBusIds.contains(busId));

    // Remove previous ETAs for inactive buses
    _previousEtas.removeWhere((busId, _) => !activeBusIds.contains(busId));
  }

  /// Calculate upcoming stops for a specific bus
  /// Returns list of upcoming stops with estimated arrival times
  BusStopInfo? getUpcomingStops(String busId) {
    try {
      // Find the bus
      final busIndex = _buses.indexWhere((b) => b.id == busId);
      if (busIndex == -1) {
        debugPrint('[UpcomingStops] Bus $busId not found');
        return null;
      }
      final bus = _buses[busIndex];

      // Find the bus line
      final lineIndex = _busLines.indexWhere((line) => line.id == bus.lineId);
      if (lineIndex == -1) {
        debugPrint('[UpcomingStops] Bus line ${bus.lineId} not found');
        return null;
      }
      final busLine = _busLines[lineIndex];
      final serverEtaForBus = _serverEtaByBus[busId];

      // Use ordered stops if available, otherwise fall back to regular stops
      final useOrderedStops = busLine.orderedStops.isNotEmpty;
      final stopsToUse = useOrderedStops
          ? busLine.orderedStops
                .map(
                  (ls) => BusStop(
                    id: ls.stopId,
                    name: ls.stopName,
                    latitude: ls.latitude,
                    longitude: ls.longitude,
                  ),
                )
                .toList()
          : (busLine.stops.isEmpty ? _busStops : busLine.stops);

      if (stopsToUse.isEmpty) {
        debugPrint('[UpcomingStops] No stops available');
        return null;
      }

      debugPrint(
        '[UpcomingStops] Processing ${stopsToUse.length} stops for bus $busId (ordered: $useOrderedStops)',
      );

      // === HYBRID SOLUTION: Window + Bearing + Ordered Stops ===

      // Get bus speed first (will be used throughout)
      final double busSpeedKmh = bus.currentSpeed;

      // Step 1: Determine search window size based on bus speed
      final int searchWindowSize = busSpeedKmh > 50
          ? 8
          : (busSpeedKmh > 20 ? 5 : 3);
      debugPrint(
        '[UpcomingStops] Search window size: $searchWindowSize (speed: ${busSpeedKmh.toStringAsFixed(1)} km/h)',
      );

      // Step 2: Get last passed stop index or initialize it
      final int? lastPassedIndex = _lastPassedStopIndex[busId];

      // Step 3: Build search window (limited set of stops to check)
      List<int> searchIndices = [];

      if (lastPassedIndex != null &&
          lastPassedIndex >= 0 &&
          lastPassedIndex < stopsToUse.length) {
        // Search in next N stops after last passed stop
        for (int offset = 1; offset <= searchWindowSize; offset++) {
          final idx = (lastPassedIndex + offset) % stopsToUse.length;
          searchIndices.add(idx);
        }
        debugPrint(
          '[UpcomingStops] Window based on last stop #$lastPassedIndex: $searchIndices',
        );
      } else {
        // First time or unknown - search all stops (fallback to original behavior)
        searchIndices = List.generate(stopsToUse.length, (i) => i);
        debugPrint(
          '[UpcomingStops] First run - searching all ${searchIndices.length} stops',
        );
      }

      // Step 4: Calculate bus movement bearing (if moving)
      double? busBearing;
      final previousPosition = _lastBusPositions[busId];
      if (previousPosition != null && busSpeedKmh >= 5.0) {
        busBearing = _calculateBearing(previousPosition, bus.position);
        debugPrint(
          '[UpcomingStops] Bus bearing: ${busBearing.toStringAsFixed(1)}° (moving)',
        );
      } else {
        debugPrint(
          '[UpcomingStops] Bus stationary or no previous position - skipping bearing filter',
        );
      }

      // Step 5: Find best stop in search window
      int nearestIndex = 0;
      double nearestDistance = double.infinity;
      double bestScore = double.infinity;
      String selectionReason = 'default';

      for (final i in searchIndices) {
        final stop = stopsToUse[i];
        final distance = Geolocator.distanceBetween(
          bus.position.latitude,
          bus.position.longitude,
          stop.position.latitude,
          stop.position.longitude,
        );

        // Calculate score based on distance and bearing
        double score = distance;

        // Apply bearing filter if bus is moving
        if (busBearing != null) {
          final stopBearing = _calculateBearing(bus.position, stop.position);
          final bearingDiff = _bearingDifference(busBearing, stopBearing);

          // Heavily penalize stops behind the bus (>90° difference)
          if (bearingDiff > 90) {
            score += 10000; // Make backward stops very unlikely
            debugPrint(
              '[UpcomingStops]   Stop #$i: ${stop.name} - BEHIND (bearing diff: ${bearingDiff.toStringAsFixed(1)}°)',
            );
          } else {
            // Small bonus for stops more aligned with movement direction
            score +=
                bearingDiff * 2; // Add up to 180m penalty for sideways stops
            debugPrint(
              '[UpcomingStops]   Stop #$i: ${stop.name} - dist: ${distance.toStringAsFixed(0)}m, bearing diff: ${bearingDiff.toStringAsFixed(1)}°, score: ${score.toStringAsFixed(0)}',
            );
          }
        } else {
          debugPrint(
            '[UpcomingStops]   Stop #$i: ${stop.name} - dist: ${distance.toStringAsFixed(0)}m (no bearing)',
          );
        }

        // Select stop with best score
        if (score < bestScore) {
          bestScore = score;
          nearestDistance = distance;
          nearestIndex = i;
          selectionReason = busBearing != null
              ? 'bearing+distance'
              : 'distance-only';
        }
      }

      // Step 6: Validation - check if result is reasonable
      if (nearestDistance > 500) {
        debugPrint(
          '[UpcomingStops] ⚠️ Selected stop is >500m away! Expanding search...',
        );
        // Fallback: search all stops if window result seems wrong
        for (int i = 0; i < stopsToUse.length; i++) {
          if (searchIndices.contains(i)) continue; // Skip already checked stops

          final stop = stopsToUse[i];
          final distance = Geolocator.distanceBetween(
            bus.position.latitude,
            bus.position.longitude,
            stop.position.latitude,
            stop.position.longitude,
          );

          if (distance < nearestDistance) {
            nearestDistance = distance;
            nearestIndex = i;
            selectionReason = 'fallback-all-stops';
            debugPrint(
              '[UpcomingStops]   Fallback found closer stop #$i: ${stop.name} at ${distance.toStringAsFixed(0)}m',
            );
          }
        }
      }

      // Step 7: Update last passed stop index for next iteration
      _lastPassedStopIndex[busId] = nearestIndex;

      debugPrint(
        '[UpcomingStops] ✓ Selected stop #$nearestIndex: ${stopsToUse[nearestIndex].name} '
        '(dist: ${nearestDistance.toStringAsFixed(0)}m, reason: $selectionReason)',
      );

      // Build a circular sequence starting from the nearest stop to keep the route order
      final List<BusStop> orderedUpcoming = [
        ...stopsToUse.sublist(nearestIndex),
        ...stopsToUse.sublist(0, nearestIndex),
      ];

      // Prepare passed stops (those before nearestIndex in the original order)
      final List<UpcomingStop> passedStops = stopsToUse
          .sublist(0, nearestIndex)
          .map((stop) {
            final originalIndex = stopsToUse.indexOf(stop);
            return UpcomingStop(
              stop: stop,
              estimatedTimeMinutes: -1,
              distanceMeters: 0,
              stopIndex: originalIndex,
              isPassed: true,
            );
          })
          .toList();

      // Calculate cumulative distance along the line (circular) to keep ETA monotonic
      // (busSpeedKmh already declared above)

      // === SPEED SMOOTHING: Use EMA to prevent sudden ETA jumps ===
      final double smoothedSpeedKmh = _getSmoothedSpeed(busId, busSpeedKmh);
      final double speedMps = smoothedSpeedKmh * 1000 / 3600;
      double runningDistance = 0;

      // Get the estimated total line time for circular calculations
      final totalLineStops = busLine.orderedStops.length;
      final lastStopTime = totalLineStops > 0
          ? busLine.orderedStops
                .map((ls) => ls.estimatedMinutesFromStart)
                .reduce((a, b) => a > b ? a : b)
          : 0;

      final List<UpcomingStop> upcomingStops = [];
      for (int i = 0; i < orderedUpcoming.length; i++) {
        final stop = orderedUpcoming[i];

        if (i == 0) {
          // distance from bus to the first upcoming stop
          runningDistance = Geolocator.distanceBetween(
            bus.position.latitude,
            bus.position.longitude,
            stop.position.latitude,
            stop.position.longitude,
          );
        } else {
          final prevStop = orderedUpcoming[i - 1];
          runningDistance += Geolocator.distanceBetween(
            prevStop.position.latitude,
            prevStop.position.longitude,
            stop.position.latitude,
            stop.position.longitude,
          );
        }

        // Calculate estimated time with circular route logic
        int estimatedMinutes;
        final String stopIdKey = stop.id.toString();
        final int? serverEtaMinutes = serverEtaForBus?[stopIdKey];

        if (serverEtaMinutes != null) {
          // Use real-time ETA pushed by the server over WebSocket
          estimatedMinutes = serverEtaMinutes;
        } else if (smoothedSpeedKmh < 1.0) {
          // Bus is stopped - immediate response (bypass smoothing)
          estimatedMinutes = -1; // الباص متوقف
        } else {
          // Calculate time based on distance and speed, plus circular route logic
          if (i < (stopsToUse.length - nearestIndex)) {
            // Still in first part of circular route (normal calculation)
            estimatedMinutes = (runningDistance / speedMps / 60).ceil();
          } else {
            // We've wrapped around - add full route time
            final baseTime = (runningDistance / speedMps / 60);
            final wrapAroundAddition = (i >= (stopsToUse.length - nearestIndex))
                ? ((totalLineStops > 0)
                      ? (lastStopTime * 0.8)
                      : 30) // Add ~80% of total route time
                : 0;
            estimatedMinutes = (baseTime + wrapAroundAddition).ceil();
          }

          // Ensure minimum time difference between sequential stops
          if (i > 0 && upcomingStops.isNotEmpty) {
            final prevEta = upcomingStops.last.estimatedTimeMinutes;
            if (prevEta > 0 && estimatedMinutes <= prevEta) {
              estimatedMinutes = prevEta + 3; // Minimum 3 minutes between stops
            }
          }

          // === RATE LIMITING: Prevent sudden large changes in ETA ===
          if (estimatedMinutes > 0) {
            estimatedMinutes = _applyRateLimiting(
              busId,
              stop.id.toString(),
              estimatedMinutes,
              smoothedSpeedKmh,
            );
          }
        }

        final originalIndex = (nearestIndex + i) % stopsToUse.length;
        upcomingStops.add(
          UpcomingStop(
            stop: stop,
            estimatedTimeMinutes: estimatedMinutes,
            distanceMeters: runningDistance,
            stopIndex: originalIndex,
            isPassed: false,
          ),
        );
      }

      debugPrint(
        '[UpcomingStops] Found ${upcomingStops.length} upcoming stops, ${passedStops.length} passed (circular order preserved)',
      );

      return BusStopInfo(
        busId: bus.id,
        busLicensePlate: bus.licensePlate,
        lineName: busLine.name,
        upcomingStops: upcomingStops,
        passedStops: passedStops,
      );
    } catch (e) {
      debugPrint('[UpcomingStops] Error: $e');
      return null;
    }
  }
}
