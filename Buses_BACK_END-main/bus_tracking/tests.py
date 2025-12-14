from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from django.utils import timezone
from unittest import mock

from .models import BusLine, Bus, Driver, DriverAccessKey


class DriverSecurityTests(APITestCase):
	def setUp(self):
		self.line = BusLine.objects.create(route_name='Route A', route_description='Test route')
		self.bus = Bus.objects.create(license_plate='ABC-123', bus_line=self.line)
		self.driver = Driver.objects.create(
			driver_name='Test Driver',
			phone_number='0999999999',
			license_number='LIC123',
			assigned_bus=self.bus,
		)
		self.access_key = DriverAccessKey.issue_for_driver(self.driver)
		self.access_key.api_token = 'driver-token-abc'
		self.access_key.save(update_fields=['api_token'])

	def test_driver_login_binds_device(self):
		url = reverse('driver-auth-login')
		payload = {
			'driver_code': self.access_key.access_code,
			'bus_number': 'ABC-123',
			'device_id': 'device-001',
		}
		response = self.client.post(url, payload, format='json')
		self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
		self.access_key.refresh_from_db()
		self.assertEqual(self.access_key.device_identifier, 'device-001')
		self.assertEqual(response.data['driver_token'], 'driver-token-abc')

	def test_driver_login_blocks_second_device_without_reset(self):
		url = reverse('driver-auth-login')
		first_payload = {
			'driver_code': self.access_key.access_code,
			'bus_id': self.bus.bus_id,
			'device_id': 'device-001',
		}
		self.client.post(url, first_payload, format='json')
		self.access_key.refresh_from_db()
		self.assertEqual(self.access_key.device_identifier, 'device-001')

		second_payload = {
			'driver_code': self.access_key.access_code,
			'bus_id': self.bus.bus_id,
			'device_id': 'device-999',
		}
		response = self.client.post(url, second_payload, format='json')
		self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
		self.assertIn('detail', response.data)

	def test_driver_login_allows_new_device_after_reset(self):
		url = reverse('driver-auth-login')
		self.access_key.device_identifier = 'device-001'
		self.access_key.save(update_fields=['device_identifier'])

		response = self.client.post(
			url,
			{
				'driver_code': self.access_key.access_code,
				'bus_id': self.bus.bus_id,
				'device_id': 'device-555',
			},
			format='json',
		)
		self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

		self.access_key.device_identifier = None
		self.access_key.save(update_fields=['device_identifier'])

		response = self.client.post(
			url,
			{
				'driver_code': self.access_key.access_code,
				'bus_id': self.bus.bus_id,
				'device_id': 'device-777',
			},
			format='json',
		)
		self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
		self.access_key.refresh_from_db()
		self.assertEqual(self.access_key.device_identifier, 'device-777')

	def test_update_location_requires_driver_token(self):
		url = reverse('bus-update-location', kwargs={'pk': self.bus.bus_id})
		response = self.client.post(url, {'latitude': '33.5', 'longitude': '35.8'}, format='json')
		self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

		login_response = self.client.post(
			reverse('driver-auth-login'),
			{
				'driver_code': self.access_key.access_code,
				'bus_id': self.bus.bus_id,
				'device_id': 'device-001',
			},
			format='json',
		)
		self.assertEqual(login_response.status_code, status.HTTP_200_OK)
		token = login_response.data['driver_token']

		headers = {
			'HTTP_AUTHORIZATION': f'Token {token}',
			'HTTP_X_DEVICE_ID': 'device-001',
		}
		response = self.client.post(
			url,
			{'latitude': '33.5', 'longitude': '35.8', 'speed': '20'},
			format='json',
			**headers,
		)
		self.assertEqual(response.status_code, status.HTTP_200_OK)

	def test_update_location_rejects_wrong_device(self):
		url = reverse('bus-update-location', kwargs={'pk': self.bus.bus_id})
		login_response = self.client.post(
			reverse('driver-auth-login'),
			{
				'driver_code': self.access_key.access_code,
				'bus_id': self.bus.bus_id,
				'device_id': 'device-001',
			},
			format='json',
		)
		self.assertEqual(login_response.status_code, status.HTTP_200_OK)
		token = login_response.data['driver_token']

		headers = {
			'HTTP_AUTHORIZATION': f'Token {token}',
			'HTTP_X_DEVICE_ID': 'device-001',
		}
		response = self.client.post(
			url,
			{'latitude': '33.5', 'longitude': '35.8', 'speed': '20'},
			format='json',
			**headers,
		)
		self.assertEqual(response.status_code, status.HTTP_200_OK)

		mismatched_headers = {
			'HTTP_AUTHORIZATION': f'Token {token}',
			'HTTP_X_DEVICE_ID': 'device-xyz',
		}
		response = self.client.post(
			url,
			{'latitude': '33.5', 'longitude': '35.8', 'speed': '20'},
			format='json',
			**mismatched_headers,
		)
		self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

