// BusTrackingSystem/static/js/dashboard.js
// محسّن ليطابق تصميم التطبيقات الحديثة

console.log('🚀 Dashboard.js loaded successfully!');
console.log('📦 Leaflet available?', typeof L !== 'undefined');

// Global refresh function
window.refreshDashboard = function() {
    const btn = document.getElementById('refresh-btn');
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<span class="material-icons text-xl animate-spin">refresh</span><span>جاري التحديث...</span>';
    }
    
    // Refresh all data
    if (typeof fetchDashboardMetrics === 'function') fetchDashboardMetrics();
    if (typeof fetchBusStatus === 'function') fetchBusStatus();
    if (typeof fetchActiveAlerts === 'function') fetchActiveAlerts();
    if (typeof window.fetchBusLocations === 'function') window.fetchBusLocations();
    
    updateLastUpdateTime();
    
    setTimeout(() => {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = '<span class="material-icons text-xl">refresh</span><span data-i18n="dashboard.buttons.refresh">تحديث</span>';
        }
    }, 1000);
};

// Update last update time
window.updateLastUpdateTime = function() {
    const lastUpdate = document.getElementById('last-update');
    if (lastUpdate) {
        const now = new Date();
        const timeStr = now.toLocaleTimeString('ar-SA', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        lastUpdate.innerHTML = `
            <span class="material-icons text-lg">schedule</span>
            <span>${timeStr}</span>
        `;
    }
};

// Wait for both DOM and localization to be ready
function initDashboard() {
    console.log('🔄 initDashboard() called');
    
    const busStatusTableBody = document.querySelector('#bus-status-table-body');
    const metricsContent = document.getElementById('metrics-content');
    const alertsContainer = document.getElementById('active-alerts-container');

    // تنسيق الوقت الحالي
    function formatTime(dateString) {
        if (!dateString) return window.i18n.getText('dashboard.time.now');
        const date = new Date(dateString);
        const now = new Date();
        const diff = Math.floor((now - date) / 1000);
        
        if (diff < 60) return window.i18n.getText('dashboard.time.justNow');
        if (diff < 3600) return window.i18n.getTextFormatted('dashboard.time.minutesAgo', Math.floor(diff / 60));
        if (diff < 86400) return window.i18n.getTextFormatted('dashboard.time.hoursAgo', Math.floor(diff / 3600));
        const lang = localStorage.getItem('language') || 'ar';
        return date.toLocaleDateString(lang === 'ar' ? 'ar-SA' : 'en-US');
    }

    // الحصول على نوع الحالة مع اللون والأيقونة
    function getStatusBadge(status) {
        const statusMap = {
            'active': { text: window.i18n.getText('dashboard.status.active'), class: 'status-badge status-active', icon: 'check_circle' },
            'inactive': { text: window.i18n.getText('dashboard.status.inactive'), class: 'status-badge status-inactive', icon: 'cancel' },
            'on_route': { text: window.i18n.getText('dashboard.status.onRoute'), class: 'status-badge status-active', icon: 'directions' },
            'delayed': { text: window.i18n.getText('dashboard.status.delayed'), class: 'status-badge status-warning', icon: 'schedule' },
            'off_route': { text: window.i18n.getText('dashboard.status.offRoute'), class: 'status-badge status-danger', icon: 'warning' },
        };
        return statusMap[status] || { text: window.i18n.getText('dashboard.status.unknown'), class: 'status-badge status-inactive', icon: 'help' };
    }

    // جلب وعرض مقاييس لوحة التحكم الرئيسية
    async function fetchDashboardMetrics() {
        if (!metricsContent) return;
        try {
            const [busesRes, routesRes, stopsRes, alertsRes] = await Promise.all([
                fetch('/api/buses/'),
                fetch('/api/bus-lines/'),
                fetch('/api/bus-stops/'),
                fetch('/api/alerts/')
            ]);

            const buses = await busesRes.json();
            const routes = await routesRes.json();
            const stops = await stopsRes.json();
            const alerts = await alertsRes.json();

            const totalBuses = Array.isArray(buses) ? buses.length : (buses.results ? buses.results.length : 0);
            const totalRoutes = Array.isArray(routes) ? routes.length : (routes.results ? routes.results.length : 0);
            const totalStops = Array.isArray(stops) ? stops.length : (stops.results ? stops.results.length : 0);
            const activeBuses = (Array.isArray(buses) ? buses : buses.results || []).filter(b => b.status === 'active').length;
            const activeAlerts = Array.isArray(alerts) ? alerts.filter(a => !a.is_resolved).length : (alerts.results ? alerts.results.filter(a => !a.is_resolved).length : 0);

            metricsContent.innerHTML = `
                <div class="bg-white dark:bg-surface-dark rounded-xl shadow-sm border border-gray-100 dark:border-gray-800 p-6 card-hover">
                    <div class="flex items-center justify-between">
                        <div>
                            <p class="text-gray-500 dark:text-gray-400 text-sm font-medium" data-i18n="dashboard.metrics.totalBuses">${window.i18n.getText('dashboard.metrics.totalBuses')}</p>
                            <p class="text-3xl font-bold text-gray-900 dark:text-white mt-2">${totalBuses}</p>
                            <p class="text-xs text-gray-500 dark:text-gray-400 mt-1">${window.i18n.getTextFormatted('dashboard.metrics.activeBuses', activeBuses)}</p>
                        </div>
                        <div class="w-12 h-12 bg-primary/10 rounded-lg flex items-center justify-center">
                            <span class="material-symbols-outlined text-primary text-2xl">directions_bus</span>
                        </div>
                    </div>
                </div>
                <div class="bg-white dark:bg-surface-dark rounded-xl shadow-sm border border-gray-100 dark:border-gray-800 p-6 card-hover">
                    <div class="flex items-center justify-between">
                        <div>
                            <p class="text-gray-500 dark:text-gray-400 text-sm font-medium" data-i18n="dashboard.metrics.routes">${window.i18n.getText('dashboard.metrics.routes')}</p>
                            <p class="text-3xl font-bold text-info mt-2">${totalRoutes}</p>
                            <p class="text-xs text-gray-500 dark:text-gray-400 mt-1">${window.i18n.getText('dashboard.metrics.activeRoute')}</p>
                        </div>
                        <div class="w-12 h-12 bg-info/10 rounded-lg flex items-center justify-center">
                            <span class="material-symbols-outlined text-info text-2xl">route</span>
                        </div>
                    </div>
                </div>
                <div class="bg-white dark:bg-surface-dark rounded-xl shadow-sm border border-gray-100 dark:border-gray-800 p-6 card-hover">
                    <div class="flex items-center justify-between">
                        <div>
                            <p class="text-gray-500 dark:text-gray-400 text-sm font-medium" data-i18n="dashboard.metrics.stops">${window.i18n.getText('dashboard.metrics.stops')}</p>
                            <p class="text-3xl font-bold text-success mt-2">${totalStops}</p>
                            <p class="text-xs text-gray-500 dark:text-gray-400 mt-1">${window.i18n.getText('dashboard.metrics.availableStop')}</p>
                        </div>
                        <div class="w-12 h-12 bg-success/10 rounded-lg flex items-center justify-center">
                            <span class="material-symbols-outlined text-success text-2xl">location_on</span>
                        </div>
                    </div>
                </div>
                <div class="bg-white dark:bg-surface-dark rounded-xl shadow-sm border border-gray-100 dark:border-gray-800 p-6 card-hover">
                    <div class="flex items-center justify-between">
                        <div>
                            <p class="text-gray-500 dark:text-gray-400 text-sm font-medium" data-i18n="dashboard.metrics.alerts">${window.i18n.getText('dashboard.metrics.alerts')}</p>
                            <p class="text-3xl font-bold ${activeAlerts > 0 ? 'text-warning' : 'text-success'} mt-2">${activeAlerts}</p>
                            <p class="text-xs text-gray-500 dark:text-gray-400 mt-1">${window.i18n.getText('dashboard.metrics.activeAlert')}</p>
                        </div>
                        <div class="w-12 h-12 ${activeAlerts > 0 ? 'bg-warning/10' : 'bg-success/10'} rounded-lg flex items-center justify-center">
                            <span class="material-symbols-outlined ${activeAlerts > 0 ? 'text-warning' : 'text-success'} text-2xl">notifications_active</span>
                        </div>
                    </div>
                </div>
            `;
        } catch (error) {
            console.error('Failed to fetch dashboard metrics:', error);
            metricsContent.innerHTML = `<p class="text-center text-red-500">${window.i18n.getText('dashboard.errors.loadData')}</p>`;
        }
    }

    // جلب وعرض حالة الحافلات الحالية
    async function fetchBusStatus() {
        if (!busStatusTableBody) return;
        try {
            const response = await fetch('/api/buses/');
            const data = await response.json();
            const buses = Array.isArray(data) ? data : data.results;
            
            if (buses && buses.length > 0) {
                busStatusTableBody.innerHTML = '';
                buses.forEach(bus => {
                    const routeName = bus.bus_line ? bus.bus_line.route_name : window.i18n.getText('dashboard.table.notSpecified');
                    const isActive = bus.status === 'active' || bus.status === 'on_route';
                    const status = getStatusBadge(bus.status || 'inactive');
                    const lastUpdate = bus.updated_at ? formatTime(bus.updated_at) : window.i18n.getText('dashboard.table.notUpdated');
                    const lang = localStorage.getItem('language') || 'ar';
                    const speedUnit = lang === 'ar' ? 'كم/س' : 'km/h';
                    // السرعة الحقيقية من السيرفر أو 0 إذا غير نشط
                    const speed = isActive && bus.current_speed ? `${Math.round(bus.current_speed)} ${speedUnit}` : `0 ${speedUnit}`;
                    
                    const row = `
                        <tr class="border-b border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800/30 transition-smooth">
                            <td class="px-6 py-4 text-right text-sm font-medium text-gray-900 dark:text-white">${bus.bus_id || 'N/A'}</td>
                            <td class="px-6 py-4 text-right text-sm text-gray-700 dark:text-gray-300 font-mono">${bus.license_plate || 'N/A'}</td>
                            <td class="px-6 py-4 text-right text-sm text-gray-700 dark:text-gray-300">${routeName}</td>
                            <td class="px-6 py-4 text-right text-sm">
                                <span class="${status.class}">
                                    <span class="material-symbols-outlined text-sm">${status.icon}</span>
                                    ${status.text}
                                </span>
                            </td>
                            <td class="px-6 py-4 text-right text-sm text-gray-700 dark:text-gray-300">${speed}</td>
                            <td class="px-6 py-4 text-right text-sm text-gray-500 dark:text-gray-400">${lastUpdate}</td>
                        </tr>
                    `;
                    busStatusTableBody.innerHTML += row;
                });
            } else {
                busStatusTableBody.innerHTML = `<tr><td colspan="6" class="px-6 py-8 text-center text-gray-500 dark:text-gray-400">${window.i18n.getText('dashboard.table.noBuses')}</td></tr>`;
            }
        } catch (error) {
            console.error('Failed to fetch bus status:', error);
            busStatusTableBody.innerHTML = `<tr><td colspan="6" class="px-6 py-4 text-center text-red-500">${window.i18n.getText('dashboard.errors.loadBuses')}</td></tr>`;
        }
    }

    // جلب وعرض التنبيهات النشطة
    async function fetchActiveAlerts() {
        if (!alertsContainer) return;
        try {
            const response = await fetch('/api/alerts/');
            const data = await response.json();
            const alerts = Array.isArray(data) ? data : data.results;

            alertsContainer.innerHTML = ''; 
            const activeAlerts = alerts.filter(alert => !alert.is_resolved);

            if (activeAlerts.length > 0) {
                activeAlerts.forEach(alert => {
                    const busIdentifier = alert.bus ? alert.bus.license_plate || alert.bus.bus_id : window.i18n.getText('dashboard.alerts.unknown');
                    const alertType = alert.alert_type === 'OFF_ROUTE' ? window.i18n.getText('dashboard.status.offRoute') : alert.alert_type;
                    const alertHtml = `
                        <div class="bg-red-50 dark:bg-red-900/20 border-l-4 border-red-500 rounded-lg p-4 flex items-start gap-3">
                            <div class="flex-shrink-0">
                                <span class="material-symbols-outlined text-red-500 text-2xl">warning</span>
                            </div>
                            <div class="flex-1 min-w-0">
                                <p class="font-semibold text-red-800 dark:text-red-300">${window.i18n.getTextFormatted('dashboard.alerts.busLabel', busIdentifier)}</p>
                                <p class="text-sm text-red-700 dark:text-red-400 mt-1">${alertType}</p>
                                <p class="text-xs text-red-600 dark:text-red-500 mt-2">${alert.message || ''}</p>
                            </div>
                            <button class="flex-shrink-0 text-red-500 hover:text-red-700 dark:hover:text-red-300">
                                <span class="material-symbols-outlined">close</span>
                            </button>
                        </div>
                    `;
                    alertsContainer.innerHTML += alertHtml;
                });
            } else {
                alertsContainer.innerHTML = `
                    <div class="text-center py-8 text-gray-500 dark:text-gray-400">
                        <span class="material-symbols-outlined text-4xl mb-2 block opacity-50">check_circle</span>
                        <p>${window.i18n.getText('dashboard.alerts.noAlerts')}</p>
                    </div>
                `;
            }
        } catch (error) {
            console.error('Failed to fetch alerts:', error);
            alertsContainer.innerHTML = `<p class="text-center text-red-500">${window.i18n.getText('dashboard.errors.loadAlerts')}</p>`;
        }
    }

    // تحديث البيانات كل 10 ثواني
    function setupAutoRefresh() {
        setInterval(() => {
            fetchBusStatus();
            fetchActiveAlerts();
            updateLastUpdateTime();
        }, 10000);
        
        // Update metrics less frequently (every 30 seconds)
        setInterval(() => {
            fetchDashboardMetrics();
        }, 30000);
    }

    // استدعاء جميع الدوال عند تحميل الصفحة
    fetchDashboardMetrics();
    fetchBusStatus();
    fetchActiveAlerts();
    setupAutoRefresh();
    updateLastUpdateTime();
    
    // Listen for language changes and refresh content
    window.addEventListener('languageChanged', function() {
        fetchDashboardMetrics();
        fetchBusStatus();
        fetchActiveAlerts();
        
        // Initialize map with retry mechanism
        let mapInitAttempts = 0;
        const maxAttempts = 5;
        
        function tryInitMap() {
            mapInitAttempts++;
            console.log(`Map init attempt ${mapInitAttempts}/${maxAttempts}`);
            console.log('Leaflet available?', typeof L !== 'undefined');
            console.log('Map container exists?', document.getElementById('live-tracking-map') !== null);
            
            if (typeof L !== 'undefined' && document.getElementById('live-tracking-map')) {
                console.log('✅ All requirements met, initializing map...');
                initLiveTrackingMap();
            } else if (mapInitAttempts < maxAttempts) {
                console.log(`⏳ Waiting... retrying in 1 second`);
                setTimeout(tryInitMap, 1000);
            } else {
                console.error('❌ Failed to initialize map after', maxAttempts, 'attempts');
                const loadingDiv = document.getElementById('map-loading');
                if (loadingDiv) {
                    loadingDiv.innerHTML = `
                        <div class="text-center">
                            <p class="text-red-500 font-bold mb-2">خطأ: لم يتم تحميل مكتبة الخرائط</p>
                            <p class="text-sm text-gray-600 mb-4">
                                ${typeof L === 'undefined' ? 'Leaflet library not loaded' : 'Map container not found'}
                            </p>
                            <button onclick="location.reload()" 
                                    class="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700">
                                إعادة المحاولة
                            </button>
                        </div>
                    `;
                }
            }
        }
        
        // Start trying after a short delay
        setTimeout(tryInitMap, 1000);
    });
}

// Initialize Live Tracking Map
window.liveMap = null;
let busMarkers = {};
let wsConnection = null;

// Animate marker movement smoothly
function animateMarker(marker, startLatLng, endLatLng, duration) {
    const startTime = Date.now();
    const startLat = startLatLng.lat;
    const startLng = startLatLng.lng;
    const endLat = endLatLng.lat;
    const endLng = endLatLng.lng;
    
    function frame() {
        const elapsed = Date.now() - startTime;
        const progress = Math.min(elapsed / duration, 1);
        
        // Easing function for smooth movement
        const easeProgress = progress < 0.5 
            ? 2 * progress * progress 
            : -1 + (4 - 2 * progress) * progress;
        
        const currentLat = startLat + (endLat - startLat) * easeProgress;
        const currentLng = startLng + (endLng - startLng) * easeProgress;
        
        marker.setLatLng([currentLat, currentLng]);
        
        if (progress < 1) {
            requestAnimationFrame(frame);
        }
    }
    
    requestAnimationFrame(frame);
}

function initLiveTrackingMap() {
    console.log('🗺️ === INITIALIZING MAP ===');
    
    const mapDiv = document.getElementById('live-tracking-map');
    const loadingDiv = document.getElementById('map-loading');
    
    if (!mapDiv) {
        console.error('❌ Map div #live-tracking-map NOT FOUND');
        return;
    }
    
    console.log('✅ Map div found');
    console.log('📏 Dimensions:', mapDiv.offsetWidth, 'x', mapDiv.offsetHeight);
    
    if (typeof L === 'undefined') {
        console.error('❌ Leaflet NOT loaded');
        if (loadingDiv) {
            loadingDiv.innerHTML = '<div class="text-center"><p class="text-red-500">Leaflet library not loaded!</p></div>';
        }
        return;
    }
    
    console.log('✅ Leaflet loaded, version:', L.version);

    try {
        console.log('Creating map instance...');
        
        // Create map - اللاذقية (Lattakia)
        window.liveMap = L.map('live-tracking-map', {
            center: [35.5311, 35.7795],
            zoom: 13
        });
        
        console.log('✅ Map created');

        // Add OpenStreetMap tiles
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '© OpenStreetMap'
        }).addTo(window.liveMap);
        
        console.log('✅ Tiles added');

        // Add marker for Lattakia
        L.marker([35.5311, 35.7795])
            .addTo(window.liveMap)
            .bindPopup('<b>اللاذقية</b><br>Lattakia, Syria')
            .openPopup();
        
        console.log('✅ Marker added');

        // Hide loading and fix size
        setTimeout(() => {
            if (loadingDiv) {
                loadingDiv.style.display = 'none';
                console.log('✅ Loading hidden');
            }
            window.liveMap.invalidateSize();
            console.log('✅ Size invalidated');
            console.log('🎉 === MAP INITIALIZATION COMPLETE ===');
        }, 1000);

        // Load buses
        window.fetchBusLocations();
        setupWebSocket();
        setInterval(window.fetchBusLocations, 10000);
        
    } catch (err) {
        console.error('❌ MAP ERROR:', err);
        if (loadingDiv) {
            loadingDiv.innerHTML = `
                <div class="text-center p-6">
                    <p class="text-red-500 font-bold text-lg mb-2">❌ خطأ في تحميل الخريطة</p>
                    <p class="text-sm text-gray-600 mb-4">${err.message}</p>
                    <button onclick="location.reload()" 
                            class="px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 font-bold">
                        🔄 إعادة المحاولة
                    </button>
                </div>
            `;
        }
    }
}

