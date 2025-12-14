document.addEventListener('DOMContentLoaded', function() {
    const routesTableBody = document.querySelector('#routes-table-body');
    const addRouteToggleBtn = document.getElementById('add-route-toggle-btn');
    const deleteModal = document.getElementById('delete-modal');
    const confirmDeleteBtn = document.getElementById('confirm-delete-btn');
    const cancelDeleteBtn = document.getElementById('cancel-delete-btn');

    // --- STATE MANAGEMENT ---
    let routeToDeleteId = null;
    let editingRouteId = null;
    let isAddingNewRoute = false;
    let allStops = []; // Cache all stops
    let routeStops = {}; // Store stops for each route being edited
    let expandedRoutes = new Set(); // Track which routes are expanded

    // --- HELPER FUNCTIONS ---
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

    // Get translation
    function t(key, fallback) {
        if (window.localizationManager && window.localizationManager.t) {
            return window.localizationManager.t(key) || fallback;
        }
        return fallback;
    }

    // Fetch all stops once
    async function fetchAllStops() {
        try {
            const response = await fetch('/api/bus-stops/');
            const data = await response.json();
            allStops = Array.isArray(data) ? data : data.results || [];
        } catch (error) {
            console.error('Failed to fetch stops:', error);
            allStops = [];
        }
    }

    // Render stops badge for collapsed view
    function renderStopsBadge(routeId, stopsCount) {
        const badgeClass = stopsCount > 0 ? 'has-stops' : 'no-stops';
        const badgeText = stopsCount > 0 
            ? `${stopsCount} ${t('routes.stops.stations', 'محطات')}`
            : t('routes.stops.noStops', 'لا توجد محطات');
        const icon = stopsCount > 0 ? 'route' : 'remove_road';
        
        return `
            <div class="stops-badge ${badgeClass}" data-action="toggle-expand" data-route-id="${routeId}">
                <span class="material-icons" style="font-size: 16px;">${icon}</span>
                <span>${badgeText}</span>
            </div>
        `;
    }

    // Render timeline stops for expanded view mode
    function renderTimelineStops(stops) {
        if (!stops || stops.length === 0) {
            return `<div class="text-center text-gray-500 py-4">${t('routes.stops.noStops', 'لا توجد محطات')}</div>`;
        }

        let html = `
            <div class="stops-timeline">
                <div class="timeline-line"></div>
                <div class="timeline-stops">
        `;
        
        stops.forEach((stop, index) => {
            const stopName = stop.stop_name || stop.name || t('routes.stops.station', 'محطة');
            html += `
                <div class="timeline-stop">
                    <div class="stop-node">${index + 1}</div>
                    <div class="stop-name-label" title="${stopName}">${stopName}</div>
                </div>
            `;
        });
        
        html += `
                </div>
            </div>
        `;
        return html;
    }

    // Render editable stops with separate add section
    function renderEditableStops(routeId, stops) {
        const currentStopIds = (stops || []).map(s => String(s.stop_id || s.id));
        const availableStops = allStops.filter(stop => !currentStopIds.includes(String(stop.stop_id)));
        
        let html = `<div class="edit-stops-section">`;
        
        // Current stops section
        html += `
            <div class="stops-list-wrapper">
                <div class="stops-list-header">
                    <div class="stops-list-title">
                        <span class="material-icons">reorder</span>
                        ${t('routes.stops.currentStops', 'المحطات الحالية')} (${(stops || []).length})
                    </div>
                    <span class="text-xs text-gray-500">${t('routes.stops.editHint', 'اسحب لإعادة الترتيب')}</span>
                </div>
                <div class="edit-stops-container" data-route-id="${routeId}">
        `;
        
        if (stops && stops.length > 0) {
            stops.forEach((stop, index) => {
                const stopName = stop.stop_name || stop.name || t('routes.stops.station', 'محطة');
                const stopId = stop.stop_id || stop.id;
                
                html += `
                    <div class="stop-chip" draggable="true" data-stop-id="${stopId}" data-order="${index}">
                        <span class="chip-order">${index + 1}</span>
                        <span class="stop-name">${stopName}</span>
                        <span class="material-icons remove-chip" data-action="remove-stop" data-stop-id="${stopId}" data-route-id="${routeId}">close</span>
                    </div>
                `;
                
                if (index < stops.length - 1) {
                    html += `<span class="material-icons chip-arrow">arrow_back</span>`;
                }
            });
        } else {
            html += `<span class="no-stops-msg">${t('routes.stops.noStops', 'لا توجد محطات')}</span>`;
        }
        
        html += `
                </div>
            </div>
        `;
        
        // Add stop section
        html += `
            <div class="add-stop-section">
                <div class="add-stop-wrapper">
                    <div class="add-stop-label">
                        <span class="material-icons">add_location</span>
                        ${t('routes.stops.addStop', 'إضافة محطة')}
                    </div>
        `;
        
        if (availableStops.length > 0) {
            html += `<div class="stops-select-grid">`;
            availableStops.forEach(stop => {
                html += `
                    <div class="stop-select-item" data-action="add-stop" data-stop-id="${stop.stop_id}" data-stop-name="${stop.stop_name}" data-route-id="${routeId}">
                        <span class="material-icons">location_on</span>
                        <span>${stop.stop_name}</span>
                    </div>
                `;
            });
            html += `</div>`;
        } else {
            html += `<div class="no-stops-available">${t('routes.stops.noAvailable', 'لا توجد محطات متاحة للإضافة')}</div>`;
        }
        
        html += `
                </div>
            </div>
        </div>`;
        
        return html;
    }

    // Render expanded content for a route
    function renderExpandedContent(routeId, stops, isEditing) {
        let html = `
            <tr class="expanded-content" id="expanded-${routeId}">
                <td colspan="5" class="px-6 py-4">
        `;
        
        if (isEditing) {
            html += renderEditableStops(routeId, stops);
        } else {
            html += renderTimelineStops(stops);
        }
        
        html += `
                </td>
            </tr>
        `;
        return html;
    }

    // Populate dropdown with available stops
    function populateStopsDropdown(routeId) {
        const dropdown = document.getElementById(`dropdown-${routeId}`);
        if (!dropdown) return;

        const listContainer = dropdown.querySelector('.dropdown-list');
        const currentStops = routeStops[routeId] || [];
        const currentStopIds = currentStops.map(s => s.stop_id || s.id);
        
        // Filter out already added stops
        const availableStops = allStops.filter(stop => !currentStopIds.includes(stop.stop_id));

        if (availableStops.length === 0) {
            listContainer.innerHTML = `<div class="dropdown-empty">${t('routes.stops.noAvailable', 'لا توجد محطات متاحة')}</div>`;
            return;
        }

        listContainer.innerHTML = availableStops.map(stop => `
            <div class="dropdown-item" data-action="add-stop" data-stop-id="${stop.stop_id}" data-stop-name="${stop.stop_name}" data-route-id="${routeId}">
                <span class="material-icons">location_on</span>
                <span>${stop.stop_name}</span>
            </div>
        `).join('');
    }

    // --- MASTER RENDERING FUNCTION ---
    async function fetchRoutes() {
        try {
            const response = await fetch('/api/bus-lines/');
            if (!response.ok) throw new Error('Failed to fetch routes');
            const data = await response.json();
            const routes = Array.isArray(data) ? data : data.results;

            routesTableBody.innerHTML = '';

            // Render the "Add New Route" form if in the adding state
            if (isAddingNewRoute) {
                routeStops['new'] = routeStops['new'] || [];
                
                routesTableBody.innerHTML += `
                    <tr id="add-route-row" class="bg-green-50 dark:bg-green-900/20">
                        <td class="w-12 px-2 py-4"></td>
                        <td class="w-[25%] px-4 py-4">
                            <input type="text" name="route_name" class="w-full px-3 py-2 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent text-sm" placeholder="${t('routes.form.namePlaceholder', 'اسم المسار الجديد')}" required>
                        </td>
                        <td class="w-[30%] px-4 py-4">
                            <input type="text" name="route_description" class="w-full px-3 py-2 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent text-sm" placeholder="${t('routes.form.descPlaceholder', 'الوصف')}">
                        </td>
                        <td class="w-[20%] px-4 py-4 text-center">
                            ${renderStopsBadge('new', routeStops['new'].length)}
                        </td>
                        <td class="w-[15%] px-4 py-4">
                            <div class="flex items-center justify-center gap-2">
                                <button class="save-new-btn p-2 rounded-lg bg-green-100 dark:bg-green-900/30 text-green-600 hover:bg-green-200 dark:hover:bg-green-900/50 transition-all" title="${t('common.save', 'حفظ')}">
                                    <span class="material-icons">done</span>
                                </button>
                                <button class="cancel-new-btn p-2 rounded-lg bg-red-100 dark:bg-red-900/30 text-red-600 hover:bg-red-200 dark:hover:bg-red-900/50 transition-all" title="${t('common.cancel', 'إلغاء')}">
                                    <span class="material-icons">close</span>
                                </button>
                            </div>
                        </td>
                    </tr>
                `;
                
                // Add expanded row for new route stops editing
                expandedRoutes.add('new');
                routesTableBody.innerHTML += renderExpandedContent('new', routeStops['new'], true);
            }

            // Render the list of routes
            if (routes && routes.length > 0) {
                routes.forEach(route => {
                    const routeId = route.route_id;
                    const orderedStops = (route.stops || []).sort((a, b) => a.order - b.order);
                    const isExpanded = expandedRoutes.has(routeId) || expandedRoutes.has(String(routeId));
                    const isEditing = routeId === editingRouteId;
                    
                    // Initialize routeStops for this route if editing
                    if (isEditing && !routeStops[routeId]) {
                        routeStops[routeId] = orderedStops.map(s => ({
                            stop_id: s.stop_id,
                            stop_name: s.stop_name,
                            order: s.order
                        }));
                    }

                    if (isEditing) {
                        // Render the row in edit mode
                        routesTableBody.innerHTML += `
                            <tr data-route-id="${routeId}" class="bg-blue-50 dark:bg-blue-900/30">
                                <td class="w-12 px-2 py-4">
                                    <button class="expand-btn ${isExpanded ? 'expanded' : ''}" data-action="toggle-expand" data-route-id="${routeId}">
                                        <span class="material-icons">expand_more</span>
                                    </button>
                                </td>
                                <td class="w-[25%] px-4 py-4">
                                    <input type="text" class="route-name-input w-full px-3 py-2 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent text-sm" value="${route.route_name}">
                                </td>
                                <td class="w-[30%] px-4 py-4">
                                    <input type="text" class="route-desc-input w-full px-3 py-2 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent text-sm" value="${route.route_description || ''}">
                                </td>
                                <td class="w-[20%] px-4 py-4 text-center">
                                    ${renderStopsBadge(routeId, (routeStops[routeId] || []).length)}
                                </td>
                                <td class="w-[15%] px-4 py-4">
                                    <div class="flex items-center justify-center gap-2">
                                        <button class="save-edit-btn p-2 rounded-lg bg-green-100 dark:bg-green-900/30 text-green-600 hover:bg-green-200 dark:hover:bg-green-900/50 transition-all" title="${t('common.save', 'حفظ')}">
                                            <span class="material-icons">done</span>
                                        </button>
                                        <button class="cancel-edit-btn p-2 rounded-lg bg-red-100 dark:bg-red-900/30 text-red-600 hover:bg-red-200 dark:hover:bg-red-900/50 transition-all" title="${t('common.cancel', 'إلغاء')}">
                                            <span class="material-icons">close</span>
                                        </button>
                                    </div>
                                </td>
                            </tr>
                        `;
                        
                        // Always show expanded for editing
                        routesTableBody.innerHTML += renderExpandedContent(routeId, routeStops[routeId], true);
                    } else {
                        // Render the row in normal view mode
                        routesTableBody.innerHTML += `
                            <tr data-route-id="${routeId}" class="hover:bg-gray-50 dark:hover:bg-gray-700/30 transition-colors">
                                <td class="w-12 px-2 py-4">
                                    <button class="expand-btn ${isExpanded ? 'expanded' : ''}" data-action="toggle-expand" data-route-id="${routeId}">
                                        <span class="material-icons">expand_more</span>
                                    </button>
                                </td>
                                <td class="w-[25%] px-4 py-4 text-sm font-semibold text-gray-900 dark:text-white">
                                    ${route.route_name}
                                </td>
                                <td class="w-[30%] px-4 py-4 text-sm text-gray-500 dark:text-gray-400 truncate">
                                    ${route.route_description || `<span class="text-gray-400">${t('common.na', 'N/A')}</span>`}
                                </td>
                                <td class="w-[20%] px-4 py-4 text-center">
                                    ${renderStopsBadge(routeId, orderedStops.length)}
                                </td>
                                <td class="w-[15%] px-4 py-4">
                                    <div class="flex items-center justify-center gap-2">
                                        <button class="edit-btn p-2 rounded-lg hover:bg-blue-100 dark:hover:bg-blue-900/30 text-blue-600 transition-all" title="${t('common.edit', 'تعديل')}">
                                            <span class="material-icons">edit</span>
                                        </button>
                                        <button class="delete-btn p-2 rounded-lg hover:bg-red-100 dark:hover:bg-red-900/30 text-red-500 transition-all" title="${t('common.delete', 'حذف')}">
                                            <span class="material-icons">delete</span>
                                        </button>
                                    </div>
                                </td>
                            </tr>
                        `;
                        
                        // Show expanded content if expanded
                        if (isExpanded) {
                            routesTableBody.innerHTML += renderExpandedContent(routeId, orderedStops, false);
                        }
                    }
                });
            } else if (!isAddingNewRoute) {
                routesTableBody.innerHTML = `<tr><td colspan="5" class="text-center py-8 text-gray-500">${t('routes.noRoutes', 'لا توجد مسارات متاحة')}</td></tr>`;
            }

            // Setup drag and drop for editing rows
            setupDragAndDrop();

        } catch (error) {
            console.error('Failed to fetch routes:', error);
            routesTableBody.innerHTML = `<tr><td colspan="5" class="text-center py-8 text-red-500">${t('routes.error', 'خطأ في تحميل المسارات')}</td></tr>`;
        }
    }

    // Setup drag and drop for stops reordering
    function setupDragAndDrop() {
        const containers = document.querySelectorAll('.edit-stops-container');
        
        containers.forEach(container => {
            const chips = container.querySelectorAll('.stop-chip[draggable="true"]');
            
            chips.forEach(chip => {
                chip.addEventListener('dragstart', handleDragStart);
                chip.addEventListener('dragend', handleDragEnd);
                chip.addEventListener('dragover', handleDragOver);
                chip.addEventListener('drop', handleDrop);
            });

            container.addEventListener('dragover', (e) => {
                e.preventDefault();
                container.classList.add('drag-over');
            });

            container.addEventListener('dragleave', () => {
                container.classList.remove('drag-over');
            });

            container.addEventListener('drop', () => {
                container.classList.remove('drag-over');
            });
        });
    }

    let draggedElement = null;

    function handleDragStart(e) {
        draggedElement = e.target.closest('.stop-chip');
        if (draggedElement) {
            draggedElement.classList.add('dragging');
            e.dataTransfer.effectAllowed = 'move';
        }
    }

    function handleDragEnd(e) {
        if (draggedElement) {
            draggedElement.classList.remove('dragging');
            draggedElement = null;
        }
    }

    function handleDragOver(e) {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        
        const target = e.target.closest('.stop-chip');
        if (target && target !== draggedElement && draggedElement) {
            const container = target.closest('.edit-stops-container');
            const allChips = [...container.querySelectorAll('.stop-chip')];
            const targetIndex = allChips.indexOf(target);
            const draggedIndex = allChips.indexOf(draggedElement);
            
            if (targetIndex > draggedIndex) {
                target.parentNode.insertBefore(draggedElement, target.nextSibling);
            } else {
                target.parentNode.insertBefore(draggedElement, target);
            }
        }
    }

    function handleDrop(e) {
        e.preventDefault();
        
        const container = e.target.closest('.edit-stops-container');
        if (!container) return;
        
        const routeId = container.dataset.routeId;
        const chips = container.querySelectorAll('.stop-chip');
        
        // Update routeStops with new order
        const newOrder = [];
        chips.forEach((chip, index) => {
            const stopId = parseInt(chip.dataset.stopId);
            const stopName = chip.querySelector('.stop-name').textContent;
            newOrder.push({
                stop_id: stopId,
                stop_name: stopName,
                order: index
            });
        });
        
        routeStops[routeId] = newOrder;
        
        // Re-render the expanded content
        const expandedRow = document.getElementById(`expanded-${routeId}`);
        if (expandedRow) {
            const cell = expandedRow.querySelector('td');
            cell.innerHTML = renderEditableStops(routeId, routeStops[routeId]);
        }
        
        // Update badge
        const badge = document.querySelector(`.stops-badge[data-route-id="${routeId}"]`);
        if (badge) {
            badge.outerHTML = renderStopsBadge(routeId, routeStops[routeId].length);
        }
        
        setupDragAndDrop();
    }

    // --- API CALL FUNCTIONS ---
    async function handleAddSubmit() {
        const routeName = document.querySelector('#add-route-row input[name=route_name]').value;
        const routeDescription = document.querySelector('#add-route-row input[name=route_description]').value;
        const stops = routeStops['new'] || [];

        if (!routeName.trim()) {
            alert(t('routes.validation.nameRequired', 'الرجاء إدخال اسم المسار'));
            return;
        }

        try {
            // First create the route
            const response = await fetch('/api/bus-lines/', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'X-CSRFToken': getCsrfToken() },
                body: JSON.stringify({ route_name: routeName, route_description: routeDescription })
            });
            if (!response.ok) throw new Error('Failed to add route');
            
            const newRoute = await response.json();
            
            // Then add stops if any
            if (stops.length > 0) {
                await saveRouteStops(newRoute.route_id, stops);
            }
            
            isAddingNewRoute = false;
            expandedRoutes.delete('new');
            delete routeStops['new'];
            fetchRoutes();
        } catch (error) {
            console.error('Error adding route:', error);
            alert(t('routes.error.add', 'خطأ في إضافة المسار'));
        }
    }

    async function saveEditedRoute(row, routeId) {
        const newName = row.querySelector('.route-name-input').value;
        const newDesc = row.querySelector('.route-desc-input').value;
        const stops = routeStops[routeId] || [];

        if (!newName.trim()) {
            alert(t('routes.validation.nameRequired', 'الرجاء إدخال اسم المسار'));
            return;
        }

        try {
            // Update route info
            const response = await fetch(`/api/bus-lines/${routeId}/`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json', 'X-CSRFToken': getCsrfToken() },
                body: JSON.stringify({ route_name: newName, route_description: newDesc })
            });
            if (!response.ok) throw new Error('Failed to save changes');
            
            // Save stops order
            await saveRouteStops(routeId, stops);
            
            editingRouteId = null;
            expandedRoutes.delete(routeId);
            delete routeStops[routeId];
            fetchRoutes();
        } catch (error) {
            console.error('Error saving route:', error);
            alert(t('routes.error.save', 'خطأ في حفظ المسار'));
        }
    }

    // Save route stops with order - uses the new update-stops endpoint
    async function saveRouteStops(routeId, stops) {
        try {
            const stopsData = stops.map(stop => ({ stop_id: String(stop.stop_id) }));
            
            console.log('Saving stops for route:', routeId, 'stops:', stopsData);
            
            const response = await fetch(`/api/bus-lines/${routeId}/update-stops/`, {
                method: 'POST',
                headers: { 
                    'Content-Type': 'application/json', 
                    'X-CSRFToken': getCsrfToken() 
                },
                body: JSON.stringify({ stops: stopsData })
            });
            
            console.log('Response status:', response.status);
            const responseData = await response.json();
            console.log('Response data:', responseData);
            
            if (!response.ok) {
                throw new Error('Failed to save stops');
            }
            
            console.log('Stops saved successfully');
        } catch (error) {
            console.error('Error saving stops:', error);
            throw error;
        }
    }

    async function deleteRoute(routeId) {
        try {
            const response = await fetch(`/api/bus-lines/${routeId}/`, {
                method: 'DELETE',
                headers: { 'X-CSRFToken': getCsrfToken() }
            });
            if (!response.ok) throw new Error('Failed to delete route');
            expandedRoutes.delete(routeId);
            fetchRoutes();
        } catch (error) {
            console.error('Error deleting route:', error);
            alert(t('routes.error.delete', 'خطأ في حذف المسار'));
        }
    }

    // --- MAIN EVENT LISTENERS ---
    addRouteToggleBtn.addEventListener('click', () => {
        isAddingNewRoute = !isAddingNewRoute;
        editingRouteId = null;
        if (isAddingNewRoute) {
            routeStops['new'] = [];
            expandedRoutes.add('new');
        } else {
            delete routeStops['new'];
            expandedRoutes.delete('new');
        }
        fetchRoutes();
    });

    // Close dropdown when clicking outside
    document.addEventListener('click', (e) => {
        if (!e.target.closest('.add-stop-dropdown')) {
            document.querySelectorAll('.dropdown-menu').forEach(menu => {
                menu.classList.remove('show');
            });
        }
    });

    routesTableBody.addEventListener('click', (event) => {
        const target = event.target;
        const action = target.closest('[data-action]')?.dataset.action;
        const row = target.closest('tr');

        // Toggle expand/collapse
        if (action === 'toggle-expand') {
            const btn = target.closest('[data-action="toggle-expand"]');
            const routeId = btn.dataset.routeId;
            
            if (expandedRoutes.has(routeId) || expandedRoutes.has(parseInt(routeId))) {
                expandedRoutes.delete(routeId);
                expandedRoutes.delete(parseInt(routeId));
            } else {
                expandedRoutes.add(routeId);
            }
            
            fetchRoutes();
            return;
        }

        // Add stop from grid
        if (action === 'add-stop') {
            const item = target.closest('[data-action="add-stop"]');
            const routeId = item.dataset.routeId;
            const stopId = item.dataset.stopId; // Keep as string to match API format
            const stopName = item.dataset.stopName;
            
            if (!routeStops[routeId]) {
                routeStops[routeId] = [];
            }
            
            // Check if stop already exists (compare as strings)
            const stopExists = routeStops[routeId].some(s => String(s.stop_id) === String(stopId));
            if (stopExists) {
                console.log('Stop already exists in route');
                return;
            }
            
            routeStops[routeId].push({
                stop_id: stopId,
                stop_name: stopName,
                order: routeStops[routeId].length
            });
            
            // Re-render expanded content
            const expandedRow = document.getElementById(`expanded-${routeId}`);
            if (expandedRow) {
                const cell = expandedRow.querySelector('td');
                cell.innerHTML = renderEditableStops(routeId, routeStops[routeId]);
            }
            
            // Update badge
            const badge = document.querySelector(`.stops-badge[data-route-id="${routeId}"]`);
            if (badge) {
                badge.outerHTML = renderStopsBadge(routeId, routeStops[routeId].length);
            }
            
            setupDragAndDrop();
            return;
        }

        // Remove stop
        if (action === 'remove-stop') {
            const btn = target.closest('[data-action="remove-stop"]');
            const routeId = btn.dataset.routeId;
            const stopId = btn.dataset.stopId; // Keep as string
            
            routeStops[routeId] = (routeStops[routeId] || []).filter(s => String(s.stop_id) !== String(stopId));
            
            // Re-render expanded content
            const expandedRow = document.getElementById(`expanded-${routeId}`);
            if (expandedRow) {
                const cell = expandedRow.querySelector('td');
                cell.innerHTML = renderEditableStops(routeId, routeStops[routeId]);
            }
            
            // Update badge
            const badge = document.querySelector(`.stops-badge[data-route-id="${routeId}"]`);
            if (badge) {
                badge.outerHTML = renderStopsBadge(routeId, routeStops[routeId].length);
            }
            
            setupDragAndDrop();
            return;
        }

        if (!row) return;

        // Add form actions
        if (target.closest('.save-new-btn')) {
            handleAddSubmit();
            return;
        }
        
        if (target.closest('.cancel-new-btn')) {
            isAddingNewRoute = false;
            expandedRoutes.delete('new');
            delete routeStops['new'];
            fetchRoutes();
            return;
        }

        const routeId = row.getAttribute('data-route-id');
        if (!routeId) return;

        // Edit button
        if (target.closest('.edit-btn')) {
            editingRouteId = parseInt(routeId, 10);
            isAddingNewRoute = false;
            expandedRoutes.add(routeId);
            fetchRoutes();
            return;
        }

        // Delete button
        if (target.closest('.delete-btn')) {
            routeToDeleteId = routeId;
            deleteModal.classList.remove('hidden');
            return;
        }

        // Save edit button
        if (target.closest('.save-edit-btn')) {
            saveEditedRoute(row, routeId);
            return;
        }

        // Cancel edit button
        if (target.closest('.cancel-edit-btn')) {
            editingRouteId = null;
            expandedRoutes.delete(routeId);
            delete routeStops[routeId];
            fetchRoutes();
            return;
        }
    });

    // Modal listeners
    confirmDeleteBtn.addEventListener('click', () => {
        if (routeToDeleteId) {
            deleteRoute(routeToDeleteId);
            deleteModal.classList.add('hidden');
            routeToDeleteId = null;
        }
    });

    cancelDeleteBtn.addEventListener('click', () => {
        deleteModal.classList.add('hidden');
        routeToDeleteId = null;
    });

    // Initial load
    fetchAllStops().then(() => {
        fetchRoutes();
    });
});