// Map-based Stops Management System
document.addEventListener('DOMContentLoaded', function () {
    // Translation helper
    const t = (key, fallback) => window.localizationManager ? window.localizationManager.translate(key) : fallback;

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
    const mapSearchInput = document.getElementById('map-search-input');
    const mapSearchBtn = document.getElementById('map-search-btn');
    const searchResults = document.getElementById('search-results');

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
    function showSuccessModal(message, title = null) {
        if (!title) {
            title = t('common.savedSuccessfully', 'Saved successfully');
        }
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
    // Default: Latakia, Syria (اللاذقية)
    function initMap(lat = 35.5236, lng = 35.7917) {
        if (map) {
            map.remove();
        }

        map = L.map('map').setView([lat, lng], 14);

        // OpenStreetMap Tiles
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '© OpenStreetMap contributors',
            maxZoom: 19
        }).addTo(map);
        
        // Add Latakia label marker
        L.marker([35.5236, 35.7917], {
            icon: L.divIcon({
                className: 'latakia-label',
                html: '<div style="background: #2C3E50; color: white; padding: 4px 8px; border-radius: 6px; font-size: 12px; font-weight: bold; white-space: nowrap;">📍 اللاذقية</div>',
                iconSize: [80, 30],
                iconAnchor: [40, 15]
            })
        }).addTo(map);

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
            selectedCoords.textContent = `خط العرض: ${selectedLat.toFixed(6)}, خط الطول: ${selectedLng.toFixed(6)}`;
            popupCoords.textContent = `${selectedLat.toFixed(6)}, ${selectedLng.toFixed(6)}`;
            locationInfo.classList.remove('hidden');

            // Show form popup
            showFormPopup();
        });

        // Fix map size after modal opens
        setTimeout(() => {
            map.invalidateSize();
        }, 100);
        
        // Setup custom search functionality
        setupMapSearch();
    }
    
    // Custom Map Search Function
    let searchTimeout = null;
    
    function setupMapSearch() {
        console.log('Setting up map search...');
        console.log('mapSearchInput:', mapSearchInput);
        console.log('mapSearchBtn:', mapSearchBtn);
        console.log('searchResults:', searchResults);
        
        if (!mapSearchInput || !mapSearchBtn) {
            console.error('Search elements not found!');
            return;
        }
        
        console.log('Search elements found, adding listeners...');
        
        // Search button click
        mapSearchBtn.addEventListener('click', performMapSearch);
        
        // Enter key press
        mapSearchInput.addEventListener('keypress', function(e) {
            if (e.key === 'Enter') {
                e.preventDefault();
                performMapSearch();
            }
        });
        
        // Auto-suggest while typing (debounced)
        mapSearchInput.addEventListener('input', function(e) {
            const query = e.target.value.trim();
            console.log('Input event, query:', query);
            
            // Clear previous timeout
            if (searchTimeout) {
                clearTimeout(searchTimeout);
            }
            
            // Hide results if empty
            if (query.length < 2) {
                searchResults.classList.add('hidden');
                return;
            }
            
            // Debounce - wait 300ms after user stops typing
            searchTimeout = setTimeout(() => {
                console.log('Calling performAutoSuggest for:', query);
                performAutoSuggest(query);
            }, 300);
        });
        
        // Hide results when clicking outside
        document.addEventListener('click', function(e) {
            if (!mapSearchInput.contains(e.target) && !searchResults.contains(e.target) && !mapSearchBtn.contains(e.target)) {
                searchResults.classList.add('hidden');
            }
        });
        
        console.log('Map search setup complete!');
    }
    
    // Auto-suggest function (called while typing)
    async function performAutoSuggest(query) {
        try {
            // Show loading indicator in results
            searchResults.innerHTML = `
                <div class="bg-white dark:bg-[#34495E] rounded-xl shadow-lg p-4">
                    <div class="flex items-center gap-2 text-gray-500">
                        <span class="material-icons animate-spin text-sm">sync</span>
                        <span class="text-sm">جارٍ البحث...</span>
                    </div>
                </div>
            `;
            searchResults.classList.remove('hidden');
            
            // Search with Latakia bias
            const response = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query + ', اللاذقية')}&limit=6&countrycodes=sy`);
            const results = await response.json();
            
            if (results.length === 0) {
                // Try general search
                const response2 = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&limit=6`);
                const results2 = await response2.json();
                displaySearchResults(results2);
            } else {
                displaySearchResults(results);
            }
        } catch (error) {
            console.error('Auto-suggest error:', error);
        }
    }
    
    // Perform Map Search using Nominatim
    async function performMapSearch() {
        const query = mapSearchInput.value.trim();
        if (!query) return;
        
        // Add loading state
        mapSearchBtn.disabled = true;
        mapSearchBtn.innerHTML = '<span class="material-icons animate-spin">sync</span><span>جارٍ البحث...</span>';
        
        try {
            // Search using Nominatim (OpenStreetMap Geocoding)
            // Bias towards Latakia/Syria
            const response = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query + ', اللاذقية, سوريا')}&limit=5&countrycodes=sy&viewbox=35.65,35.60,35.90,35.45&bounded=0`);
            const results = await response.json();
            
            if (results.length === 0) {
                // Try without location bias
                const response2 = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&limit=5`);
                const results2 = await response2.json();
                displaySearchResults(results2);
            } else {
                displaySearchResults(results);
            }
        } catch (error) {
            console.error('Search error:', error);
            showSearchError('حدث خطأ أثناء البحث');
        } finally {
            // Reset button state
            mapSearchBtn.disabled = false;
            mapSearchBtn.innerHTML = '<span class="material-icons">search</span><span>بحث</span>';
        }
    }
    
    // Display search results
    function displaySearchResults(results) {
        if (!searchResults) return;
        
        if (results.length === 0) {
            searchResults.innerHTML = `
                <div class="bg-white dark:bg-[#34495E] rounded-xl shadow-lg p-4">
                    <div class="text-gray-500 text-sm flex items-center gap-2">
                        <span class="material-icons text-sm">search_off</span>
                        لم يتم العثور على نتائج
                    </div>
                </div>
            `;
            searchResults.classList.remove('hidden');
            return;
        }
        
        let html = '<div class="bg-white dark:bg-[#34495E] rounded-xl shadow-lg overflow-hidden max-h-64 overflow-y-auto">';
        results.forEach((result, index) => {
            // Clean up display name - show shorter version
            const displayName = result.display_name.split(',').slice(0, 3).join('، ');
            html += `
                <div class="search-result-item px-4 py-3 border-b border-gray-100 dark:border-gray-700 hover:bg-[#2C3E50] hover:text-white cursor-pointer transition-all flex items-center gap-3 group"
                     data-lat="${result.lat}" data-lon="${result.lon}" data-name="${result.display_name}">
                    <span class="material-icons text-[#2C3E50] group-hover:text-white">place</span>
                    <div class="flex-1 min-w-0">
                        <div class="text-sm font-medium text-[#2C3E50] dark:text-white group-hover:text-white truncate">${displayName}</div>
                        <div class="text-xs text-gray-400 group-hover:text-white/70">${result.type || 'موقع'}</div>
                    </div>
                    <span class="material-icons text-gray-300 group-hover:text-white text-sm">arrow_forward</span>
                </div>
            `;
        });
        html += '</div>';
        
        searchResults.innerHTML = html;
        searchResults.classList.remove('hidden');
        
        // Add click handlers to results
        searchResults.querySelectorAll('.search-result-item').forEach(item => {
            item.addEventListener('click', function() {
                const lat = parseFloat(this.dataset.lat);
                const lon = parseFloat(this.dataset.lon);
                const name = this.dataset.name;
                
                // Move map to location
                map.setView([lat, lon], 17);
                
                // Hide results
                searchResults.classList.add('hidden');
                mapSearchInput.value = '';
                
                console.log('Moved to:', name);
            });
        });
    }
    
    // Show search error
    function showSearchError(message) {
        if (!searchResults) return;
        searchResults.innerHTML = `<div class="bg-white dark:bg-[#34495E] rounded-xl shadow-lg p-4 text-red-500 text-sm">${message}</div>`;
        searchResults.classList.remove('hidden');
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
                    let routeDisplay = t('common.na', 'N/A');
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
                                    <button class="edit-btn text-primary hover:text-primary/80 transition-smooth" data-stop-id="${stop.stop_id}" title="${t('common.edit', 'Edit')}">
                                        <span class="material-icons text-xl">edit_location</span>
                                    </button>
                                    <button class="delete-btn text-red-500 hover:text-red-400 transition-smooth" data-stop-id="${stop.stop_id}" title="${t('common.delete', 'Delete')}">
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
                stopsTableBody.innerHTML = `<tr><td colspan="4" class="text-center py-8 text-gray-500">${t('stops.noStops', 'No stops currently')}</td></tr>`;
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
        const newStopTitle = window.localizationManager ? window.localizationManager.translate('stops.map.newStopTitle') : 'اختر موقع المحطة الجديدة';
        document.getElementById('map-modal-title').textContent = newStopTitle;
        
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
            document.getElementById('map-modal-title').textContent = t('stops.map.editTitle', 'Edit stop location');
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
            alert(t('stops.messages.enterName', 'Please enter the stop name'));
            return;
        }

        if (!selectedLat || !selectedLng) {
            alert(t('stops.messages.selectLocation', 'Please select a location on the map'));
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
                currentMode === 'add' ? t('stops.messages.addSuccess', 'Stop added successfully') : t('stops.messages.updateSuccess', 'Stop updated successfully'),
                currentMode === 'add' ? t('stops.messages.addedTitle', 'Added!') : t('stops.messages.updatedTitle', 'Updated!')
            );
        } catch (error) {
            console.error('Error saving stop:', error);
            alert(t('stops.messages.saveError', 'Error saving stop') + ': ' + error.message);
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
            showSuccessModal(t('stops.messages.deleteSuccess', 'Stop deleted successfully'), t('stops.messages.deletedTitle', 'Deleted!'));
        } catch (error) {
            console.error('Error deleting stop:', error);
            alert(t('stops.messages.deleteError', 'Error deleting stop'));
        }
    });

    // Cancel Delete
    cancelDeleteBtn.addEventListener('click', function() {
        deleteModal.classList.add('hidden');
        stopToDeleteId = null;
    });
});
