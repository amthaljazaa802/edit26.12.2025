// BusTrackingSystem/static/js/dashboard.js
// محسّن ليطابق تصميم التطبيقات الحديثة

// Translation helper
const t = (key, fallback) => window.localizationManager ? window.localizationManager.translate(key) : fallback;

// CSRF helper for unsafe requests
function getCookie(name) {
    let cookieValue = null;
    if (document.cookie && document.cookie !== '') {
        const cookies = document.cookie.split(';');
        for (let i = 0; i < cookies.length; i++) {
            const cookie = cookies[i].trim();
            if (cookie.substring(0, name.length + 1) === (name + '=')) {
                cookieValue = decodeURIComponent(cookie.substring(name.length + 1));
                break;
            }
        }
    }
    return cookieValue;
}

console.log('🚀 Dashboard.js loaded successfully!');
console.log('📦 Leaflet available?', typeof L !== 'undefined');

// Global refresh function
window.refreshDashboard = function() {
    const btn = document.getElementById('refresh-btn');
    if (btn) {
        btn.disabled = true;
            btn.innerHTML = '<img src="/static/icons/schedule.svg" class="w-5 h-5 animate-spin" alt=""/><span class="ml-1">جاري التحديث...</span>';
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
            btn.innerHTML = '<img src="/static/icons/schedule.svg" class="w-5 h-5" alt=""/><span class="ml-1" data-i18n="dashboard.buttons.refresh">تحديث</span>';
        }
    }, 1000);
};

