import 'package:flutter/material.dart';
import 'package:latlong2/latlong.dart';
import 'package:geolocator/geolocator.dart';
import '../main_map_screen.dart';
import '../../../repositories/transport_repository.dart';
import '../../../models/bus.dart';
import '../../../models/bus_stop.dart';

class SearchOverlay extends StatefulWidget {
  final MapFilter currentFilter;
  final Function(MapFilter) onFilterChanged;
  final TransportRepository repository;
  final LatLng? userLocation;

  const SearchOverlay({
    Key? key,
    required this.currentFilter,
    required this.onFilterChanged,
    required this.repository,
    this.userLocation,
  }) : super(key: key);

  @override
  State<SearchOverlay> createState() => _SearchOverlayState();
}

class _SearchOverlayState extends State<SearchOverlay> {
  final TextEditingController _searchController = TextEditingController();
  MapFilter _selectedFilter = MapFilter.all;
  List<Bus> _filteredBuses = [];
  List<BusStop> _filteredStops = [];
  String _searchQuery = '';

  @override
  void initState() {
    super.initState();
    _selectedFilter = widget.currentFilter;
    _updateFilteredData();
    _searchController.addListener(_onSearchChanged);
  }

  void _onSearchChanged() {
    setState(() {
      _searchQuery = _searchController.text.toLowerCase();
      _updateFilteredData();
    });
  }

  void _updateFilteredData() {
    // Filter buses
    _filteredBuses = widget.repository.buses.where((bus) {
      final matchesSearch =
          _searchQuery.isEmpty ||
          bus.licensePlate.toLowerCase().contains(_searchQuery) ||
          _getLineNameById(bus.lineId)?.toLowerCase().contains(_searchQuery) ==
              true;

      if (!matchesSearch) return false;

      switch (_selectedFilter) {
        case MapFilter.all:
          return true;
        case MapFilter.nearMe:
          if (widget.userLocation == null) return false;
          final distance = _calculateDistance(
            widget.userLocation!,
            bus.position,
          );
          return distance <= 2000; // Within 2km
        case MapFilter.buses:
          return true; // Show all buses
        case MapFilter.busStops:
          return false; // Hide buses when filtering for stops
      }
    }).toList();

    // Filter bus stops
    _filteredStops = widget.repository.busStops.where((stop) {
      final matchesSearch =
          _searchQuery.isEmpty ||
          stop.name.toLowerCase().contains(_searchQuery);

      if (!matchesSearch) return false;

      switch (_selectedFilter) {
        case MapFilter.all:
          return true;
        case MapFilter.nearMe:
          if (widget.userLocation == null) return false;
          final distance = _calculateDistance(
            widget.userLocation!,
            stop.position,
          );
          return distance <= 2000; // Within 2km
        case MapFilter.busStops:
          return true; // Show all stops
        case MapFilter.buses:
          return false; // Hide stops when filtering for buses
      }
    }).toList();

    // Sort by distance if nearMe filter
    if (_selectedFilter == MapFilter.nearMe && widget.userLocation != null) {
      _filteredStops.sort((a, b) {
        final distA = _calculateDistance(widget.userLocation!, a.position);
        final distB = _calculateDistance(widget.userLocation!, b.position);
        return distA.compareTo(distB);
      });
      _filteredBuses.sort((a, b) {
        final distA = _calculateDistance(widget.userLocation!, a.position);
        final distB = _calculateDistance(widget.userLocation!, b.position);
        return distA.compareTo(distB);
      });
    }
  }

  double _calculateDistance(LatLng from, LatLng to) {
    return Geolocator.distanceBetween(
      from.latitude,
      from.longitude,
      to.latitude,
      to.longitude,
    );
  }

  String? _getLineNameById(String lineId) {
    try {
      return widget.repository.busLines
          .firstWhere((line) => line.id == lineId)
          .name;
    } catch (e) {
      return null;
    }
  }

