// complaints.js - Complaints Management / إدارة الشكاوي

document.addEventListener('DOMContentLoaded', function() {
    const tableBody = document.getElementById('complaints-table-body');
    const emptyState = document.getElementById('empty-state');
    const pendingCount = document.getElementById('pending-count');
    const resolvedCount = document.getElementById('resolved-count');
    const filterBtns = document.querySelectorAll('.filter-btn');
    
    // Modal elements
    const modal = document.getElementById('complaint-modal');
    const closeModalBtn = document.getElementById('close-modal-btn');
    const cancelModalBtn = document.getElementById('cancel-modal-btn');
    const resolveBtn = document.getElementById('resolve-btn');
    const rejectBtn = document.getElementById('reject-btn');
    
    let complaints = [];
    let currentFilter = 'all';
    let currentComplaintId = null;

    // Get current language
    function getLang() {
        return localStorage.getItem('language') || 'ar';
    }

    // Translations
    const translations = {
        ar: {
            complaintTypes: {
                'DRIVER_BEHAVIOR': 'سلوك السائق',
                'BUS_DELAY': 'تأخر الحافلة',
                'BUS_CLEANLINESS': 'نظافة الحافلة',
                'RECKLESS_DRIVING': 'قيادة متهورة',
                'ROUTE_ISSUE': 'مشكلة في مسار الخط',
                'OTHER': 'أخرى'
            },
            statusLabels: {
                'PENDING': 'قيد المراجعة',
                'IN_PROGRESS': 'قيد المعالجة',
                'RESOLVED': 'تم الحل',
                'REJECTED': 'مرفوضة'
            },
            messages: {
                loadFailed: 'فشل في تحميل الشكاوي',
                resolveSuccess: 'تم حل الشكوى بنجاح',
                rejectSuccess: 'تم رفض الشكوى',
                updateFailed: 'فشل في تحديث الشكوى',
                confirmResolve: 'هل تريد تحديد هذه الشكوى كمحلولة؟',
                confirmReject: 'هل تريد رفض هذه الشكوى؟',
                viewDetails: 'عرض التفاصيل',
                resolved: 'تم الحل',
                reject: 'رفض'
            },
            labels: {
                pageTitle: 'إدارة الشكاوي',
                pageSubtitle: 'عرض ومعالجة شكاوي المستخدمين',
                pending: 'قيد المراجعة',
                resolvedLabel: 'تم الحل',
                all: 'الكل',
                inProgress: 'قيد المعالجة',
                rejected: 'مرفوضة',
                complaintType: 'نوع الشكوى',
                details: 'التفاصيل',
                busInfo: 'معلومات الحافلة',
                contact: 'التواصل',
                date: 'التاريخ',
                status: 'الحالة',
                actions: 'الإجراءات',
                noComplaints: 'لا توجد شكاوي',
                noComplaintsYet: 'لم يتم تقديم أي شكاوي بعد',
                complaintDetails: 'تفاصيل الشكوى',
                complaintNumber: 'رقم الشكوى',
                contactInfo: 'معلومات التواصل',
                createdAt: 'تاريخ الإنشاء',
                currentStatus: 'الحالة الحالية',
                adminNotes: 'ملاحظات الإدارة',
                addNotesPlaceholder: 'أضف ملاحظاتك هنا...',
                close: 'إغلاق',
                confirmAction: 'تأكيد الإجراء',
                yes: 'نعم',
                cancel: 'إلغاء'
            }
        },
        en: {
            complaintTypes: {
                'DRIVER_BEHAVIOR': 'Driver Behavior',
                'BUS_DELAY': 'Bus Delay',
                'BUS_CLEANLINESS': 'Bus Cleanliness',
                'RECKLESS_DRIVING': 'Reckless Driving',
                'ROUTE_ISSUE': 'Route Issue',
                'OTHER': 'Other'
            },
            statusLabels: {
                'PENDING': 'Pending',
                'IN_PROGRESS': 'In Progress',
                'RESOLVED': 'Resolved',
                'REJECTED': 'Rejected'
            },
            messages: {
                loadFailed: 'Failed to load complaints',
                resolveSuccess: 'Complaint resolved successfully',
                rejectSuccess: 'Complaint rejected',
                updateFailed: 'Failed to update complaint',
                confirmResolve: 'Do you want to mark this complaint as resolved?',
                confirmReject: 'Do you want to reject this complaint?',
                viewDetails: 'View Details',
                resolved: 'Resolved',
                reject: 'Reject'
            },
            labels: {
                pageTitle: 'Complaints Management',
                pageSubtitle: 'View and process user complaints',
                pending: 'Pending',
                resolvedLabel: 'Resolved',
                all: 'All',
                inProgress: 'In Progress',
                rejected: 'Rejected',
                complaintType: 'Complaint Type',
                details: 'Details',
                busInfo: 'Bus Info',
                contact: 'Contact',
                date: 'Date',
                status: 'Status',
                actions: 'Actions',
                noComplaints: 'No Complaints',
                noComplaintsYet: 'No complaints have been submitted yet',
                complaintDetails: 'Complaint Details',
                complaintNumber: 'Complaint Number',
                contactInfo: 'Contact Info',
                createdAt: 'Created At',
                currentStatus: 'Current Status',
                adminNotes: 'Admin Notes',
                addNotesPlaceholder: 'Add your notes here...',
                close: 'Close',
                confirmAction: 'Confirm Action',
                yes: 'Yes',
                cancel: 'Cancel'
            }
        }
    };

    // Get translation
    function t(key) {
        const lang = getLang();
        const keys = key.split('.');
        let value = translations[lang];
        for (const k of keys) {
            value = value?.[k];
        }
        return value || key;
    }

    // Update page translations
    function updatePageTranslations() {
        const lang = getLang();
        
        // Update page header
        const pageTitle = document.querySelector('[data-i18n="pageTitle"]');
        const pageSubtitle = document.querySelector('[data-i18n="pageSubtitle"]');
        if (pageTitle) pageTitle.textContent = t('labels.pageTitle');
        if (pageSubtitle) pageSubtitle.textContent = t('labels.pageSubtitle');
        
        // Update stats badges
        const pendingLabel = document.querySelector('[data-i18n="pending"]');
        const resolvedLabel = document.querySelector('[data-i18n="resolved"]');
        if (pendingLabel) pendingLabel.textContent = t('labels.pending');
        if (resolvedLabel) resolvedLabel.textContent = t('labels.resolvedLabel');
        
        // Update filter buttons
        document.querySelectorAll('.filter-btn').forEach(btn => {
            const filter = btn.dataset.filter;
            if (filter === 'all') btn.textContent = t('labels.all');
            else if (filter === 'PENDING') btn.textContent = t('labels.pending');
            else if (filter === 'IN_PROGRESS') btn.textContent = t('labels.inProgress');
            else if (filter === 'RESOLVED') btn.textContent = t('labels.resolvedLabel');
            else if (filter === 'REJECTED') btn.textContent = t('labels.rejected');
        });
        
        // Update table headers
        const headers = document.querySelectorAll('thead th');
        const headerKeys = ['#', 'complaintType', 'details', 'busInfo', 'contact', 'date', 'status', 'actions'];
        headers.forEach((th, i) => {
            if (i === 0) th.textContent = '#';
            else if (headerKeys[i]) th.textContent = t(`labels.${headerKeys[i]}`);
        });
        
        // Update empty state
        const emptyTitle = document.querySelector('#empty-state h3');
        const emptyDesc = document.querySelector('#empty-state p');
        if (emptyTitle) emptyTitle.textContent = t('labels.noComplaints');
        if (emptyDesc) emptyDesc.textContent = t('labels.noComplaintsYet');
        
        // Update modal
        const modalTitle = document.querySelector('#complaint-modal h3');
        if (modalTitle) modalTitle.textContent = t('labels.complaintDetails');
        
        // Update modal labels
        const modalLabels = document.querySelectorAll('#complaint-modal label');
        const labelKeys = ['complaintNumber', 'complaintType', 'details', 'busInfo', 'contactInfo', 'createdAt', 'currentStatus', 'adminNotes'];
        modalLabels.forEach((label, i) => {
            if (labelKeys[i]) label.textContent = t(`labels.${labelKeys[i]}`);
        });
        
        // Update modal buttons
        if (resolveBtn) {
            resolveBtn.querySelector('span:last-child').textContent = t('messages.resolved');
        }
        if (rejectBtn) {
            rejectBtn.querySelector('span:last-child').textContent = t('messages.reject');
        }
        if (cancelModalBtn) {
            cancelModalBtn.textContent = t('labels.close');
        }
        
        // Update placeholder
        const notesTextarea = document.getElementById('modal-admin-notes');
        if (notesTextarea) {
            notesTextarea.placeholder = t('labels.addNotesPlaceholder');
        }
        
        // Re-render table with new translations
        renderTable();
    }

    // Load complaints
    async function loadComplaints() {
        try {
            const response = await fetch('/api/complaints/', {
                headers: {
                    'Content-Type': 'application/json',
                    'ngrok-skip-browser-warning': 'true'
                }
            });
            if (!response.ok) throw new Error('Failed to load complaints');
            complaints = await response.json();
            updateStats();
            renderTable();
        } catch (error) {
            console.error('Error loading complaints:', error);
            showToast(t('messages.loadFailed'), 'error');
        }
    }

    // Update statistics
    function updateStats() {
        const pending = complaints.filter(c => c.status === 'PENDING').length;
        const resolved = complaints.filter(c => c.status === 'RESOLVED').length;
        pendingCount.textContent = pending;
        resolvedCount.textContent = resolved;
    }

    // Render table
    function renderTable() {
        const filtered = currentFilter === 'all' 
            ? complaints 
            : complaints.filter(c => c.status === currentFilter);
        
        if (filtered.length === 0) {
            tableBody.innerHTML = '';
            emptyState.classList.remove('hidden');
            return;
        }
        
        emptyState.classList.add('hidden');
        tableBody.innerHTML = filtered.map(complaint => `
            <tr class="hover:bg-gray-50 dark:hover:bg-[#3D566E] transition-colors cursor-pointer" onclick="openComplaintModal(${complaint.complaint_id})">
                <td class="px-4 py-4 text-sm font-bold text-[#2C3E50] dark:text-white text-center">#${complaint.complaint_id}</td>
                <td class="px-4 py-4 text-sm text-[#2C3E50] dark:text-gray-200 text-center">
                    <div class="flex items-center justify-center gap-2">
                        <span class="material-icons text-lg text-gray-400">${getComplaintIcon(complaint.complaint_type)}</span>
                        <span>${t('complaintTypes')[complaint.complaint_type] || complaint.complaint_type}</span>
                    </div>
                </td>
                <td class="px-4 py-4 text-sm text-[#2C3E50] dark:text-gray-200 text-center truncate" title="${complaint.details || ''}">${complaint.details || '-'}</td>
                <td class="px-4 py-4 text-sm text-[#2C3E50] dark:text-gray-200 text-center">${complaint.bus_info || '-'}</td>
                <td class="px-4 py-4 text-sm text-[#2C3E50] dark:text-gray-200 text-center">${complaint.contact_info || '-'}</td>
                <td class="px-4 py-4 text-sm text-gray-500 dark:text-gray-400 text-center">${formatDate(complaint.created_at)}</td>
                <td class="px-4 py-4 text-center">
                    <span class="status-badge status-${complaint.status}">${t('statusLabels')[complaint.status]}</span>
                </td>
                <td class="px-4 py-4 text-center">
                    <div class="flex items-center justify-center gap-1">
                        <button onclick="event.stopPropagation(); openComplaintModal(${complaint.complaint_id})" class="p-2 hover:bg-[#2C3E50]/10 dark:hover:bg-white/10 rounded-lg transition-all" title="${t('messages.viewDetails')}">
                            <span class="material-icons text-[#2C3E50] dark:text-gray-300">visibility</span>
                        </button>
                        ${complaint.status === 'PENDING' ? `
                        <button onclick="event.stopPropagation(); quickResolve(${complaint.complaint_id})" class="p-2 hover:bg-green-100 dark:hover:bg-green-900/20 rounded-lg transition-all" title="${t('messages.resolved')}">
                            <span class="material-icons text-green-500">check_circle</span>
                        </button>
                        <button onclick="event.stopPropagation(); quickReject(${complaint.complaint_id})" class="p-2 hover:bg-red-100 dark:hover:bg-red-900/20 rounded-lg transition-all" title="${t('messages.reject')}">
                            <span class="material-icons text-red-500">cancel</span>
                        </button>
                        ` : ''}
                    </div>
                </td>
            </tr>
        `).join('');
    }

    // Get icon for complaint type
    function getComplaintIcon(type) {
        const icons = {
            'DRIVER_BEHAVIOR': 'person_off',
            'BUS_DELAY': 'schedule',
            'BUS_CLEANLINESS': 'cleaning_services',
            'RECKLESS_DRIVING': 'warning',
            'ROUTE_ISSUE': 'wrong_location',
            'OTHER': 'help_outline'
        };
        return icons[type] || 'report';
    }

    // Format date - Gregorian calendar
    function formatDate(dateString) {
        if (!dateString) return '-';
        const lang = getLang();
        const date = new Date(dateString);
        return date.toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en-US', {
            year: 'numeric',
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
    }

    // Open complaint modal
    window.openComplaintModal = function(id) {
        const complaint = complaints.find(c => c.complaint_id === id);
        if (!complaint) return;
        
        currentComplaintId = id;
        
        document.getElementById('modal-complaint-id').textContent = `#${complaint.complaint_id}`;
        document.getElementById('modal-complaint-type').textContent = t('complaintTypes')[complaint.complaint_type] || complaint.complaint_type;
        document.getElementById('modal-details').textContent = complaint.details || '-';
        document.getElementById('modal-bus-info').textContent = complaint.bus_info || '-';
        document.getElementById('modal-contact-info').textContent = complaint.contact_info || '-';
        document.getElementById('modal-created-at').textContent = formatDate(complaint.created_at);
        document.getElementById('modal-admin-notes').value = complaint.admin_notes || '';
        
        const statusEl = document.getElementById('modal-status');
        statusEl.textContent = t('statusLabels')[complaint.status];
        statusEl.className = `status-badge status-${complaint.status}`;
        
        // Show/hide action buttons based on status
        if (complaint.status === 'PENDING' || complaint.status === 'IN_PROGRESS') {
            resolveBtn.classList.remove('hidden');
            rejectBtn.classList.remove('hidden');
        } else {
            resolveBtn.classList.add('hidden');
            rejectBtn.classList.add('hidden');
        }
        
        modal.classList.remove('hidden');
    };

    // Close modal
    function closeModal() {
        modal.classList.add('hidden');
        currentComplaintId = null;
    }

    closeModalBtn.addEventListener('click', closeModal);
    cancelModalBtn.addEventListener('click', closeModal);
    modal.addEventListener('click', (e) => {
        if (e.target === modal) closeModal();
    });

    // Resolve complaint
    async function resolveComplaint(id, notes = '') {
        try {
            const response = await fetch(`/api/complaints/${id}/resolve/`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-CSRFToken': document.querySelector('[name=csrfmiddlewaretoken]').value
                },
                body: JSON.stringify({ admin_notes: notes })
            });
            
            if (!response.ok) throw new Error('Failed to resolve complaint');
            
            showToast(t('messages.resolveSuccess'), 'success');
            closeModal();
            loadComplaints();
        } catch (error) {
            console.error('Error resolving complaint:', error);
            showToast(t('messages.updateFailed'), 'error');
        }
    }

    // Reject complaint
    async function rejectComplaint(id, notes = '') {
        try {
            const response = await fetch(`/api/complaints/${id}/reject/`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-CSRFToken': document.querySelector('[name=csrfmiddlewaretoken]').value
                },
                body: JSON.stringify({ admin_notes: notes })
            });
            
            if (!response.ok) throw new Error('Failed to reject complaint');
            
            showToast(t('messages.rejectSuccess'), 'success');
            closeModal();
            loadComplaints();
        } catch (error) {
            console.error('Error rejecting complaint:', error);
            showToast(t('messages.updateFailed'), 'error');
        }
    }

    // Custom confirm dialog
    function showConfirmDialog(message, onConfirm, type = 'info') {
        const lang = getLang();
        const isRTL = lang === 'ar';
        
        const overlay = document.createElement('div');
        overlay.className = 'fixed inset-0 bg-black/50 z-50 flex items-center justify-center animate-fade-in';
        overlay.id = 'confirm-dialog-overlay';
        
        const dialog = document.createElement('div');
        dialog.className = `bg-white dark:bg-[#2C3E50] rounded-2xl shadow-2xl p-6 max-w-md w-full mx-4 transform scale-100 transition-transform ${isRTL ? 'text-right' : 'text-left'}`;
        dialog.dir = isRTL ? 'rtl' : 'ltr';
        
        const iconColor = type === 'resolve' ? 'text-green-500' : type === 'reject' ? 'text-red-500' : 'text-blue-500';
        const iconName = type === 'resolve' ? 'check_circle' : type === 'reject' ? 'cancel' : 'help';
        const confirmBtnColor = type === 'resolve' ? 'bg-green-500 hover:bg-green-600' : type === 'reject' ? 'bg-red-500 hover:bg-red-600' : 'bg-blue-500 hover:bg-blue-600';
        
        dialog.innerHTML = `
            <div class="flex flex-col items-center text-center">
                <div class="w-16 h-16 rounded-full ${type === 'resolve' ? 'bg-green-100 dark:bg-green-900/30' : type === 'reject' ? 'bg-red-100 dark:bg-red-900/30' : 'bg-blue-100 dark:bg-blue-900/30'} flex items-center justify-center mb-4">
                    <span class="material-icons text-4xl ${iconColor}">${iconName}</span>
                </div>
                <h3 class="text-lg font-bold text-[#2C3E50] dark:text-white mb-2">${type === 'resolve' ? t('labels.confirmAction') : t('labels.confirmAction')}</h3>
                <p class="text-gray-600 dark:text-gray-300 mb-6">${message}</p>
                <div class="flex gap-3 w-full">
                    <button id="confirm-yes" class="${confirmBtnColor} text-white px-6 py-2.5 rounded-xl font-semibold flex-1 transition-colors">
                        ${t('labels.yes')}
                    </button>
                    <button id="confirm-no" class="bg-gray-200 dark:bg-gray-600 text-gray-700 dark:text-white px-6 py-2.5 rounded-xl font-semibold flex-1 hover:bg-gray-300 dark:hover:bg-gray-500 transition-colors">
                        ${t('labels.cancel')}
                    </button>
                </div>
            </div>
        `;
        
        overlay.appendChild(dialog);
        document.body.appendChild(overlay);
        
        // Handle clicks
        document.getElementById('confirm-yes').addEventListener('click', () => {
            overlay.remove();
            onConfirm();
        });
        
        document.getElementById('confirm-no').addEventListener('click', () => {
            overlay.remove();
        });
        
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) overlay.remove();
        });
    }

    // Quick actions
    window.quickResolve = function(id) {
        showConfirmDialog(t('messages.confirmResolve'), () => resolveComplaint(id), 'resolve');
    };

    window.quickReject = function(id) {
        showConfirmDialog(t('messages.confirmReject'), () => rejectComplaint(id), 'reject');
    };

    // Modal action buttons
    resolveBtn.addEventListener('click', () => {
        if (currentComplaintId) {
            const notes = document.getElementById('modal-admin-notes').value;
            resolveComplaint(currentComplaintId, notes);
        }
    });

    rejectBtn.addEventListener('click', () => {
        if (currentComplaintId) {
            const notes = document.getElementById('modal-admin-notes').value;
            rejectComplaint(currentComplaintId, notes);
        }
    });

    // Filter buttons
    filterBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            filterBtns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            currentFilter = btn.dataset.filter;
            renderTable();
        });
    });

    // Toast notification
    function showToast(message, type = 'info') {
        const lang = getLang();
        const toast = document.createElement('div');
        toast.className = `fixed bottom-4 ${lang === 'ar' ? 'right-4' : 'left-4'} px-6 py-3 rounded-xl shadow-lg z-50 flex items-center gap-2 animate-fade-in ${
            type === 'success' ? 'bg-green-500 text-white' :
            type === 'error' ? 'bg-red-500 text-white' :
            'bg-[#2C3E50] text-white'
        }`;
        toast.innerHTML = `
            <span class="material-icons">${type === 'success' ? 'check_circle' : type === 'error' ? 'error' : 'info'}</span>
            <span>${message}</span>
        `;
        document.body.appendChild(toast);
        
        setTimeout(() => {
            toast.classList.add('animate-fade-out');
            setTimeout(() => toast.remove(), 300);
        }, 3000);
    }

    // Add animation styles
    const style = document.createElement('style');
    style.textContent = `
        @keyframes fadeIn {
            from { opacity: 0; transform: translateY(20px); }
            to { opacity: 1; transform: translateY(0); }
        }
        @keyframes fadeOut {
            from { opacity: 1; transform: translateY(0); }
            to { opacity: 0; transform: translateY(20px); }
        }
        .animate-fade-in { animation: fadeIn 0.3s ease-out; }
        .animate-fade-out { animation: fadeOut 0.3s ease-out; }
    `;
    document.head.appendChild(style);

    // Listen for language changes
    window.addEventListener('languageChanged', () => {
        updatePageTranslations();
    });

    // Initial load
    updatePageTranslations();
    loadComplaints();
    
    // Auto-refresh every 30 seconds
    setInterval(loadComplaints, 30000);
});
