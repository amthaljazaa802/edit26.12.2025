import 'dart:convert';
import 'package:http/http.dart' as http;
import 'package:flutter_dotenv/flutter_dotenv.dart';
import 'package:flutter/foundation.dart';

class ApiService {
  // Allow overriding values for easier testing. If not provided, try reading from dotenv.
  final String? _overrideBaseUrl;

  ApiService({String? baseUrl}) : _overrideBaseUrl = baseUrl;

  String? get _baseUrl {
    if (_overrideBaseUrl != null) return _overrideBaseUrl;
    try {
      final envUrl = dotenv.env['API_BASE_URL'];
      if (envUrl != null && envUrl.isNotEmpty) return envUrl;
    } catch (_) {}
    // Fallback: Android emulator maps 10.0.2.2 to host machine
    // Update this to your computer's IP address for real device testing
    return 'http://10.0.2.2:8000/api';
  }

  Future<Map<String, dynamic>> loginDriver({
    required String driverCode,
    String? busId,
    String? busNumber,
    required String deviceId,
    http.Client? client,
  }) async {
    final baseUrl = _baseUrl;
    if (baseUrl == null) {
      throw Exception('API configuration (URL) is missing in .env file');
    }

    if ((busId == null || busId.isEmpty) &&
        (busNumber == null || busNumber.isEmpty)) {
      throw Exception('Bus identifier is required.');
    }

    final url = Uri.parse('$baseUrl/driver-auth/login/');
    final headers = {'Content-Type': 'application/json'};
    final payload = {
      'driver_code': driverCode,
      'device_id': deviceId,
    };
    if (busId != null && busId.isNotEmpty) {
      payload['bus_id'] = busId;
    }
    if (busNumber != null && busNumber.isNotEmpty) {
      payload['bus_number'] = busNumber;
    }
    final body = jsonEncode(payload);

    final usedClient = client ?? http.Client();
    try {
      final response = await usedClient.post(url, headers: headers, body: body);
      final responseBody = utf8.decode(response.bodyBytes);

      if (response.statusCode == 200) {
        return jsonDecode(responseBody) as Map<String, dynamic>;
      }

      debugPrint(
          'ApiService.loginDriver error (${response.statusCode}): $responseBody');
      throw Exception(_extractErrorMessage(responseBody));
    } finally {
      if (client == null) usedClient.close();
    }
  }

  String _extractErrorMessage(String responseBody) {
    try {
      final decoded = jsonDecode(responseBody) as Map<String, dynamic>;
      return decoded['detail']?.toString() ?? responseBody;
    } catch (_) {
      return responseBody.isEmpty ? 'Unknown server error' : responseBody;
    }
  }
}
