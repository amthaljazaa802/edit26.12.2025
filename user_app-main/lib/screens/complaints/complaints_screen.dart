// lib/screens/complaints/complaints_screen.dart
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'bloc/complaints_bloc.dart';

class ComplaintsScreen extends StatelessWidget {
  const ComplaintsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return BlocProvider(
      create: (context) => ComplaintsBloc(),
      child: const ComplaintsView(),
    );
  }
}

class ComplaintsView extends StatefulWidget {
  const ComplaintsView({super.key});

  @override
  State<ComplaintsView> createState() => _ComplaintsViewState();
}

class _ComplaintsViewState extends State<ComplaintsView> {
  final _formKey = GlobalKey<FormState>();
  final _detailsController = TextEditingController();
  final _busInfoController = TextEditingController();
  final _contactInfoController = TextEditingController();

  String? _selectedComplaintType;

  final List<Map<String, dynamic>> _complaintTypes = [
    {'label': 'سلوك السائق', 'icon': Icons.person_outline},
    {'label': 'تأخر الحافلة', 'icon': Icons.access_time},
    {'label': 'نظافة الحافلة', 'icon': Icons.cleaning_services_outlined},
    {'label': 'قيادة متهورة', 'icon': Icons.warning_outlined},
    {'label': 'مشكلة في مسار الخط', 'icon': Icons.route_outlined},
    {'label': 'أخرى', 'icon': Icons.more_horiz},
  ];

  void _submitComplaint() {
    if (!_formKey.currentState!.validate()) return;
    context.read<ComplaintsBloc>().add(
      ComplaintSubmitted(
        type: _selectedComplaintType!,
        details: _detailsController.text,
        busInfo: _busInfoController.text,
        contactInfo: _contactInfoController.text,
      ),
    );
  }

