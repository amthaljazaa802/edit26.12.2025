import 'package:flutter/material.dart';
import 'package:latlong2/latlong.dart';
import 'package:geolocator/geolocator.dart';
import '../main_map_screen.dart';
import '../../../repositories/transport_repository.dart';
import '../../../models/bus.dart';
import '../../../models/bus_stop.dart';

enum SearchResultType { stop, bus }

class SearchResult {
  final SearchResultType type;
  final String id;

  const SearchResult.stop(this.id) : type = SearchResultType.stop;
  const SearchResult.bus(this.id) : type = SearchResultType.bus;
}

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
    _selectedFilter = MapFilter.all;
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
    // Force search results to ignore filters and always show all matches
    _selectedFilter = MapFilter.all;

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
    // Force a light surface so search UI never inherits dark mode backgrounds
    return Scaffold(
      backgroundColor: const Color(0xFFF6F7FB),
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
                      widget.onFilterChanged(MapFilter.all);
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
                          onTap: () {
                            Navigator.pop(context, SearchResult.stop(stop.id));
                          },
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
                      final distance = widget.userLocation != null
                          ? _calculateDistance(
                              widget.userLocation!,
                              bus.position,
                            )
                          : null;
                      final lineName =
                          _getLineNameById(bus.lineId) ?? 'حافلة غير معروفة';
                      return Padding(
                        padding: const EdgeInsets.only(bottom: 12),
                        child: _buildBusCard(
                          lineName,
                          'لوحة: ${bus.licensePlate}',
                          _getBusStatusText(bus.status),
                          _getBusStatusColor(bus.status),
                          distance != null ? _formatDistance(distance) : null,
                          onTap: () {
                            Navigator.pop(context, SearchResult.bus(bus.id));
                          },
                        ),
                      );
                    }).toList(),
                  ],

                  if (_filteredStops.isEmpty && _filteredBuses.isEmpty)
                    const Padding(
                      padding: EdgeInsets.only(top: 32),
                      child: Center(
                        child: Text(
                          'لا توجد نتائج مطابقة',
                          style: TextStyle(
                            fontSize: 15,
                            color: Color(0xFF2C3E50),
                            fontWeight: FontWeight.w600,
                          ),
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

  Widget _buildStationCard(
    String name,
    String distance, {
    VoidCallback? onTap,
  }) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(12),
      child: Container(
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
              child: const Icon(
                Icons.place,
                color: Color(0xFF2C3E50),
                size: 24,
              ),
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
      ),
    );
  }

  Widget _buildBusCard(
    String title,
    String subtitle,
    String statusText,
    Color statusColor,
    String? distance, {
    VoidCallback? onTap,
  }) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(12),
      child: Container(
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
                    border: Border.all(
                      color: statusColor.withValues(alpha: 0.3),
                    ),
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
      ),
    );
  }
}
