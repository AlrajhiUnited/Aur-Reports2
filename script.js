document.addEventListener('DOMContentLoaded', () => {
    // --- Global State & Config ---
    let allReports = [];
    let allUserLinks = [];
    let currentPage = 1;
    const reportsPerPage = 15;
    const recipientEmail = 'shamdan@aur.com.sa';
    let isAdmin = false;
    const ADMIN_PASSWORD = '1412';
    let activeKpiFilterType = null;
    let chartInstances = { department: null, frequency: null, onTime: null, overallStatus: null };
    let calendarInstance = null;
    let startDatePicker, endDatePicker;
    let kpiSortable;
    let isMonthFilterActive = false;

    // --- DOM Element Cache ---
    const DOMElements = {
        body: document.body,
        loadingMessage: document.getElementById('loading-message'),
        searchInput: document.getElementById('search-input'),
        departmentFilter: document.getElementById('department-filter'),
        startDateInput: document.getElementById('start-date'),
        endDateInput: document.getElementById('end-date'),
        reportsTableBody: document.getElementById('reports-table-body'),
        reportsTable: document.getElementById('reports-table'),
        paginationControls: document.getElementById('pagination-controls'),
        notificationDot: document.getElementById('notification-dot'),
        notificationsBtn: document.getElementById('notifications-btn'),
        notificationsDropdown: document.getElementById('notifications-dropdown'),
        notificationsList: document.getElementById('notifications-list'),
        passwordModal: document.getElementById('password-modal'),
        passwordForm: document.getElementById('password-form'),
        formModal: document.getElementById('form-modal'),
        reportForm: document.getElementById('report-form'),
        confirmModal: document.getElementById('confirm-modal'),
        reportDetailsModal: document.getElementById('report-details-modal'),
        submissionForm: document.getElementById('submission-form'),
        toastNotification: document.getElementById('toast-notification'),
        toastMessage: document.getElementById('toast-message'),
        kpiCardsContainer: document.getElementById('kpi-sortable-container'),
        calendarEl: document.getElementById('calendar'),
        monthFilterButtons: document.querySelectorAll('.month-filter-btn'),
        resetFiltersBtn: document.getElementById('reset-all-filters-btn'),
        departmentChartEl: document.getElementById('department-chart'),
        frequencyChartEl: document.getElementById('frequency-chart'),
        onTimeChartEl: document.getElementById('on-time-chart'),
        overallStatusChartEl: document.getElementById('overall-status-chart'),
        departmentDatalist: document.getElementById('department-list'),
        adminNavItem: document.getElementById('admin-nav-item'),
        adminReportsTableBody: document.getElementById('admin-reports-table-body'),
        adminSearchInput: document.getElementById('admin-search-input'),
        themeToggle: document.getElementById('theme-checkbox'),
        viewCompactBtn: document.getElementById('view-compact-btn'),
        viewComfortableBtn: document.getElementById('view-comfortable-btn'),
        userDepartmentTableBody: document.getElementById('user-department-table-body'),
        addUserDeptBtn: document.getElementById('add-user-department-btn'),
        userEmailInput: document.getElementById('user-email'),
        userDepartmentInput: document.getElementById('user-department'),
        adminDepartmentDatalist: document.getElementById('department-list-admin'),
        analyticsTabs: document.querySelectorAll('#analytics-section .tab-link'),
        adminTabs: document.querySelectorAll('#admin-section .tab-link'),
    };

    // --- Utility Functions ---
    const getToday = () => {
        const now = new Date();
        return new Date(now.getFullYear(), now.getMonth(), now.getDate());
    };

    const getReportStatus = (report, today) => {
        if (report.submissionDate) {
            // Ensure submissionDate is a Date object before calling toDate()
            const submissionDate = (report.submissionDate.toDate) ? report.submissionDate.toDate() : new Date(report.submissionDate);
            const dueDate = new Date(report.dueDate);
            dueDate.setHours(23, 59, 59, 999);
            if (submissionDate <= dueDate) {
                return { text: 'أنجز في الوقت', class: 'status-completed', isPastDue: false, rowClass: 'status-row-completed' };
            } else {
                return { text: 'أنجز متأخراً', class: 'status-overdue', isPastDue: true, rowClass: 'status-row-overdue' };
            }
        }
        
        const dueDate = new Date(report.dueDate);
        const diff = Math.round((dueDate - today) / (1000 * 60 * 60 * 24));
        
        if (diff < 0) return { text: 'متأخر', class: 'status-overdue', isPastDue: true, rowClass: 'status-row-overdue' };
        if (diff === 0) return { text: 'مستحق اليوم', class: 'status-due-today', isPastDue: false, rowClass: 'status-row-due-today' };
        if (diff > 0 && diff <= 3) return { text: 'قادم قريباً', class: 'status-due-soon', isPastDue: false, rowClass: '' };
        return { text: 'قادم', class: 'status-upcoming', isPastDue: false, rowClass: '' };
    };
    
    const showModal = (modal) => modal.classList.add('show');
    const hideModal = (modal) => {
        if (!modal) return;
        modal.classList.remove('show');
    };

    const showToast = (message) => {
        DOMElements.toastMessage.textContent = message;
        DOMElements.toastNotification.classList.add('show');
        setTimeout(() => {
            DOMElements.toastNotification.classList.remove('show');
        }, 3000);
    };

    // --- Firebase Integration ---
    const initializeFirebaseListeners = () => {
        const checkFirebase = setInterval(() => {
            if (window.db && window.firebase) {
                clearInterval(checkFirebase);
                const { collection, onSnapshot } = window.firebase;
                
                onSnapshot(collection(window.db, 'reports'), (snapshot) => {
                    allReports = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
                    allReports.sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate));
                    DOMElements.loadingMessage.style.display = 'none';
                    populateDepartmentFilter();
                    populateDepartmentDatalist();
                    renderUI();
                }, (error) => {
                    console.error("Error fetching reports: ", error);
                    DOMElements.loadingMessage.textContent = 'خطأ في الاتصال بقاعدة البيانات.';
                });

                onSnapshot(collection(window.db, 'userDepartmentLinks'), (snapshot) => {
                    allUserLinks = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
                    populateUserDepartmentTable();
                });
            }
        }, 100);
    };

    // --- Core Rendering Pipeline ---
    const renderUI = () => {
        const today = getToday();
        const filters = {
            term: DOMElements.searchInput.value.toLowerCase().trim(),
            department: DOMElements.departmentFilter.value,
            start: DOMElements.startDateInput.value ? new Date(DOMElements.startDateInput.value) : null,
            end: DOMElements.endDateInput.value ? new Date(DOMElements.endDateInput.value) : null,
        };
        if(filters.end) filters.end.setHours(23, 59, 59, 999);

        let baseFiltered = allReports.filter(r =>
            (!filters.term || r.title.toLowerCase().includes(filters.term) || r.department.toLowerCase().includes(filters.term)) &&
            (!filters.department || r.department === filters.department)
        );

        const dateFilteredData = (filters.start && filters.end) 
            ? baseFiltered.filter(r => { const d = new Date(r.dueDate); return d >= filters.start && d <= filters.end; })
            : baseFiltered;
        
        updateKPIs(baseFiltered, dateFilteredData, today);

        let reportsForDisplay;
        if (isMonthFilterActive && DOMElements.monthFilterButtons[0].classList.contains('active')) {
            reportsForDisplay = dateFilteredData.filter(r => !r.submissionDate);
        } else {
            switch (activeKpiFilterType) {
                case 'total_reports': reportsForDisplay = baseFiltered.filter(r => !r.submissionDate && new Date(r.dueDate) >= today); break;
                case 'period_reports': reportsForDisplay = (filters.start && filters.end) ? dateFilteredData : []; break;
                case 'due_today': reportsForDisplay = dateFilteredData.filter(r => getReportStatus(r, today).text === 'مستحق اليوم'); break;
                case 'due_soon': reportsForDisplay = dateFilteredData.filter(r => getReportStatus(r, today).text === 'قادم قريباً'); break;
                case 'past_due': reportsForDisplay = baseFiltered.filter(r => getReportStatus(r, today).text === 'متأخر').sort((a, b) => new Date(b.dueDate) - new Date(a.dueDate)); break;
                case 'completed': reportsForDisplay = baseFiltered.filter(r => r.submissionDate); break;
                default: 
                    reportsForDisplay = (filters.start || filters.end || filters.term || filters.department) 
                        ? dateFilteredData 
                        : baseFiltered.filter(r => !r.submissionDate && new Date(r.dueDate) >= today);
            }
        }
        
        populateTable(reportsForDisplay.sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate)), today);
        updateActiveView(baseFiltered, today);
        updateNotificationDot(baseFiltered, today);
    };

    const updateKPIs = (baseData, dateFilteredData, today) => {
        document.getElementById('kpi-total-reports-value').textContent = isMonthFilterActive ? '-' : baseData.filter(r => !r.submissionDate && new Date(r.dueDate) >= today).length;
        document.getElementById('kpi-past-due-value').textContent = baseData.filter(r => getReportStatus(r, today).text === 'متأخر').length;
        document.getElementById('kpi-due-today-value').textContent = dateFilteredData.filter(r => getReportStatus(r, today).text === 'مستحق اليوم').length;
        document.getElementById('kpi-due-soon-value').textContent = dateFilteredData.filter(r => getReportStatus(r, today).text === 'قادم قريباً').length;
        document.getElementById('kpi-completed-value').textContent = baseData.filter(r => r.submissionDate).length;
        document.getElementById('kpi-period-reports-value').textContent = (DOMElements.startDateInput.value && DOMElements.endDateInput.value) ? dateFilteredData.length : '-';
    };
    
    const updateActiveView = (data, today) => {
        const activeView = document.querySelector('.view.active');
        if (!activeView) return;
        if (activeView.id === 'analytics-section') {
            renderAnalyticsCharts(data);
            renderPerformanceCharts(data, today);
        }
        if (activeView.id === 'calendar-section') renderFullCalendar(data, today);
        if(activeView.id === 'admin-section') populateAdminTable();
    };

    const updateNotificationDot = (baseData, today) => {
        const notificationCount = baseData.filter(r => {
            const status = getReportStatus(r, today);
            return status.class === 'status-due-today' || status.class === 'status-due-soon';
        }).length;
        DOMElements.notificationDot.style.display = notificationCount > 0 ? 'block' : 'none';
    };

    // --- UI Population ---
    const populateDepartmentFilter = () => {
        const departments = [...new Set(allReports.map(r => r.department))].sort((a, b) => a.localeCompare(b, 'ar'));
        const currentVal = DOMElements.departmentFilter.value;
        DOMElements.departmentFilter.innerHTML = '<option value="">كل الجهات</option>';
        departments.forEach(dept => DOMElements.departmentFilter.add(new Option(dept, dept)));
        DOMElements.departmentFilter.value = currentVal;
    };

    const populateDepartmentDatalist = () => {
        const departments = [...new Set(allReports.map(r => r.department))];
        DOMElements.departmentDatalist.innerHTML = '';
        DOMElements.adminDepartmentDatalist.innerHTML = '';
        departments.forEach(dept => {
            const option = document.createElement('option');
            option.value = dept;
            DOMElements.departmentDatalist.appendChild(option.cloneNode(true));
            DOMElements.adminDepartmentDatalist.appendChild(option);
        });
    };

    const populateTable = (reports, today) => {
        DOMElements.reportsTableBody.innerHTML = '';
        const startIndex = (currentPage - 1) * reportsPerPage;
        const paginatedReports = reports.slice(startIndex, startIndex + reportsPerPage);

        if (paginatedReports.length === 0) {
            DOMElements.reportsTableBody.innerHTML = `<tr><td colspan="6" style="text-align: center; padding: 20px;">لا توجد تقارير تطابق المعايير.</td></tr>`;
        } else {
            paginatedReports.forEach((report, index) => {
                const row = DOMElements.reportsTableBody.insertRow();
                const statusInfo = getReportStatus(report, today);
                row.className = statusInfo.rowClass;
                row.onclick = (e) => {
                    if (e.target.closest('.actions-container')) return;
                    window.showReportDetails(report.id);
                };
                
                let userActions = `
                    <button class="action-button" onclick="event.stopPropagation(); window.showReportDetails('${report.id}')" title="تسليم التقرير"><i class="fas fa-paper-plane"></i></button>
                    <button class="action-button" onclick="event.stopPropagation(); window.downloadICSById('${report.id}')" title="إضافة للتقويم"><i class="fas fa-calendar-plus"></i></button>
                `;
                
                if (isAdmin) {
                    userActions += `
                        <button class="action-button" onclick="event.stopPropagation(); window.sendEmailById('${report.id}')" title="إرسال تذكير"><i class="fas fa-envelope"></i></button>
                        <button class="action-button" onclick="event.stopPropagation(); window.confirmUpdateById('${report.id}')" title="تعديل"><i class="fas fa-edit"></i></button>
                        <button class="action-button delete-btn" onclick="event.stopPropagation(); window.confirmDeleteById('${report.id}')" title="حذف"><i class="fas fa-trash"></i></button>
                    `;
                }

                row.innerHTML = `
                    <td>${startIndex + index + 1}</td>
                    <td>${report.department}</td>
                    <td>${report.title}</td>
                    <td>${new Date(report.dueDate).toLocaleDateString('ar-EG', { year: 'numeric', month: '2-digit', day: '2-digit' })}</td>
                    <td><span class="status-tag ${statusInfo.class}">${statusInfo.text}</span></td>
                    <td><div class="actions-container">${userActions}</div></td>
                `;
            });
        }
        displayPagination(reports.length);
    };
    
    const displayPagination = (totalReports) => {
        DOMElements.paginationControls.innerHTML = '';
        const totalPages = Math.ceil(totalReports / reportsPerPage);
        if (totalPages <= 1) return;
        
        const createButton = (text, page, isDisabled, isActive) => {
            const btn = document.createElement('button');
            btn.innerHTML = text;
            btn.disabled = isDisabled;
            if(isActive) btn.classList.add('active');
            btn.onclick = () => { currentPage = page; renderUI(); };
            return btn;
        };

        DOMElements.paginationControls.appendChild(createButton('&laquo;', currentPage - 1, currentPage === 1));
        for (let i = 1; i <= totalPages; i++) {
            if (i === 1 || i === totalPages || (i >= currentPage - 2 && i <= currentPage + 2)) {
                DOMElements.paginationControls.appendChild(createButton(i, i, false, i === currentPage));
            } else if (i === currentPage - 3 || i === currentPage + 3) {
                DOMElements.paginationControls.insertAdjacentHTML('beforeend', `<span>...</span>`);
            }
        }
        DOMElements.paginationControls.appendChild(createButton('&raquo;', currentPage + 1, currentPage === totalPages));
    };

    // --- Modals & Admin Logic ---
    const handlePasswordSubmit = (e) => {
        e.preventDefault();
        const password = document.getElementById('admin-password').value;
        if (password === ADMIN_PASSWORD) {
            isAdmin = true;
            hideModal(DOMElements.passwordModal);
            DOMElements.adminNavItem.click();
            renderUI();
        } else {
            alert("كلمة المرور غير صحيحة.");
        }
        DOMElements.passwordForm.reset();
    };

    const populateAdminTable = (searchTerm = '') => {
        const tableBody = DOMElements.adminReportsTableBody;
        tableBody.innerHTML = '';
        const filtered = allReports
            .filter(r => !searchTerm || r.title.toLowerCase().includes(searchTerm.toLowerCase()))
            .sort((a,b) => new Date(a.dueDate) - new Date(b.dueDate));

        if (filtered.length === 0) {
            tableBody.innerHTML = `<tr><td colspan="7" style="text-align: center; padding: 20px;">لا توجد تقارير تطابق البحث.</td></tr>`;
            return;
        }
        filtered.forEach((report, index) => {
            const row = tableBody.insertRow();
            const statusInfo = getReportStatus(report, getToday());
            row.innerHTML = `
                <td>${index + 1}</td>
                <td>${report.department}</td>
                <td>${report.title}</td>
                <td>${report.frequency}</td>
                <td>${new Date(report.dueDate).toLocaleDateString('ar-EG', { year: 'numeric', month: '2-digit', day: '2-digit' })}</td>
                <td><span class="status-tag ${statusInfo.class}">${statusInfo.text}</span></td>
                <td>
                    <div class="actions-container">
                         <button class="action-button" onclick="window.confirmUpdateById('${report.id}')" title="تعديل"><i class="fas fa-edit"></i></button>
                         <button class="action-button delete-btn" onclick="window.confirmDeleteById('${report.id}')" title="حذف"><i class="fas fa-trash"></i></button>
                    </div>
                </td>
            `;
        });
    };

    const openFormForEdit = (report, mode = 'single') => {
        DOMElements.reportForm.reset();
        document.getElementById('report-id').value = report.id;
        document.getElementById('edit-mode').value = mode;
        
        const recurrenceSection = document.getElementById('recurrence-section');
        const singleDateSection = document.getElementById('single-due-date-section');
        
        document.getElementById('report-department').value = report.department;
        document.getElementById('report-title').value = report.title;
        document.getElementById('report-frequency-text').value = report.frequency;
        document.getElementById('original-title').value = report.title;

        if (mode === 'single') {
            document.getElementById('form-modal-title').innerHTML = '<i class="fas fa-pen-to-square"></i> تعديل تقرير فردي';
            recurrenceSection.style.display = 'none';
            singleDateSection.style.display = 'block';
            document.getElementById('report-single-dueDate').value = report.dueDate;
        } else {
            document.getElementById('form-modal-title').innerHTML = '<i class="fas fa-layer-group"></i> تعديل كل التقارير المشابهة';
            recurrenceSection.style.display = 'block';
            singleDateSection.style.display = 'none';
            updateRecurrenceUI();
            document.getElementById('report-startDate').value = '';
            document.getElementById('report-endDate').value = '';
        }
        
        showModal(DOMElements.formModal);
    };
    
    const openFormForAdd = () => {
        DOMElements.reportForm.reset();
        document.getElementById('report-id').value = '';
        document.getElementById('edit-mode').value = 'add';
        document.getElementById('form-modal-title').innerHTML = '<i class="fas fa-plus"></i> إضافة تقرير جديد';
        document.getElementById('recurrence-section').style.display = 'block';
        document.getElementById('single-due-date-section').style.display = 'none';
        document.getElementById('recurrence-end-date-group').style.display = 'flex';
        updateRecurrenceUI();
        showModal(DOMElements.formModal);
    };

    const updateRecurrenceUI = () => {
        const type = document.getElementById('report-recurrence-type').value;
        const daySelectorContainer = document.getElementById('recurrence-day-selector');
        const daySelector = document.getElementById('recurrence-day');
        const endDateGroup = document.getElementById('recurrence-end-date-group');
        
        daySelector.innerHTML = '';
        
        if (type === 'none') {
            daySelectorContainer.style.display = 'none';
            endDateGroup.style.display = 'none';
        } else {
            endDateGroup.style.display = 'flex';
            daySelectorContainer.style.display = 'block';
            if (type === 'weekly') {
                const days = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
                days.forEach((day, index) => daySelector.add(new Option(day, index)));
            } else {
                for (let i = 1; i <= 31; i++) {
                    daySelector.add(new Option(i, i));
                }
            }
        }
    };

    // --- Report Details & Submission ---
    window.showReportDetails = async (reportId) => {
        const report = allReports.find(r => r.id === reportId);
        if (!report) return;

        const modal = DOMElements.reportDetailsModal;
        modal.querySelector('#details-modal-title').textContent = `تفاصيل: ${report.title}`;
        
        const statusInfo = getReportStatus(report, getToday());
        const basicInfoEl = modal.querySelector('#details-basic-info');
        basicInfoEl.innerHTML = `
            <div class="info-item"><strong>الجهة:</strong> <span>${report.department}</span></div>
            <div class="info-item"><strong>تاريخ الاستحقاق:</strong> <span>${new Date(report.dueDate).toLocaleDateString('ar-EG')}</span></div>
            <div class="info-item"><strong>التكرار:</strong> <span>${report.frequency}</span></div>
            <div class="info-item"><strong>الحالة:</strong> <span><span class="status-tag ${statusInfo.class}">${statusInfo.text}</span></span></div>
        `;

        const attachmentEl = modal.querySelector('#details-attachment');
        if (report.attachmentURL) {
            attachmentEl.innerHTML = `<a href="${report.attachmentURL}" target="_blank"><i class="fas fa-file-download"></i><span>تحميل المرفق</span></a>`;
        } else {
            attachmentEl.innerHTML = `<div class="no-attachment"><i class="fas fa-file-excel"></i> لا يوجد مرفق</div>`;
        }

        const actionsEl = modal.querySelector('#details-actions');
        actionsEl.innerHTML = `
            ${isAdmin ? `<button class="action-button-primary" onclick="window.confirmUpdateById('${report.id}'); hideModal(DOMElements.reportDetailsModal);"><i class="fas fa-edit"></i> تعديل التقرير</button>` : ''}
            <button class="action-button-secondary" onclick="window.downloadICSById('${report.id}')"><i class="fas fa-calendar-plus"></i> إضافة للتقويم</button>
        `;

        const submissionForm = modal.querySelector('#submission-form');
        submissionForm.reset();
        submissionForm.querySelector('#submission-report-id').value = reportId;
        submissionForm.style.display = report.submissionDate ? 'none' : 'block';

        showModal(modal);
    };

    const handleReportSubmission = async (event) => {
        event.preventDefault();
        console.log("Submission process started..."); // DEBUG LOG
        const form = event.target;
        const reportId = form.querySelector('#submission-report-id').value;
        const notes = form.querySelector('#submission-notes').value;
        const file = form.querySelector('#submission-attachment').files[0];
        const submitBtn = form.querySelector('button[type="submit"]');

        if (!file) {
            showToast('الرجاء إرفاق ملف التقرير.');
            console.log("Submission stopped: No file selected."); // DEBUG LOG
            return;
        }

        submitBtn.disabled = true;

        try {
            const { storage, ref, uploadBytes, getDownloadURL, doc, updateDoc, serverTimestamp } = window.firebase;
            const storageRef = ref(storage, `submissions/${reportId}/${file.name}`);

            console.log(`Uploading file: ${file.name} to path: ${storageRef.fullPath}`); // DEBUG LOG
            submitBtn.innerHTML = '<i class="fas fa-upload"></i> جاري رفع الملف...';
            const snapshot = await uploadBytes(storageRef, file);
            console.log("File upload successful!", snapshot); // DEBUG LOG

            console.log("Getting download URL..."); // DEBUG LOG
            const attachmentURL = await getDownloadURL(snapshot.ref);
            console.log("Download URL obtained:", attachmentURL); // DEBUG LOG

            submitBtn.innerHTML = '<i class="fas fa-database"></i> جاري تحديث البيانات...';
            const reportRef = doc(window.db, 'reports', reportId);
            console.log(`Updating Firestore document: ${reportId}`); // DEBUG LOG
            await updateDoc(reportRef, {
                submissionDate: serverTimestamp(),
                submissionNotes: notes,
                attachmentURL: attachmentURL
            });
            console.log("Firestore document updated successfully."); // DEBUG LOG

            hideModal(DOMElements.reportDetailsModal);
            showToast('تم تسليم التقرير بنجاح في النظام.');

        } catch (error) {
            // This block is crucial for debugging
            console.error("--- SUBMISSION FAILED ---");
            console.error("Full error object:", error);
            console.error("Error Code:", error.code);
            console.error("Error Message:", error.message);
            
            let errorMessage = "فشل تسليم التقرير.";
            if (error.code) {
                if (error.code.includes('storage/unauthorized') || error.code.includes('permission-denied')) {
                    errorMessage = "خطأ في الصلاحيات. يرجى مراجعة صلاحيات الأمان في Firebase.";
                }
            }
            showToast(errorMessage);
        } finally {
            submitBtn.disabled = false;
            submitBtn.innerHTML = '<i class="fas fa-paper-plane"></i> تسليم التقرير الآن';
            console.log("Submission process finished."); // DEBUG LOG
        }
    };

    // --- Form Submission Logic (Admin Edit/Add) ---
    async function handleFormSubmit(event) {
        event.preventDefault();
        const saveBtn = document.getElementById('save-report-btn');
        saveBtn.disabled = true;
        saveBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> جاري الحفظ...';

        const { doc, updateDoc, writeBatch, collection, getDocs, query, where } = window.firebase;
        const reportId = document.getElementById('report-id').value;
        const editMode = document.getElementById('edit-mode').value;

        try {
            const reportData = {
                department: document.getElementById('report-department').value,
                title: document.getElementById('report-title').value,
                frequency: document.getElementById('report-frequency-text').value,
            };

            if (editMode === 'single') {
                const reportRef = doc(window.db, 'reports', reportId);
                await updateDoc(reportRef, {
                    ...reportData,
                    dueDate: document.getElementById('report-single-dueDate').value
                });
            } else if (editMode === 'all') {
                const originalTitle = document.getElementById('original-title').value;
                if (!originalTitle) throw new Error("Original report title not found for 'edit all'");
                
                const q = query(collection(window.db, "reports"), where("title", "==", originalTitle));
                const querySnapshot = await getDocs(q);
                const deleteBatch = writeBatch(window.db);
                querySnapshot.forEach(doc => deleteBatch.delete(doc.ref));
                await deleteBatch.commit();
                
                await createRecurrentReports(reportData);

            } else { // Add mode
                await createRecurrentReports(reportData);
            }
            hideModal(DOMElements.formModal);
        } catch (e) {
            console.error("Error saving document(s): ", e);
            alert("حدث خطأ أثناء حفظ التقرير.");
        } finally {
            saveBtn.disabled = false;
            saveBtn.innerHTML = 'حفظ التغييرات';
        }
    }

    async function createRecurrentReports(baseReportData) {
        const { writeBatch, collection, doc: createDoc } = window.firebase;
        const batch = writeBatch(window.db);
        const recurrenceType = document.getElementById('report-recurrence-type').value;
        const startDateValue = document.getElementById('report-startDate').value;
        const endDateValue = document.getElementById('report-endDate').value;

        if (!startDateValue) throw new Error('Invalid start date');
        const startDate = new Date(startDateValue + 'T00:00:00');
        
        if (recurrenceType === 'none') {
            const newDocRef = createDoc(collection(window.db, "reports"));
            batch.set(newDocRef, { ...baseReportData, dueDate: startDate.toISOString().split('T')[0] });
        } else {
            if (!endDateValue || new Date(endDateValue) < startDate) throw new Error('Invalid end date');
            const endDate = new Date(endDateValue + 'T23:59:59');
            const selectedDay = parseInt(document.getElementById('recurrence-day').value);
            let currentDate = new Date(startDate);

            while (currentDate <= endDate) {
                let nextDate = new Date(currentDate);
                if (recurrenceType === 'weekly') {
                    let dayOffset = selectedDay - nextDate.getDay();
                    nextDate.setDate(nextDate.getDate() + (dayOffset >= 0 ? dayOffset : dayOffset + 7));
                } else {
                     nextDate.setDate(selectedDay);
                }

                if (nextDate >= startDate && nextDate <= endDate) {
                    const newDocRef = createDoc(collection(window.db, "reports"));
                    batch.set(newDocRef, { ...baseReportData, dueDate: nextDate.toISOString().split('T')[0] });
                }

                if (recurrenceType === 'weekly') { currentDate.setDate(currentDate.getDate() + 7); } 
                else if (recurrenceType === 'monthly') { currentDate.setMonth(currentDate.getMonth() + 1, 1); } 
                else if (recurrenceType === 'quarterly') { currentDate.setMonth(currentDate.getMonth() + 3, 1); } 
                else if (recurrenceType === 'semi-annually') { currentDate.setMonth(currentDate.getMonth() + 6, 1); } 
                else if (recurrenceType === 'annually') { currentDate.setFullYear(currentDate.getFullYear() + 1, 0, 1); } 
                else { break; }
            }
        }
        await batch.commit();
    }
    
    // --- Delete & Update Confirmation Logic ---
    window.confirmUpdateById = (reportId) => {
        const report = allReports.find(r => r.id === reportId);
        if (!report) return;
        document.getElementById('confirm-modal-text').textContent = `هل تريد تعديل هذا التقرير فقط، أم كل التقارير المشابهة؟`;
        document.getElementById('confirm-all-btn').querySelector('span').textContent = 'تعديل الكل';
        document.getElementById('confirm-one-btn').querySelector('span').textContent = 'تعديل هذا فقط';
        showModal(DOMElements.confirmModal);

        document.getElementById('confirm-all-btn').onclick = () => { hideModal(DOMElements.confirmModal); openFormForEdit(report, 'all'); };
        document.getElementById('confirm-one-btn').onclick = () => { hideModal(DOMElements.confirmModal); openFormForEdit(report, 'single'); };
    };

    window.confirmDeleteById = (reportId) => {
        const report = allReports.find(r => r.id === reportId);
        if (!report) return;
        document.getElementById('confirm-modal-text').textContent = `هل تريد حذف هذا التقرير فقط، أم كل التقارير المشابهة؟`;
        document.getElementById('confirm-all-btn').querySelector('span').textContent = 'حذف الكل';
        document.getElementById('confirm-one-btn').querySelector('span').textContent = 'حذف هذا فقط';
        showModal(DOMElements.confirmModal);

        document.getElementById('confirm-all-btn').onclick = () => { hideModal(DOMElements.confirmModal); handleMassiveDelete(report.title); };
        document.getElementById('confirm-one-btn').onclick = () => { hideModal(DOMElements.confirmModal); deleteReport(report.id); };
    };
    
    async function handleMassiveDelete(title) {
        const { query, where, getDocs, writeBatch, collection } = window.firebase;
        const q = query(collection(window.db, "reports"), where("title", "==", title));
        const querySnapshot = await getDocs(q);
        const batch = writeBatch(window.db);
        querySnapshot.forEach((doc) => batch.delete(doc.ref));
        await batch.commit();
    }

    async function deleteReport(id) {
        try {
            await window.firebase.deleteDoc(window.firebase.doc(window.db, 'reports', id));
        } catch (error) {
            console.error("Error deleting report: ", error);
            showToast("حدث خطأ أثناء الحذف.");
        }
    }

    // --- User-Department Management ---
    const populateUserDepartmentTable = () => {
        const tableBody = DOMElements.userDepartmentTableBody;
        tableBody.innerHTML = '';
        if (allUserLinks.length === 0) {
            tableBody.innerHTML = `<tr><td colspan="3" style="text-align:center;padding:20px;">لا يوجد مستخدمون مرتبطون.</td></tr>`;
            return;
        }
        allUserLinks.forEach(link => {
            const row = tableBody.insertRow();
            row.innerHTML = `
                <td>${link.email}</td>
                <td>${link.department}</td>
                <td><button class="action-button delete-btn" onclick="window.deleteUserLink('${link.id}')"><i class="fas fa-trash"></i></button></td>
            `;
        });
    };

    const handleAddUserLink = async () => {
        const email = DOMElements.userEmailInput.value.trim();
        const department = DOMElements.userDepartmentInput.value.trim();
        if (!email || !department) return showToast('الرجاء إدخال البريد الإلكتروني والجهة.');
        try {
            await window.firebase.addDoc(window.firebase.collection(window.db, 'userDepartmentLinks'), { email, department });
            DOMElements.userEmailInput.value = '';
            DOMElements.userDepartmentInput.value = '';
            showToast('تم ربط المستخدم بنجاح.');
        } catch (e) { console.error("Error adding user link: ", e); showToast("حدث خطأ."); }
    };

    window.deleteUserLink = async (linkId) => {
        if (!confirm('هل أنت متأكد من حذف هذا الربط؟')) return;
        try {
            await window.firebase.deleteDoc(window.firebase.doc(window.db, 'userDepartmentLinks', linkId));
            showToast('تم حذف الربط بنجاح.');
        } catch (e) { console.error("Error deleting user link: ", e); showToast("حدث خطأ."); }
    };

    // --- Event Listeners Setup ---
    const setupEventListeners = () => {
        DOMElements.resetFiltersBtn.addEventListener('click', () => {
            DOMElements.searchInput.value = ''; DOMElements.departmentFilter.value = '';
            startDatePicker.clear(); endDatePicker.clear();
            DOMElements.monthFilterButtons.forEach(b => b.classList.remove('active'));
            isMonthFilterActive = false; activeKpiFilterType = null; currentPage = 1; renderUI();
        });
        
        [DOMElements.searchInput, DOMElements.departmentFilter].forEach(el => {
            el.addEventListener(el.tagName === 'INPUT' ? 'input' : 'change', () => { 
                isMonthFilterActive = false;
                DOMElements.monthFilterButtons.forEach(b => b.classList.remove('active'));
                activeKpiFilterType = null; currentPage = 1; renderUI(); 
            });
        });
        
        const dateInputs = [DOMElements.startDateInput, DOMElements.endDateInput];
        dateInputs.forEach(input => {
            input._flatpickr.config.onClose.push(() => {
                isMonthFilterActive = false;
                DOMElements.monthFilterButtons.forEach(b => b.classList.remove('active'));
                renderUI();
            });
        });


        DOMElements.monthFilterButtons.forEach(btn => {
            if(btn.id !== 'reset-all-filters-btn') {
                btn.onclick = () => {
                     DOMElements.monthFilterButtons.forEach(b => b.classList.remove('active'));
                     btn.classList.add('active');
                     isMonthFilterActive = true;
                     const type = btn.id === 'filter-current-month' ? 'current' : 'next';
                     const today = new Date();
                     let year = today.getFullYear(), month = today.getMonth();
                     if (type === 'next') { if (++month > 11) { month = 0; year++; } }
                     startDatePicker.setDate(new Date(year, month, 1), false);
                     endDatePicker.setDate(new Date(year, month + 1, 0), false);
                     renderUI();
                };
            }
        });

        DOMElements.kpiCardsContainer.addEventListener('click', (e) => {
            const card = e.target.closest('.kpi-card');
            if (!card) return;
            const kpiType = card.dataset.kpiType;
            activeKpiFilterType = activeKpiFilterType === kpiType ? null : kpiType;
            currentPage = 1;
            renderUI();
            document.querySelectorAll('.kpi-card').forEach(c => c.classList.remove('kpi-active-filter'));
            if(activeKpiFilterType) card.classList.add('kpi-active-filter');
        });

        document.querySelector('.sidebar-nav').addEventListener('click', (e) => {
            e.preventDefault();
            const navItem = e.target.closest('.nav-item');
            if (!navItem || navItem.classList.contains('active')) return;
            if (navItem.id === 'admin-nav-item' && !isAdmin) { showModal(DOMElements.passwordModal); return; }
            document.querySelectorAll('.sidebar-nav .nav-item').forEach(item => item.classList.remove('active'));
            navItem.classList.add('active');
            document.querySelectorAll('.view').forEach(view => view.classList.remove('active'));
            document.getElementById(navItem.dataset.view).classList.add('active');
            renderUI();
        });

        // Modals & Admin
        DOMElements.passwordForm.addEventListener('submit', handlePasswordSubmit);
        document.querySelectorAll('.modal .close-button, #confirm-cancel-btn').forEach(btn => btn.addEventListener('click', () => hideModal(btn.closest('.modal'))));
        window.addEventListener('click', (e) => { 
            if (e.target.classList.contains('modal')) hideModal(e.target);
            if (!e.target.closest('.notifications-container')) {
                DOMElements.notificationsDropdown.classList.remove('show');
            }
        });
        document.getElementById('admin-add-new-btn').onclick = openFormForAdd;
        DOMElements.adminSearchInput.oninput = (e) => populateAdminTable(e.target.value);
        DOMElements.reportForm.addEventListener('submit', handleFormSubmit);
        DOMElements.submissionForm.addEventListener('submit', handleReportSubmission);
        document.getElementById('report-recurrence-type').onchange = updateRecurrenceUI;
        
        DOMElements.analyticsTabs.forEach(tab => {
            tab.addEventListener('click', () => {
                DOMElements.analyticsTabs.forEach(el => el.classList.remove('active'));
                tab.classList.add('active');
                const targetContent = document.getElementById(tab.dataset.tab);
                const allContent = document.querySelectorAll('#analytics-section .tab-content');
                allContent.forEach(content => content.classList.remove('active'));
                targetContent.classList.add('active');
            });
        });

        DOMElements.adminTabs.forEach(tab => {
            tab.addEventListener('click', () => {
                DOMElements.adminTabs.forEach(el => el.classList.remove('active'));
                tab.classList.add('active');
                const targetContent = document.getElementById(tab.dataset.tab);
                const allContent = document.querySelectorAll('#admin-section .tab-content');
                allContent.forEach(content => content.classList.remove('active'));
                targetContent.classList.add('active');
            });
        });
        DOMElements.addUserDeptBtn.addEventListener('click', handleAddUserLink);
        
        // Notifications
        const populateNotificationsDropdown = () => {
            const list = DOMElements.notificationsList;
            list.innerHTML = '';
            const today = getToday();
            const alertReports = allReports.filter(r => {
                const status = getReportStatus(r, today);
                return status.class === 'status-due-today' || status.class === 'status-due-soon';
            }).sort((a,b) => new Date(a.dueDate) - new Date(b.dueDate));

            if (alertReports.length === 0) {
                list.innerHTML = '<li class="no-notifications">لا توجد تنبيهات حالية.</li>';
            } else {
                alertReports.forEach(report => {
                    const statusInfo = getReportStatus(report, today);
                    const item = document.createElement('li');
                    item.onclick = () => {
                        window.showReportDetails(report.id);
                        DOMElements.notificationsDropdown.classList.remove('show');
                    };
                    item.innerHTML = `
                        <span class="notification-details">${report.department} | ${report.title}</span>
                        <span class="notification-status-tag ${statusInfo.class}">${statusInfo.text}</span>
                    `;
                    list.appendChild(item);
                });
            }
        };
        DOMElements.notificationsBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            const isShown = DOMElements.notificationsDropdown.classList.toggle('show');
            if (isShown) populateNotificationsDropdown();
        });
        
        // UI Toggles
        DOMElements.themeToggle.addEventListener('change', () => {
            DOMElements.body.classList.toggle('dark-mode');
            localStorage.setItem('theme', DOMElements.body.classList.contains('dark-mode') ? 'dark' : 'light');
            renderUI();
        });
        DOMElements.viewCompactBtn.addEventListener('click', () => {
            DOMElements.reportsTable.classList.replace('comfortable-view', 'compact-view');
            DOMElements.viewCompactBtn.classList.add('active');
            DOMElements.viewComfortableBtn.classList.remove('active');
        });
        DOMElements.viewComfortableBtn.addEventListener('click', () => {
            DOMElements.reportsTable.classList.replace('compact-view', 'comfortable-view');
            DOMElements.viewComfortableBtn.classList.add('active');
            DOMElements.viewCompactBtn.classList.remove('active');
        });
    };

    // --- Init ---
    const flatpickrConfig = { locale: "ar", dateFormat: "Y-m-d" };
    startDatePicker = flatpickr("#start-date", { ...flatpickrConfig, onChange: (d, str) => { if(str) endDatePicker.set('minDate', d[0]); } });
    endDatePicker = flatpickr("#end-date", { ...flatpickrConfig, onChange: (d, str) => { if(str) startDatePicker.set('maxDate', d[0]); } });
    flatpickr("#report-single-dueDate", flatpickrConfig);
    flatpickr("#report-startDate", flatpickrConfig);
    flatpickr("#report-endDate", flatpickrConfig);

    if (localStorage.getItem('theme') === 'dark') {
        DOMElements.themeToggle.checked = true;
        DOMElements.body.classList.add('dark-mode');
    }
    
    const savedOrder = localStorage.getItem('kpiOrder');
    if (savedOrder) {
        JSON.parse(savedOrder).forEach(widgetId => {
            const widget = DOMElements.kpiCardsContainer.querySelector(`[data-widget-id='${widgetId}']`);
            if (widget) DOMElements.kpiCardsContainer.appendChild(widget);
        });
    }
    kpiSortable = new Sortable(DOMElements.kpiCardsContainer, {
        animation: 150, ghostClass: 'sortable-ghost',
        onEnd: () => localStorage.setItem('kpiOrder', JSON.stringify([...DOMElements.kpiCardsContainer.children].map(el => el.dataset.widgetId)))
    });

    setupEventListeners();
    initializeFirebaseListeners();
    
    // --- Global Functions ---
    window.sendEmailById = (reportId) => {
        const report = allReports.find(r => r.id === reportId);
        if (!report) return;
        const subject = `تذكير بخصوص تقرير: ${report.title}`;
        const body = `السلام عليكم،\n\nهذا تذكير بخصوص تقرير "${report.title}" المستحق بتاريخ ${report.dueDate}.\n\nمع وافر التحية والتقدير.`;
        window.location.href = `mailto:${recipientEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    };
    
    window.downloadICSById = (reportId) => {
        const report = allReports.find(r => r.id === reportId);
        if (!report) return;
        const formatDate = (date) => date.toISOString().replace(/[-:.]/g, '').slice(0, 15) + 'Z';
        const icsContent = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//AUR//Report Dashboard//EN', 'BEGIN:VEVENT', `UID:report-${report.id}@aur.com.sa`, `DTSTAMP:${formatDate(new Date())}`, `DTSTART;VALUE=DATE:${report.dueDate.replace(/-/g, '')}`, `SUMMARY:تذكير بتقرير: ${report.title}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
        const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = `تذكير-${report.title.replace(/[\s/]+/g, '_')}.ics`;
        document.body.appendChild(link); link.click(); document.body.removeChild(link);
    };

    // --- Charting Functions ---
    function getChartOptions() {
        const isDarkMode = DOMElements.body.classList.contains('dark-mode');
        const gridColor = isDarkMode ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.1)';
        const textColor = isDarkMode ? '#f8f9fa' : '#212529';
        return { 
            responsive: true, maintainAspectRatio: false, 
            plugins: { legend: { position: 'bottom', labels: { font: { family: "'Cairo', sans-serif" }, color: textColor } } },
            scales: { y: { ticks: { color: textColor, stepSize: 1 }, grid: { color: gridColor } }, x: { ticks: { color: textColor }, grid: { color: gridColor } } }
        };
    }

    function renderAnalyticsCharts(data) {
        const departmentCounts = data.reduce((acc, r) => ({ ...acc, [r.department]: (acc[r.department] || 0) + 1 }), {});
        const frequencyCounts = data.reduce((acc, r) => ({ ...acc, [r.frequency]: (acc[r.frequency] || 0) + 1 }), {});
        
        if (chartInstances.department) chartInstances.department.destroy();
        chartInstances.department = new Chart(DOMElements.departmentChartEl, { 
            type: 'pie', 
            data: { labels: Object.keys(departmentCounts), datasets: [{ data: Object.values(departmentCounts), backgroundColor: ['#C89638', '#bd9a5f', '#AEC6CF', '#E67E22', '#5cb85c', '#5bc0de', '#95A5A6', '#2C3E50'] }] }, 
            options: getChartOptions()
        });
        
        if (chartInstances.frequency) chartInstances.frequency.destroy();
        chartInstances.frequency = new Chart(DOMElements.frequencyChartEl, { 
            type: 'bar', 
            data: { labels: Object.keys(frequencyCounts), datasets: [{ label: 'التقارير', data: Object.values(frequencyCounts), backgroundColor: 'rgba(200, 150, 56, 0.8)' }] }, 
            options: getChartOptions()
        });
    }

    function renderPerformanceCharts(data, today) {
        const onTimeData = {};
        const overallStatus = { 'أنجز في الوقت': 0, 'أنجز متأخراً': 0, 'متأخر': 0, 'قادم': 0 };
        
        data.forEach(report => {
            if (!onTimeData[report.department]) onTimeData[report.department] = { onTime: 0, overdue: 0 };
            const status = getReportStatus(report, today);
            
            if (status.text === 'أنجز في الوقت') {
                overallStatus['أنجز في الوقت']++;
                onTimeData[report.department].onTime++; 
            } else if (status.text === 'أنجز متأخراً') {
                overallStatus['أنجز متأخراً']++;
                onTimeData[report.department].overdue++;
            } else if (status.text === 'متأخر') {
                overallStatus['متأخر']++;
                onTimeData[report.department].overdue++;
            } else {
                overallStatus['قادم']++;
            }
        });

        const onTimeLabels = Object.keys(onTimeData);
        const onTimeDataset = onTimeLabels.map(dept => {
            const total = onTimeData[dept].onTime + onTimeData[dept].overdue;
            return total > 0 ? (onTimeData[dept].onTime / total) * 100 : 0;
        });

        if (chartInstances.onTime) chartInstances.onTime.destroy();
        chartInstances.onTime = new Chart(DOMElements.onTimeChartEl, {
            type: 'bar',
            data: { labels: onTimeLabels, datasets: [{ label: 'نسبة الإنجاز في الوقت المحدد (%)', data: onTimeDataset, backgroundColor: '#27ae60' }] },
            options: getChartOptions()
        });

        if (chartInstances.overallStatus) chartInstances.overallStatus.destroy();
        chartInstances.overallStatus = new Chart(DOMElements.overallStatusChartEl, {
            type: 'doughnut',
            data: { 
                labels: Object.keys(overallStatus), 
                datasets: [{ data: Object.values(overallStatus), backgroundColor: ['#28a745', '#f39c12', '#dc3545', '#3498db'] }] 
            },
            options: getChartOptions()
        });
    }

    function renderFullCalendar(data, today) {
        const events = data.map(report => ({
            id: report.id,
            title: report.title,
            start: report.dueDate,
            allDay: true,
            extendedProps: { reportId: report.id },
            className: getReportStatus(report, today).class,
        }));

        if (calendarInstance) calendarInstance.destroy();
        calendarInstance = new FullCalendar.Calendar(DOMElements.calendarEl, {
            locale: 'ar',
            headerToolbar: { right: 'prev,next today', center: 'title', left: 'dayGridMonth,timeGridWeek' },
            initialView: 'dayGridMonth',
            height: 'auto',
            events: events,
            eventClick: (info) => window.showReportDetails(info.event.id),
            eventDidMount: (info) => { info.el.style.cursor = 'pointer'; }
        });
        calendarInstance.render();
    }
});
