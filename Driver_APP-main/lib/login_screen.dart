import 'dart:io';

import 'package:device_info_plus/device_info_plus.dart';
import 'package:driver_app/services/api_service.dart';
import 'package:flutter/material.dart';
import 'package:flutter_background_service/flutter_background_service.dart';
import 'package:flutter_dotenv/flutter_dotenv.dart';
import 'package:geolocator/geolocator.dart';
import 'package:driver_app/map_screen.dart';
import 'package:permission_handler/permission_handler.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:flutter/services.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final TextEditingController _busNumberController = TextEditingController();
  final TextEditingController _driverCodeController = TextEditingController();
  bool _isLoading = false;
  final ApiService _apiService = ApiService();

  @override
  void initState() {
    super.initState();
    _requestPermissions();
  }

  Future<void> _requestPermissions() async {
    await Permission.location.request();
    await Permission.notification.request();
  }

  Future<bool> _handleGpsService() async {
    bool isGpsEnabled = await Geolocator.isLocationServiceEnabled();
    if (!isGpsEnabled) {
      if (mounted) {
        await showDialog(
          context: context,
          builder: (BuildContext context) => AlertDialog(
            title: const Text('خدمة الموقع غير مفعلة'),
            content:
                const Text('يرجى تفعيل خدمة تحديد المواقع (GPS) لبدء التتبع.'),
            actions: <Widget>[
              TextButton(
                child: const Text('إلغاء'),
                onPressed: () => Navigator.of(context).pop(),
              ),
              TextButton(
                child: const Text('فتح الإعدادات'),
                onPressed: () {
                  Geolocator.openLocationSettings();
                  Navigator.of(context).pop();
                },
              ),
            ],
          ),
        );
      }
      return false;
    }
    return true;
  }

  Future<void> _login() async {
    final bool isGpsReady = await _handleGpsService();
    if (!isGpsReady) {
      return;
    }

    if (_driverCodeController.text.trim().isEmpty) {
      _showErrorDialog('خطأ في الإدخال', 'الرجاء إدخال رمز السائق.');
      return;
    }

    if (_busNumberController.text.trim().isEmpty) {
      _showErrorDialog('خطأ في الإدخال', 'الرجاء إدخال نمرة الحافلة.');
      return;
    }

    setState(() {
      _isLoading = true;
    });

    try {
      final rawBusInput = _busNumberController.text.trim();
      final normalizedBusNumber = rawBusInput.toUpperCase();
      final bool busLooksNumeric = int.tryParse(rawBusInput) != null;
      final String? busIdPayload = busLooksNumeric ? rawBusInput : null;
      final deviceId = await _resolveDeviceId();
      final authResponse = await _apiService.loginDriver(
        driverCode: _driverCodeController.text.trim(),
        busId: busIdPayload,
        busNumber: normalizedBusNumber,
        deviceId: deviceId,
      );
      if (!mounted) return;
      final busData = authResponse['bus'] as Map<String, dynamic>;
      final lineId = busData['line_id'];
      final driverToken = authResponse['driver_token']?.toString();
      if (driverToken == null || driverToken.isEmpty) {
        throw Exception('لم يتم استلام رمز المصادقة من الخادم.');
      }

      final dynamic busIdFromServer = busData['bus_id'];
      final int? busIdInt = busIdFromServer is int
          ? busIdFromServer
          : int.tryParse(busIdFromServer?.toString() ?? '');
      if (busIdInt == null) {
        throw Exception('لم يتم استلام رقم الحافلة من الخادم.');
      }
      final String resolvedBusId = busIdInt.toString();
      final String lineIdValue = (lineId?.toString() ?? '');
      final String licensePlate =
          (busData['license_plate']?.toString().trim() ?? '');
      final String busLabelForUi =
          licensePlate.isNotEmpty ? licensePlate : normalizedBusNumber;

      // --- هذا هو التعديل الرئيسي ---
      // حفظ البيانات في الذاكرة الدائمة عند نجاح تسجيل الدخول
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString('active_bus_id', resolvedBusId);
      await prefs.setString('active_bus_display', busLabelForUi);
      await prefs.setString('active_line_id', lineIdValue);
      await prefs.setString('driver_token', driverToken);
      // --- نهاية التعديل ---

      final service = FlutterBackgroundService();
      var isRunning = await service.isRunning();
      if (!mounted) return;
      if (!isRunning) {
        debugPrint('LoginScreen: starting background service...');
        await service.startService();
        // Wait (short) for the service to start
        var attempts = 0;
        while (!(isRunning = await service.isRunning()) && attempts < 10) {
          await Future.delayed(const Duration(milliseconds: 500));
          attempts++;
        }
        debugPrint(
            'LoginScreen: background service running=$isRunning after $attempts attempts');
      } else {
        debugPrint('LoginScreen: background service already running');
      }

      // --- الخطوة 1: قراءة المتغيرات من dotenv وتمريرها ---
      final apiBaseUrl = dotenv.env['API_BASE_URL'];

      debugPrint(
          'LoginScreen: invoking startTracking with busId=$resolvedBusId api=${apiBaseUrl != null}');
      // Persist API config as a fallback for native service
      await prefs.setString('API_BASE_URL', apiBaseUrl ?? '');

      // Try to start native foreground service via MethodChannel
      const fgChannel = MethodChannel('com.example.driver_app/foreground');
      try {
        await fgChannel.invokeMethod('startNativeService', {
          'api_base_url': apiBaseUrl,
          'driver_token': driverToken,
          'bus_id': busIdInt,
          'device_id': deviceId,
        });
        debugPrint('LoginScreen: requested native service start');
      } catch (e) {
        debugPrint('LoginScreen: failed to start native service: $e');
        // fallback to flutter_background_service invoke
        service.invoke('startTracking', {
          'bus_id': busIdInt,
          'line_id': lineId,
          'api_base_url': apiBaseUrl,
          'driver_token': driverToken,
          'device_id': deviceId,
        });
      }
      // --- نهاية الخطوة 1 ---

      // Use the context synchronously: check mounted immediately and
      // avoid capturing the surrounding BuildContext in the route builder.
      if (!mounted) return;
      final route = MaterialPageRoute(
          builder: (_) => MapScreen(
                busId: resolvedBusId,
                lineId: lineIdValue,
                busDisplayLabel: busLabelForUi,
              ));
      Navigator.of(context).pushReplacement(route);
    } catch (e) {
      if (!mounted) return;
      _showErrorDialog(
          'فشل تسجيل الدخول', e.toString().replaceFirst("Exception: ", ""));
    } finally {
      if (mounted) {
        setState(() {
          _isLoading = false;
        });
      }
    }
  }

  void _showErrorDialog(String title, String message) {
    if (mounted) {
      showDialog(
        context: context,
        builder: (ctx) => AlertDialog(
          title: Text(title),
          content: Text(message),
          actions: <Widget>[
            TextButton(
              child: const Text('موافق'),
              onPressed: () => Navigator.of(ctx).pop(),
            )
          ],
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    return Scaffold(
      backgroundColor: const Color(0xFFF5F7FB),
      body: Container(
        decoration: const BoxDecoration(
          gradient: LinearGradient(
            begin: Alignment.topCenter,
            end: Alignment.bottomCenter,
            colors: [Color(0xFF0F172A), Color(0xFF1E293B), Color(0xFFF5F7FB)],
            stops: [0, 0.25, 1],
          ),
        ),
        child: SafeArea(
          child: Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 24),
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 520),
                child: Container(
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(18),
                    boxShadow: [
                      BoxShadow(
                        color: Colors.black.withValues(alpha: 0.08),
                        blurRadius: 18,
                        offset: const Offset(0, 10),
                      ),
                    ],
                  ),
                  padding:
                      const EdgeInsets.symmetric(horizontal: 24, vertical: 26),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Row(
                        children: [
                          Container(
                            padding: const EdgeInsets.all(10),
                            decoration: BoxDecoration(
                              color: const Color(0xFFE0F2FE),
                              borderRadius: BorderRadius.circular(12),
                            ),
                            child: const Icon(Icons.directions_bus,
                                color: Color(0xFF0EA5E9)),
                          ),
                          const SizedBox(width: 12),
                          Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                'تسجيل دخول السائق',
                                style: theme.textTheme.titleLarge?.copyWith(
                                  fontWeight: FontWeight.w800,
                                  color: const Color(0xFF0F172A),
                                ),
                              ),
                              const SizedBox(height: 4),
                              Text(
                                'أدخل الرمز الرباعي ورقم / نمرة الحافلة لبدء التتبع',
                                style: theme.textTheme.bodyMedium?.copyWith(
                                  color: const Color(0xFF475569),
                                ),
                              ),
                            ],
                          ),
                        ],
                      ),
                      const SizedBox(height: 24),
                      TextField(
                        controller: _driverCodeController,
                        keyboardType: TextInputType.number,
                        textInputAction: TextInputAction.next,
                        decoration: InputDecoration(
                          labelText: 'رمز السائق',
                          hintText: 'مثال: 1234',
                          prefixIcon: const Icon(Icons.lock_outline),
                          filled: true,
                          fillColor: const Color(0xFFF8FAFC),
                          border: OutlineInputBorder(
                            borderRadius: BorderRadius.circular(12),
                            borderSide:
                                const BorderSide(color: Color(0xFFE2E8F0)),
                          ),
                          enabledBorder: OutlineInputBorder(
                            borderRadius: BorderRadius.circular(12),
                            borderSide:
                                const BorderSide(color: Color(0xFFE2E8F0)),
                          ),
                          focusedBorder: OutlineInputBorder(
                            borderRadius: BorderRadius.circular(12),
                            borderSide: const BorderSide(
                                color: Color(0xFF0EA5E9), width: 1.6),
                          ),
                        ),
                      ),
                      const SizedBox(height: 16),
                      TextField(
                        controller: _busNumberController,
                        textCapitalization: TextCapitalization.characters,
                        keyboardType: TextInputType.text,
                        textInputAction: TextInputAction.done,
                        decoration: InputDecoration(
                          labelText: 'نمرة / رقم الحافلة',
                          hintText: 'اكتب نمرة اللوحة أو الرقم الداخلي',
                          prefixIcon: const Icon(Icons.directions_bus_filled),
                          filled: true,
                          fillColor: const Color(0xFFF8FAFC),
                          border: OutlineInputBorder(
                            borderRadius: BorderRadius.circular(12),
                            borderSide:
                                const BorderSide(color: Color(0xFFE2E8F0)),
                          ),
                          enabledBorder: OutlineInputBorder(
                            borderRadius: BorderRadius.circular(12),
                            borderSide:
                                const BorderSide(color: Color(0xFFE2E8F0)),
                          ),
                          focusedBorder: OutlineInputBorder(
                            borderRadius: BorderRadius.circular(12),
                            borderSide: const BorderSide(
                                color: Color(0xFF0EA5E9), width: 1.6),
                          ),
                        ),
                      ),
                      const SizedBox(height: 20),
                      Text(
                        'تأكد من تفعيل الموقع والإشعارات قبل بدء التتبع.',
                        textAlign: TextAlign.center,
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: const Color(0xFF64748B),
                        ),
                      ),
                      const SizedBox(height: 18),
                      SizedBox(
                        height: 52,
                        child: ElevatedButton.icon(
                          onPressed: _isLoading ? null : _login,
                          icon: _isLoading
                              ? const SizedBox(
                                  height: 18,
                                  width: 18,
                                  child: CircularProgressIndicator(
                                    strokeWidth: 2,
                                    valueColor: AlwaysStoppedAnimation<Color>(
                                        Colors.white),
                                  ),
                                )
                              : const Icon(Icons.play_arrow_rounded),
                          label: Text(
                            _isLoading ? 'يتم التحقق...' : 'ابدأ التتبع الآن',
                            style: const TextStyle(
                                fontWeight: FontWeight.bold, fontSize: 16),
                          ),
                          style: ElevatedButton.styleFrom(
                            elevation: 0,
                            backgroundColor: const Color(0xFF0EA5E9),
                            foregroundColor: Colors.white,
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(14),
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  @override
  void dispose() {
    _driverCodeController.dispose();
    _busNumberController.dispose();
    super.dispose();
  }

  Future<String> _resolveDeviceId() async {
    final deviceInfo = DeviceInfoPlugin();
    try {
      if (Platform.isAndroid) {
        final androidInfo = await deviceInfo.androidInfo;
        final androidId = androidInfo.id;
        if (androidId.isNotEmpty) {
          return androidId;
        }
        final fallbackParts = <String>[
          androidInfo.manufacturer,
          androidInfo.model,
        ]..removeWhere((value) => value.isEmpty);
        if (fallbackParts.isNotEmpty) {
          return fallbackParts.join('-');
        }
        return androidInfo.id;
      } else if (Platform.isIOS) {
        final iosInfo = await deviceInfo.iosInfo;
        final identifier = iosInfo.identifierForVendor;
        if (identifier != null && identifier.isNotEmpty) {
          return identifier;
        }
        return iosInfo.name;
      }
    } catch (e) {
      debugPrint('LoginScreen: failed to read device id: $e');
    }
    throw Exception('تعذر الحصول على معرف الجهاز. الرجاء المحاولة مرة أخرى.');
  }
}