  @override
  void dispose() {
    _searchController.removeListener(_onSearchChanged);
    _searchController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFFF5F7FA),
      body: SafeArea(
        child: Column(
          children: [
            // Search Bar
            Container(
              margin: const EdgeInsets.all(16),
              padding: const EdgeInsets.symmetric(horizontal: 16),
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
                  IconButton(
                    icon: const Icon(
                      Icons.arrow_back,
                      color: Color(0xFF2C3E50),
                    ),
                    onPressed: () {
                      widget.onFilterChanged(_selectedFilter);
                      Navigator.pop(context);
                    },
                  ),
                  Expanded(
                    child: TextField(
                      controller: _searchController,
                      autofocus: true,
                      decoration: const InputDecoration(
                        hintText: 'ابحث عن محطة أو حافلة...',
                        border: InputBorder.none,
                        hintStyle: TextStyle(color: Colors.grey, fontSize: 16),
                      ),
                      style: const TextStyle(
                        fontSize: 16,
                        color: Color(0xFF2C3E50),
                      ),
                    ),
                  ),
                  IconButton(
                    icon: const Icon(Icons.mic, color: Color(0xFF2C3E50)),
                    onPressed: () {
                      // Voice search functionality
                    },
                  ),
                ],
              ),
            ),

            // Filter Chips
            Container(
              margin: const EdgeInsets.symmetric(horizontal: 16),
              child: SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: Row(
                  children: [
                    _buildFilterChip('الكل', MapFilter.all, Icons.apps),
                    const SizedBox(width: 8),
                    _buildFilterChip(
                      'بالقرب مني',
                      MapFilter.nearMe,
                      Icons.near_me,
                    ),
                    const SizedBox(width: 8),
                    _buildFilterChip('محطات', MapFilter.busStops, Icons.place),
                    const SizedBox(width: 8),
                    _buildFilterChip(
                      'حافلات',
                      MapFilter.buses,
                      Icons.directions_bus,
                    ),
                  ],
                ),
              ),
            ),

            const SizedBox(height: 24),

            const SizedBox(height: 24),

