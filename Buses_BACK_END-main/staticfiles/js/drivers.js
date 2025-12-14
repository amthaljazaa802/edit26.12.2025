// drivers.js - Driver Management

document.addEventListener('DOMContentLoaded', function() {
    initDriversPage();
});

// drivers.js - rebuilt to match buses UI style

document.addEventListener('DOMContentLoaded', () => {
    initDriversPage();
});

async function initDriversPage() {
    if (window.localizationManager) {
        await window.localizationManager.waitForTranslations();
    }

    const t = (key, fallback) => window.localizationManager ? window.localizationManager.translate(key) : fallback;

    const driversTableBody = document.getElementById('drivers-table-body');
    const addDriverToggleBtn = document.getElementById('add-driver-toggle-btn');
    const deleteModal = document.getElementById('delete-modal');
    const confirmDeleteBtn = document.getElementById('confirm-delete-btn');
    const cancelDeleteBtn = document.getElementById('cancel-delete-btn');
    const driverScrollContainer = document.querySelector('.driver-scroll');

    let isAddingNewDriver = false;
    let editingDriverId = null;
    let driverToDeleteId = null;
    let busesCache = null;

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

    async function loadBuses() {
        if (busesCache) return busesCache;
        try {
            const response = await fetch('/api/buses/');
            const data = await response.json();
            busesCache = Array.isArray(data) ? data : (data.results || []);
        } catch (err) {
            console.error('Failed to load buses:', err);
            busesCache = [];
        }
        return busesCache;
    }

    function renderBusOptions(buses, selectedId) {
        let options = `<option value="">-- ${t('drivers.status.notAssigned', 'غير مخصص')} --</option>`;
        buses.forEach(bus => {
            const isSelected = selectedId && bus.bus_id === selectedId;
            options += `<option value="${bus.bus_id}" ${isSelected ? 'selected' : ''}>${bus.license_plate}</option>`;
        });
        return options;
    }

    function formatStatus(driver) {
        const activeText = t('drivers.status.active', 'نشط');
        const inactiveText = t('drivers.status.inactive', 'غير نشط');
        const noBusText = t('drivers.status.noBus', 'بدون باص');
        const notConnectedText = t('drivers.status.notConnected', 'لم يتصل بعد');
        const lastActivityPrefix = t('drivers.status.lastActivity', 'آخر نشاط:');
        const minuteText = t('drivers.status.minute', 'دقيقة');
        const hourText = t('drivers.status.hour', 'ساعة');
        const dayText = t('drivers.status.day', 'يوم');
        const sinceText = t('drivers.status.since', 'منذ');

        if (driver.is_active) {
            return `
                <div class="flex flex-col items-center gap-1">
                    <span class="px-2 py-1 text-xs font-medium rounded-full bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400 flex items-center gap-1">
                        <span class="w-2 h-2 bg-green-500 rounded-full animate-pulse"></span>
                        ${activeText}
                    </span>
                </div>
            `;
        }

        if (!driver.assigned_bus_details) {
            return `
                <div class="flex flex-col items-center gap-1">
                    <span class="px-2 py-1 text-xs font-medium rounded-full bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-400">${noBusText}</span>
                </div>
            `;
        }

        let lastActivityInfo = notConnectedText;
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
        }

        return `
            <div class="flex flex-col items-center gap-1">
                <span class="px-2 py-1 text-xs font-medium rounded-full bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-300">${inactiveText}</span>
                <span class="text-xs text-gray-500 dark:text-gray-400">${lastActivityInfo}</span>
            </div>
        `;
    }

    async function fetchDrivers() {
        try {
            const [driversResponse, buses] = await Promise.all([
                fetch('/api/drivers/'),
                loadBuses()
            ]);

            if (!driversResponse.ok) throw new Error(`HTTP error ${driversResponse.status}`);
            const data = await driversResponse.json();
            const drivers = Array.isArray(data) ? data : (data.results || []);

            let rowsHtml = '';

            if (isAddingNewDriver) {
                rowsHtml += `
                    <tr id="add-driver-row" class="bg-blue-50 dark:bg-blue-900/50">
                        <td class="whitespace-nowrap px-6 py-4"><input id="add-driver-name" type="text" class="bg-white dark:bg-gray-700 rounded w-full px-3 py-2 border border-gray-300 dark:border-gray-600" placeholder="${t('drivers.form.namePlaceholder', 'اسم السائق')}" /></td>
                        <td class="whitespace-nowrap px-6 py-4"><input id="add-driver-phone" type="text" class="bg-white dark:bg-gray-700 rounded w-full px-3 py-2 border border-gray-300 dark:border-gray-600" placeholder="${t('drivers.form.phonePlaceholder', 'رقم الهاتف')}" /></td>
                        <td class="whitespace-nowrap px-6 py-4"><input id="add-access-code" type="text" maxlength="4" pattern="[0-9]{4}" class="bg-white dark:bg-gray-700 rounded w-24 px-3 py-2 border border-gray-300 dark:border-gray-600 text-center font-mono tracking-widest" placeholder="1234" /></td>
                        <td class="whitespace-nowrap px-6 py-4 driver-select-cell"><select id="add-bus-select" class="bg-white dark:bg-gray-700 rounded w-full px-3 py-2 border border-gray-300 dark:border-gray-600">${renderBusOptions(buses, null)}</select></td>
                        <td class="whitespace-nowrap px-6 py-4 text-center text-xs text-gray-500 dark:text-gray-400">${t('drivers.status.auto', 'Auto')}</td>
                        <td class="whitespace-nowrap px-6 py-4 text-center">
                            <div class="flex flex-col items-center gap-2">
                                <button class="save-new-driver text-green-500 hover:text-green-400" title="${t('common.save', 'Save')}"><span class="material-icons text-xl">done</span></button>
                                <button class="cancel-new-driver text-red-500 hover:text-red-400" title="${t('common.cancel', 'Cancel')}"><span class="material-icons text-xl">close</span></button>
                            </div>
                        </td>
                    </tr>
                `;
            }

            drivers.forEach(driver => {
                const accessCode = driver.access_code || '----';
                const busLabel = driver.assigned_bus_details ? driver.assigned_bus_details.license_plate : t('drivers.status.notAssigned', 'غير مخصص');

                if (editingDriverId === driver.driver_id) {
                    rowsHtml += `
                        <tr class="bg-blue-50 dark:bg-blue-900/50" data-driver-id="${driver.driver_id}">
                            <td class="whitespace-nowrap px-6 py-4"><input type="text" class="edit-name bg-white dark:bg-gray-700 rounded w-full px-3 py-2 border border-gray-300 dark:border-gray-600" value="${driver.driver_name}" /></td>
                            <td class="whitespace-nowrap px-6 py-4"><input type="text" class="edit-phone bg-white dark:bg-gray-700 rounded w-full px-3 py-2 border border-gray-300 dark:border-gray-600" value="${driver.phone_number}" /></td>
                            <td class="whitespace-nowrap px-6 py-4"><input type="text" class="edit-access bg-white dark:bg-gray-700 rounded w-24 px-3 py-2 border border-gray-300 dark:border-gray-600 text-center font-mono tracking-widest" maxlength="4" pattern="[0-9]{4}" value="${accessCode === '----' ? '' : accessCode}" /></td>
                            <td class="whitespace-nowrap px-6 py-4 driver-select-cell"><select class="edit-bus bg-white dark:bg-gray-700 rounded w-full px-3 py-2 border border-gray-300 dark:border-gray-600">${renderBusOptions(buses, driver.assigned_bus)}</select></td>
                            <td class="whitespace-nowrap px-6 py-4 text-center text-xs text-gray-500 dark:text-gray-400">${t('drivers.status.auto', 'Auto')}</td>
                            <td class="whitespace-nowrap px-6 py-4 text-center">
                                <div class="flex flex-col items-center gap-2">
                                    <button class="save-edit-driver text-green-500 hover:text-green-400" title="${t('common.save', 'Save')}"><span class="material-icons text-xl">done</span></button>
                                    <button class="cancel-edit-driver text-red-500 hover:text-red-400" title="${t('common.cancel', 'Cancel')}"><span class="material-icons text-xl">close</span></button>
                                </div>
                            </td>
                        </tr>
                    `;
                } else {
                    rowsHtml += `
                        <tr class="hover:bg-gray-50 dark:hover:bg-gray-700/50" data-driver-id="${driver.driver_id}">
                            <td class="whitespace-nowrap px-6 py-4 font-medium text-gray-900 dark:text-white">${driver.driver_name}</td>
                            <td class="whitespace-nowrap px-6 py-4 text-gray-600 dark:text-gray-300">${driver.phone_number}</td>
                            <td class="whitespace-nowrap px-6 py-4"><span class="px-3 py-1 bg-blue-100 dark:bg-blue-900/30 text-blue-800 dark:text-blue-300 rounded-lg font-mono tracking-widest text-lg">${accessCode}</span></td>
                            <td class="whitespace-nowrap px-6 py-4 text-gray-600 dark:text-gray-300">${busLabel}</td>
                            <td class="whitespace-nowrap px-6 py-4 text-center">${formatStatus(driver)}</td>
                            <td class="whitespace-nowrap px-6 py-4 text-center">
                                <div class="flex flex-col items-center gap-2">
                                    <button class="edit-driver text-primary hover:text-primary/80" title="${t('common.edit', 'Edit')}"><span class="material-icons text-xl">edit</span></button>
                                    <button class="delete-driver text-red-500 hover:text-red-400" title="${t('common.delete', 'Delete')}"><span class="material-icons text-xl">delete</span></button>
                                </div>
                            </td>
                        </tr>
                    `;
                }
            });

            if (!rowsHtml) {
                rowsHtml = `<tr><td colspan="6" class="text-center py-8 text-gray-500 dark:text-gray-400">${t('drivers.empty', 'لا يوجد سائقون حالياً')}</td></tr>`;
            }

            driversTableBody.innerHTML = rowsHtml;

            // Ensure dropdown opens downward by guaranteeing space below on focus
            // (native selects choose direction based on available space).
            // We use focusin delegation below so no extra wiring per element here.
        } catch (err) {
            console.error('Failed to fetch drivers:', err);
            driversTableBody.innerHTML = `<tr><td colspan="6" class="text-center py-8 text-red-500">${t('drivers.messages.loadError', 'خطأ في تحميل السائقين')}</td></tr>`;
        }
    }

    function ensureDropdownSpace(selectEl) {
        const dropdownHeight = 260; // approximate native dropdown height
        const rect = selectEl.getBoundingClientRect();
        const viewportHeight = window.innerHeight || document.documentElement.clientHeight;

        // Prefer keeping the element at upper third of the viewport to force downward open
        const targetTop = viewportHeight * 0.25;
        const deltaToTarget = rect.top - targetTop;
        if (deltaToTarget < 0) {
            window.scrollBy({ top: deltaToTarget - 32, behavior: 'smooth' });
        }

        // Adjust inner scroll container if present to give extra space below
        if (driverScrollContainer) {
            const containerRect = driverScrollContainer.getBoundingClientRect();
            const overflowNeeded = rect.bottom + dropdownHeight - containerRect.bottom;
            if (overflowNeeded > 0) {
                driverScrollContainer.scrollBy({ top: overflowNeeded + 24, behavior: 'smooth' });
            }
        }

        // Ensure viewport has enough space below
        const missingViewportSpace = rect.bottom + dropdownHeight - viewportHeight;
        if (missingViewportSpace > 0) {
            window.scrollBy({ top: missingViewportSpace + 24, behavior: 'smooth' });
        }
    }

    async function addDriver() {
        const name = document.getElementById('add-driver-name')?.value.trim();
        const phone = document.getElementById('add-driver-phone')?.value.trim();
        const accessCode = document.getElementById('add-access-code')?.value.trim();
        const busIdValue = document.getElementById('add-bus-select')?.value;
        const busId = busIdValue ? parseInt(busIdValue, 10) : null;

        if (!name || !phone) {
            alert(t('drivers.messages.required', 'يرجى ملء جميع الحقول المطلوبة'));
            return;
        }

        try {
            const response = await fetch('/api/drivers/', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-CSRFToken': getCsrfToken()
                },
                body: JSON.stringify({
                    driver_name: name,
                    phone_number: phone,
                    access_code: accessCode || null,
                    assigned_bus_id: busId
                })
            });

            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(JSON.stringify(errorData));
            }

            isAddingNewDriver = false;
            fetchDrivers();
        } catch (err) {
            console.error('Failed to add driver:', err);
            alert(t('drivers.messages.addError', 'تعذر إضافة السائق'));
        }
    }

    async function saveEditedDriver(driverId, row) {
        const name = row.querySelector('.edit-name')?.value.trim();
        const phone = row.querySelector('.edit-phone')?.value.trim();
        const accessCode = row.querySelector('.edit-access')?.value.trim();
        const busSelect = row.querySelector('.edit-bus');
        const busId = busSelect && busSelect.value ? parseInt(busSelect.value, 10) : null;

        if (!name || !phone) {
            alert(t('drivers.messages.required', 'يرجى ملء جميع الحقول المطلوبة'));
            return;
        }

        try {
            const response = await fetch(`/api/drivers/${driverId}/`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    'X-CSRFToken': getCsrfToken()
                },
                body: JSON.stringify({
                    driver_name: name,
                    phone_number: phone,
                    access_code: accessCode || null,
                    assigned_bus_id: busId
                })
            });

            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(JSON.stringify(errorData));
            }

            editingDriverId = null;
            fetchDrivers();
        } catch (err) {
            console.error('Failed to update driver:', err);
            alert(t('drivers.messages.updateError', 'تعذر تحديث السائق'));
        }
    }

    async function deleteDriver(driverId) {
        try {
            const response = await fetch(`/api/drivers/${driverId}/`, {
                method: 'DELETE',
                headers: {
                    'X-CSRFToken': getCsrfToken()
                }
            });

            if (!response.ok) throw new Error(`HTTP ${response.status}`);

            driverToDeleteId = null;
            deleteModal.classList.add('hidden');
            fetchDrivers();
        } catch (err) {
            console.error('Failed to delete driver:', err);
            alert(t('drivers.messages.deleteError', 'تعذر حذف السائق'));
        }
    }

    driversTableBody.addEventListener('click', (event) => {
        const target = event.target;
        const row = target.closest('tr');

        if (target.closest('.save-new-driver')) {
            addDriver();
            return;
        }
        if (target.closest('.cancel-new-driver')) {
            isAddingNewDriver = false;
            fetchDrivers();
            return;
        }

        if (!row) return;
        const driverId = row.dataset.driverId;

        if (target.closest('.edit-driver')) {
            editingDriverId = parseInt(driverId, 10);
            isAddingNewDriver = false;
            fetchDrivers();
            return;
        }

        if (target.closest('.delete-driver')) {
            driverToDeleteId = parseInt(driverId, 10);
            deleteModal.classList.remove('hidden');
            return;
        }

        if (target.closest('.save-edit-driver')) {
            saveEditedDriver(parseInt(driverId, 10), row);
            return;
        }

        if (target.closest('.cancel-edit-driver')) {
            editingDriverId = null;
            fetchDrivers();
            return;
        }
    });

    // When focusing a bus dropdown, scroll to ensure space below so it opens downward
    driversTableBody.addEventListener('focusin', (event) => {
        const target = event.target;
        if (target && (target.id === 'add-bus-select' || target.classList.contains('edit-bus'))) {
            ensureDropdownSpace(target);
        }
    });

    // removed custom mousedown interception to keep native select behavior intact

    if (addDriverToggleBtn) {
        addDriverToggleBtn.addEventListener('click', () => {
            isAddingNewDriver = !isAddingNewDriver;
            editingDriverId = null;
            fetchDrivers();
        });
    }

    if (confirmDeleteBtn) {
        confirmDeleteBtn.addEventListener('click', () => {
            if (driverToDeleteId) deleteDriver(driverToDeleteId);
        });
    }

    if (cancelDeleteBtn) {
        cancelDeleteBtn.addEventListener('click', () => {
            deleteModal.classList.add('hidden');
            driverToDeleteId = null;
        });
    }

    fetchDrivers();
}
                        <input id="add-access-code" type="text" placeholder="1234" maxlength="4" pattern="[0-9]{4}" class="bg-white dark:bg-gray-700 rounded w-24 px-3 py-2 text-gray-900 dark:text-white border border-gray-300 dark:border-gray-600 text-center font-mono tracking-widest">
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
        }

        // Render existing drivers FIRST
        let editDriverData = null;
        
        if (drivers && drivers.length > 0) {
            drivers.forEach(driver => {
                if (editingDriverId === driver.driver_id) {
                    // Edit mode - save data for later
                    editDriverData = driver;
                    const currentAccessCode = driver.access_code || '';
                    const currentBusId = driver.assigned_bus || '';
                    const currentBusName = driver.assigned_bus_details ? driver.assigned_bus_details.license_plate : t('drivers.status.notAssigned', 'غير مخصص');
                    allHtml += `
                        <tr class="bg-blue-50 dark:bg-blue-900/50" data-driver-id="${driver.driver_id}">
                            <td class="driver-name-cell px-6 py-4">
                                <input type="text" value="${driver.driver_name}" class="bg-white dark:bg-gray-700 rounded w-full px-3 py-2 text-gray-900 dark:text-white border border-gray-300 dark:border-gray-600">
                            </td>
                            <td class="phone-cell px-6 py-4">
                                <input type="text" value="${driver.phone_number}" class="bg-white dark:bg-gray-700 rounded w-full px-3 py-2 text-gray-900 dark:text-white border border-gray-300 dark:border-gray-600">
                            </td>
                            <td class="bus-cell px-6 py-4">
                                <div class="flex items-center gap-2">
                                    <input type="hidden" id="edit-bus-input" value="${currentBusId}">
                                    <span class="bus-display-text text-gray-600 dark:text-gray-300">${currentBusName}</span>
                                    <button type="button" class="select-bus-btn text-primary hover:text-primary/80" data-current-bus="${currentBusId}" title="${t('drivers.selectBus', 'اختر حافلة')}">
                                        <span class="material-icons">directions_bus</span>
                                    </button>
                                </div>
                            </td>
                            <td class="access-code-cell px-6 py-4">
                                <input id="edit-access-code" type="text" value="${currentAccessCode}" maxlength="4" pattern="[0-9]{4}" class="bg-white dark:bg-gray-700 rounded w-24 px-3 py-2 text-gray-900 dark:text-white border border-gray-300 dark:border-gray-600 text-center font-mono tracking-widest">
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
                    
                    const activeText = t('drivers.status.active') || 'نشط';
                    const inactiveText = t('drivers.status.inactive') || 'غير نشط';
                    const noBusText = t('drivers.status.noBus') || 'بدون باص';
                    const notConnectedText = t('drivers.status.notConnected') || 'لم يتصل بعد';
                    const lastActivityPrefix = t('drivers.status.lastActivity') || 'آخر نشاط:';
                    const minuteText = t('drivers.status.minute') || 'دقيقة';
                    const hourText = t('drivers.status.hour') || 'ساعة';
                    const dayText = t('drivers.status.day') || 'يوم';
                    const sinceText = t('drivers.status.since') || 'منذ';
                    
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
                    allHtml += normalRowHtml;
                }
            });
        }
        
        // Add the new row at the BOTTOM (after existing drivers)
        allHtml += addRowHtml;
        
        // Set all HTML at once
        if (allHtml) {
            driversTableBody.innerHTML = allHtml;
        } else if (!isAddingNewDriver) {
            driversTableBody.innerHTML = '<tr><td colspan="6" class="text-center py-8 text-gray-500 dark:text-gray-400">لا يوجد سائقون حالياً</td></tr>';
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
        
        // Select bus buttons - open modal
        document.querySelectorAll('.select-bus-btn').forEach(btn => {
            btn.addEventListener('click', function() {
                console.log('Select bus button clicked!');
                const busInput = this.parentElement.querySelector('input[type="hidden"]');
                console.log('Bus input found:', busInput);
                const currentBusId = this.dataset.currentBus || busInput?.value || null;
                console.log('Current bus ID:', currentBusId);
                showBusSelectModal(busInput, currentBusId);
            });
        });
        console.log('Found select-bus-btn count:', document.querySelectorAll('.select-bus-btn').length);

        // Save edit button
        const saveEditBtn = document.querySelector('.save-edit-btn');
        if (saveEditBtn) {
            saveEditBtn.addEventListener('click', async function() {
                const row = this.closest('tr');
                const driverId = parseInt(row.dataset.driverId);
                const driverName = row.querySelector('.driver-name-cell input').value.trim();
                const phone = row.querySelector('.phone-cell input').value.trim();
                const accessCode = (row.querySelector('#edit-access-code')?.value || '').trim();
                const busInput = row.querySelector('#edit-bus-input');
                const busId = busInput ? busInput.value : '';
                // is_active is now automatic based on driver app activity

                if (!driverName || !phone) {
                    alert('يرجى ملء جميع الحقول المطلوبة');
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
                            access_code: accessCode || null,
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
                const accessCode = (row.querySelector('#add-access-code')?.value || '').trim();
                const busInput = row.querySelector('#add-bus-input');
                const busId = busInput ? busInput.value : '';
                // is_active is now automatic based on driver app activity

                if (!driverName || !phone) {
                    alert('يرجى ملء جميع الحقول المطلوبة');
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
                            access_code: accessCode || null,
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
                        alert('فشل في إضافة السائق: ' + JSON.stringify(errorData));
                    }
                } catch (error) {
                    console.error('Error adding driver:', error);
                    alert('حدث خطأ أثناء الإضافة');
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
