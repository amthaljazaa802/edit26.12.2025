import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:driver_app/services/api_service.dart';

void main() {
  group('ApiService.loginDriver', () {
    test('returns decoded JSON on 200', () async {
      final mockClient = MockClient((request) async {
        expect(
            request.url.toString(), 'https://example.test/driver-auth/login/');
        final body = jsonDecode(request.body) as Map<String, dynamic>;
        expect(body['driver_code'], 'DRV');
        expect(body['bus_id'], '123');
        expect(body['bus_number'], 'BUS-99');
        expect(body['device_id'], 'device');
        return http.Response(
            jsonEncode({
              'driver_token': 'abc',
              'bus': {'bus_id': 1}
            }),
            200);
      });

      final service = ApiService(baseUrl: 'https://example.test');
      final result = await service.loginDriver(
        driverCode: 'DRV',
        busId: '123',
        busNumber: 'BUS-99',
        deviceId: 'device',
        client: mockClient,
      );

      expect(result['driver_token'], 'abc');
      expect(result['bus']['bus_id'], 1);
    });

    test('throws exception on error response', () async {
      final mockClient = MockClient((request) async {
        return http.Response(jsonEncode({'detail': 'invalid'}), 403);
      });

      final service = ApiService(baseUrl: 'https://example.test');

      expect(
        () => service.loginDriver(
          driverCode: 'DRV',
          busId: '123',
          deviceId: 'device',
          client: mockClient,
        ),
        throwsA(isA<Exception>()),
      );
    });
  });
}