// Fetch current bus locations from API
window.fetchBusLocations = async function() {
    try {
        console.log('📡 Fetching bus locations...');
        const response = await fetch('/api/buses/');
        const buses = await response.json();
        console.log('📦 Received buses:', buses);
        
        const busesArray = Array.isArray(buses) ? buses : (buses.results || []);
        console.log(`🚌 Processing ${busesArray.length} buses`);
        
        busesArray.forEach(bus => {
            // Check if bus has location data (nested object)
            if (bus.current_location && bus.current_location.latitude && bus.current_location.longitude) {
                console.log(`✅ Bus ${bus.license_plate} has location:`, bus.current_location);
                updateBusMarker(bus);
            } else {
                console.log(`⚠️ Bus ${bus.license_plate} has no location data`);
            }
        });
    } catch (error) {
        console.error('❌ Error fetching bus locations:', error);
    }
}

// Update or create bus marker on map
window.updateBusMarker = function(bus) {
    if (!window.liveMap) {
        console.log('⚠️ Map not ready yet');
        return;
    }

    // Extract lat/lng from nested current_location object or direct properties
    const lat = bus.latitude || (bus.current_location ? parseFloat(bus.current_location.latitude) : null);
    const lng = bus.longitude || (bus.current_location ? parseFloat(bus.current_location.longitude) : null);
    
    if (!lat || !lng || isNaN(lat) || isNaN(lng)) return;

    // Determine marker color based on status
    let color = '#10b981'; // green - default active
    if (bus.status === 'delayed') {
        color = '#f59e0b'; // orange - delayed
    } else if (bus.status === 'off_route') {
        color = '#ef4444'; // red - off route
    } else if (bus.status === 'inactive') {
        color = '#9ca3af'; // gray - inactive
    }

    // Create custom icon
    const busIcon = L.divIcon({
        className: 'bus-marker',
        html: `
            <div style="
                background-color: ${color};
                width: 32px;
                height: 32px;
                border-radius: 50%;
                border: 3px solid white;
                box-shadow: 0 2px 8px rgba(0,0,0,0.3);
                display: flex;
                align-items: center;
                justify-content: center;
                font-size: 16px;
                color: white;
                position: relative;
                transition: all 0.3s ease;
            ">
                🚌
                <div style="
                    position: absolute;
                    top: -2px;
                    right: -2px;
                    width: 10px;
                    height: 10px;
                    background-color: #10b981;
                    border: 2px solid white;
                    border-radius: 50%;
                    animation: pulse 2s infinite;
                "></div>
            </div>
            <style>
                @keyframes pulse {
                    0%, 100% { opacity: 1; transform: scale(1); }
                    50% { opacity: 0.5; transform: scale(1.2); }
                }
            </style>
        `,
        iconSize: [32, 32],
        iconAnchor: [16, 16],
        popupAnchor: [0, -16]
    });

    const busId = bus.bus_id || bus.id;

    // Update existing marker with smooth animation or create new one
    if (busMarkers[busId]) {
        // Smooth transition to new position
        const currentLatLng = busMarkers[busId].getLatLng();
        const newLatLng = L.latLng(lat, lng);
        
        // Animate marker movement
        animateMarker(busMarkers[busId], currentLatLng, newLatLng, 1000);
        busMarkers[busId].setIcon(busIcon);
    } else {
        const marker = L.marker([lat, lng], { icon: busIcon }).addTo(window.liveMap);
        
        // Create popup content
        const statusText = bus.status === 'active' || bus.status === 'on_route' ? 'نشط' :
                          bus.status === 'delayed' ? 'متأخر' :
                          bus.status === 'off_route' ? 'خارج المسار' : 'غير نشط';
        
        const popupContent = `
            <div style="text-align: right; font-family: Cairo, sans-serif;">
                <h3 style="font-size: 16px; font-weight: bold; margin-bottom: 8px; color: #1e293b;">
                    ${bus.bus_number || 'باص ' + bus.bus_id}
                </h3>
                <div style="font-size: 14px; color: #64748b; margin-bottom: 4px;">
                    <strong>لوحة:</strong> ${bus.license_plate || 'غير محدد'}
                </div>
                <div style="font-size: 14px; color: #64748b; margin-bottom: 4px;">
                    <strong>الخط:</strong> ${bus.bus_line_name || 'غير محدد'}
                </div>
                <div style="font-size: 14px; margin-bottom: 4px;">
                    <strong>الحالة:</strong> 
                    <span style="
                        display: inline-block;
                        padding: 2px 8px;
                        border-radius: 12px;
                        background-color: ${color}20;
                        color: ${color};
                        font-weight: 600;
                    ">${statusText}</span>
                </div>
                ${bus.speed ? `
                    <div style="font-size: 14px; color: #64748b;">
                        <strong>السرعة:</strong> ${bus.speed} كم/س
                    </div>
                ` : ''}
            </div>
        `;
        
        marker.bindPopup(popupContent);
        busMarkers[bus.bus_id] = marker;
    }
}