  @override
  void dispose() {
    _detailsController.dispose();
    _busInfoController.dispose();
    _contactInfoController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return BlocListener<ComplaintsBloc, ComplaintsState>(
      listener: (context, state) {
        if (state is ComplaintSubmissionSuccess) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: const Row(
                children: [
                  Icon(Icons.check_circle, color: Colors.white),
                  SizedBox(width: 12),
                  Text('تم استلام ملاحظتك بنجاح'),
                ],
              ),
              backgroundColor: Colors.green,
              behavior: SnackBarBehavior.floating,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(10),
              ),
            ),
          );
          Future.delayed(const Duration(seconds: 2), () {
            if (mounted) Navigator.of(context).pop();
          });
        }
        if (state is ComplaintSubmissionFailure) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: Row(
                children: [
                  const Icon(Icons.error_outline, color: Colors.white),
                  const SizedBox(width: 12),
                  Text('حدث خطأ: ${state.errorMessage}'),
                ],
              ),
              backgroundColor: Colors.red,
              behavior: SnackBarBehavior.floating,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(10),
              ),
            ),
          );
        }
      },
      child: Scaffold(
        backgroundColor: const Color(0xFFF5F7FA),
        appBar: AppBar(
          backgroundColor: Colors.white,
          elevation: 0,
          leading: IconButton(
            icon: const Icon(Icons.arrow_back, color: Color(0xFF2C3E50)),
            onPressed: () => Navigator.pop(context),
          ),
          title: const Text(
            'تقديم شكوى',
            style: TextStyle(
              color: Color(0xFF2C3E50),
              fontSize: 20,
              fontWeight: FontWeight.bold,
            ),
          ),
          centerTitle: true,
        ),
        body: SingleChildScrollView(
          padding: const EdgeInsets.all(16),
          child: Form(
            key: _formKey,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                // Header Card
                Container(
                  padding: const EdgeInsets.all(20),
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(16),
                    boxShadow: [
                      BoxShadow(
                        color: Colors.black.withValues(alpha: 0.05),
                        blurRadius: 10,
                        offset: const Offset(0, 4),
                      ),
                    ],
                  ),
                  child: Row(
                    children: [
                      Container(
                        width: 50,
                        height: 50,
                        decoration: BoxDecoration(
                          color: const Color(0xFF2C3E50).withValues(alpha: 0.1),
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: const Icon(
                          Icons.feedback_outlined,
                          color: Color(0xFF2C3E50),
                          size: 28,
                        ),
                      ),
                      const SizedBox(width: 16),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const Text(
                              'نود سماع رأيك',
                              style: TextStyle(
                                fontSize: 16,
                                fontWeight: FontWeight.bold,
                                color: Color(0xFF2C3E50),
                              ),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              'ساعدنا في تحسين خدماتنا',
                              style: TextStyle(
                                fontSize: 14,
                                color: Colors.grey[600],
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 24),

                // نوع الشكوى
                const Text(
                  'نوع الشكوى',
                  style: TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.bold,
                    color: Color(0xFF2C3E50),
                  ),
                ),
                const SizedBox(height: 12),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: _complaintTypes.map((type) {
                    final isSelected = _selectedComplaintType == type['label'];
                    return InkWell(
                      onTap: () {
                        setState(() {
                          _selectedComplaintType = type['label'] as String;
                        });
                      },
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 16,
                          vertical: 12,
                        ),
                        decoration: BoxDecoration(
                          color: isSelected
                              ? const Color(0xFF2C3E50)
                              : Colors.white,
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(
                            color: isSelected
                                ? const Color(0xFF2C3E50)
                                : Colors.grey[300]!,
                          ),
                          boxShadow: isSelected
                              ? [
                                  BoxShadow(
                                    color: const Color(
                                      0xFF2C3E50,
                                    ).withValues(alpha: 0.3),
                                    blurRadius: 8,
                                    offset: const Offset(0, 4),
                                  ),
                                ]
                              : null,
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Icon(
                              type['icon'] as IconData,
                              size: 18,
                              color: isSelected
                                  ? Colors.white
                                  : const Color(0xFF2C3E50),
                            ),
                            const SizedBox(width: 8),
                            Text(
                              type['label'] as String,
                              style: TextStyle(
                                color: isSelected
                                    ? Colors.white
                                    : const Color(0xFF2C3E50),
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                          ],
                        ),
                      ),
                    );
                  }).toList(),
                ),
                if (_selectedComplaintType == null)
                  Padding(
                    padding: const EdgeInsets.only(top: 8, right: 12),
                    child: Text(
                      'الرجاء اختيار نوع الشكوى',
                      style: TextStyle(fontSize: 12, color: Colors.red[700]),
                    ),
                  ),
                const SizedBox(height: 24),

                // تفاصيل الشكوى
                _buildTextField(
                  controller: _detailsController,
                  label: 'تفاصيل الشكوى',
                  hint: 'الرجاء وصف المشكلة بالتفصيل...',
                  icon: Icons.description_outlined,
                  maxLines: 5,
                  validator: (value) => (value == null || value.isEmpty)
                      ? 'هذا الحقل مطلوب'
                      : null,
                ),
                const SizedBox(height: 16),

                // معلومات الحافلة
                _buildTextField(
                  controller: _busInfoController,
                  label: 'معلومات الحافلة / الخط',
                  hint: 'مثال: خط الجامعة، حافلة رقم 5',
                  icon: Icons.directions_bus_outlined,
                  required: false,
                ),
                const SizedBox(height: 16),

                // معلومات التواصل
                _buildTextField(
                  controller: _contactInfoController,
                  label: 'معلومات التواصل',
                  hint: 'رقم هاتف أو بريد إلكتروني',
                  icon: Icons.phone_outlined,
                  required: false,
                ),
                const SizedBox(height: 32),

                // زر الإرسال
                BlocBuilder<ComplaintsBloc, ComplaintsState>(
                  builder: (context, state) {
                    if (state is ComplaintSubmissionInProgress) {
                      return Container(
                        height: 56,
                        decoration: BoxDecoration(
                          color: const Color(0xFF2C3E50),
                          borderRadius: BorderRadius.circular(16),
                        ),
                        child: const Center(
                          child: CircularProgressIndicator(
                            valueColor: AlwaysStoppedAnimation<Color>(
                              Colors.white,
                            ),
                          ),
                        ),
                      );
                    }
                    return Material(
                      color: const Color(0xFF2C3E50),
                      borderRadius: BorderRadius.circular(16),
                      child: InkWell(
                        borderRadius: BorderRadius.circular(16),
                        onTap: () {
                          if (_selectedComplaintType == null) {
                            setState(() {});
                            return;
                          }
                          _submitComplaint();
                        },
                        child: Container(
                          height: 56,
                          decoration: BoxDecoration(
                            borderRadius: BorderRadius.circular(16),
                            boxShadow: [
                              BoxShadow(
                                color: const Color(
                                  0xFF2C3E50,
                                ).withValues(alpha: 0.3),
                                blurRadius: 12,
                                offset: const Offset(0, 6),
                              ),
                            ],
                          ),
                          child: const Row(
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: [
                              Icon(Icons.send, color: Colors.white),
                              SizedBox(width: 12),
                              Text(
                                'إرسال الشكوى',
                                style: TextStyle(
                                  color: Colors.white,
                                  fontSize: 18,
                                  fontWeight: FontWeight.bold,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    );
                  },
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildTextField({
    required TextEditingController controller,
    required String label,
    required String hint,
    required IconData icon,
    int maxLines = 1,
    String? Function(String?)? validator,
    bool required = true,
  }) {
    return Container(
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.05),
            blurRadius: 10,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      child: TextFormField(
        controller: controller,
        maxLines: maxLines,
        validator: validator,
        decoration: InputDecoration(
          labelText: label,
          hintText: hint,
          prefixIcon: Icon(icon, color: const Color(0xFF2C3E50)),
          border: OutlineInputBorder(
            borderRadius: BorderRadius.circular(16),
            borderSide: BorderSide.none,
          ),
          enabledBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(16),
            borderSide: BorderSide.none,
          ),
          focusedBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(16),
            borderSide: const BorderSide(color: Color(0xFF2C3E50), width: 2),
          ),
          errorBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(16),
            borderSide: const BorderSide(color: Colors.red, width: 2),
          ),
          focusedErrorBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(16),
            borderSide: const BorderSide(color: Colors.red, width: 2),
          ),
          filled: true,
          fillColor: Colors.white,
        ),
      ),
    );
  }
}
