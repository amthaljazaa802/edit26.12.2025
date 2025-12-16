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
    let driverToRegenerateId = null;
    let driverToRegenerateName = null;
    let busesCache = null;

    // إنشاء modal إعادة التوليد ديناميكياً
    createRegenerateModals();

    function createRegenerateModals() {
        // Modal تأكيد إعادة التوليد
        if (!document.getElementById('regenerate-confirm-modal')) {
            const confirmModal = document.createElement('div');
            confirmModal.id = 'regenerate-confirm-modal';
            confirmModal.className = 'fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm hidden';
            confirmModal.innerHTML = `
                <div class="tanaqul-card p-6 max-w-md mx-4">
                    <div class="text-center">
                        <div class="mx-auto flex items-center justify-center h-14 w-14 rounded-2xl bg-amber-100 dark:bg-amber-900/20 mb-4">
                            <span class="material-icons text-amber-500 text-3xl">sync</span>
                        </div>
                        <h3 class="text-xl font-bold text-[#2C3E50] dark:text-white mb-2" data-i18n="drivers.regenerate.confirmTitle">تأكيد إعادة توليد الرمز</h3>
                        <p class="text-gray-500 dark:text-gray-400 mb-2" data-i18n="drivers.regenerate.confirmMessage">هل أنت متأكد من إعادة توليد الرمز الرباعي؟</p>
                        <p id="regenerate-driver-name" class="text-lg font-semibold text-[#2C3E50] dark:text-white mb-4"></p>
                        <div class="bg-amber-50 dark:bg-amber-900/20 rounded-lg p-3 mb-6">
                            <p class="text-amber-700 dark:text-amber-300 text-sm">
                                <span class="material-icons text-base align-middle mr-1">warning</span>
                                <span data-i18n="drivers.regenerate.warning">الرمز القديم سيُلغى فوراً وسيحتاج السائق لتسجيل الدخول مجدداً</span>
                            </p>
                        </div>
                        <div class="flex gap-3 justify-center">
                            <button id="confirm-regenerate-btn" class="flex items-center gap-2 px-5 py-3 bg-amber-500 hover:bg-amber-600 text-white rounded-xl font-semibold transition-all">
                                <span class="material-icons text-lg">sync</span>
                                <span data-i18n="drivers.regenerate.confirm">نعم، أعد التوليد</span>
                            </button>
                            <button id="cancel-regenerate-btn" class="px-5 py-3 bg-[#F5F7FA] dark:bg-[#34495E] hover:bg-gray-200 dark:hover:bg-gray-600 text-[#2C3E50] dark:text-gray-200 rounded-xl font-semibold transition-all" data-i18n="common.cancel">إلغاء</button>
                        </div>
                    </div>
                </div>
            `;
            document.body.appendChild(confirmModal);
        }

        // Modal عرض الرمز الجديد
        if (!document.getElementById('new-code-modal')) {
            const newCodeModal = document.createElement('div');
            newCodeModal.id = 'new-code-modal';
            newCodeModal.className = 'fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm hidden';
            newCodeModal.innerHTML = `
                <div class="tanaqul-card p-6 max-w-md mx-4">
                    <div class="text-center">
                        <div class="mx-auto flex items-center justify-center h-14 w-14 rounded-2xl bg-green-100 dark:bg-green-900/20 mb-4">
                            <span class="material-icons text-green-500 text-3xl">check_circle</span>
                        </div>
                        <h3 class="text-xl font-bold text-[#2C3E50] dark:text-white mb-2" data-i18n="drivers.regenerate.successTitle">تم توليد الرمز بنجاح</h3>
                        <p id="new-code-driver-name" class="text-gray-500 dark:text-gray-400 mb-4"></p>
                        <div class="bg-[#2C3E50] rounded-2xl p-6 mb-6">
                            <p class="text-gray-300 text-sm mb-2" data-i18n="drivers.regenerate.newCode">الرمز الجديد:</p>
                            <div class="flex items-center justify-center gap-3">
                                <span id="new-access-code" class="text-4xl font-mono font-bold text-white tracking-[0.5em]"></span>
                                <button id="copy-code-btn" class="p-2 bg-white/10 hover:bg-white/20 rounded-lg transition-all" title="نسخ الرمز">
                                    <span class="material-icons text-white">content_copy</span>
                                </button>
                            </div>
                        </div>
                        <p class="text-amber-600 dark:text-amber-400 text-sm mb-4">
                            <span class="material-icons text-base align-middle mr-1">info</span>
                            <span data-i18n="drivers.regenerate.saveReminder">احفظ هذا الرمز أو أرسله للسائق الآن</span>
                        </p>
                        <button id="close-new-code-modal" class="px-6 py-3 bg-[#2C3E50] hover:bg-[#34495E] text-white rounded-xl font-semibold transition-all" data-i18n="common.close">إغلاق</button>
                    </div>
                </div>
            `;
            document.body.appendChild(newCodeModal);
        }

        // إضافة event listeners للـ modals
        setupRegenerateModalListeners();
    }

    function setupRegenerateModalListeners() {
        const confirmModal = document.getElementById('regenerate-confirm-modal');
        const newCodeModal = document.getElementById('new-code-modal');
        const confirmBtn = document.getElementById('confirm-regenerate-btn');
        const cancelBtn = document.getElementById('cancel-regenerate-btn');
        const closeBtn = document.getElementById('close-new-code-modal');
        const copyBtn = document.getElementById('copy-code-btn');

        if (confirmBtn) {
            confirmBtn.addEventListener('click', async () => {
                if (driverToRegenerateId) {
                    await regenerateAccessCode(driverToRegenerateId);
                }
            });
        }

        if (cancelBtn) {
            cancelBtn.addEventListener('click', () => {
                confirmModal.classList.add('hidden');
                driverToRegenerateId = null;
                driverToRegenerateName = null;
            });
        }

        if (closeBtn) {
            closeBtn.addEventListener('click', () => {
                newCodeModal.classList.add('hidden');
                fetchDrivers();
            });
        }

        if (copyBtn) {
            copyBtn.addEventListener('click', () => {
                const code = document.getElementById('new-access-code').textContent;
                navigator.clipboard.writeText(code).then(() => {
                    copyBtn.innerHTML = '<span class="material-icons text-green-400">done</span>';
                    setTimeout(() => {
                        copyBtn.innerHTML = '<span class="material-icons text-white">content_copy</span>';
                    }, 2000);
                });
            });
        }
    }

    function showRegenerateConfirmModal(driverId, driverName) {
        driverToRegenerateId = driverId;
        driverToRegenerateName = driverName;
        document.getElementById('regenerate-driver-name').textContent = driverName;
        document.getElementById('regenerate-confirm-modal').classList.remove('hidden');
    }

    function showNewCodeModal(driverName, newCode) {
        document.getElementById('new-code-driver-name').textContent = driverName;
        document.getElementById('new-access-code').textContent = newCode;
        document.getElementById('regenerate-confirm-modal').classList.add('hidden');
        document.getElementById('new-code-modal').classList.remove('hidden');
    }

    async function regenerateAccessCode(driverId) {
        const confirmBtn = document.getElementById('confirm-regenerate-btn');
        const originalContent = confirmBtn.innerHTML;
        confirmBtn.innerHTML = '<span class="material-icons animate-spin">sync</span> جاري التوليد...';
        confirmBtn.disabled = true;

        try {
            const response = await fetch(`/api/drivers/${driverId}/regenerate-access-code/`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-CSRFToken': getCsrfToken()
                }
            });

            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(errorData.error || 'فشل في إعادة توليد الرمز');
            }

            const data = await response.json();
            
            if (data.success) {
                showNewCodeModal(data.driver_name, data.new_access_code);
            } else {
                throw new Error(data.error || 'فشل في إعادة توليد الرمز');
            }
        } catch (err) {
            console.error('Failed to regenerate access code:', err);
            alert(t('drivers.regenerate.error', 'تعذر إعادة توليد الرمز: ') + err.message);
            document.getElementById('regenerate-confirm-modal').classList.add('hidden');
        } finally {
            confirmBtn.innerHTML = originalContent;
            confirmBtn.disabled = false;
            driverToRegenerateId = null;
            driverToRegenerateName = null;
        }
    }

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

    function formatAccessCode(driver) {
        const code = driver.access_code || '----';
        return `<span class="px-3 py-1 bg-blue-100 dark:bg-blue-900/30 text-blue-800 dark:text-blue-300 rounded-lg font-mono tracking-widest text-lg">${code}</span>`;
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
                        <td class="whitespace-nowrap px-6 py-4 text-xs text-gray-500 dark:text-gray-400">${t('drivers.code.autoOnSave', 'سيتم توليد رمز تلقائياً بعد الحفظ')}</td>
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
                const busLabel = driver.assigned_bus_details ? driver.assigned_bus_details.license_plate : t('drivers.status.notAssigned', 'غير مخصص');

                if (editingDriverId === driver.driver_id) {
                    rowsHtml += `
                        <tr class="bg-blue-50 dark:bg-blue-900/50" data-driver-id="${driver.driver_id}">
                            <td class="whitespace-nowrap px-6 py-4"><input type="text" class="edit-name bg-white dark:bg-gray-700 rounded w-full px-3 py-2 border border-gray-300 dark:border-gray-600" value="${driver.driver_name}" /></td>
                            <td class="whitespace-nowrap px-6 py-4"><input type="text" class="edit-phone bg-white dark:bg-gray-700 rounded w-full px-3 py-2 border border-gray-300 dark:border-gray-600" value="${driver.phone_number}" /></td>
                            <td class="whitespace-nowrap px-6 py-4 text-xs text-gray-500 dark:text-gray-400">${t('drivers.code.autoOnSave', 'سيتم توليد رمز تلقائياً بعد الحفظ')}</td>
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
                            <td class="whitespace-nowrap px-6 py-4">${formatAccessCode(driver)}</td>
                            <td class="whitespace-nowrap px-6 py-4 text-gray-600 dark:text-gray-300">${busLabel}</td>
                            <td class="whitespace-nowrap px-6 py-4 text-center">${formatStatus(driver)}</td>
                            <td class="whitespace-nowrap px-6 py-4 text-center">
                                <div class="flex flex-col items-center gap-2">
                                    <button class="regenerate-code text-amber-500 hover:text-amber-400" title="${t('drivers.regenerate.button', 'إعادة توليد الرمز')}"><span class="material-icons text-xl">sync</span></button>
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
        const driverName = row.querySelector('td:first-child')?.textContent || 'السائق';

        if (target.closest('.regenerate-code')) {
            showRegenerateConfirmModal(parseInt(driverId, 10), driverName);
            return;
        }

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
