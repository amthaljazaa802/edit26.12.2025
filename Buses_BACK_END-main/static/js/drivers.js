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
            driversTableBody.innerHTML = '<tr><td colspan="6" class="text-center py-8 text-red-500">خطأ في تحميل السائقين</td></tr>';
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
            return Array.isArray(data) ? data : data.results || [];
        } catch (error) {
            console.error('Error fetching buses:', error);
            return [];
        }
    }

    // Populate bus dropdown
    async function populateBusDropdown(selectElement, selectedBusId = null) {
        const buses = await fetchBuses();
        selectElement.innerHTML = '<option value="">-- غير مخصص --</option>';
        buses.forEach(bus => {
            const option = document.createElement('option');
            option.value = bus.bus_id;
            const busLineName = bus.bus_line ? bus.bus_line.route_name : 'غير مخصص';
            option.textContent = `${bus.license_plate} - ${busLineName}`;
            if (selectedBusId && bus.bus_id == selectedBusId) {
                option.selected = true;
            }
            selectElement.appendChild(option);
        });
    }

    // Render drivers table
    function renderDriversTable(drivers) {
        driversTableBody.innerHTML = '';

        // Add new row if in add mode
        if (isAddingNewDriver) {
            const addRowHtml = `
                <tr class="bg-blue-50 dark:bg-blue-900/50">
                    <td class="driver-name-cell px-6 py-4">
                        <input type="text" placeholder="اسم السائق" class="bg-white dark:bg-gray-700 rounded w-full px-3 py-2 text-gray-900 dark:text-white border border-gray-300 dark:border-gray-600">
                    </td>
                    <td class="phone-cell px-6 py-4">
                        <input type="text" placeholder="+963..." class="bg-white dark:bg-gray-700 rounded w-full px-3 py-2 text-gray-900 dark:text-white border border-gray-300 dark:border-gray-600">
                    </td>
                    <td class="bus-cell px-6 py-4">
                        <select class="bg-white dark:bg-gray-700 rounded w-full px-3 py-2 text-gray-900 dark:text-white border border-gray-300 dark:border-gray-600">
                            <option value="">-- غير مخصص --</option>
                        </select>
                    </td>
                    <td class="status-cell px-6 py-4">
                        <span class="text-xs text-gray-500 dark:text-gray-400 italic">تلقائي حسب تطبيق السائق</span>
                    </td>
                    <td class="actions-cell px-6 py-4">
                        <div class="flex flex-col items-center justify-center gap-2">
                            <button class="save-add-btn text-green-500 hover:text-green-400" title="حفظ">
                                <span class="material-icons text-xl">check</span>
                            </button>
                            <button class="cancel-add-btn text-red-500 hover:text-red-400" title="إلغاء">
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
        if (drivers && drivers.length > 0) {
            drivers.forEach(driver => {
                if (editingDriverId === driver.driver_id) {
                    // Edit mode
                    const editRowHtml = `
                        <tr class="bg-blue-50 dark:bg-blue-900/50" data-driver-id="${driver.driver_id}">
                            <td class="driver-name-cell px-6 py-4">
                                <input type="text" value="${driver.driver_name}" class="bg-white dark:bg-gray-700 rounded w-full px-3 py-2 text-gray-900 dark:text-white border border-gray-300 dark:border-gray-600">
                            </td>
                            <td class="phone-cell px-6 py-4">
                                <input type="text" value="${driver.phone_number}" class="bg-white dark:bg-gray-700 rounded w-full px-3 py-2 text-gray-900 dark:text-white border border-gray-300 dark:border-gray-600">
                            </td>
                            <td class="bus-cell px-6 py-4">
                                <select class="bg-white dark:bg-gray-700 rounded w-full px-3 py-2 text-gray-900 dark:text-white border border-gray-300 dark:border-gray-600">
                                    <option value="">-- غير مخصص --</option>
                                </select>
                            </td>
                            <td class="status-cell px-6 py-4">
                                <span class="text-xs text-gray-500 dark:text-gray-400 italic">تلقائي حسب تطبيق السائق</span>
                            </td>
                            <td class="actions-cell px-6 py-4">
                                <div class="flex flex-col items-center justify-center gap-2">
                                    <button class="save-edit-btn text-green-500 hover:text-green-400" title="حفظ">
                                        <span class="material-icons text-xl">done</span>
                                    </button>
                                    <button class="cancel-edit-btn text-red-500 hover:text-red-400" title="إلغاء">
                                        <span class="material-icons text-xl">close</span>
                                    </button>
                                </div>
                            </td>
                        </tr>
                    `;
                    driversTableBody.innerHTML += editRowHtml;
                    const busSelect = driversTableBody.querySelector(`[data-driver-id="${driver.driver_id}"] .bus-cell select`);
                    const assignedBusId = driver.assigned_bus ? driver.assigned_bus : null;
                    populateBusDropdown(busSelect, assignedBusId);
                } else {
                    // Normal display mode
                    const busInfo = driver.assigned_bus_details ? driver.assigned_bus_details.license_plate : 'غير مخصص';
                    
                    // Dynamic status based on real driver app activity
                    let statusBadge;
                    let lastActivityText = '';
                    
                    if (driver.is_active) {
                        statusBadge = `
                            <div class="flex flex-col items-start gap-1">
                                <span class="px-2 py-1 text-xs font-medium rounded-full bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400 flex items-center gap-1">
                                    <span class="w-2 h-2 bg-green-500 rounded-full animate-pulse"></span>
                                    نشط
                                </span>
                            </div>`;
                    } else if (!driver.assigned_bus_details) {
                        statusBadge = `
                            <div class="flex flex-col items-start gap-1">
                                <span class="px-2 py-1 text-xs font-medium rounded-full bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-400">
                                    بدون باص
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
                                lastActivityInfo = `آخر نشاط: منذ ${diffMinutes} دقيقة`;
                            } else if (diffMinutes < 1440) {
                                const hours = Math.floor(diffMinutes / 60);
                                lastActivityInfo = `آخر نشاط: منذ ${hours} ساعة`;
                            } else {
                                const days = Math.floor(diffMinutes / 1440);
                                lastActivityInfo = `آخر نشاط: منذ ${days} يوم`;
                            }
                        } else {
                            lastActivityInfo = 'لم يتصل بعد';
                        }
                        statusBadge = `
                            <div class="flex flex-col items-start gap-1">
                                <span class="px-2 py-1 text-xs font-medium rounded-full bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-400">
                                    غير نشط
                                </span>
                                <span class="text-xs text-gray-500 dark:text-gray-500">${lastActivityInfo}</span>
                            </div>`;
                    }
                    
                    const normalRowHtml = `
                        <tr class="hover:bg-gray-50 dark:hover:bg-gray-700/50" data-driver-id="${driver.driver_id}">
                            <td class="px-6 py-4 font-medium text-gray-900 dark:text-white">${driver.driver_name}</td>
                            <td class="px-6 py-4 text-gray-600 dark:text-gray-300">${driver.phone_number}</td>
                            <td class="px-6 py-4 text-gray-600 dark:text-gray-300">${busInfo}</td>
                            <td class="px-6 py-4">${statusBadge}</td>
                            <td class="px-6 py-4">
                                <div class="flex flex-col items-center justify-center gap-2">
                                    <button class="edit-btn text-primary hover:text-primary/80" title="تعديل">
                                        <span class="material-icons text-xl">edit</span>
                                    </button>
                                    <button class="delete-btn text-red-500 hover:text-red-400" title="حذف">
                                        <span class="material-icons text-xl">delete</span>
                                    </button>
                                </div>
                            </td>
                        </tr>
                    `;
                    driversTableBody.innerHTML += normalRowHtml;
                }
            });
        } else if (!isAddingNewDriver) {
            driversTableBody.innerHTML = '<tr><td colspan="5" class="text-center py-8 text-gray-500 dark:text-gray-400">لا يوجد سائقون حالياً</td></tr>';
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
                        alert('فشل في تحديث السائق');
                    }
                } catch (error) {
                    console.error('Error updating driver:', error);
                    alert('حدث خطأ أثناء التحديث');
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
                        alert('فشل في حذف السائق');
                    }
                } catch (error) {
                    console.error('Error deleting driver:', error);
                    alert('حدث خطأ أثناء الحذف');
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
