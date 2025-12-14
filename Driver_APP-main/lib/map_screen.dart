import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_background_service/flutter_background_service.dart';
import 'package:driver_app/login_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

class MapScreen extends StatefulWidget {
  final String busId;
  final dynamic lineId;
  final String? busDisplayLabel;

  const MapScreen({
    super.key,
    required this.busId,
    required this.lineId,
    this.busDisplayLabel,
  });

  @override
  State<MapScreen> createState() => _MapScreenState();
}

class _MapScreenState extends State<MapScreen> {
  Timer? _timer;
  Duration _duration = Duration.zero;

  @override
  void initState() {
    super.initState();
    _startTimer();
  }

  void _startTimer() {
    _timer = Timer.periodic(const Duration(seconds: 1), (timer) {
      if (mounted) {
        setState(() {
          _duration = Duration(seconds: _duration.inSeconds + 1);
        });
      }
    });
  }

  String _formatDuration(Duration duration) {
    String twoDigits(int n) => n.toString().padLeft(2, '0');
    final hours = twoDigits(duration.inHours);
    final minutes = twoDigits(duration.inMinutes.remainder(60));
    final seconds = twoDigits(duration.inSeconds.remainder(60));
    return "$hours:$minutes:$seconds";
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final busLabel = widget.busDisplayLabel ?? widget.busId;
    final lineLabel = widget.lineId.toString();

    return Scaffold(
      backgroundColor: const Color(0xFFF5F7FB),
      body: SafeArea(
        child: Container(
          width: double.infinity,
          decoration: const BoxDecoration(
            gradient: LinearGradient(
              begin: Alignment.topCenter,
              end: Alignment.bottomCenter,
              colors: [Color(0xFFE8F5E9), Color(0xFFF5F7FB)],
            ),
          ),
          child: Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 24),
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 520),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    // Header
                    Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: const [
                        Icon(Icons.gps_fixed,
                            color: Color(0xFF2E7D32), size: 24),
                        SizedBox(width: 8),
                        Text(
                          'التتبع المباشر فعال',
                          style: TextStyle(
                            fontSize: 18,
                            fontWeight: FontWeight.bold,
                            color: Color(0xFF1B5E20),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 22),

                    // Status card with icon
                    Container(
                      padding: const EdgeInsets.symmetric(
                          vertical: 26, horizontal: 20),
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(18),
                        boxShadow: [
                          BoxShadow(
                            color: Colors.black.withValues(alpha: 0.06),
                            blurRadius: 18,
                            offset: const Offset(0, 10),
                          ),
                        ],
                      ),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Container(
                            width: 96,
                            height: 96,
                            decoration: BoxDecoration(
                              shape: BoxShape.circle,
                              color: const Color(0xFF2E7D32)
                                  .withValues(alpha: 0.12),
                              border: Border.all(
                                color: const Color(0xFF2E7D32)
                                    .withValues(alpha: 0.45),
                                width: 3,
                              ),
                            ),
                            child: const Center(
                              child: Icon(
                                Icons.gps_fixed,
                                color: Color(0xFF2E7D32),
                                size: 42,
                              ),
                            ),
                          ),
                          const SizedBox(height: 18),
                          const Text(
                            'التتبع المباشر فعال',
                            style: TextStyle(
                              fontSize: 22,
                              fontWeight: FontWeight.bold,
                              color: Color(0xFF1B5E20),
                            ),
                          ),
                          const SizedBox(height: 6),
                          const Text(
                            'الموقع يُرسل تلقائياً إلى الخادم',
                            style: TextStyle(
                              fontSize: 14,
                              color: Color(0xFF4E5D6A),
                            ),
                          ),
                        ],
                      ),
                    ),

                    const SizedBox(height: 18),

                    // Info card
                    Container(
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(16),
                        boxShadow: [
                          BoxShadow(
                            color: Colors.black.withValues(alpha: 0.05),
                            blurRadius: 14,
                            offset: const Offset(0, 8),
                          ),
                        ],
                      ),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(
                            horizontal: 18, vertical: 16),
                        child: Column(
                          children: [
                            InfoRow(label: 'رقم الحافلة:', value: busLabel),
                            const Divider(height: 22),
                            InfoRow(label: 'رقم الخط:', value: lineLabel),
                            const Divider(height: 22),
                            InfoRow(
                              label: 'مدة الجلسة:',
                              value: _formatDuration(_duration),
                            ),
                          ],
                        ),
                      ),
                    ),

                    const SizedBox(height: 28),

                    // Stop button
                    ElevatedButton.icon(
                      icon: const Icon(Icons.stop_circle_outlined, size: 22),
                      label: const Text('إيقاف التتبع'),
                      onPressed: () async {
                        debugPrint('🔴 MapScreen: Stop button pressed!');

                        final navigator = Navigator.of(context);
                        final messenger = ScaffoldMessenger.of(context);

                        final service = FlutterBackgroundService();
                        try {
                          service.invoke("stopService");
                          debugPrint(
                              '🔴 MapScreen: stopService event dispatched');
                        } catch (e) {
                          debugPrint(
                              '❌ MapScreen: Failed to dispatch stopService event: $e');
                        }

                        debugPrint(
                            '🔴 MapScreen: About to call stopNativeService via MethodChannel');
                        const fgChannel =
                            MethodChannel('com.example.driver_app/foreground');
                        try {
                          final result =
                              await fgChannel.invokeMethod('stopNativeService');
                          debugPrint(
                              '✅ MapScreen: Native service stop result: $result');
                        } catch (e) {
                          debugPrint(
                              '❌ MapScreen: Failed to stop native service: $e');
                        }

                        final prefs = await SharedPreferences.getInstance();
                        await prefs.remove('active_bus_id');
                        await prefs.remove('active_line_id');
                        await prefs.remove('active_bus_display');
                        await prefs.remove('driver_token');

                        if (!mounted) return;

                        messenger.showSnackBar(
                          const SnackBar(
                            content: Text('تم إيقاف التتبع.'),
                            backgroundColor: Colors.redAccent,
                          ),
                        );

                        navigator.pushReplacement(
                          MaterialPageRoute(
                              builder: (context) => const LoginScreen()),
                        );
                      },
                      style: ElevatedButton.styleFrom(
                        backgroundColor: const Color(0xFFE53935),
                        foregroundColor: Colors.white,
                        padding: const EdgeInsets.symmetric(vertical: 16),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(16),
                        ),
                        textStyle: const TextStyle(
                          fontSize: 17,
                          fontWeight: FontWeight.bold,
                        ),
                        shadowColor: Colors.redAccent.withValues(alpha: 0.35),
                        elevation: 4,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class InfoRow extends StatelessWidget {
  final String label;
  final String value;
  const InfoRow({super.key, required this.label, required this.value});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 8.0),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(label, style: const TextStyle(fontSize: 16, color: Colors.grey)),
          Text(value,
              style:
                  const TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
        ],
      ),
    );
  }
}
