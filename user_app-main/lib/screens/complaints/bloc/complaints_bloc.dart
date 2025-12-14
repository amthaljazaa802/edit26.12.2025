// lib/screens/complaints/bloc/complaints_bloc.dart
import 'dart:convert';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:equatable/equatable.dart';
import 'package:http/http.dart' as http;
import '../../../config/app_config.dart';

part 'complaints_event.dart';
part 'complaints_state.dart';

class ComplaintsBloc extends Bloc<ComplaintsEvent, ComplaintsState> {
  ComplaintsBloc() : super(ComplaintInitial()) {
    on<ComplaintSubmitted>(_onComplaintSubmitted);
  }

  // تحويل نوع الشكوى من العربي للإنجليزي
  String _mapComplaintType(String arabicType) {
    switch (arabicType) {
      case 'سلوك السائق':
        return 'DRIVER_BEHAVIOR';
      case 'تأخر الحافلة':
        return 'BUS_DELAY';
      case 'نظافة الحافلة':
        return 'BUS_CLEANLINESS';
      case 'قيادة متهورة':
        return 'RECKLESS_DRIVING';
      case 'مشكلة في مسار الخط':
        return 'ROUTE_ISSUE';
      default:
        return 'OTHER';
    }
  }

  Future<void> _onComplaintSubmitted(
    ComplaintSubmitted event,
    Emitter<ComplaintsState> emit,
  ) async {
    emit(ComplaintSubmissionInProgress());
    try {
      final apiUrl = AppConfig.baseUrl;
      final response = await http
          .post(
            Uri.parse('$apiUrl/api/submit-complaint/'),
            headers: {
              'Content-Type': 'application/json',
              'ngrok-skip-browser-warning': 'true',
            },
            body: json.encode({
              'complaint_type': _mapComplaintType(event.type),
              'details': event.details,
              'bus_info': event.busInfo,
              'contact_info': event.contactInfo,
            }),
          )
          .timeout(const Duration(seconds: 15));

      if (response.statusCode == 201) {
        emit(ComplaintSubmissionSuccess());
      } else {
        final errorData = json.decode(response.body);
        emit(
          ComplaintSubmissionFailure(
            errorData['message'] ?? 'حدث خطأ في إرسال الشكوى',
          ),
        );
      }
    } catch (e) {
      emit(
        ComplaintSubmissionFailure(
          'فشل الاتصال بالسيرفر. تحقق من اتصالك بالإنترنت.',
        ),
      );
    }
  }
}
