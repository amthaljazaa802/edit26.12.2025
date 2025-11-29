// Map-based Stops Management System
document.addEventListener('DOMContentLoaded', function () {
    // DOM Elements
    const stopsTableBody = document.querySelector('#stops-table-body');
    const addStopBtn = document.getElementById('add-stop-toggle-btn');
    const mapModal = document.getElementById('map-modal');
    const closeMapModal = document.getElementById('close-map-modal');
    const stopFormPopup = document.getElementById('stop-form-popup');
    const locationInfo = document.getElementById('location-info');
    const selectedCoords = document.getElementById('selected-coords');
    const popupCoords = document.getElementById('popup-coords');
    const stopNameInput = document.getElementById('stop-name-input');
    const stopRouteSelect = document.getElementById('stop-route-select');
    const confirmStopBtn = document.getElementById('confirm-stop-btn');
    const cancelStopBtn = document.getElementById('cancel-stop-btn');
    const deleteModal = document.getElementById('delete-modal');
    const confirmDeleteBtn = document.getElementById('confirm-delete-btn');
    const cancelDeleteBtn = document.getElementById('cancel-delete-btn');

    // State Variables
    let map = null;
    let selectedMarker = null;
    let selectedLat = null;
    let selectedLng = null;
    let editingStopId = null;
    let stopToDeleteId = null;
    let currentMode = 'add'; // 'add' or 'edit'

    // Initialize
    fetchStops();
    populateRouteDropdown();

    // Helper: Get CSRF Token
    function getCsrfToken() {
        let cookieValue = null;
        if (document.cookie && document.cookie !== '') {
            const cookies = document.cookie.split(';');
            for (let i = 0; i < cookies.length; i++) {
                const cookie = cookies[i].trim();
                if (cookie.substring(0, 'csrftoken'.length + 1) === ('csrftoken' + '=')) {
                    cookieValue = decodeURIComponent(cookie.substring('csrftoken'.length + 1));
                    break;
                }
            }
        }
        return cookieValue;
    }

    // Helper: Show Success Modal
    function showSuccessModal(message, title = 'تم الحفظ بنجاح') {
        const modal = document.getElementById('success-modal');
        const modalTitle = document.getElementById('success-modal-title');
        const modalMessage = document.getElementById('success-modal-message');
        const closeBtn = document.getElementById('close-success-modal');
        
        modalTitle.textContent = title;
        modalMessage.textContent = message;
        modal.classList.remove('hidden');
        
        // Auto-close after 3 seconds
        const autoCloseTimer = setTimeout(() => {
            modal.classList.add('hidden');
        }, 3000);
        
        // Manual close button
        closeBtn.onclick = () => {
            clearTimeout(autoCloseTimer);
            modal.classList.add('hidden');
        };
        
        // Close on backdrop click
        modal.onclick = (e) => {
            if (e.target === modal) {
                clearTimeout(autoCloseTimer);
                modal.classList.add('hidden');
            }
        };
    }

    // Initialize Map
    function initMap(lat = 33.5138, lng = 36.2765) { // Default: Damascus, Syria
        if (map) {
            map.remove();
        }

        map = L.map('map').setView([lat, lng], 13);

        // OpenStreetMap Tiles
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '© OpenStreetMap contributors',
            maxZoom: 19
        }).addTo(map);

        // Add Search Control for location search with Arabic support
        const geocoder = L.Control.Geocoder.nominatim({
            geocodingQueryParams: {
                'accept-language': 'ar,en',
                countrycodes: 'sy,lb,jo,eg', // Syria, Lebanon, Jordan, Egypt
                limit: 10
            }
        });
        
        const searchControl = L.Control.geocoder({
            geocoder: geocoder,
            defaultMarkGeocode: false,
            placeholder: 'ابحث واضغط Enter...',
            errorMessage: 'لم يتم العثور على الموقع',
            position: 'topright',
            collapsed: false
        })
        .on('markgeocode', function(e) {
            const latlng = e.geocode.center;
            map.setView(latlng, 16); // Zoom in to searched location
            
            // Just move the map, don't select the location yet
            // User needs to click on map to confirm exact location
            console.log('Moved to search result:', e.geocode.name);
        })
        .addTo(map);

        // Click event to select location
        map.on('click', function(e) {
            selectedLat = e.latlng.lat;
            selectedLng = e.latlng.lng;

            // Remove previous marker
            if (selectedMarker) {
                map.removeLayer(selectedMarker);
            }

            // Add new marker
            selectedMarker = L.marker([selectedLat, selectedLng], {
                icon: L.icon({
                    iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-red.png',
                    shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
                    iconSize: [25, 41],
                    iconAnchor: [12, 41],
                    popupAnchor: [1, -34],
                    shadowSize: [41, 41]
                })
            }).addTo(map);

            // Update coordinates display
            selectedCoords.textContent = `Lat: ${selectedLat.toFixed(6)}, Lng: ${selectedLng.toFixed(6)}`;
            popupCoords.textContent = `${selectedLat.toFixed(6)}, ${selectedLng.toFixed(6)}`;
            locationInfo.classList.remove('hidden');

            // Show form popup
            showFormPopup();
        });

        // Fix map size after modal opens
        setTimeout(() => {
            map.invalidateSize();
        }, 100);
    }

    // Show Form Popup
    function showFormPopup() {
        stopFormPopup.classList.remove('hidden');
        console.log('Form popup shown');
        
        // Add animation class for smooth appearance
        stopFormPopup.style.animation = 'fadeIn 0.3s ease-in-out';
        
        // Focus on the name input for immediate typing
        setTimeout(() => {
            stopNameInput.focus();
        }, 300);
    }

    // Hide Form Popup
    function hideFormPopup() {
        stopFormPopup.classList.add('hidden');
        stopNameInput.value = '';
        stopRouteSelect.value = '';
        console.log('Form popup hidden');
    }

    // Populate Route Dropdown
    async function populateRouteDropdown() {
        try {
            const response = await fetch('/api/bus-lines/');
            const data = await response.json();
            const routes = Array.isArray(data) ? data : data.results;

            stopRouteSelect.innerHTML = '<option value="">-- اختر الخط --</option>';
            routes.forEach(route => {
                stopRouteSelect.innerHTML += `<option value="${route.route_id}">${route.route_name}</option>`;
            });
        } catch (error) {
            console.error('Error loading routes:', error);
        }
    }

    // Fetch and Display Stops
    async function fetchStops() {
        try {
            const response = await fetch('/api/bus-stops/');
            const data = await response.json();
            const stops = Array.isArray(data) ? data : data.results;

            stopsTableBody.innerHTML = '';

            if (stops && stops.length > 0) {
                stops.forEach(stop => {
                    // Handle routes - can be multiple routes per stop
                    let routeDisplay = 'N/A';
                    if (stop.routes && stop.routes.length > 0) {
                        routeDisplay = stop.routes.map(r => r.route_name).join(', ');
                    }
                    
                    const lat = stop.location ? stop.location.latitude : stop.latitude || 0;
                    const lng = stop.location ? stop.location.longitude : stop.longitude || 0;
                    
                    const row = `
                        <tr class="hover:bg-gray-50 dark:hover:bg-gray-700/50" data-stop-id="${stop.stop_id}">
                            <td class="px-6 py-4 font-medium text-gray-900 dark:text-white">${stop.stop_name}</td>
                            <td class="px-6 py-4 text-gray-600 dark:text-gray-300">${routeDisplay}</td>
                            <td class="px-6 py-4 text-gray-600 dark:text-gray-300 font-mono text-sm">${lat.toFixed(4)}, ${lng.toFixed(4)}</td>
                            <td class="px-6 py-4">
                                <div class="flex flex-col items-center justify-center gap-2">
                                    <button class="edit-btn text-primary hover:text-primary/80 transition-smooth" data-stop-id="${stop.stop_id}" title="تعديل">
                                        <span class="material-icons text-xl">edit_location</span>
                                    </button>
                                    <button class="delete-btn text-red-500 hover:text-red-400 transition-smooth" data-stop-id="${stop.stop_id}" title="حذف">
                                        <span class="material-icons text-xl">delete</span>
                                    </button>
                                </div>
                            </td>
                        </tr>
                    `;
                    stopsTableBody.innerHTML += row;
                });

                // Attach event listeners
                attachRowEventListeners();
            } else {
                stopsTableBody.innerHTML = '<tr><td colspan="4" class="text-center py-8 text-gray-500">لا توجد محطات حالياً</td></tr>';
            }
        } catch (error) {
            console.error('Error fetching stops:', error);
            stopsTableBody.innerHTML = '<tr><td colspan="4" class="text-center py-8 text-red-500">خطأ في تحميل المحطات</td></tr>';
        }
    }

    // Attach Event Listeners to Table Rows
    function attachRowEventListeners() {
        // Edit buttons
        document.querySelectorAll('.edit-btn').forEach(btn => {
            btn.addEventListener('click', async function() {
                const stopId = this.dataset.stopId;
                await editStop(stopId);
            });
        });

        // Delete buttons
        document.querySelectorAll('.delete-btn').forEach(btn => {
            btn.addEventListener('click', function() {
                stopToDeleteId = this.dataset.stopId;
                deleteModal.classList.remove('hidden');
            });
        });
    }

    // Add Stop Button
    addStopBtn.addEventListener('click', function() {
        currentMode = 'add';
        editingStopId = null;
        selectedLat = null;
        selectedLng = null;
        
        // Clear form inputs
        stopNameInput.value = '';
        stopRouteSelect.value = '';
        
        mapModal.classList.remove('hidden');
        document.getElementById('map-modal-title').textContent = 'اختر موقع المحطة الجديدة';
        
        // Make sure form popup and location info are hidden initially
        hideFormPopup();
        locationInfo.classList.add('hidden');
        
        // Clear previous marker if any
        if (selectedMarker) {
            selectedMarker = null;
        }
        
        initMap();
    });

    // Edit Stop
    async function editStop(stopId) {
        try {
            const response = await fetch(`/api/bus-stops/${stopId}/`);
            const stop = await response.json();

            currentMode = 'edit';
            editingStopId = stopId;
            selectedLat = stop.location ? parseFloat(stop.location.latitude) : parseFloat(stop.latitude || 0);
            selectedLng = stop.location ? parseFloat(stop.location.longitude) : parseFloat(stop.longitude || 0);

            mapModal.classList.remove('hidden');
            document.getElementById('map-modal-title').textContent = 'تعديل موقع المحطة';
            initMap(selectedLat, selectedLng);

            // Add marker at current location
            if (selectedMarker) {
                map.removeLayer(selectedMarker);
            }
            selectedMarker = L.marker([selectedLat, selectedLng], {
                icon: L.icon({
                    iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-blue.png',
                    shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
                    iconSize: [25, 41],
                    iconAnchor: [12, 41],
                    popupAnchor: [1, -34],
                    shadowSize: [41, 41]
                })
            }).addTo(map);

            selectedCoords.textContent = `Lat: ${selectedLat.toFixed(6)}, Lng: ${selectedLng.toFixed(6)}`;
            popupCoords.textContent = `${selectedLat.toFixed(6)}, ${selectedLng.toFixed(6)}`;
            locationInfo.classList.remove('hidden');

            // Pre-fill form
            stopNameInput.value = stop.stop_name;
            stopRouteSelect.value = stop.route ? stop.route.route_id : '';
            showFormPopup();
        } catch (error) {
            console.error('Error loading stop data:', error);
            alert('خطأ في تحميل بيانات المحطة');
        }
    }

    // Close Map Modal
    closeMapModal.addEventListener('click', function() {
        mapModal.classList.add('hidden');
        hideFormPopup();
        if (selectedMarker) {
            map.removeLayer(selectedMarker);
            selectedMarker = null;
        }
    });

    // Cancel Form
    cancelStopBtn.addEventListener('click', function() {
        hideFormPopup();
        if (selectedMarker && currentMode === 'add') {
            map.removeLayer(selectedMarker);
            selectedMarker = null;
            locationInfo.classList.add('hidden');
        }
    });

    // Confirm Stop (Save)
    confirmStopBtn.addEventListener('click', async function() {
        const stopName = stopNameInput.value.trim();
        const routeId = stopRouteSelect.value;

        if (!stopName) {
            alert('الرجاء إدخال اسم المحطة');
            return;
        }

        if (!selectedLat || !selectedLng) {
            alert('الرجاء اختيار موقع على الخريطة');
            return;
        }

        const stopData = {
            stop_name: stopName,
            latitude: selectedLat,
            longitude: selectedLng,
            route_id: routeId ? parseInt(routeId) : null
        };

        try {
            let response;
            if (currentMode === 'add') {
                response = await fetch('/api/bus-stops/', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'X-CSRFToken': getCsrfToken()
                    },
                    body: JSON.stringify(stopData)
                });
            } else {
                response = await fetch(`/api/bus-stops/${editingStopId}/`, {
                    method: 'PUT',
                    headers: {
                        'Content-Type': 'application/json',
                        'X-CSRFToken': getCsrfToken()
                    },
                    body: JSON.stringify({ ...stopData, stop_id: editingStopId })
                });
            }

            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(JSON.stringify(errorData));
            }

            // Success
            mapModal.classList.add('hidden');
            hideFormPopup();
            fetchStops();
            showSuccessModal(
                currentMode === 'add' ? 'تمت إضافة المحطة بنجاح' : 'تم تحديث المحطة بنجاح',
                currentMode === 'add' ? 'تمت الإضافة!' : 'تم التحديث!'
            );
        } catch (error) {
            console.error('Error saving stop:', error);
            alert('خطأ في حفظ المحطة: ' + error.message);
        }
    });

    // Delete Confirmation
    confirmDeleteBtn.addEventListener('click', async function() {
        try {
            const response = await fetch(`/api/bus-stops/${stopToDeleteId}/`, {
                method: 'DELETE',
                headers: {
                    'X-CSRFToken': getCsrfToken()
                }
            });

            if (!response.ok) {
                throw new Error('Failed to delete stop');
            }

            deleteModal.classList.add('hidden');
            fetchStops();
            showSuccessModal('تم حذف المحطة بنجاح', 'تم الحذف!');
        } catch (error) {
            console.error('Error deleting stop:', error);
            alert('خطأ في حذف المحطة');
        }
    });

    // Cancel Delete
    cancelDeleteBtn.addEventListener('click', function() {
        deleteModal.classList.add('hidden');
        stopToDeleteId = null;
    });
});