// Update last update time
window.updateLastUpdateTime = function() {
    const lastUpdate = document.getElementById('last-update');
    if (lastUpdate) {
        const now = new Date();
        const timeStr = now.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        lastUpdate.innerHTML = `
            <img src="/static/icons/schedule.svg" class="w-5 h-5" alt=""/>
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
        return date.toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en-US');
    }

    // الحصول على نوع الحالة مع اللون والأيقونة
    function getStatusBadge(status) {
        const statusMap = {
            'active': { text: window.i18n.getText('dashboard.status.active'), class: 'status-badge status-active', icon: '/static/icons/check_circle.svg' },
            'inactive': { text: window.i18n.getText('dashboard.status.inactive'), class: 'status-badge status-inactive', icon: '/static/icons/warning.svg' },
            'on_route': { text: window.i18n.getText('dashboard.status.onRoute'), class: 'status-badge status-active', icon: '/static/icons/route.svg' },
            'delayed': { text: window.i18n.getText('dashboard.status.delayed'), class: 'status-badge status-warning', icon: '/static/icons/schedule.svg' },
            'off_route': { text: window.i18n.getText('dashboard.status.offRoute'), class: 'status-badge status-danger', icon: '/static/icons/warning.svg' },
        };
        return statusMap[status] || { text: window.i18n.getText('dashboard.status.unknown'), class: 'status-badge status-inactive', icon: '/static/icons/warning.svg' };
    }

    // جلب وعرض مقاييس لوحة التحكم الرئيسية
    window.fetchDashboardMetrics = async function() {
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

            const busesArray = Array.isArray(buses) ? buses : (buses.results || []);
            const routesArray = Array.isArray(routes) ? routes : (routes.results || []);
            const stopsArray = Array.isArray(stops) ? stops : (stops.results || []);
            const alertsArray = Array.isArray(alerts) ? alerts : (alerts.results || []);
            
            const totalBuses = busesArray.length;
            const totalRoutes = routesArray.length;
            const totalStops = stopsArray.length;
            // الحافلات النشطة = التي لديها is_active = true (بناءً على آخر تحديث موقع خلال 5 دقائق)
            const activeBuses = busesArray.filter(b => b.is_active === true).length;
            const activeAlerts = alertsArray.filter(a => !a.is_resolved).length;

            metricsContent.innerHTML = `
                <div class="bg-white dark:bg-surface-dark rounded-xl shadow-sm border border-gray-100 dark:border-gray-800 p-6 card-hover">
                    <div class="flex items-center justify-between">
                        <div>
                            <p class="text-gray-500 dark:text-gray-400 text-sm font-medium" data-i18n="dashboard.metrics.totalBuses">${window.i18n.getText('dashboard.metrics.totalBuses')}</p>
                            <p class="text-3xl font-bold text-gray-900 dark:text-white mt-2">${totalBuses}</p>
                            <p class="text-xs text-gray-500 dark:text-gray-400 mt-1">${window.i18n.getTextFormatted('dashboard.metrics.activeBuses', activeBuses)}</p>
                        </div>
                        <div class="w-12 h-12 bg-primary/10 rounded-lg flex items-center justify-center">
                            <img src="/static/icons/directions_bus.svg" class="w-7 h-7" alt=""/>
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
                            <img src="/static/icons/route.svg" class="w-7 h-7" alt=""/>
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
                            <img src="/static/icons/location_on.svg" class="w-7 h-7" alt=""/>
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
                            <img src="/static/icons/warning.svg" class="w-7 h-7" alt=""/>
                        </div>
                    </div>
                </div>
            `;
        } catch (error) {
            console.error('Failed to fetch dashboard metrics:', error);
            metricsContent.innerHTML = `<p class="text-center text-red-500">${window.i18n.getText('dashboard.errors.loadData')}</p>`;
        }
    }

    // جلب وعرض حالة الحافلات الحالية - بيانات حقيقية
    window.fetchBusStatus = async function() {
        if (!busStatusTableBody) return;
        try {
            const response = await fetch('/api/buses/');
            const data = await response.json();
            const buses = Array.isArray(data) ? data : data.results;
            
            if (buses && buses.length > 0) {
                busStatusTableBody.innerHTML = '';
                buses.forEach(bus => {
                    const routeName = bus.bus_line_name || (bus.bus_line ? bus.bus_line.route_name : null) || window.i18n.getText('dashboard.table.notSpecified');
                    // استخدام is_active الحقيقي من السيرفر
                    const isActive = bus.is_active === true;
                    // تحديد الحالة بناءً على is_active
                    const statusKey = isActive ? 'active' : 'inactive';
                    const status = getStatusBadge(statusKey);
                    // آخر تحديث من last_update أو updated_at
                    const lastUpdate = bus.last_update ? formatTime(bus.last_update) : (bus.updated_at ? formatTime(bus.updated_at) : window.i18n.getText('dashboard.table.notUpdated'));
                    const lang = localStorage.getItem('language') || 'ar';
                    const speedUnit = lang === 'ar' ? 'كم/س' : 'km/h';
                    // السرعة الحقيقية من السيرفر أو 0 إذا غير نشط
                    const speed = isActive && bus.current_speed ? `${Math.round(bus.current_speed)} ${speedUnit}` : `0 ${speedUnit}`;
                    
                    const row = `
                        <tr class="border-b border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800/30 transition-smooth">
                            <td class="px-6 py-4 text-right text-sm font-medium text-gray-900 dark:text-white">${bus.bus_id || t('common.na', 'N/A')}</td>
                            <td class="px-6 py-4 text-right text-sm text-gray-700 dark:text-gray-300 font-mono">${bus.license_plate || t('common.na', 'N/A')}</td>
                            <td class="px-6 py-4 text-right text-sm text-gray-700 dark:text-gray-300">${routeName}</td>
                            <td class="px-6 py-4 text-right text-sm">
                                <span class="${status.class} flex items-center gap-1">
                                    <img src="${status.icon}" class="w-4 h-4" alt=""/>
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
    async function resolveAlert(alertId, alertCard) {
        if (!alertId) return;
        try {
            const response = await fetch(`/api/alerts/${alertId}/`, {
                method: 'DELETE',
                headers: {
                    'X-CSRFToken': getCookie('csrftoken')
                }
            });

            if (response.ok) {
                if (alertCard) {
                    alertCard.remove();
                }

                // If no alerts remain, refresh to show empty state
                if (!alertsContainer.querySelector('.alert-card')) {
                    fetchActiveAlerts();
                }

                if (typeof fetchDashboardMetrics === 'function') {
                    fetchDashboardMetrics();
                }
            } else {
                console.error('Failed to resolve alert:', await response.text());
            }
        } catch (err) {
            console.error('Error resolving alert:', err);
        }
    }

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
                    const alertId = alert.alert_id || alert.id;
                    if (!alertId) return; // skip malformed records
                    const busIdentifier = alert.bus ? alert.bus.license_plate || alert.bus.bus_id : window.i18n.getText('dashboard.alerts.unknown');
                    const alertType = alert.alert_type === 'OFF_ROUTE' ? window.i18n.getText('dashboard.status.offRoute') : alert.alert_type;
                    const alertHtml = `
                        <div class="bg-red-50 dark:bg-red-900/20 border-l-4 border-red-500 rounded-lg p-4 flex items-start gap-3 alert-card" data-alert-id="${alertId}">
                            <div class="flex-shrink-0">
                                <span class="material-symbols-outlined text-red-500 text-2xl">warning</span>
                            </div>
                            <div class="flex-1 min-w-0">
                                <p class="font-semibold text-red-800 dark:text-red-300">${window.i18n.getTextFormatted('dashboard.alerts.busLabel', busIdentifier)}</p>
                                <p class="text-sm text-red-700 dark:text-red-400 mt-1">${alertType}</p>
                                <p class="text-xs text-red-600 dark:text-red-500 mt-2">${alert.message || ''}</p>
                            </div>
                            <button class="flex-shrink-0 text-red-500 hover:text-red-700 dark:hover:text-red-300" data-alert-id="${alertId}" aria-label="${window.i18n.getText('dashboard.alerts.dismiss') || 'Dismiss alert'}">
                                <span class="material-symbols-outlined">close</span>
                            </button>
                        </div>
                    `;
                    alertsContainer.innerHTML += alertHtml;
                });
            } else {
                alertsContainer.innerHTML = `
                    <div class="text-center py-8 text-gray-500 dark:text-gray-400">
                        <img src="/static/icons/check_circle_green.svg" alt="" class="w-12 h-12 mx-auto mb-3 opacity-80" />
                        <p>${window.i18n.getText('dashboard.alerts.noAlerts')}</p>
                    </div>
                `;
            }
        } catch (error) {
            console.error('Failed to fetch alerts:', error);
            alertsContainer.innerHTML = `<p class="text-center text-red-500">${window.i18n.getText('dashboard.errors.loadAlerts')}</p>`;
        }
    }

    // Delegate click handling for dismiss buttons
    if (alertsContainer) {
        alertsContainer.addEventListener('click', (event) => {
            const button = event.target.closest('button[data-alert-id]');
            if (!button) return;
            const alertId = button.dataset.alertId;
            const alertCard = button.closest('.alert-card');
            resolveAlert(alertId, alertCard);
        });
    }

    // تحديث البيانات كل 10 ثواني
    function setupAutoRefresh() {
        setInterval(() => {
            window.fetchBusStatus();
            fetchActiveAlerts();
            updateLastUpdateTime();
        }, 10000);
        
        // Update metrics less frequently (every 30 seconds)
        setInterval(() => {
            window.fetchDashboardMetrics();
        }, 30000);
    }

    // استدعاء جميع الدوال عند تحميل الصفحة
    window.fetchDashboardMetrics();
    window.fetchBusStatus();
    fetchActiveAlerts();
    setupAutoRefresh();
    updateLastUpdateTime();
    
    // Listen for language changes and refresh content
    window.addEventListener('languageChanged', function() {
        window.fetchDashboardMetrics();
        window.fetchBusStatus();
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

        // لا نضيف marker ثابت - فقط الحافلات النشطة تظهر
        console.log('✅ Map ready for bus markers');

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

        // Load buses and stops
        window.fetchBusLocations();
        window.fetchBusStops(); // Load bus stops once (they're static)
        setupWebSocket();
        // تحديث كل 3 ثوانٍ للكشف الفوري عن توقف تطبيق السائق
        setInterval(window.fetchBusLocations, 3000);
        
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
        
        // Count active buses for display
        let activeBusCount = 0;
        
        busesArray.forEach(bus => {
            const busId = bus.bus_id || bus.id;
            const isActive = bus.is_active === true;
            const hasLocation = bus.current_location && bus.current_location.latitude && bus.current_location.longitude;

            // أبقِ الباص على الخريطة طالما لديه إحداثيات، حتى لو غير نشط؛ فقط غيّر الحالة إلى "خارج الخدمة"
            if (hasLocation) {
                if (isActive) activeBusCount++;
                updateBusMarker(bus);
            } else {
                // لا توجد إحداثيات: أزل العلامة
                if (busMarkers[busId]) {
                    console.log(`🔴 Bus ${bus.license_plate} has no location - removing from map`);
                    window.liveMap.removeLayer(busMarkers[busId]);
                    delete busMarkers[busId];
                }
            }
        });
        
        console.log(`📊 Active buses on map: ${activeBusCount}`);
    } catch (error) {
        console.error('❌ Error fetching bus locations:', error);
    }
}

