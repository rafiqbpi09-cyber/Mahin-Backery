/* ========================================
   Customers Module + Ledger
   ======================================== */

const Customers = {
    editingId: null,

    init() {
        this.bindEvents();
        this.render();
    },

    bindEvents() {
        const addBtn = document.getElementById('btnAddCustomer');
        if (addBtn) addBtn.addEventListener('click', () => this.openModal());

        const form = document.getElementById('customerForm');
        if (form) form.addEventListener('submit', (e) => this.save(e));

        const search = document.getElementById('customerSearch');
        if (search) search.addEventListener('input', () => this.render());

        const dueFilter = document.getElementById('customerDueFilter');
        if (dueFilter) dueFilter.addEventListener('change', () => this.render());

        const payForm = document.getElementById('receivePaymentForm');
        if (payForm) payForm.addEventListener('submit', (e) => this.savePayment(e));

        const recvMethod = document.getElementById('receivePaymentMethod');
        if (recvMethod) {
            recvMethod.addEventListener('change', () => {
                if (window.POS) POS.showPayRefFields(recvMethod.value, 'receivePayRefBox');
            });
        }

        document.getElementById('btnAdvanceList')?.addEventListener('click', () => this.showAdvanceList());
        document.getElementById('custAdvanceStatCard')?.addEventListener('click', () => this.showAdvanceList());
    },

    getAll() {
        return Storage.getArray(Storage.KEYS.CUSTOMERS);
    },

    getById(id) {
        return this.getAll().find(c => c.id === id);
    },

    /**
     * Rebuild each customer's due from sales (fixes missing due display)
     * due = sum of open sale.dueAmount for that customer
     * (keeps advance as stored)
     */
    syncDuesFromSales() {
        const sales = Storage.getArray(Storage.KEYS.SALES);
        let customers = this.getAll();
        let changed = false;

        // Sum due by customerId from sales (string keys avoid id type mismatch)
        const dueByCust = {};
        sales.forEach(s => {
            if (!s.customerId) return;
            const d = Number(s.dueAmount) || 0;
            if (d <= 0) return;
            const key = String(s.customerId);
            dueByCust[key] = (dueByCust[key] || 0) + d;
        });

        customers = customers.map(c => {
            const calcDue = dueByCust[String(c.id)] || 0;
            const prev = Number(c.due) || 0;
            // Prefer sales-based due when sales say there is due, or when stored due is 0 but sales have due
            if (Math.abs(prev - calcDue) > 0.001) {
                changed = true;
                return { ...c, due: calcDue };
            }
            return c;
        });

        if (changed) {
            Storage.saveData(Storage.KEYS.CUSTOMERS, customers);
        }
        return customers;
    },

    openModal(customer = null) {
        this.editingId = customer ? customer.id : null;
        const title = document.getElementById('customerModalTitle');
        if (title) {
            title.textContent = customer
                ? (window.i18n ? i18n.t('editCustomer') || 'Edit Customer' : 'Edit Customer')
                : (window.i18n ? i18n.t('addCustomer') || 'Add Customer' : 'Add Customer');
        }

        document.getElementById('customerForm').reset();
        document.getElementById('customerFormError').classList.remove('show');
        document.getElementById('customerId').value = customer ? customer.id : '';
        document.getElementById('customerName').value = customer ? customer.name : '';
        document.getElementById('customerMobile').value = customer ? (customer.mobile || '') : '';
        document.getElementById('customerAddress').value = customer ? (customer.address || '') : '';

        document.getElementById('customerModal').classList.add('active');
        document.getElementById('customerName').focus();
    },

    save(e) {
        e.preventDefault();
        const error = document.getElementById('customerFormError');
        const name = document.getElementById('customerName').value.trim();
        const mobile = document.getElementById('customerMobile').value.trim();
        const address = document.getElementById('customerAddress').value.trim();

        if (!name) {
            error.textContent = 'Customer name is required';
            error.classList.add('show');
            return;
        }

        let customers = this.getAll();

        if (this.editingId) {
            const idx = customers.findIndex(c => c.id === this.editingId);
            if (idx !== -1) {
                customers[idx] = {
                    ...customers[idx],
                    name, mobile, address,
                    updatedAt: new Date().toISOString()
                };
            }
            showToast('Customer updated', 'success');
        } else {
            customers.push({
                id: Storage.generateId('cust'),
                name, mobile, address,
                totalPurchase: 0,
                paid: 0,
                due: 0,
                lastPurchaseDate: null,
                payments: [],
                createdAt: new Date().toISOString()
            });
            showToast('Customer added', 'success');
        }

        Storage.saveData(Storage.KEYS.CUSTOMERS, customers);
        document.getElementById('customerModal').classList.remove('active');
        this.render();
        if (window.POS) POS.loadCustomers();
        if (window.Dashboard) Dashboard.update();
    },

    confirmDelete(id) {
        const cust = this.getById(id);
        if (!cust) return;

        const sales = Storage.getArray(Storage.KEYS.SALES);
        const used = sales.filter(s => s.customerId === id).length;

        const msg = document.getElementById('confirmMessage');
        msg.textContent = used > 0
            ? `This customer has ${used} sale(s). Delete anyway?`
            : `Delete customer "${cust.name}"?`;

        Categories.deleteCallback = () => {
            let customers = this.getAll().filter(c => c.id !== id);
            Storage.saveData(Storage.KEYS.CUSTOMERS, customers);
            showToast('Customer deleted', 'success');
            this.render();
            if (window.POS) POS.loadCustomers();
            if (window.Dashboard) Dashboard.update();
        };
        document.getElementById('confirmModal').classList.add('active');
    },

    currentLedgerId: null,

    openLedger(id) {
        const cust = this.getById(id);
        if (!cust) return;
        this.currentLedgerId = id;

        const sales = Storage.getArray(Storage.KEYS.SALES)
            .filter(s => s.customerId === id)
            .sort((a, b) => new Date(b.date) - new Date(a.date));

        const payments = (cust.payments || []).slice().sort((a, b) => new Date(b.date) - new Date(a.date));

        const totalPurchase = Number(cust.totalPurchase) || 0;
        const totalPaid = Number(cust.paid) || 0;
        const due = Number(cust.due) || 0;
        const advance = Number(cust.advance) || 0;
        const settings = Storage.initSettings();

        const title = document.getElementById('customerLedgerTitle');
        if (title) title.textContent = `Customer Summary — ${cust.name}`;

        let salesRows = sales.length === 0
            ? '<tr><td colspan="5" style="text-align:center;color:var(--text-muted)">No sales yet</td></tr>'
            : sales.map(s => {
                const d = new Date(s.date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
                return `<tr>
                    <td>${escapeHtml(s.invoiceNo)}</td>
                    <td>${d}</td>
                    <td>${Storage.formatCurrency(s.grandTotal)}</td>
                    <td>${Storage.formatCurrency(s.paidAmount)}</td>
                    <td class="${(s.dueAmount || 0) > 0 ? 'text-danger' : ''}">${Storage.formatCurrency(s.dueAmount)}</td>
                </tr>`;
            }).join('');

        let payRows = payments.length === 0
            ? '<tr><td colspan="5" style="text-align:center;color:var(--text-muted)">No payments yet</td></tr>'
            : payments.map(p => {
                const d = new Date(p.date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
                const adv = Number(p.appliedToAdvance) || 0;
                const duePart = Number(p.appliedToDue) || 0;
                let typeLabel = 'Payment';
                if (p.type === 'advance' || (adv > 0 && duePart <= 0)) typeLabel = 'অগ্রিম / Advance';
                else if (p.type === 'due' || (duePart > 0 && adv <= 0)) typeLabel = 'ডিউ আদায় / Due';
                else if (p.type === 'due+advance' || (duePart > 0 && adv > 0)) typeLabel = 'ডিউ+অগ্রিম';
                return `<tr>
                    <td>${d}</td>
                    <td>${Storage.formatCurrency(p.amount)}</td>
                    <td>${typeLabel}</td>
                    <td>${escapeHtml(p.method || '—')}</td>
                    <td>${escapeHtml(p.note || '—')}</td>
                </tr>`;
            }).join('');

        document.getElementById('customerLedgerContent').innerHTML = `
            <div id="customerSummaryPrintArea">
                <div class="cust-summary-header" style="margin-bottom:16px;padding-bottom:12px;border-bottom:1px solid var(--border-light)">
                    <div style="font-weight:700;font-size:1.15rem">${escapeHtml(settings.bakeryName || 'Mahin Foods Products')}</div>
                    <div style="color:var(--text-muted);font-size:0.85rem">${escapeHtml(settings.address || '')} ${settings.phone ? '· ' + escapeHtml(settings.phone) : ''}</div>
                    <div style="margin-top:8px;font-weight:600">কাস্টমার হিসাব / Customer Statement</div>
                    <div style="font-size:0.85rem;color:var(--text-secondary)">Date: ${new Date().toLocaleDateString('en-GB')}</div>
                </div>

                <div class="cust-info-box" style="background:var(--bg-body);border-radius:12px;padding:14px 16px;margin-bottom:16px;border:1px solid var(--border-light)">
                    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:0.92rem">
                        <div><strong>Name:</strong> ${escapeHtml(cust.name)}</div>
                        <div><strong>Mobile:</strong> ${escapeHtml(cust.mobile) || '—'}</div>
                        <div style="grid-column:1/-1"><strong>Address:</strong> ${escapeHtml(cust.address) || '—'}</div>
                    </div>
                </div>

                <h3 style="font-size:1rem;margin-bottom:10px">📊 Account Summary / হিসাব সামারি</h3>
                <div class="table-responsive" style="margin-bottom:20px">
                    <table class="data-table cust-summary-table">
                        <tbody>
                            <tr>
                                <td><strong>মোট প্রোডাক্ট / Total Purchase</strong></td>
                                <td style="text-align:right;font-weight:700">${Storage.formatCurrency(totalPurchase)}</td>
                            </tr>
                            <tr>
                                <td><strong>মোট পরিশোধ / Total Paid</strong></td>
                                <td style="text-align:right;font-weight:700">${Storage.formatCurrency(totalPaid)}</td>
                            </tr>
                            <tr style="background:rgba(220,53,69,0.08)">
                                <td><strong>বকেয়া / Due</strong></td>
                                <td style="text-align:right;font-weight:700;color:var(--danger)">${Storage.formatCurrency(due)}</td>
                            </tr>
                            <tr style="background:rgba(42,157,106,0.1)">
                                <td><strong>অগ্রিম / Advance</strong></td>
                                <td style="text-align:right;font-weight:700;color:var(--success)">${Storage.formatCurrency(advance)}</td>
                            </tr>
                            <tr>
                                <td><strong>নেট ব্যালেন্স / Net Balance</strong>
                                    <div style="font-size:0.75rem;color:var(--text-muted);font-weight:400">${due > 0 ? '(কাস্টমারের কাছে পাওনা)' : advance > 0 ? '(কাস্টমারের জমা)' : '(সমন্বিত)'}</div>
                                </td>
                                <td style="text-align:right;font-weight:700;font-size:1.1rem">
                                    ${due > 0 ? Storage.formatCurrency(due) + ' Due' : advance > 0 ? Storage.formatCurrency(advance) + ' Advance' : Storage.formatCurrency(0)}
                                </td>
                            </tr>
                        </tbody>
                    </table>
                </div>

                <h3 style="font-size:1rem;margin-bottom:10px">Sales / বিক্রয় তালিকা (${sales.length})</h3>
                <div class="table-responsive" style="margin-bottom:20px">
                    <table class="data-table">
                        <thead><tr><th>Invoice</th><th>Date</th><th>Total</th><th>Paid</th><th>Due</th></tr></thead>
                        <tbody>${salesRows}</tbody>
                    </table>
                </div>

                <h3 style="font-size:1rem;margin-bottom:10px">Payments / পেমেন্ট (${payments.length})</h3>
                <div class="table-responsive">
                    <table class="data-table">
                        <thead><tr><th>Date</th><th>Amount</th><th>Type</th><th>Method</th><th>Note</th></tr></thead>
                        <tbody>${payRows}</tbody>
                    </table>
                </div>
            </div>
        `;

        document.getElementById('customerLedgerModal').classList.add('active');
    },

    getSummaryData(id) {
        const cust = this.getById(id);
        if (!cust) return null;
        const sales = Storage.getArray(Storage.KEYS.SALES).filter(s => s.customerId === id);
        const payments = cust.payments || [];
        return {
            cust,
            sales,
            payments,
            totalPurchase: Number(cust.totalPurchase) || 0,
            totalPaid: Number(cust.paid) || 0,
            due: Number(cust.due) || 0,
            advance: Number(cust.advance) || 0,
            settings: Storage.initSettings()
        };
    },

    printSummary() {
        const id = this.currentLedgerId;
        if (!id) return;
        const area = document.getElementById('customerSummaryPrintArea');
        if (!area) return;
        const w = window.open('', '_blank', 'width=800,height=900');
        w.document.write(`<!DOCTYPE html><html><head><title>Customer Statement</title>
            <style>
                body{font-family:system-ui,sans-serif;padding:24px;color:#222}
                table{width:100%;border-collapse:collapse;margin:12px 0}
                th,td{border:1px solid #ddd;padding:8px 10px;text-align:left;font-size:13px}
                th{background:#f5f0eb}
                h3{margin:18px 0 8px;font-size:15px}
                .text-danger{color:#c0392b}
                @media print{body{padding:0}}
            </style></head><body>${area.innerHTML}
            <script>window.onload=function(){window.print();}</script>
            </body></html>`);
        w.document.close();
    },

    exportPDF() {
        // Browser print → Save as PDF
        this.printSummary();
        showToast('Print dialog → Destination: Save as PDF', 'success');
    },

    exportExcel() {
        const id = this.currentLedgerId;
        const data = this.getSummaryData(id);
        if (!data) return;
        const { cust, sales, payments, totalPurchase, totalPaid, due, advance, settings } = data;

        const lines = [];
        lines.push(['Customer Statement']);
        lines.push([settings.bakeryName || 'Mahin Foods Products']);
        lines.push(['Date', new Date().toLocaleDateString('en-GB')]);
        lines.push([]);
        lines.push(['Customer Name', cust.name]);
        lines.push(['Mobile', cust.mobile || '']);
        lines.push(['Address', cust.address || '']);
        lines.push([]);
        lines.push(['ACCOUNT SUMMARY']);
        lines.push(['Total Purchase', totalPurchase]);
        lines.push(['Total Paid', totalPaid]);
        lines.push(['Due', due]);
        lines.push(['Advance', advance]);
        lines.push(['Net', due > 0 ? due + ' Due' : advance > 0 ? advance + ' Advance' : 0]);
        lines.push([]);
        lines.push(['SALES']);
        lines.push(['Invoice', 'Date', 'Total', 'Paid', 'Due']);
        sales.forEach(s => {
            lines.push([
                s.invoiceNo,
                s.date ? new Date(s.date).toLocaleDateString('en-GB') : '',
                s.grandTotal || 0,
                s.paidAmount || 0,
                s.dueAmount || 0
            ]);
        });
        lines.push([]);
        lines.push(['PAYMENTS']);
        lines.push(['Date', 'Amount', 'Method', 'Note']);
        payments.forEach(p => {
            lines.push([
                p.date ? new Date(p.date).toLocaleDateString('en-GB') : '',
                p.amount || 0,
                p.method || '',
                p.note || ''
            ]);
        });

        // CSV (Excel opens fine)
        const csv = lines.map(row =>
            row.map(cell => {
                const s = String(cell ?? '');
                if (s.includes(',') || s.includes('"') || s.includes('\n')) {
                    return '"' + s.replace(/"/g, '""') + '"';
                }
                return s;
            }).join(',')
        ).join('\n');

        const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Customer_${(cust.name || 'statement').replace(/\s+/g, '_')}_${Storage.getToday()}.csv`;
        a.click();
        URL.revokeObjectURL(url);
        showToast('Excel/CSV downloaded', 'success');
    },

    openReceivePayment(id) {
        // Sync due from open memos first
        this.syncDuesFromSales();
        const cust = this.getById(id);
        if (!cust) {
            showToast('Customer not found', 'error');
            return;
        }

        const due = Number(cust.due) || 0;
        const isBn = (window.i18n ? i18n.getCurrentLang() : 'bn') === 'bn';

        document.getElementById('receiveCustomerId').value = id;
        document.getElementById('receiveCustomerInfo').textContent =
            `${cust.name || ''}${cust.mobile ? ' · ' + cust.mobile : ''} | ${isBn ? 'বাকি' : 'Due'}: ${Storage.formatCurrency(due)}`;
        document.getElementById('receiveCurrentDue').value = Storage.formatCurrency(due);
        // Prefill full due so one click can clear balance
        const amtInput = document.getElementById('receiveAmount');
        if (amtInput) {
            amtInput.value = due > 0 ? due : '';
            amtInput.min = '0.01';
        }
        document.getElementById('receiveNote').value = '';
        document.getElementById('receivePaymentError').classList.remove('show');
        const methodSel = document.getElementById('receivePaymentMethod');
        if (methodSel) methodSel.value = 'Cash';
        ['recvRefCashBy', 'recvRefBkashNo', 'recvRefBkashTrx', 'recvRefNagadNo', 'recvRefNagadTrx',
            'recvRefCardLast4', 'recvRefCardAuth', 'recvRefOther'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.value = '';
        });
        if (window.POS) POS.showPayRefFields('Cash', 'receivePayRefBox');

        // Modal title — due collect vs pure advance
        const title = document.querySelector('#receivePaymentModal .modal-header h2');
        if (title) {
            title.textContent = due > 0
                ? (isBn ? 'ডিউ আদায়' : 'Collect Due')
                : (isBn ? 'অগ্রিম সংগ্রহ' : 'Collect Advance');
        }

        document.getElementById('receivePaymentModal').classList.add('active');
        if (amtInput) {
            amtInput.focus();
            if (due > 0) amtInput.select();
        }
    },

    /**
     * Full advance list + payment history
     */
    showAdvanceList() {
        const isBn = (window.i18n ? i18n.getCurrentLang() : 'bn') === 'bn';
        const fmt = (n) => Storage.formatCurrency(n);
        const customers = this.getAll()
            .filter(c => (Number(c.advance) || 0) > 0)
            .sort((a, b) => (Number(b.advance) || 0) - (Number(a.advance) || 0));

        // All advance-related payments across customers
        const advPayments = [];
        this.getAll().forEach(c => {
            (c.payments || []).forEach(p => {
                const advAmt = Number(p.appliedToAdvance != null ? p.appliedToAdvance : (
                    (p.type === 'advance') ? p.amount :
                    (p.type === 'due+advance') ? Math.max(0, (Number(p.amount) || 0) - (Number(p.appliedToDue) || 0)) : 0
                ));
                // Also treat old payments with no type but note, or when remaining due was 0 and amount stored
                if (advAmt > 0 || p.type === 'advance' || p.type === 'due+advance') {
                    advPayments.push({
                        ...p,
                        customerId: c.id,
                        customerName: c.name,
                        customerMobile: c.mobile,
                        advAmount: advAmt > 0 ? advAmt : (Number(p.amount) || 0)
                    });
                }
            });
        });
        advPayments.sort((a, b) => new Date(b.date) - new Date(a.date));

        const totalAdv = customers.reduce((s, c) => s + (Number(c.advance) || 0), 0);

        let modal = document.getElementById('advanceListModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'advanceListModal';
            modal.className = 'modal-overlay';
            modal.innerHTML = `
                <div class="modal modal-lg">
                    <div class="modal-header">
                        <h2 id="advanceListTitle">${isBn ? 'অগ্রিম লিস্ট' : 'Advance List'}</h2>
                        <button class="modal-close" type="button" id="advanceListClose"><i class="fas fa-times"></i></button>
                    </div>
                    <div class="modal-body" id="advanceListBody"></div>
                    <div class="modal-footer">
                        <button type="button" class="btn btn-secondary" id="advanceListCloseBtn">${isBn ? 'বন্ধ' : 'Close'}</button>
                    </div>
                </div>`;
            document.body.appendChild(modal);
            const close = () => modal.classList.remove('active');
            modal.querySelector('#advanceListClose')?.addEventListener('click', close);
            modal.querySelector('#advanceListCloseBtn')?.addEventListener('click', close);
            modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
        }

        modal.querySelector('#advanceListTitle').textContent = isBn ? 'অগ্রিম লিস্ট' : 'Advance List';
        const body = modal.querySelector('#advanceListBody');

        let html = `
            <div class="mini-stats" style="margin-bottom:16px">
                <div class="mini-stat">
                    <span class="mini-stat-label">${isBn ? 'অগ্রিম কাস্টমার' : 'Customers'}</span>
                    <span class="mini-stat-value">${customers.length}</span>
                </div>
                <div class="mini-stat">
                    <span class="mini-stat-label">${isBn ? 'মোট অগ্রিম' : 'Total Advance'}</span>
                    <span class="mini-stat-value" style="color:var(--success)">${fmt(totalAdv)}</span>
                </div>
                <div class="mini-stat">
                    <span class="mini-stat-label">${isBn ? 'অগ্রিম লেনদেন' : 'Advance Txns'}</span>
                    <span class="mini-stat-value">${advPayments.length}</span>
                </div>
            </div>
            <h4 style="margin:0 0 8px;font-size:0.95rem">${isBn ? 'কাস্টমার অনুযায়ী অগ্রিম ব্যালান্স' : 'Advance by Customer'}</h4>
        `;

        if (!customers.length) {
            html += `<p style="color:var(--text-muted);padding:12px 0">${isBn ? 'কোনো অগ্রিম ব্যালান্স নেই' : 'No advance balances'}</p>`;
        } else {
            html += `<div class="table-responsive"><table class="data-table">
                <thead><tr>
                    <th>#</th>
                    <th>${isBn ? 'কাস্টমার' : 'Customer'}</th>
                    <th>${isBn ? 'মোবাইল' : 'Mobile'}</th>
                    <th style="text-align:right">${isBn ? 'অগ্রিম' : 'Advance'}</th>
                    <th></th>
                </tr></thead><tbody>
                ${customers.map((c, i) => `
                    <tr>
                        <td>${i + 1}</td>
                        <td><strong>${escapeHtml(c.name || '')}</strong></td>
                        <td>${escapeHtml(c.mobile || '—')}</td>
                        <td style="text-align:right;color:var(--success);font-weight:700">${fmt(c.advance)}</td>
                        <td>
                            <button type="button" class="btn btn-sm btn-primary adv-collect-btn" data-id="${c.id}">
                                <i class="fas fa-plus"></i> ${isBn ? 'আরও অগ্রিম' : 'Add Advance'}
                            </button>
                            <button type="button" class="btn btn-sm btn-secondary adv-ledger-btn" data-id="${c.id}">
                                <i class="fas fa-book"></i>
                            </button>
                        </td>
                    </tr>`).join('')}
                <tr style="background:var(--bg-body)">
                    <td colspan="3" style="text-align:right;font-weight:700">${isBn ? 'মোট' : 'Total'}</td>
                    <td style="text-align:right;color:var(--success);font-weight:700">${fmt(totalAdv)}</td>
                    <td></td>
                </tr>
                </tbody></table></div>`;
        }

        html += `<h4 style="margin:20px 0 8px;font-size:0.95rem">${isBn ? 'অগ্রিম সংগ্রহের হিস্ট্রি' : 'Advance Collection History'}</h4>`;
        if (!advPayments.length) {
            html += `<p style="color:var(--text-muted);padding:12px 0">${isBn ? 'এখনও কোনো অগ্রিম লেনদেন নেই। কাস্টমার থেকে টাকা নিলে এখানে দেখাবে।' : 'No advance transactions yet.'}</p>`;
        } else {
            html += `<div class="table-responsive"><table class="data-table">
                <thead><tr>
                    <th>${isBn ? 'তারিখ' : 'Date'}</th>
                    <th>${isBn ? 'কাস্টমার' : 'Customer'}</th>
                    <th style="text-align:right">${isBn ? 'অগ্রিম' : 'Advance'}</th>
                    <th>${isBn ? 'মেথড' : 'Method'}</th>
                    <th>${isBn ? 'নোট' : 'Note'}</th>
                </tr></thead><tbody>
                ${advPayments.map(p => {
                    const d = p.date ? new Date(p.date).toLocaleString(isBn ? 'bn-BD' : 'en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
                    return `<tr>
                        <td>${d}</td>
                        <td>${escapeHtml(p.customerName || '')}${p.customerMobile ? ' · ' + escapeHtml(p.customerMobile) : ''}</td>
                        <td style="text-align:right;color:var(--success);font-weight:600">${fmt(p.advAmount)}</td>
                        <td>${escapeHtml(p.method || '—')}</td>
                        <td>${escapeHtml(p.note || '—')}</td>
                    </tr>`;
                }).join('')}
                </tbody></table></div>`;
        }

        body.innerHTML = html;
        body.querySelectorAll('.adv-collect-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                modal.classList.remove('active');
                this.openReceivePayment(btn.getAttribute('data-id'));
            });
        });
        body.querySelectorAll('.adv-ledger-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                modal.classList.remove('active');
                this.openLedger(btn.getAttribute('data-id'));
            });
        });
        modal.classList.add('active');
    },

    savePayment(e) {
        e.preventDefault();
        const error = document.getElementById('receivePaymentError');
        const customerId = document.getElementById('receiveCustomerId').value;
        const amount = parseFloat(document.getElementById('receiveAmount').value) || 0;
        const method = document.getElementById('receivePaymentMethod')?.value || 'Cash';
        const note = document.getElementById('receiveNote')?.value.trim() || '';
        const isBn = (window.i18n ? i18n.getCurrentLang() : 'bn') === 'bn';

        if (!customerId) {
            error.textContent = isBn ? 'কাস্টমার সিলেক্ট করুন' : 'Select a customer';
            error.classList.add('show');
            return;
        }

        // Sync before applying payment
        this.syncDuesFromSales();

        let customers = this.getAll();
        const idx = customers.findIndex(c => String(c.id) === String(customerId));
        if (idx === -1) {
            error.textContent = isBn ? 'কাস্টমার পাওয়া যায়নি' : 'Customer not found';
            error.classList.add('show');
            return;
        }

        if (amount <= 0) {
            error.textContent = isBn ? 'সঠিক পরিমাণ লিখুন' : 'Enter a valid amount';
            error.classList.add('show');
            return;
        }

        const previousDue = Number(customers[idx].due) || 0;
        const previousAdvance = Number(customers[idx].advance) || 0;
        let due = previousDue;
        let advance = previousAdvance;
        const appliedToDue = Math.min(amount, due);
        const appliedToAdvance = Math.max(0, amount - appliedToDue);
        due = Math.max(0, due - appliedToDue);
        advance = Math.max(0, advance + appliedToAdvance);
        customers[idx].paid = (Number(customers[idx].paid) || 0) + amount;
        customers[idx].due = due;
        customers[idx].advance = advance;

        let payType = 'payment';
        if (appliedToDue > 0 && appliedToAdvance > 0) payType = 'due+advance';
        else if (appliedToAdvance > 0) payType = 'advance';
        else if (appliedToDue > 0) payType = 'due';

        const payRef = window.POS ? POS.collectPaymentRef('recv') : { method, summary: method };
        {
            let refMsg = '';
            if (method === 'Cash' && !payRef.receivedBy) {
                refMsg = isBn ? 'ক্যাশ গ্রহণকারীর নাম লিখুন' : 'Enter cash receiver name';
            } else if (method === 'bKash' && !payRef.trxId) {
                refMsg = isBn ? 'bKash TrxID লিখুন' : 'Enter bKash TrxID';
            } else if (method === 'Nagad' && !payRef.trxId) {
                refMsg = isBn ? 'Nagad ট্রানজেকশন নম্বর লিখুন' : 'Enter Nagad TrxID';
            } else if (method === 'Card' && (!payRef.cardLast4 || !payRef.authCode)) {
                refMsg = isBn ? 'কার্ড শেষ ৪ ডিজিট ও অ্যাপ্রুভাল কোড লিখুন' : 'Enter card last 4 + approval code';
            } else if (method === 'Other' && !payRef.otherRef) {
                refMsg = isBn ? 'অন্যান্য রেফারেন্স/তথ্য লিখুন' : 'Enter Other payment reference';
            }
            if (refMsg) {
                if (error) {
                    error.textContent = refMsg;
                    error.classList.add('show');
                } else {
                    showToast(refMsg, 'error');
                }
                return;
            }
        }
        const payment = {
            id: Storage.generateId('pay'),
            amount,
            method,
            note,
            type: payType,
            paymentRef: payRef,
            previousDue,
            previousAdvance,
            appliedToDue,
            appliedToAdvance,
            remainingDue: due,
            advanceAfter: advance,
            date: new Date().toISOString()
        };

        if (!customers[idx].payments) customers[idx].payments = [];
        customers[idx].payments.push(payment);

        // Reduce due on oldest due sales (FIFO) — must match customerId loosely
        let sales = Storage.getArray(Storage.KEYS.SALES);
        let remaining = appliedToDue;
        const dueSales = sales
            .filter(s => String(s.customerId) === String(customerId) && (Number(s.dueAmount) || 0) > 0)
            .sort((a, b) => new Date(a.date) - new Date(b.date));

        dueSales.forEach(s => {
            if (remaining <= 0) return;
            const openDue = Number(s.dueAmount) || 0;
            const pay = Math.min(remaining, openDue);
            s.paidAmount = (Number(s.paidAmount) || 0) + pay;
            s.dueAmount = Math.max(0, openDue - pay);
            s.status = s.dueAmount > 0 ? 'due' : 'paid';
            remaining -= pay;
        });

        // Write back by id so array mutations stick
        dueSales.forEach(updated => {
            const si = sales.findIndex(s => s.id === updated.id);
            if (si !== -1) sales[si] = updated;
        });

        Storage.saveData(Storage.KEYS.SALES, sales);
        Storage.saveData(Storage.KEYS.CUSTOMERS, customers);

        // Final sync: customer.due = sum of remaining sale dues
        this.syncDuesFromSales();
        const refreshed = this.getById(customerId) || customers[idx];

        document.getElementById('receivePaymentModal').classList.remove('active');
        showToast(
            isBn
                ? `ডিউ আদায় হয়েছে · বাকি ${Storage.formatCurrency(refreshed.due || 0)}`
                : `Due collected · remaining ${Storage.formatCurrency(refreshed.due || 0)}`,
            'success'
        );
        this.render();
        if (window.Dashboard) Dashboard.update();
        if (window.DueCollection) DueCollection.render();
        if (document.getElementById('dueListModal')?.classList.contains('active') && window.Dashboard?.showDueList) {
            Dashboard.showDueList();
        }
        this.showPaymentReceipt(refreshed, {
            ...payment,
            remainingDue: Number(refreshed.due) || 0
        });
    },

    showPaymentReceipt(cust, payment) {
        const settings = Storage.initSettings();
        const isBn = (window.i18n ? i18n.getCurrentLang() : 'bn') === 'bn';
        const dateStr = new Date(payment.date).toLocaleString(isBn ? 'bn-BD' : 'en-GB', {
            day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
        });

        let modal = document.getElementById('paymentReceiptModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'paymentReceiptModal';
            modal.className = 'modal-overlay';
            modal.innerHTML = `
                <div class="modal modal-lg">
                    <div class="modal-header">
                        <h2 id="payReceiptTitle">Payment Receipt</h2>
                        <div class="invoice-actions">
                            <button type="button" class="btn btn-primary btn-sm" id="btnPayReceiptPrint"><i class="fas fa-print"></i> Print</button>
                            <button type="button" class="btn btn-sm" id="btnPayReceiptWhatsApp" style="background:#25D366;color:#fff;border:none"><i class="fab fa-whatsapp"></i> WhatsApp</button>
                            <button class="modal-close" type="button" id="payReceiptClose"><i class="fas fa-times"></i></button>
                        </div>
                    </div>
                    <div class="modal-body" id="payReceiptBody"></div>
                    <div class="modal-footer">
                        <button type="button" class="btn btn-secondary" id="payReceiptCloseBtn">Close</button>
                    </div>
                </div>`;
            document.body.appendChild(modal);
            const close = () => modal.classList.remove('active');
            modal.querySelector('#payReceiptClose')?.addEventListener('click', close);
            modal.querySelector('#payReceiptCloseBtn')?.addEventListener('click', close);
            modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
        }

        modal.querySelector('#payReceiptTitle').textContent = isBn ? 'পরিশোধ রসিদ' : 'Payment Receipt';
        modal.querySelector('#btnPayReceiptPrint').innerHTML = `<i class="fas fa-print"></i> ${isBn ? 'প্রিন্ট' : 'Print'}`;
        modal.querySelector('#payReceiptCloseBtn').textContent = isBn ? 'বন্ধ' : 'Close';

        modal.querySelector('#payReceiptBody').innerHTML = `
            <div class="invoice-paper memo-paper" id="paymentReceiptPrintArea">
                <div class="memo-top-bar"></div>
                <div class="invoice-header memo-header">
                    ${settings.logo ? `<img src="${settings.logo}" alt="Logo" class="memo-logo">` : `<div class="memo-logo-icon"><i class="fas fa-bread-slice"></i></div>`}
                    <h1>${escapeHtml(settings.bakeryName || 'Mahin Foods')}</h1>
                    <p class="memo-tagline">${escapeHtml(settings.address || '')}</p>
                    <p class="memo-contact">${settings.phone ? `<span><i class="fas fa-phone"></i> ${escapeHtml(settings.phone)}</span>` : ''}</p>
                    <div class="memo-title-badge">${isBn ? 'পরিশোধ রসিদ' : 'PAYMENT RECEIPT'}</div>
                </div>
                <div class="memo-info-grid">
                    <div class="memo-info-box">
                        <div><span class="lbl">${isBn ? 'রসিদ নং' : 'Receipt No'}</span> <strong>${escapeHtml(payment.id)}</strong></div>
                        <div><span class="lbl">${isBn ? 'তারিখ' : 'Date'}</span> ${dateStr}</div>
                    </div>
                    <div class="memo-info-box right">
                        <div><span class="lbl">${isBn ? 'গ্রাহক' : 'Customer'}</span> <strong>${escapeHtml(cust.name || '')}</strong></div>
                        <div><span class="lbl">${isBn ? 'মোবাইল' : 'Mobile'}</span> ${escapeHtml(cust.mobile || '—')}</div>
                        <div><span class="memo-status memo-status-paid">${isBn ? 'পরিশোধিত' : 'RECEIVED'}</span></div>
                    </div>
                </div>
                <table class="invoice-table memo-table">
                    <thead><tr><th>${isBn ? 'বিবরণ' : 'Description'}</th><th class="r">${isBn ? 'পরিমাণ' : 'Amount'}</th></tr></thead>
                    <tbody>
                        <tr><td>${isBn ? 'আগের বাকি' : 'Previous Due'}</td><td class="r">${Storage.formatCurrency(payment.previousDue)}</td></tr>
                        <tr><td><strong>${isBn ? 'এবার পরিশোধ' : 'Payment Received'}</strong> (${escapeHtml(payment.method || 'Cash')})${(payment.paymentRef && payment.paymentRef.summary) ? `<br><small>${escapeHtml(payment.paymentRef.summary)}</small>` : ''}</td>
                            <td class="r" style="color:var(--success);font-weight:700">${Storage.formatCurrency(payment.amount)}</td></tr>
                        <tr><td>${isBn ? 'বাকি সমন্বয়' : 'Applied to Due'}</td><td class="r">${Storage.formatCurrency(payment.appliedToDue)}</td></tr>
                        ${(payment.amount - payment.appliedToDue) > 0 ? `<tr><td>${isBn ? 'অগ্রিম জমা' : 'Added to Advance'}</td><td class="r">${Storage.formatCurrency(payment.amount - payment.appliedToDue)}</td></tr>` : ''}
                        <tr><td><strong>${isBn ? 'বর্তমান বাকি' : 'Remaining Due'}</strong></td>
                            <td class="r" style="color:${payment.remainingDue > 0 ? 'var(--danger)' : 'var(--success)'};font-weight:700">${Storage.formatCurrency(payment.remainingDue)}</td></tr>
                        ${(payment.advanceAfter || 0) > 0 ? `<tr><td>${isBn ? 'বর্তমান অগ্রিম' : 'Current Advance'}</td><td class="r">${Storage.formatCurrency(payment.advanceAfter)}</td></tr>` : ''}
                    </tbody>
                </table>
                ${payment.note ? `<p style="font-size:0.85rem;color:#666;margin-top:8px"><strong>${isBn ? 'নোট' : 'Note'}:</strong> ${escapeHtml(payment.note)}</p>` : ''}
                <div class="memo-signatures">
                    <div class="sig-box"><div class="sig-line"></div><span>${isBn ? 'গ্রাহকের স্বাক্ষর' : 'Customer Signature'}</span></div>
                    <div class="sig-box"><div class="sig-line"></div><span>${isBn ? 'গ্রহণকারীর স্বাক্ষর' : 'Received By'}</span></div>
                </div>
                <div class="invoice-footer memo-footer">
                    <p>${escapeHtml(settings.invoiceFooter || (isBn ? 'ধন্যবাদ!' : 'Thank you!'))}</p>
                    <p class="memo-soft">${escapeHtml(payment.id)} · ${dateStr}</p>
                </div>
            </div>`;

        modal.querySelector('#btnPayReceiptPrint').onclick = () => this.printPaymentReceipt(payment);
        modal.querySelector('#btnPayReceiptWhatsApp').onclick = () => this.sharePaymentReceiptWhatsApp(cust, payment, settings, isBn);
        modal.classList.add('active');
    },

    printPaymentReceipt(payment) {
        const area = document.getElementById('paymentReceiptPrintArea');
        if (!area) return;
        const old = document.getElementById('payReceiptPrintFrame');
        if (old) old.remove();
        const iframe = document.createElement('iframe');
        iframe.id = 'payReceiptPrintFrame';
        iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0';
        document.body.appendChild(iframe);
        const doc = iframe.contentDocument || iframe.contentWindow.document;
        doc.open();
        doc.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${payment.id}</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}body{font-family:'Hind Siliguri',sans-serif;padding:10mm 12mm}
.memo-top-bar{height:3px;background:linear-gradient(90deg,#d4a373,#e9c46a);margin-bottom:10px}
.memo-header{text-align:center;margin-bottom:12px;padding-bottom:8px;border-bottom:2px solid #d4a373}
.memo-header h1{font-size:1.35rem}.memo-title-badge{display:inline-block;margin-top:6px;padding:2px 12px;background:#2c1810;color:#fff;font-size:0.72rem;border-radius:14px}
.memo-info-grid{display:flex;justify-content:space-between;margin-bottom:12px;font-size:0.88rem}
.memo-info-box.right{text-align:right}.lbl{color:#888;margin-right:4px}
.memo-status{display:inline-block;padding:2px 8px;border-radius:10px;font-size:0.7rem;font-weight:700;background:#e6f6ec;color:#1b7a3d}
table{width:100%;border-collapse:collapse;margin:10px 0}th{background:#f8f5f0;padding:8px;text-align:left;border-bottom:2px solid #e8dfd3}
td{padding:8px;border-bottom:1px solid #f0e9df}.r{text-align:right}
.memo-signatures{display:flex;justify-content:space-between;gap:24px;margin-top:28px}
.sig-box{flex:1;text-align:center;font-size:0.78rem;color:#888}.sig-line{border-top:1px solid #ccc;margin:0 auto 6px;width:80%;padding-top:24px}
.memo-footer{text-align:center;margin-top:16px;padding-top:12px;border-top:1px dashed #e8dfd3;font-size:0.85rem;color:#666}
@page{margin:8mm}
</style></head><body>${area.outerHTML}</body></html>`);
        doc.close();
        setTimeout(() => {
            try { iframe.contentWindow.focus(); iframe.contentWindow.print(); } catch (e) {}
            setTimeout(() => iframe.remove(), 60000);
        }, 200);
    },

    async sharePaymentReceiptWhatsApp(cust, payment, settings, isBn) {
        const btn = document.getElementById('btnPayReceiptWhatsApp');
        if (btn) { btn.disabled = true; btn.innerHTML = `<i class="fab fa-whatsapp"></i> ${isBn ? 'ইমেজ...' : 'Image...'}`; }
        try {
            const area = document.getElementById('paymentReceiptPrintArea');
            if (!area) throw new Error('no area');
            let html2canvas = window.html2canvas;
            if (!html2canvas) {
                if (window.POS?.loadHtml2Canvas) html2canvas = await POS.loadHtml2Canvas();
                else {
                    await new Promise((res, rej) => {
                        const s = document.createElement('script');
                        s.src = 'https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js';
                        s.onload = res; s.onerror = rej; document.head.appendChild(s);
                    });
                    html2canvas = window.html2canvas;
                }
            }
            const canvas = await html2canvas(area, { backgroundColor: '#fff', scale: 2, useCORS: true, allowTaint: true, logging: false });
            const blob = await new Promise(r => canvas.toBlob(r, 'image/png', 1));
            const file = new File([blob], `Payment-${payment.id}.png`, { type: 'image/png' });
            const caption = `*${settings.bakeryName || 'Bakery'}*\n${isBn ? 'পরিশোধ রসিদ' : 'Payment'}\n${cust.name || ''}\n${Storage.formatCurrency(payment.amount)}`;
            if (navigator.canShare && navigator.canShare({ files: [file] })) {
                await navigator.share({ files: [file], text: caption });
                showToast(isBn ? 'রসিদ শেয়ার হয়েছে' : 'Receipt shared', 'success');
            } else {
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a'); a.href = url; a.download = file.name;
                document.body.appendChild(a); a.click(); a.remove();
                setTimeout(() => URL.revokeObjectURL(url), 3000);
                window.open('https://api.whatsapp.com/send?text=' + encodeURIComponent(caption + (isBn ? '\n\n(ছবি ডাউনলোড — অ্যাটাচ করুন)' : '\n\n(Image downloaded — attach)')), '_blank');
                showToast(isBn ? 'ছবি ডাউনলোড — WhatsApp-এ অ্যাটাচ করুন' : 'Image downloaded — attach in WhatsApp', 'success');
            }
        } catch (e) {
            console.error(e);
            showToast(isBn ? 'ইমেজ ব্যর্থ' : 'Image failed', 'error');
        } finally {
            if (btn) { btn.disabled = false; btn.innerHTML = `<i class="fab fa-whatsapp"></i> WhatsApp`; btn.style.background = '#25D366'; btn.style.color = '#fff'; }
        }
    },

    render() {
        const tbody = document.getElementById('customersTableBody');
        if (!tbody) return;

        // Keep due balances in sync with open memos
        this.syncDuesFromSales();

        const search = (document.getElementById('customerSearch')?.value || '').toLowerCase();
        const dueFilter = document.getElementById('customerDueFilter')?.value || '';

        let customers = this.getAll();

        if (search) {
            customers = customers.filter(c =>
                (c.name || '').toLowerCase().includes(search) ||
                (c.mobile || '').includes(search) ||
                (c.address || '').toLowerCase().includes(search)
            );
        }
        if (dueFilter === 'due') {
            customers = customers.filter(c => (Number(c.due) || 0) > 0);
        } else if (dueFilter === 'advance') {
            customers = customers.filter(c => (Number(c.advance) || 0) > 0);
        }

        // Stats
        const all = this.getAll();
        const el = (id, v) => { const e = document.getElementById(id); if (e) e.textContent = v; };
        el('custStatTotal', all.length);
        el('custStatPurchase', Storage.formatCurrency(all.reduce((s, c) => s + (c.totalPurchase || 0), 0)));
        el('custStatAdvance', Storage.formatCurrency((this.getAll?this.getAll():[]).reduce((s,c)=>s+(Number(c.advance)||0),0)));
        el('custStatDue', Storage.formatCurrency(all.reduce((s, c) => s + (c.due || 0), 0)));

        if (customers.length === 0) {
            tbody.innerHTML = `
                <tr class="empty-row">
                    <td colspan="9" class="empty-state">
                        <i class="fas fa-users"></i>
                        <p data-i18n="noCustomers">No customers yet</p>
                    </td>
                </tr>
            `;
            return;
        }

        customers.sort((a, b) => (a.name || '').localeCompare(b.name || ''));

        tbody.innerHTML = customers.map(c => {
            const lastDate = c.lastPurchaseDate
                ? new Date(c.lastPurchaseDate).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
                : '—';

            return `
                <tr>
                    <td><strong>${escapeHtml(c.name)}</strong></td>
                    <td>${escapeHtml(c.mobile) || '—'}</td>
                    <td>${escapeHtml(c.address) || '—'}</td>
                    <td>${Storage.formatCurrency(c.totalPurchase || 0)}</td>
                    <td>${Storage.formatCurrency(c.paid || 0)}</td>
                    <td><span class="${(c.due || 0) > 0 ? 'text-danger' : ''}">${Storage.formatCurrency(c.due || 0)}</span></td>
                    <td><span style="color:${(c.advance || 0) > 0 ? 'var(--success)' : 'inherit'}">${Storage.formatCurrency(c.advance || 0)}</span></td>
                    <td>${lastDate}</td>
                    <td>
                        <div class="action-btns">
                            <button class="btn btn-icon edit" title="Ledger" onclick="Customers.openLedger('${c.id}')" style="background:var(--success-bg);color:var(--success)">
                                <i class="fas fa-book"></i>
                            </button>
                            <button class="btn btn-icon edit" title="ডিউ আদায় / Collect Due" onclick="Customers.openReceivePayment('${c.id}')" style="background:var(--warning-bg);color:#B8860B">
                                <i class="fas fa-hand-holding-usd"></i>
                            </button>
                            <button class="btn btn-icon edit" title="Edit" onclick="Customers.openModal(Customers.getById('${c.id}'))">
                                <i class="fas fa-pen"></i>
                            </button>
                            <button class="btn btn-icon delete" title="Delete" onclick="Customers.confirmDelete('${c.id}')">
                                <i class="fas fa-trash"></i>
                            </button>
                        </div>
                    </td>
                </tr>
            `;
        }).join('');
    }
};

window.Customers = Customers;
