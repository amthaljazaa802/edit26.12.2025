// drivers.js - Driver Management

document.addEventListener('DOMContentLoaded', function() {
    initDriversPage();
});

async function initDriversPage() {
    // Wait for translations to be ready
    if (window.localizationManager) {
        await window.localizationManager.waitForTranslations();
    }

    const driversTableBody = document.getElementById('drivers-table-body');
    const addDriverBtn = document.getElementById('add-driver-toggle-btn');
    const deleteModal = document.getElementById('delete-modal');
    const confirmDeleteBtn = document.getElementById('confirm-delete-btn');
    const cancelDeleteBtn = document.getElementById('cancel-delete-btn');
    
    let isAddingNewDriver = false;
    let editingDriverId = null;
    let deletingDriverId = null;

    // Fetch all drivers from the API
    async function fetchDrivers() {
        try {
            const response = await fetch('/api/drivers/');
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            const data = await response.json();
            const drivers = Array.isArray(data) ? data : data.results || [];
            console.log('Fetched drivers:', drivers);
            renderDriversTable(drivers);
        } catch (error) {
            console.error('Error fetching drivers:', error);
            driversTableBody.innerHTML = '<tr><td colspan="6" class="text-center py-8 text-red-500">ط®ط·ط£ ظپظٹ طھط­ظ…ظٹظ„ ط§ظ„ط³ط§ط¦ظ‚ظٹظ†</td></tr>';
        }
    }

    // Fetch all buses for dropdown
    async function fetchBuses() {
        try {
            const response = await fetch('/api/buses/');
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            const data = await response.json();
            const buses = Array.isArray(data) ? data : data.results || [];
            return buses;
        } catch (error) {
            console.error('Error fetching buses:', error);
            return [];
        }
    }

    // Populate bus dropdown
    async function populateBusDropdown(selectElement, selectedBusId = null) {
        if (!selectElement) {
            console.error('SELECT ELEMENT IS NULL!');
            return;
        }
        const buses = await fetchBuses();
        console.log('Fetched buses for dropdown:', buses.length, buses);
        
        // Clear and add default option
        const t = (key, fallback) => window.localizationManager ? window.localizationManager.translate(key) : fallback;
        selectElement.innerHTML = '';
        const defaultOpt = document.createElement('option');
        defaultOpt.value = '';
        defaultOpt.textContent = '-- ' + t('drivers.status.notAssigned', 'Not assigned') + ' --';
        selectElement.appendChild(defaultOpt);
        
        // Add each bus
        console.log('Adding buses to dropdown...');
        buses.forEach((bus, index) => {
            console.log('Adding bus:', index, bus.bus_id, bus.license_plate);
            const option = document.createElement('option');
            option.value = bus.bus_id;
            const busLineName = bus.bus_line ? bus.bus_line.route_name : t('common.na', 'N/A');
            option.textContent = bus.license_plate + ' - ' + busLineName;
            if (selectedBusId && bus.bus_id == selectedBusId) {
                option.selected = true;
            }
            selectElement.appendChild(option);
        });
        
        console.log('Dropdown now has options:', selectElement.options.length);
        
        // Keep dropdown normal size
        selectElement.size = 1;
        selectElement.style.minWidth = '200px';
    }

    // Render drivers table
    function renderDriversTable(drivers) {
        driversTableBody.innerHTML = '';
        
        // Translation helper
        const t = (key, fallback) => window.localizationManager ? window.localizationManager.translate(key) : fallback;

        // Add new row if in add mode
        if (isAddingNewDriver) {
            const addRowHtml = `
                <tr class="bg-blue-50 dark:bg-blue-900/50">
                    <td class="driver-name-cell px-6 py-4">
                        <input type="text" placeholder="${t('drivers.form.namePlaceholder', 'Driver name')}" class="bg-white dark:bg-gray-700 rounded w-full px-3 py-2 text-gray-900 dark:text-white border border-gray-300 dark:border-gray-600">
                    </td>
                    <td class="phone-cell px-6 py-4">
                        <input type="text" placeholder="+963..." class="bg-white dark:bg-gray-700 rounded w-full px-3 py-2 text-gray-900 dark:text-white border border-gray-300 dark:border-gray-600">
                    </td>
                    <td class="bus-cell px-6 py-4">
                        <select class="bg-white dark:bg-gray-700 rounded w-full px-3 py-2 text-gray-900 dark:text-white border border-gray-300 dark:border-gray-600">
                            <option value="">-- ${t('drivers.status.notAssigned', 'غير مخصص')} --</option>
                        </select>
                    </td>
                    <td class="access-code-cell px-6 py-4">
                        <input type="text" placeholder="1234" maxlength="4" pattern="[0-9]{4}" class="bg-white dark:bg-gray-700 rounded w-24 px-3 py-2 text-gray-900 dark:text-white border border-gray-300 dark:border-gray-600 text-center font-mono tracking-widest">
                    </td>
                    <td class="status-cell px-6 py-4">
                        <span class="text-xs text-gray-500 dark:text-gray-400 italic">${t('drivers.status.auto', 'Auto')}</span>
                    </td>
                    <td class="actions-cell px-6 py-4">
                        <div class="flex flex-col items-center justify-center gap-2">
                            <button class="save-add-btn text-green-500 hover:text-green-400" title="${t('common.save', 'Save')}">
                                <span class="material-icons text-xl">check</span>
                            </button>
                            <button class="cancel-add-btn text-red-500 hover:text-red-400" title="${t('common.cancel', 'Cancel')}">
                                <span class="material-icons text-xl">close</span>
                            </button>
                        </div>
                    </td>
                </tr>
            `;
            driversTableBody.innerHTML = addRowHtml;
            const busSelect = driversTableBody.querySelector('.bus-cell select');
            populateBusDropdown(busSelect);
        }

        // Render existing drivers
        let allRowsHtml = '';
        let editDriverData = null;
        
        if (drivers && drivers.length > 0) {
            drivers.forEach(driver => {
                if (editingDriverId === driver.driver_id) {
                    // Edit mode - save data for later
                    editDriverData = driver;
                    const currentAccessCode = driver.access_code || '';
                    allRowsHtml += `
                        <tr class="bg-blue-50 dark:bg-blue-900/50" data-driver-id="${driver.driver_id}">
                            <td class="driver-name-cell px-6 py-4">
                                <input type="text" value="${driver.driver_name}" class="bg-white dark:bg-gray-700 rounded w-full px-3 py-2 text-gray-900 dark:text-white border border-gray-300 dark:border-gray-600">
                            </td>
                            <td class="phone-cell px-6 py-4">
                                <input type="text" value="${driver.phone_number}" class="bg-white dark:bg-gray-700 rounded w-full px-3 py-2 text-gray-900 dark:text-white border border-gray-300 dark:border-gray-600">
                            </td>
                            <td class="bus-cell px-6 py-4">
                                <select id="edit-bus-select" class="bg-white dark:bg-gray-700 rounded w-full px-3 py-2 text-gray-900 dark:text-white border border-gray-300 dark:border-gray-600">
                                    <option value="">-- ${t('drivers.status.notAssigned', 'غير مخصص')} --</option>
                                </select>
                            </td>
                            <td class="access-code-cell px-6 py-4">
                                <input type="text" value="${currentAccessCode}" maxlength="4" pattern="[0-9]{4}" class="bg-white dark:bg-gray-700 rounded w-24 px-3 py-2 text-gray-900 dark:text-white border border-gray-300 dark:border-gray-600 text-center font-mono tracking-widest">
                            </td>
                            <td class="status-cell px-6 py-4">
                                <span class="text-xs text-gray-500 dark:text-gray-400 italic">${t('drivers.status.auto', 'Auto')}</span>
                            </td>
                            <td class="actions-cell px-6 py-4">
                                <div class="flex flex-col items-center justify-center gap-2">
                                    <button class="save-edit-btn text-green-500 hover:text-green-400" title="${t('common.save', 'Save')}">
                                        <span class="material-icons text-xl">done</span>
                                    </button>
                                    <button class="cancel-edit-btn text-red-500 hover:text-red-400" title="${t('common.cancel', 'Cancel')}">
                                        <span class="material-icons text-xl">close</span>
                                    </button>
                                </div>
                            </td>
                        </tr>
                    `;
                } else {
                    // Normal display mode
                    const busInfo = driver.assigned_bus_details ? driver.assigned_bus_details.license_plate : t('drivers.status.notAssigned', 'غير مخصص');
                    const accessCode = driver.access_code || '----';
                    
                    // Dynamic status based on real driver app activity
                    let statusBadge;
                    let lastActivityText = '';
                    
                    const activeText = t('drivers.status.active') || 'ظ†ط´ط·';
                    const inactiveText = t('drivers.status.inactive') || 'ط؛ظٹط± ظ†ط´ط·';
                    const noBusText = t('drivers.status.noBus') || 'ط¨ط¯ظˆظ† ط¨ط§طµ';
                    const notConnectedText = t('drivers.status.notConnected') || 'ظ„ظ… ظٹطھطµظ„ ط¨ط¹ط¯';
                    const lastActivityPrefix = t('drivers.status.lastActivity') || 'ط¢ط®ط± ظ†ط´ط§ط·:';
                    const minuteText = t('drivers.status.minute') || 'ط¯ظ‚ظٹظ‚ط©';
                    const hourText = t('drivers.status.hour') || 'ط³ط§ط¹ط©';
                    const dayText = t('drivers.status.day') || 'ظٹظˆظ…';
                    const sinceText = t('drivers.status.since') || 'ظ…ظ†ط°';
                    
                    if (driver.is_active) {
                        statusBadge = `
                            <div class="flex flex-col items-start gap-1">
                                <span class="px-2 py-1 text-xs font-medium rounded-full bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400 flex items-center gap-1">
                                    <span class="w-2 h-2 bg-green-500 rounded-full animate-pulse"></span>
                                    ${activeText}
                                </span>
                            </div>`;
                    } else if (!driver.assigned_bus_details) {
                        statusBadge = `
                            <div class="flex flex-col items-start gap-1">
                                <span class="px-2 py-1 text-xs font-medium rounded-full bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-400">
                                    ${noBusText}
                                </span>
                            </div>`;
                    } else {
                        // Has bus but not sending data
                        let lastActivityInfo = '';
                        if (driver.last_activity) {
                            const lastTime = new Date(driver.last_activity);
                            const now = new Date();
                            const diffMinutes = Math.floor((now - lastTime) / (1000 * 60));
                            if (diffMinutes < 60) {
                                lastActivityInfo = `${lastActivityPrefix} ${sinceText} ${diffMinutes} ${minuteText}`;
                            } else if (diffMinutes < 1440) {
                                const hours = Math.floor(diffMinutes / 60);
                                lastActivityInfo = `${lastActivityPrefix} ${sinceText} ${hours} ${hourText}`;
                            } else {
                                const days = Math.floor(diffMinutes / 1440);
                                lastActivityInfo = `${lastActivityPrefix} ${sinceText} ${days} ${dayText}`;
                            }
                        } else {
                            lastActivityInfo = notConnectedText;
                        }
                        statusBadge = `
                            <div class="flex flex-col items-start gap-1">
                                <span class="px-2 py-1 text-xs font-medium rounded-full bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-400">
                                    ${inactiveText}
                                </span>
                                <span class="text-xs text-gray-500 dark:text-gray-500">${lastActivityInfo}</span>
                            </div>`;
                    }
                    
                    const normalRowHtml = `
                        <tr class="hover:bg-gray-50 dark:hover:bg-gray-700/50" data-driver-id="${driver.driver_id}">
                            <td class="px-6 py-4 font-medium text-gray-900 dark:text-white">${driver.driver_name}</td>
                            <td class="px-6 py-4 text-gray-600 dark:text-gray-300">${driver.phone_number}</td>
                            <td class="px-6 py-4 text-gray-600 dark:text-gray-300">${busInfo}</td>
                            <td class="px-6 py-4">
                                <span class="px-3 py-1 bg-blue-100 dark:bg-blue-900/30 text-blue-800 dark:text-blue-300 rounded-lg font-mono tracking-widest text-lg">${accessCode}</span>
                            </td>
                            <td class="px-6 py-4">${statusBadge}</td>
                            <td class="px-6 py-4">
                                <div class="flex flex-col items-center justify-center gap-2">
                                    <button class="edit-btn text-primary hover:text-primary/80" title="${t('common.edit', 'Edit')}">
                                        <span class="material-icons text-xl">edit</span>
                                    </button>
                                    <button class="delete-btn text-red-500 hover:text-red-400" title="${t('common.delete', 'Delete')}">
                                        <span class="material-icons text-xl">delete</span>
                                    </button>
                                </div>
                            </td>
                        </tr>
                    `;
                    allRowsHtml += normalRowHtml;
                }
            });
            
            // Add all rows at once
            driversTableBody.innerHTML += allRowsHtml;
            
            // Now populate the dropdown AFTER all HTML is added
            if (editDriverData) {
                const busSelect = document.getElementById('edit-bus-select');
                const assignedBusId = editDriverData.assigned_bus ? editDriverData.assigned_bus : null;
                if (busSelect) {
                    populateBusDropdown(busSelect, assignedBusId);
                }
            }
        } else if (!isAddingNewDriver) {
            driversTableBody.innerHTML = '<tr><td colspan="6" class="text-center py-8 text-gray-500 dark:text-gray-400">ظ„ط§ ظٹظˆط¬ط¯ ط³ط§ط¦ظ‚ظˆظ† ط­ط§ظ„ظٹط§ظ‹</td></tr>';
        }

        attachEventListeners();
    }

    // Attach event listeners
    function attachEventListeners() {
        // Edit buttons
        document.querySelectorAll('.edit-btn').forEach(btn => {
            btn.addEventListener('click', function() {
                const row = this.closest('tr');
                editingDriverId = parseInt(row.dataset.driverId);
                isAddingNewDriver = false;
                console.log('Editing driver:', editingDriverId);
                fetchDrivers();
            });
        });

        // Delete buttons
        document.querySelectorAll('.delete-btn').forEach(btn => {
            btn.addEventListener('click', function() {
                const row = this.closest('tr');
                deletingDriverId = parseInt(row.dataset.driverId);
                console.log('Deleting driver:', deletingDriverId);
                deleteModal.classList.remove('hidden');
            });
        });

        // Save edit button
        const saveEditBtn = document.querySelector('.save-edit-btn');
        if (saveEditBtn) {
            saveEditBtn.addEventListener('click', async function() {
                const row = this.closest('tr');
                const driverId = parseInt(row.dataset.driverId);
                const driverName = row.querySelector('.driver-name-cell input').value.trim();
                const phone = row.querySelector('.phone-cell input').value.trim();
                const busId = row.querySelector('.bus-cell select').value;
                // is_active is now automatic based on driver app activity

                if (!driverName || !phone) {
                    alert('ظٹط±ط¬ظ‰ ظ…ظ„ط، ط¬ظ…ظٹط¹ ط§ظ„ط­ظ‚ظˆظ„ ط§ظ„ظ…ط·ظ„ظˆط¨ط©');
                    return;
                }

                try {
                    console.log('Updating driver:', driverId);
                    const response = await fetch(`/api/drivers/${driverId}/`, {
                        method: 'PUT',
                        headers: {
                            'Content-Type': 'application/json',
                            'X-CSRFToken': getCookie('csrftoken')
                        },
                        body: JSON.stringify({
                            driver_name: driverName,
                            phone_number: phone,
                            assigned_bus_id: busId || null
                        })
                    });

                    if (response.ok) {
                        console.log('Driver updated successfully');
                        editingDriverId = null;
                        fetchDrivers();
                    } else {
                        const errorData = await response.json();
                        console.error('Error updating driver:', errorData);
                        alert('ظپط´ظ„ ظپظٹ طھط­ط¯ظٹط« ط§ظ„ط³ط§ط¦ظ‚');
                    }
                } catch (error) {
                    console.error('Error updating driver:', error);
                    alert('ط­ط¯ط« ط®ط·ط£ ط£ط«ظ†ط§ط، ط§ظ„طھط­ط¯ظٹط«');
                }
            });
        }

        // Cancel edit button
        const cancelEditBtn = document.querySelector('.cancel-edit-btn');
        if (cancelEditBtn) {
            cancelEditBtn.addEventListener('click', function() {
                console.log('Cancelled editing');
                editingDriverId = null;
                fetchDrivers();
            });
        }

        // Save add button
        const saveAddBtn = document.querySelector('.save-add-btn');
        if (saveAddBtn) {
            saveAddBtn.addEventListener('click', async function() {
                const row = this.closest('tr');
                const driverName = row.querySelector('.driver-name-cell input').value.trim();
                const phone = row.querySelector('.phone-cell input').value.trim();
                const busId = row.querySelector('.bus-cell select').value;
                // is_active is now automatic based on driver app activity

                if (!driverName || !phone) {
                    alert('ظٹط±ط¬ظ‰ ظ…ظ„ط، ط¬ظ…ظٹط¹ ط§ظ„ط­ظ‚ظˆظ„ ط§ظ„ظ…ط·ظ„ظˆط¨ط©');
                    return;
                }

                try {
                    console.log('Adding new driver:', { driverName, phone, busId });
                    const response = await fetch('/api/drivers/', {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            'X-CSRFToken': getCookie('csrftoken')
                        },
                        body: JSON.stringify({
                            driver_name: driverName,
                            phone_number: phone,
                            assigned_bus_id: busId || null
                        })
                    });

                    if (response.ok) {
                        const newDriver = await response.json();
                        console.log('Driver added successfully:', newDriver);
                        isAddingNewDriver = false;
                        fetchDrivers();
                    } else {
                        const errorData = await response.json();
                        console.error('Error adding driver:', errorData);
                        alert('ظپط´ظ„ ظپظٹ ط¥ط¶ط§ظپط© ط§ظ„ط³ط§ط¦ظ‚: ' + JSON.stringify(errorData));
                    }
                } catch (error) {
                    console.error('Error adding driver:', error);
                    alert('ط­ط¯ط« ط®ط·ط£ ط£ط«ظ†ط§ط، ط§ظ„ط¥ط¶ط§ظپط©');
                }
            });
        }

        // Cancel add button
        const cancelAddBtn = document.querySelector('.cancel-add-btn');
        if (cancelAddBtn) {
            cancelAddBtn.addEventListener('click', function() {
                console.log('Cancelled adding');
                isAddingNewDriver = false;
                fetchDrivers();
            });
        }
    }

    // Add driver button
    if (addDriverBtn) {
        addDriverBtn.addEventListener('click', function() {
            console.log('Add driver button clicked');
            isAddingNewDriver = true;
            editingDriverId = null;
            fetchDrivers();
        });
    }

    // Delete confirmation
    if (confirmDeleteBtn) {
        confirmDeleteBtn.addEventListener('click', async function() {
            if (deletingDriverId) {
                try {
                    console.log('Deleting driver:', deletingDriverId);
                    const response = await fetch(`/api/drivers/${deletingDriverId}/`, {
                        method: 'DELETE',
                        headers: {
                            'X-CSRFToken': getCookie('csrftoken')
                        }
                    });

                    if (response.ok) {
                        console.log('Driver deleted successfully');
                        deleteModal.classList.add('hidden');
                        deletingDriverId = null;
                        fetchDrivers();
                    } else {
                        console.error('Error deleting driver');
                        const t = (key, fallback) => window.localizationManager ? window.localizationManager.translate(key) : fallback;
                        alert(t('drivers.messages.deleteFailed', 'Failed to delete driver'));
                    }
                } catch (error) {
                    console.error('Error deleting driver:', error);
                    const t = (key, fallback) => window.localizationManager ? window.localizationManager.translate(key) : fallback;
                    alert(t('drivers.messages.deleteError', 'An error occurred while deleting'));
                }
            }
        });
    }

    // Cancel delete
    if (cancelDeleteBtn) {
        cancelDeleteBtn.addEventListener('click', function() {
            console.log('Cancelled deletion');
            deleteModal.classList.add('hidden');
            deletingDriverId = null;
        });
    }

    // Utility function to get CSRF token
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

    // Initial fetch
    console.log('Initializing drivers page...');
    fetchDrivers();
}