// Store for bus stop markers
window.stopMarkers = {};

// Fetch and display bus stops on map
window.fetchBusStops = async function() {
    try {
        console.log('📍 Fetching bus stops...');
        const response = await fetch('/api/bus-stops/');
        const stops = await response.json();
        
        const stopsArray = Array.isArray(stops) ? stops : (stops.results || []);
        console.log(`🚏 Processing ${stopsArray.length} stops`);
        
        stopsArray.forEach(stop => {
            window.updateStopMarker(stop);
        });
        
        console.log(`📍 Total stops on map: ${Object.keys(window.stopMarkers).length}`);
    } catch (error) {
        console.error('❌ Error fetching bus stops:', error);
    }
}

// Update or create bus stop marker on map
window.updateStopMarker = function(stop) {
    if (!window.liveMap) {
        console.log('⚠️ Map not ready yet');
        return;
    }

    // Handle nested location object from API
    let lat, lng;
    if (stop.location && stop.location.latitude) {
        lat = parseFloat(stop.location.latitude);
        lng = parseFloat(stop.location.longitude);
    } else {
        lat = parseFloat(stop.latitude);
        lng = parseFloat(stop.longitude);
    }
    
    if (!lat || !lng || isNaN(lat) || isNaN(lng)) {
        console.log('⚠️ Invalid coordinates for stop:', stop.stop_name || stop.name);
        return;
    }

    const stopId = stop.stop_id || stop.id;
    const stopName = stop.stop_name || stop.name || 'موقف';
    
    console.log(`📍 Adding stop: ${stopName} at [${lat}, ${lng}]`);
    
    // Create custom icon for bus stop - matching user app style
    const stopIcon = L.divIcon({
        className: 'stop-marker-custom',
        html: `
            <div style="
                position: relative;
                display: flex;
                flex-direction: column;
                align-items: center;
            ">
                <div style="
                    background: linear-gradient(135deg, #2C3E50 0%, #34495E 100%);
                    width: 32px;
                    height: 32px;
                    border-radius: 8px;
                    border: 2px solid white;
                    box-shadow: 0 3px 8px rgba(0,0,0,0.3);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-size: 16px;
                ">
                    🚌
                </div>
                <div style="
                    width: 4px;
                    height: 8px;
                    background: #2C3E50;
                    border-radius: 2px;
                    margin-top: 2px;
                "></div>
            </div>
        `,
        iconSize: [32, 44],
        iconAnchor: [16, 44],
        popupAnchor: [0, -40]
    });

    // Create popup content for stop
    const popupContent = `
        <div style="
            font-family: 'Cairo', 'Segoe UI', sans-serif;
            direction: rtl;
            min-width: 180px;
        ">
            <div style="
                background: linear-gradient(135deg, #2C3E50 0%, #1a252f 100%);
                padding: 10px 12px;
                border-radius: 8px 8px 0 0;
                display: flex;
                align-items: center;
                gap: 8px;
            ">
                <div style="
                    width: 30px;
                    height: 30px;
                    background: rgba(255,255,255,0.2);
                    border-radius: 8px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-size: 16px;
                ">🚏</div>
                <span style="color: white; font-weight: bold; font-size: 14px;">موقف</span>
            </div>
            <div style="padding: 12px; background: white;">
                <div style="margin-bottom: 8px;">
                    <span style="color: #6b7280; font-size: 11px;">اسم الموقف</span>
                    <p style="color: #2C3E50; font-weight: bold; font-size: 14px; margin: 2px 0 0 0;">${stopName}</p>
                </div>
                ${stop.lines_passing ? `
                <div>
                    <span style="color: #6b7280; font-size: 11px;">الخطوط المارة</span>
                    <p style="color: #2C3E50; font-size: 12px; margin: 2px 0 0 0;">${stop.lines_passing.length} خط</p>
                </div>
                ` : ''}
            </div>
        </div>
    `;

    if (window.stopMarkers[stopId]) {
        // Update existing marker position
        window.stopMarkers[stopId].setLatLng([lat, lng]);
        window.stopMarkers[stopId].setPopupContent(popupContent);
    } else {
        // Create new marker
        window.stopMarkers[stopId] = L.marker([lat, lng], { icon: stopIcon })
            .addTo(window.liveMap)
            .bindPopup(popupContent, {
                className: 'stop-popup-custom',
                closeButton: true,
                minWidth: 180
            });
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

    // Determine status with grace period on last_update to avoid flicker
    const lastUpdateDate = bus.last_update ? new Date(bus.last_update) : null;
    const ageSeconds = lastUpdateDate ? (Date.now() - lastUpdateDate.getTime()) / 1000 : null;
    const isRecent = ageSeconds !== null && ageSeconds < 45; // grace window
    const isActive = bus.is_active === true || isRecent;
    
    // Determine marker color based on real status
    let color = isActive ? '#10b981' : '#9ca3af'; // green if active, gray if inactive
    let statusText = isActive ? 'في الخدمة' : 'خارج الخدمة';
    let statusIcon = isActive ? 'check_circle' : 'cancel';
    
    if (bus.status === 'delayed') {
        color = '#f59e0b'; // orange - delayed
        statusText = 'متأخر';
        statusIcon = 'schedule';
    } else if (bus.status === 'off_route') {
        color = '#ef4444'; // red - off route
        statusText = 'خارج المسار';
        statusIcon = 'warning';
    }

    // Create custom icon - similar to user app style
    const busIcon = L.divIcon({
        className: 'bus-marker-custom',
        html: `
            <div style="
                background: linear-gradient(135deg, ${color} 0%, ${adjustColor(color, -20)} 100%);
                width: 40px;
                height: 40px;
                border-radius: 50%;
                border: 3px solid white;
                box-shadow: 0 4px 12px rgba(0,0,0,0.3);
                display: flex;
                align-items: center;
                justify-content: center;
                font-size: 18px;
                color: white;
                position: relative;
            ">
                🚌
                ${isActive ? `
                <div style="
                    position: absolute;
                    top: -2px;
                    right: -2px;
                    width: 12px;
                    height: 12px;
                    background-color: #10b981;
                    border: 2px solid white;
                    border-radius: 50%;
                    animation: pulse 2s infinite;
                "></div>
                ` : ''}
            </div>
        `,
        iconSize: [40, 40],
        iconAnchor: [20, 20],
        popupAnchor: [0, -20]
    });

    const busId = bus.bus_id || bus.id;
    
    // Get real speed from API
    const speed = bus.current_speed ? Math.round(bus.current_speed) : 0;
    
    // Get last update time
    const lastUpdate = bus.last_update ? formatTimeAgo(bus.last_update) : 'غير معروف';
    
    // Get route/line name
    const routeName = bus.bus_line_name || (bus.bus_line ? bus.bus_line.route_name : null) || 'غير محدد';
    
    // Get driver name
    const driverName = bus.driver_name || (bus.driver ? bus.driver.name : null) || 'غير محدد';

    // Create popup content - styled like user app
    const popupContent = `
        <div style="
            font-family: 'Cairo', 'Segoe UI', sans-serif;
            direction: rtl;
            min-width: 220px;
            max-width: 280px;
        ">
            <!-- Header -->
            <div style="
                background: linear-gradient(135deg, #2C3E50 0%, #1a252f 100%);
                padding: 12px;
                border-radius: 12px 12px 0 0;
                display: flex;
                align-items: center;
                gap: 10px;
            ">
                <div style="
                    width: 36px;
                    height: 36px;
                    background: rgba(255,255,255,0.2);
                    border-radius: 10px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-size: 18px;
                ">🚌</div>
                <div>
                    <div style="color: white; font-weight: bold; font-size: 14px;">معلومات الحافلة</div>
                    <div style="color: rgba(255,255,255,0.7); font-size: 11px;">${routeName}</div>
                </div>
            </div>
            
            <!-- Content -->
            <div style="padding: 12px; background: white;">
                <!-- License Plate -->
                <div style="
                    background: #F5F7FA;
                    border-radius: 10px;
                    padding: 10px;
                    margin-bottom: 10px;
                    display: flex;
                    align-items: center;
                    gap: 10px;
                ">
                    <div style="
                        width: 32px;
                        height: 32px;
                        background: rgba(44, 62, 80, 0.1);
                        border-radius: 8px;
                        display: flex;
                        align-items: center;
                        justify-content: center;
                    ">
                        <span class="material-icons" style="font-size: 16px; color: #2C3E50;">badge</span>
                    </div>
                    <div>
                        <div style="color: #6B7280; font-size: 10px;">رقم اللوحة</div>
                        <div style="color: #2C3E50; font-weight: bold; font-size: 14px;">${bus.license_plate || 'غير محدد'}</div>
                    </div>
                </div>
                
                <!-- Status -->
                <div style="
                    background: ${color}15;
                    border: 1px solid ${color}30;
                    border-radius: 10px;
                    padding: 10px;
                    margin-bottom: 10px;
                    display: flex;
                    align-items: center;
                    gap: 10px;
                ">
                    <span class="material-icons" style="font-size: 20px; color: ${color};">${statusIcon}</span>
                    <div>
                        <div style="color: #6B7280; font-size: 10px;">حالة الحافلة</div>
                        <div style="color: ${color}; font-weight: bold; font-size: 13px;">${statusText}</div>
                    </div>
                </div>
                
                <!-- Speed & Driver Row -->
                <div style="display: flex; gap: 10px;">
                    <!-- Speed -->
                    <div style="
                        flex: 1;
                        background: #F8FAFC;
                        border: 1px solid #E5E7EB;
                        border-radius: 12px;
                        padding: 12px 10px;
                        text-align: center;
                    ">
                        <span class="material-icons" style="font-size: 20px; color: #2563EB;">speed</span>
                        <div style="color: #6B7280; font-size: 10px; margin-top: 4px;">السرعة</div>
                        <div style="color: #111827; font-weight: 800; font-size: 15px; margin-top: 2px;">${speed} كم/س</div>
                    </div>
                    
                    <!-- Driver -->
                    <div style="
                        flex: 1;
                        background: #F8FAFC;
                        border: 1px solid #E5E7EB;
                        border-radius: 12px;
                        padding: 12px 10px;
                        text-align: center;
                    ">
                        <span class="material-icons" style="font-size: 20px; color: #7C3AED;">person</span>
                        <div style="color: #6B7280; font-size: 10px; margin-top: 4px;">السائق</div>
                        <div style="color: #111827; font-weight: 800; font-size: 14px; margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${driverName}</div>
                    </div>
                </div>
                
                <!-- Last Update -->
                <div style="
                    margin-top: 10px;
                    padding-top: 10px;
                    border-top: 1px solid #E5E7EB;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    gap: 6px;
                    color: #9CA3AF;
                    font-size: 11px;
                ">
                    <span class="material-icons" style="font-size: 14px;">schedule</span>
                    <span>آخر تحديث: ${lastUpdate}</span>
                </div>
            </div>
        </div>
    `;

    // Update existing marker with smooth animation or create new one
    if (busMarkers[busId]) {
        // Smooth transition to new position
        const currentLatLng = busMarkers[busId].getLatLng();
        const newLatLng = L.latLng(lat, lng);
        
        // Animate marker movement
        animateMarker(busMarkers[busId], currentLatLng, newLatLng, 1000);
        busMarkers[busId].setIcon(busIcon);
        busMarkers[busId].setPopupContent(popupContent);
    } else {
        const marker = L.marker([lat, lng], { icon: busIcon }).addTo(window.liveMap);
        marker.bindPopup(popupContent, {
            maxWidth: 300,
            className: 'bus-popup-custom'
        });
        busMarkers[busId] = marker;
    }
}

// Helper function to adjust color brightness
function adjustColor(color, amount) {
    const hex = color.replace('#', '');
    const r = Math.max(0, Math.min(255, parseInt(hex.substr(0, 2), 16) + amount));
    const g = Math.max(0, Math.min(255, parseInt(hex.substr(2, 2), 16) + amount));
    const b = Math.max(0, Math.min(255, parseInt(hex.substr(4, 2), 16) + amount));
    return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

// Helper function to format time ago
function formatTimeAgo(dateString) {
    if (!dateString) return 'غير معروف';
    const date = new Date(dateString);
    const now = new Date();
    const diff = Math.floor((now - date) / 1000);
    
    if (diff < 60) return 'الآن';
    if (diff < 3600) return `منذ ${Math.floor(diff / 60)} دقيقة`;
    if (diff < 86400) return `منذ ${Math.floor(diff / 3600)} ساعة`;
    return date.toLocaleDateString('ar-EG');
}

// Setup WebSocket connection for real-time updates
function setupWebSocket() {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws/bus-locations/`;
    
    const wsStatus = document.getElementById('ws-status');
    
    // تحديث الحالة إلى "متصل عبر API" كحالة افتراضية
    function setAPIConnectedStatus() {
        if (wsStatus) {
            wsStatus.innerHTML = `
                <span class="w-2 h-2 bg-blue-500 rounded-full animate-pulse"></span>
                <span>متصل عبر API</span>
            `;
            wsStatus.className = 'flex items-center gap-1 text-sm text-blue-500';
        }
    }
    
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
        
        // Timeout - إذا لم يتصل خلال 3 ثواني، نستخدم API
        const wsTimeout = setTimeout(() => {
            if (wsConnection.readyState !== WebSocket.OPEN) {
                console.log('⏳ WebSocket timeout, using API polling');
                setAPIConnectedStatus();
            }
        }, 3000);
        
        wsConnection.onopen = () => {
            clearTimeout(wsTimeout);
            console.log('✅ WebSocket connected for live tracking');
            if (wsStatus) {
                const connectedText = window.localizationManager ? window.localizationManager.translate('dashboard.map.connected') : 'متصل مباشر';
                wsStatus.innerHTML = `
                    <span class="w-2 h-2 bg-success rounded-full animate-pulse"></span>
                    <span>${connectedText}</span>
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
                    if (typeof window.fetchDashboardMetrics === 'function') window.fetchDashboardMetrics();
                    if (typeof window.fetchBusStatus === 'function') window.fetchBusStatus();
                    window.lastWSUpdate = Date.now();
                }
            } catch (error) {
                console.error('❌ Error parsing WebSocket message:', error);
            }
        };
        
        wsConnection.onerror = (error) => {
            console.error('❌ WebSocket error:', error);
            // عند الخطأ، نستخدم API polling
            setAPIConnectedStatus();
        };
        
        wsConnection.onclose = () => {
            console.log('🔄 WebSocket closed, using API polling');
            setAPIConnectedStatus();
            // إعادة المحاولة بعد 10 ثواني
            setTimeout(setupWebSocket, 10000);
        };
    } catch (error) {
        console.error('❌ Error setting up WebSocket:', error);
        // عند الفشل، نستخدم API polling
        setAPIConnectedStatus();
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