            // Results Section
            Expanded(
              child: ListView(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                children: [
                  // Section: Bus Stops
                  if (_filteredStops.isNotEmpty) ...[
                    _buildSectionHeader('المحطات (${_filteredStops.length})'),
                    const SizedBox(height: 12),
                    ..._filteredStops.map((stop) {
                      final distance = widget.userLocation != null
                          ? _calculateDistance(
                              widget.userLocation!,
                              stop.position,
                            )
                          : null;
                      return Padding(
                        padding: const EdgeInsets.only(bottom: 12),
                        child: _buildStationCard(
                          stop.name,
                          distance != null ? _formatDistance(distance) : 'موقف',
                        ),
                      );
                    }).toList(),
                    const SizedBox(height: 24),
                  ],

                  // Section: Buses
                  if (_filteredBuses.isNotEmpty) ...[
                    _buildSectionHeader('الحافلات (${_filteredBuses.length})'),
                    const SizedBox(height: 12),
                    ..._filteredBuses.map((bus) {
                      final lineName =
                          _getLineNameById(bus.lineId) ?? 'خط غير معروف';
                      final distance = widget.userLocation != null
                          ? _calculateDistance(
                              widget.userLocation!,
                              bus.position,
                            )
                          : null;
                      return Padding(
                        padding: const EdgeInsets.only(bottom: 12),
                        child: _buildBusCard(
                          lineName,
                          'لوحة: ${bus.licensePlate}',
                          _getBusStatusText(bus.status),
                          _getBusStatusColor(bus.status),
                          distance != null ? _formatDistance(distance) : null,
                        ),
                      );
                    }).toList(),
                  ],

                  // Empty state
                  if (_filteredStops.isEmpty && _filteredBuses.isEmpty)
                    Center(
                      child: Padding(
                        padding: const EdgeInsets.all(32),
                        child: Column(
                          children: [
                            Icon(
                              Icons.search_off,
                              size: 64,
                              color: Colors.grey[400],
                            ),
                            const SizedBox(height: 16),
                            Text(
                              _searchQuery.isNotEmpty
                                  ? 'لا توجد نتائج للبحث'
                                  : 'لا توجد بيانات',
                              style: TextStyle(
                                fontSize: 16,
                                color: Colors.grey[600],
                                fontWeight: FontWeight.w500,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildFilterChip(String label, MapFilter filter, IconData icon) {
    final isSelected = _selectedFilter == filter;
    return InkWell(
      onTap: () {
        setState(() {
          _selectedFilter = filter;
          _updateFilteredData();
        });
      },
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
        decoration: BoxDecoration(
          color: isSelected ? const Color(0xFF2C3E50) : Colors.white,
          borderRadius: BorderRadius.circular(20),
          border: Border.all(
            color: isSelected ? const Color(0xFF2C3E50) : Colors.grey.shade300,
          ),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(
              icon,
              size: 18,
              color: isSelected ? Colors.white : const Color(0xFF2C3E50),
            ),
            const SizedBox(width: 6),
            Text(
              label,
              style: TextStyle(
                color: isSelected ? Colors.white : const Color(0xFF2C3E50),
                fontWeight: isSelected ? FontWeight.bold : FontWeight.normal,
                fontSize: 14,
              ),
            ),
          ],
        ),
      ),
    );
  }

  String _formatDistance(double meters) {
    if (meters < 1000) {
      return '${meters.round()} م';
    } else {
      return '${(meters / 1000).toStringAsFixed(1)} كم';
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

  Widget _buildSectionHeader(String title) {
    return Text(
      title,
      style: const TextStyle(
        fontSize: 16,
        fontWeight: FontWeight.bold,
        color: Color(0xFF2C3E50),
      ),
    );
  }

  Widget _buildStationCard(String name, String distance) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(12),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.05),
            blurRadius: 8,
            offset: const Offset(0, 2),
          ),
        ],
      ),
      child: Row(
        children: [
          Container(
            width: 40,
            height: 40,
            decoration: BoxDecoration(
              color: const Color(0xFF2C3E50).withValues(alpha: 0.1),
              borderRadius: BorderRadius.circular(10),
            ),
            child: const Icon(Icons.place, color: Color(0xFF2C3E50), size: 24),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  name,
                  style: const TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.bold,
                    color: Color(0xFF2C3E50),
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  'محطة • $distance',
                  style: TextStyle(fontSize: 13, color: Colors.grey[600]),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildBusCard(
    String title,
    String subtitle,
    String statusText,
    Color statusColor,
    String? distance,
  ) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(12),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.05),
            blurRadius: 8,
            offset: const Offset(0, 2),
          ),
        ],
      ),
      child: Row(
        children: [
          Container(
            width: 40,
            height: 40,
            decoration: BoxDecoration(
              color: statusColor.withValues(alpha: 0.1),
              borderRadius: BorderRadius.circular(10),
            ),
            child: Icon(Icons.directions_bus, color: statusColor, size: 24),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: const TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.bold,
                    color: Color(0xFF2C3E50),
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  subtitle,
                  style: TextStyle(fontSize: 13, color: Colors.grey[600]),
                ),
              ],
            ),
          ),
          Column(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 10,
                  vertical: 6,
                ),
                decoration: BoxDecoration(
                  color: statusColor.withValues(alpha: 0.1),
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(color: statusColor.withValues(alpha: 0.3)),
                ),
                child: Text(
                  statusText,
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.bold,
                    color: statusColor,
                  ),
                ),
              ),
              if (distance != null) ...[
                const SizedBox(height: 4),
                Text(
                  distance,
                  style: TextStyle(fontSize: 11, color: Colors.grey[600]),
                ),
              ],
            ],
          ),
        ],
      ),
    );
  }
}