// Setup WebSocket connection for real-time updates
function setupWebSocket() {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws/bus-locations/`;
    
    const wsStatus = document.getElementById('ws-status');
    
    try {
        console.log('🔌 Connecting to WebSocket:', wsUrl);
        wsConnection = new WebSocket(wsUrl);
        
        // Update connection status
        if (wsStatus) {
            wsStatus.innerHTML = `
                <span class="w-2 h-2 bg-yellow-400 rounded-full animate-pulse"></span>
                <span>جاري الاتصال...</span>
            `;
            wsStatus.className = 'flex items-center gap-1 text-sm text-yellow-400';
        }
        
        wsConnection.onopen = () => {
            console.log('✅ WebSocket connected for live tracking');
            if (wsStatus) {
                wsStatus.innerHTML = `
                    <span class="w-2 h-2 bg-success rounded-full animate-pulse"></span>
                    <span>متصل مباشر</span>
                `;
                wsStatus.className = 'flex items-center gap-1 text-sm text-success';
            }
        };
        
        wsConnection.onmessage = (event) => {
            try {
                const data = JSON.parse(event.data);
                console.log('📦 WebSocket received:', data);
                
                // Handle different message types
                if (data.type === 'bus_location_update' && data.data) {
                    updateBusMarker(data.data);
                } else if (data.bus_data) {
                    updateBusMarker(data.bus_data);
                } else if (data.bus_id) {
                    // Direct bus data
                    updateBusMarker(data);
                }
                
                // Update metrics and tables periodically (throttled)
                if (!window.lastWSUpdate || Date.now() - window.lastWSUpdate > 5000) {
                    fetchDashboardMetrics();
                    fetchBusStatus();
                    window.lastWSUpdate = Date.now();
                }
            } catch (error) {
                console.error('❌ Error parsing WebSocket message:', error);
            }
        };
        
        wsConnection.onerror = (error) => {
            console.error('❌ WebSocket error:', error);
            if (wsStatus) {
                wsStatus.innerHTML = `
                    <span class="w-2 h-2 bg-red-500 rounded-full"></span>
                    <span>خطأ في الاتصال</span>
                `;
                wsStatus.className = 'flex items-center gap-1 text-sm text-red-500';
            }
        };
        
        wsConnection.onclose = () => {
            console.log('🔄 WebSocket closed, reconnecting in 5s...');
            if (wsStatus) {
                wsStatus.innerHTML = `
                    <span class="w-2 h-2 bg-gray-400 rounded-full"></span>
                    <span>إعادة الاتصال...</span>
                `;
                wsStatus.className = 'flex items-center gap-1 text-sm text-gray-400';
            }
            setTimeout(setupWebSocket, 5000);
        };
    } catch (error) {
        console.error('❌ Error setting up WebSocket:', error);
        if (wsStatus) {
            wsStatus.innerHTML = `
                <span class="w-2 h-2 bg-red-500 rounded-full"></span>
                <span>فشل الاتصال</span>
            `;
            wsStatus.className = 'flex items-center gap-1 text-sm text-red-500';
        }
    }
}

// Wait for localization to be ready before initializing dashboard
function startDashboard() {
    if (window.i18n && window.i18n.ready) {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', initDashboard);
        } else {
            initDashboard();
        }
    } else {
        // Wait for translations to load
        setTimeout(startDashboard, 50);
    }
}

// Start the dashboard when script loads
startDashboard();