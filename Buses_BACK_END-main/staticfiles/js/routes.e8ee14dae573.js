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
    let openDropdownRouteId = null; // Track which dropdown is open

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

    // Render stops tags for a route
    function renderStopsTags(routeId, stops, isEditing = false) {
        if (!stops || stops.length === 0) {
            if (isEditing) {
                return `
                    <div class="stops-container" data-route-id="${routeId}">
                        <span class="no-stops-msg">لا توجد مواقف</span>
                        <div class="stops-dropdown">
                            <button class="add-stop-btn-inline" data-action="toggle-dropdown" data-route-id="${routeId}">
                                <span class="material-icons" style="font-size: 16px;">add</span>
                                إضافة موقف
                            </button>
                            <div class="stops-dropdown-menu" id="dropdown-${routeId}">
                                <div class="stops-dropdown-header">اختر موقف لإضافته</div>
                                <div class="stops-dropdown-list"></div>
                            </div>
                        </div>
                    </div>
                `;
            }
            return `<span class="no-stops-msg">لا توجد مواقف</span>`;
        }

        let html = `<div class="stops-container" data-route-id="${routeId}">`;
        
        stops.forEach((stop, index) => {
            const stopName = stop.stop_name || stop.name || 'موقف';
            const stopId = stop.stop_id || stop.id;
            
            if (isEditing) {
                html += `
                    <div class="stop-tag" draggable="true" data-stop-id="${stopId}" data-order="${index}">
                        <span class="order-num">${index + 1}</span>
                        <span class="stop-name">${stopName}</span>
                        <span class="material-icons remove-stop" data-action="remove-stop" data-stop-id="${stopId}" data-route-id="${routeId}">close</span>
                    </div>
                `;
            } else {
                html += `
                    <div class="stop-tag" style="cursor: default;">
                        <span class="order-num">${index + 1}</span>
                        <span class="stop-name">${stopName}</span>
                    </div>
                `;
            }
            
            if (index < stops.length - 1) {
                html += `<span class="material-icons stop-arrow">arrow_back</span>`;
            }
        });

        if (isEditing) {
            html += `
                <div class="stops-dropdown">
                    <button class="add-stop-btn-inline" data-action="toggle-dropdown" data-route-id="${routeId}">
                        <span class="material-icons" style="font-size: 16px;">add</span>
                        إضافة
                    </button>
                    <div class="stops-dropdown-menu" id="dropdown-${routeId}">
                        <div class="stops-dropdown-header">اختر موقف لإضافته</div>
                        <div class="stops-dropdown-list"></div>
                    </div>
                </div>
            `;
        }

        html += `</div>`;
        return html;
    }

    // Populate dropdown with available stops
    function populateStopsDropdown(routeId) {
        const dropdown = document.getElementById(`dropdown-${routeId}`);
        if (!dropdown) return;

        const listContainer = dropdown.querySelector('.stops-dropdown-list');
        const currentStops = routeStops[routeId] || [];
        const currentStopIds = currentStops.map(s => s.stop_id || s.id);
        
        // Filter out already added stops
        const availableStops = allStops.filter(stop => !currentStopIds.includes(stop.stop_id));

        if (availableStops.length === 0) {
            listContainer.innerHTML = '<div class="stops-dropdown-empty">لا توجد مواقف متاحة للإضافة</div>';
            return;
        }

        listContainer.innerHTML = availableStops.map(stop => `
            <div class="stops-dropdown-item" data-action="add-stop" data-stop-id="${stop.stop_id}" data-stop-name="${stop.stop_name}" data-route-id="${routeId}">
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
                // Initialize empty stops for new route
                routeStops['new'] = [];
                
                routesTableBody.innerHTML += `
                    <tr id="add-route-row" class="bg-green-50 dark:bg-green-900/20">
                        <td class="whitespace-nowrap px-6 py-4">
                            <input type="text" name="route_name" class="w-full px-3 py-2 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent" placeholder="اسم المسار الجديد" required>
                        </td>
                        <td class="whitespace-nowrap px-6 py-4">
                            <input type="text" name="route_description" class="w-full px-3 py-2 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent" placeholder="الوصف">
                        </td>
                        <td class="px-6 py-4">
                            ${renderStopsTags('new', routeStops['new'], true)}
                        </td>
                        <td class="whitespace-nowrap px-6 py-4">
                            <div class="flex items-center justify-center gap-3">
                                <button class="save-new-btn p-2 rounded-lg bg-green-100 dark:bg-green-900/30 text-green-600 hover:bg-green-200 dark:hover:bg-green-900/50 transition-all" title="حفظ">
                                    <span class="material-icons">done</span>
                                </button>
                                <button class="cancel-new-btn p-2 rounded-lg bg-red-100 dark:bg-red-900/30 text-red-600 hover:bg-red-200 dark:hover:bg-red-900/50 transition-all" title="إلغاء">
                                    <span class="material-icons">close</span>
                                </button>
                            </div>
                        </td>
                    </tr>
                `;
            }

            // Render the list of routes
            if (routes && routes.length > 0) {
                routes.forEach(route => {
                    const routeId = route.route_id;
                    
                    // Get ordered stops from the route data
                    const orderedStops = route.stops || [];
                    
                    // Initialize routeStops for this route if editing
                    if (routeId === editingRouteId) {
                        routeStops[routeId] = orderedStops.map(s => ({
                            stop_id: s.stop_id,
                            stop_name: s.stop_name,
                            order: s.order
                        })).sort((a, b) => a.order - b.order);
                    }

                    if (routeId === editingRouteId) {
                        // Render the row in edit mode
                        routesTableBody.innerHTML += `
                            <tr data-route-id="${routeId}" class="bg-blue-50 dark:bg-blue-900/30">
                                <td class="whitespace-nowrap px-6 py-4">
                                    <input type="text" class="route-name-input w-full px-3 py-2 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent" value="${route.route_name}">
                                </td>
                                <td class="whitespace-nowrap px-6 py-4">
                                    <input type="text" class="route-desc-input w-full px-3 py-2 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent" value="${route.route_description || ''}">
                                </td>
                                <td class="px-6 py-4">
                                    ${renderStopsTags(routeId, routeStops[routeId], true)}
                                </td>
                                <td class="whitespace-nowrap px-6 py-4">
                                    <div class="flex items-center justify-center gap-3">
                                        <button class="save-edit-btn p-2 rounded-lg bg-green-100 dark:bg-green-900/30 text-green-600 hover:bg-green-200 dark:hover:bg-green-900/50 transition-all" title="حفظ">
                                            <span class="material-icons">done</span>
                                        </button>
                                        <button class="cancel-edit-btn p-2 rounded-lg bg-red-100 dark:bg-red-900/30 text-red-600 hover:bg-red-200 dark:hover:bg-red-900/50 transition-all" title="إلغاء">
                                            <span class="material-icons">close</span>
                                        </button>
                                    </div>
                                </td>
                            </tr>
                        `;
                    } else {
                        // Render the row in normal view mode
                        const displayStops = orderedStops.sort((a, b) => a.order - b.order);
                        
                        routesTableBody.innerHTML += `
                            <tr data-route-id="${routeId}" class="hover:bg-gray-50 dark:hover:bg-gray-700/30 transition-colors">
                                <td class="whitespace-nowrap px-6 py-4 text-sm font-semibold text-gray-900 dark:text-white">
                                    ${route.route_name}
                                </td>
                                <td class="whitespace-nowrap px-6 py-4 text-sm text-gray-500 dark:text-gray-400">
                                    ${route.route_description || '<span class="text-gray-400">N/A</span>'}
                                </td>
                                <td class="px-6 py-4">
                                    ${renderStopsTags(routeId, displayStops, false)}
                                </td>
                                <td class="whitespace-nowrap px-6 py-4">
                                    <div class="flex items-center justify-center gap-2">
                                        <button class="edit-btn p-2 rounded-lg hover:bg-blue-100 dark:hover:bg-blue-900/30 text-blue-600 transition-all" title="تعديل">
                                            <span class="material-icons">edit</span>
                                        </button>
                                        <button class="delete-btn p-2 rounded-lg hover:bg-red-100 dark:hover:bg-red-900/30 text-red-500 transition-all" title="حذف">
                                            <span class="material-icons">delete</span>
                                        </button>
                                    </div>
                                </td>
                            </tr>
                        `;
                    }
                });
            } else if (!isAddingNewRoute) {
                routesTableBody.innerHTML = '<tr><td colspan="4" class="text-center py-8 text-gray-500">لا توجد مسارات متاحة</td></tr>';
            }

            // Setup drag and drop for editing rows
            setupDragAndDrop();

        } catch (error) {
            console.error('Failed to fetch routes:', error);
            routesTableBody.innerHTML = '<tr><td colspan="4" class="text-center py-8 text-red-500">خطأ في تحميل المسارات</td></tr>';
        }
    }

    // Setup drag and drop for stops reordering
    function setupDragAndDrop() {
        const containers = document.querySelectorAll('.stops-container');
        
        containers.forEach(container => {
            const tags = container.querySelectorAll('.stop-tag[draggable="true"]');
            
            tags.forEach(tag => {
                tag.addEventListener('dragstart', handleDragStart);
                tag.addEventListener('dragend', handleDragEnd);
                tag.addEventListener('dragover', handleDragOver);
                tag.addEventListener('drop', handleDrop);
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
        draggedElement = e.target.closest('.stop-tag');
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
        
        const target = e.target.closest('.stop-tag');
        if (target && target !== draggedElement && draggedElement) {
            const container = target.closest('.stops-container');
            const allTags = [...container.querySelectorAll('.stop-tag')];
            const targetIndex = allTags.indexOf(target);
            const draggedIndex = allTags.indexOf(draggedElement);
            
            if (targetIndex > draggedIndex) {
                target.parentNode.insertBefore(draggedElement, target.nextSibling);
            } else {
                target.parentNode.insertBefore(draggedElement, target);
            }
        }
    }

    function handleDrop(e) {
        e.preventDefault();
        
        const container = e.target.closest('.stops-container');
        if (!container) return;
        
        const routeId = container.dataset.routeId;
        const tags = container.querySelectorAll('.stop-tag');
        
        // Update routeStops with new order
        const newOrder = [];
        tags.forEach((tag, index) => {
            const stopId = parseInt(tag.dataset.stopId);
            const stopName = tag.querySelector('.stop-name').textContent;
            newOrder.push({
                stop_id: stopId,
                stop_name: stopName,
                order: index
            });
        });
        
        routeStops[routeId] = newOrder;
        
        // Re-render the stops container to update order numbers
        const stopsCell = container.closest('td');
        stopsCell.innerHTML = renderStopsTags(routeId, routeStops[routeId], true);
        setupDragAndDrop();
        populateStopsDropdown(routeId);
    }

    // --- API CALL FUNCTIONS ---
    async function handleAddSubmit() {
        const routeName = document.querySelector('#add-route-row input[name=route_name]').value;
        const routeDescription = document.querySelector('#add-route-row input[name=route_description]').value;
        const stops = routeStops['new'] || [];

        if (!routeName.trim()) {
            alert('الرجاء إدخال اسم المسار');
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
            delete routeStops['new'];
            fetchRoutes();
        } catch (error) {
            console.error('Error adding route:', error);
            alert('خطأ في إضافة المسار');
        }
    }

    async function saveEditedRoute(row, routeId) {
        const newName = row.querySelector('.route-name-input').value;
        const newDesc = row.querySelector('.route-desc-input').value;
        const stops = routeStops[routeId] || [];

        if (!newName.trim()) {
            alert('الرجاء إدخال اسم المسار');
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
            delete routeStops[routeId];
            fetchRoutes();
        } catch (error) {
            console.error('Error saving route:', error);
            alert('خطأ في حفظ المسار');
        }
    }

    // Save route stops with order - uses the new update-stops endpoint
    async function saveRouteStops(routeId, stops) {
        try {
            const stopsData = stops.map(stop => ({ stop_id: stop.stop_id }));
            
            const response = await fetch(`/api/bus-lines/${routeId}/update-stops/`, {
                method: 'POST',
                headers: { 
                    'Content-Type': 'application/json', 
                    'X-CSRFToken': getCsrfToken() 
                },
                body: JSON.stringify({ stops: stopsData })
            });
            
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
            fetchRoutes();
        } catch (error) {
            console.error('Error deleting route:', error);
            alert('خطأ في حذف المسار');
        }
    }

    // --- MAIN EVENT LISTENERS ---
    addRouteToggleBtn.addEventListener('click', () => {
        isAddingNewRoute = !isAddingNewRoute;
        editingRouteId = null;
        routeStops = {};
        fetchRoutes();
    });

    // Close dropdown when clicking outside
    document.addEventListener('click', (e) => {
        if (!e.target.closest('.stops-dropdown')) {
            document.querySelectorAll('.stops-dropdown-menu').forEach(menu => {
                menu.classList.remove('show');
            });
            openDropdownRouteId = null;
        }
    });

    routesTableBody.addEventListener('click', (event) => {
        const target = event.target;
        const action = target.closest('[data-action]')?.dataset.action;
        const row = target.closest('tr');

        // Toggle dropdown
        if (action === 'toggle-dropdown') {
            const btn = target.closest('[data-action="toggle-dropdown"]');
            const routeId = btn.dataset.routeId;
            const dropdown = document.getElementById(`dropdown-${routeId}`);
            
            // Close all other dropdowns
            document.querySelectorAll('.stops-dropdown-menu').forEach(menu => {
                if (menu.id !== `dropdown-${routeId}`) {
                    menu.classList.remove('show');
                }
            });
            
            // Toggle current dropdown
            dropdown.classList.toggle('show');
            
            if (dropdown.classList.contains('show')) {
                populateStopsDropdown(routeId);
                openDropdownRouteId = routeId;
            } else {
                openDropdownRouteId = null;
            }
            return;
        }

        // Add stop from dropdown
        if (action === 'add-stop') {
            const item = target.closest('[data-action="add-stop"]');
            const routeId = item.dataset.routeId;
            const stopId = parseInt(item.dataset.stopId);
            const stopName = item.dataset.stopName;
            
            if (!routeStops[routeId]) {
                routeStops[routeId] = [];
            }
            
            routeStops[routeId].push({
                stop_id: stopId,
                stop_name: stopName,
                order: routeStops[routeId].length
            });
            
            // Re-render stops
            const container = document.querySelector(`.stops-container[data-route-id="${routeId}"]`);
            const stopsCell = container.closest('td');
            stopsCell.innerHTML = renderStopsTags(routeId, routeStops[routeId], true);
            setupDragAndDrop();
            
            // Close dropdown
            document.querySelectorAll('.stops-dropdown-menu').forEach(menu => {
                menu.classList.remove('show');
            });
            return;
        }

        // Remove stop
        if (action === 'remove-stop') {
            const btn = target.closest('[data-action="remove-stop"]');
            const routeId = btn.dataset.routeId;
            const stopId = parseInt(btn.dataset.stopId);
            
            routeStops[routeId] = (routeStops[routeId] || []).filter(s => s.stop_id !== stopId);
            
            // Re-render stops
            const container = document.querySelector(`.stops-container[data-route-id="${routeId}"]`);
            const stopsCell = container.closest('td');
            stopsCell.innerHTML = renderStopsTags(routeId, routeStops[routeId], true);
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