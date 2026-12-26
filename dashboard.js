/* ========================================
   Dashboard Module
   ======================================== */

let salesChart = null;

/**
 * Update all dashboard stats
 */
function updateDashboard() {
    const sales = Storage.getArray(Storage.KEYS.SALES);
    const purchases = Storage.getArray(Storage.KEYS.PURCHASES);
    const expenses = Storage.getArray(Storage.KEYS.EXPENSES);
    const products = Storage.getArray(Storage.KEYS.PRODUCTS);
    let customers = Storage.getArray(Storage.KEYS.CUSTOMERS);
    const suppliers = Storage.getArray(Storage.KEYS.SUPPLIERS);
    const orders = Storage.getArray(Storage.KEYS.ORDERS);
    const today = Storage.getToday();

    // Today's Sales
    const todaySalesList = sales.filter(s => s.date && s.date.startsWith(today));
    const todaySalesTotal = todaySalesList.reduce((sum, s) => sum + (Number(s.grandTotal) || 0), 0);
    document.getElementById('todaySales').textContent = Storage.formatCurrency(todaySalesTotal);

    // Today's Purchase
    const todayPurchaseList = purchases.filter(p => p.date && p.date.startsWith(today));
    const todayPurchaseTotal = todayPurchaseList.reduce((sum, p) => sum + (Number(p.totalAmount) || 0), 0);
    document.getElementById('todayPurchase').textContent = Storage.formatCurrency(todayPurchaseTotal);

    // Today's Expense
    const todayExpenseList = expenses.filter(e => e.date && e.date.startsWith(today));
    const todayExpenseTotal = todayExpenseList.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
    document.getElementById('todayExpense').textContent = Storage.formatCurrency(todayExpenseTotal);

    // Today's Profit = Sales - COGS - Expenses
    let todayCOGS = 0;
    todaySalesList.forEach(s => {
        (s.items || []).forEach(item => {
            todayCOGS += (Number(item.purchasePrice) || 0) * (Number(item.qty) || 0);
        });
    });
    const todayProfit = todaySalesTotal - todayCOGS - todayExpenseTotal;
    document.getElementById('todayProfit').textContent = Storage.formatCurrency(todayProfit);
    const profitEl = document.getElementById('todayProfit');
    if (profitEl) {
        profitEl.style.color = todayProfit >= 0 ? '' : 'var(--danger)';
    }

    // Products
    document.getElementById('totalProducts').textContent = products.length;

    // Low Stock
    const lowStock = products.filter(p => {
        const stock = Number(p.currentStock) || 0;
        const min = Number(p.minStock) || 0;
        return stock <= min && stock >= 0;
    });
    document.getElementById('lowStockProducts').textContent = lowStock.length;

    // Customers & Suppliers
    document.getElementById('totalCustomers').textContent = customers.length;
    document.getElementById('totalSuppliers').textContent = suppliers.length;

    // Orders
    const todayOrdersList = orders.filter(o => o.date && o.date.startsWith(today));
    document.getElementById('todayOrders').textContent = todayOrdersList.length;

    const pendingOrders = orders.filter(o => o.status === 'pending' || o.status === 'Pending');
    document.getElementById('pendingOrders').textContent = pendingOrders.length;

    // Sync customer.due from open sale dues (fixes missing Total Customer Due)
    if (window.Customers && typeof Customers.syncDuesFromSales === 'function') {
        customers = Customers.syncDuesFromSales();
    }

    // Payment Summary
    const allPaid = sales.reduce((sum, s) => sum + (Number(s.paidAmount) || 0), 0);
    const dueCustomers = customers.filter(c => (Number(c.due) || 0) > 0);
    const customerDueTotal = dueCustomers.reduce((sum, c) => sum + (Number(c.due) || 0), 0);
    const walkInDue = sales
        .filter(s => !s.customerId && (Number(s.dueAmount) || 0) > 0)
        .reduce((sum, s) => sum + (Number(s.dueAmount) || 0), 0);
    const allCustomerDue = customerDueTotal + walkInDue;

    document.getElementById('paidAmount').textContent = Storage.formatCurrency(allPaid);
    const dueAmountEl = document.getElementById('dueAmount');
    if (dueAmountEl) dueAmountEl.textContent = Storage.formatCurrency(allCustomerDue);
    const dueCountEl = document.getElementById('dueCustomerCount');
    if (dueCountEl) {
        const lang = window.i18n ? i18n.getCurrentLang() : 'bn';
        dueCountEl.textContent = lang === 'bn'
            ? `${dueCustomers.length} জন কাস্টমার${walkInDue > 0 ? ' + Walk-in' : ''}`
            : `${dueCustomers.length} customers${walkInDue > 0 ? ' + Walk-in' : ''}`;
    }

    const totalPayment = allPaid + allCustomerDue;
    const paidPercent = totalPayment > 0 ? Math.round((allPaid / totalPayment) * 100) : 0;
    const progressEl = document.getElementById('paymentProgress');
    if (progressEl) progressEl.style.width = paidPercent + '%';
    const progressText = document.getElementById('paymentProgressText');
    if (progressText) progressText.textContent = paidPercent + '% Paid';

    // Recent Sales
    renderRecentSales(sales);

    // Low Stock List
    renderLowStockList(lowStock);

    // Chart
    renderSalesChart(sales, 'week');
    if (window.updateNotifications) updateNotifications();
}

/**
 * Render recent sales table
 */
function renderRecentSales(sales) {
    const tbody = document.getElementById('recentSalesBody');
    if (!tbody) return;

    const recent = [...sales]
        .sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0))
        .slice(0, 5);

    if (recent.length === 0) {
        tbody.innerHTML = `
            <tr class="empty-row">
                <td colspan="5" class="empty-state">
                    <i class="fas fa-receipt"></i>
                    <p data-i18n="noRecentSales">${window.i18n ? i18n.t('noRecentSales') : 'No recent sales yet'}</p>
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = recent.map(sale => {
        const statusClass = (sale.dueAmount > 0) ? 'due' : 'paid';
        const statusText = (sale.dueAmount > 0) ? 'Due' : 'Paid';
        const time = sale.date ? new Date(sale.date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—';

        return `
            <tr>
                <td><strong>${sale.invoiceNo || sale.id || '—'}</strong></td>
                <td>${sale.customerName || 'Walk-in'}</td>
                <td>${Storage.formatCurrency(sale.grandTotal)}</td>
                <td><span class="status-badge ${statusClass}">${statusText}</span></td>
                <td>${time}</td>
            </tr>
        `;
    }).join('');
}

/**
 * Render low stock alert list
 */
function renderLowStockList(lowStock) {
    const list = document.getElementById('lowStockList');
    if (!list) return;

    if (lowStock.length === 0) {
        list.innerHTML = `
            <li class="empty-state">
                <i class="fas fa-check-circle"></i>
                <p data-i18n="allStockOk">${window.i18n ? i18n.t('allStockOk') : 'All products have sufficient stock'}</p>
            </li>
        `;
        return;
    }

    list.innerHTML = lowStock.slice(0, 6).map(p => `
        <li class="alert-item">
            <div class="product-name">${p.name || 'Unknown'}</div>
            <span class="stock-count">${p.currentStock || 0} left</span>
        </li>
    `).join('');
}

/**
 * Render sales chart
 */
function renderSalesChart(sales, period = 'week') {
    const canvas = document.getElementById('salesChart');
    if (!canvas) return;

    const ctx = canvas.getContext('2d');

    // Destroy previous chart
    if (salesChart) {
        salesChart.destroy();
    }

    let labels = [];
    let data = [];

    if (period === 'week') {
        // Last 7 days
        for (let i = 6; i >= 0; i--) {
            const d = new Date();
            d.setDate(d.getDate() - i);
            const dateStr = d.toISOString().split('T')[0];
            labels.push(d.toLocaleDateString('en-US', { weekday: 'short' }));

            const dayTotal = sales
                .filter(s => s.date && s.date.startsWith(dateStr))
                .reduce((sum, s) => sum + (Number(s.grandTotal) || 0), 0);
            data.push(dayTotal);
        }
    } else {
        // Last 30 days grouped by week or last 12 months - simple: last 30 days as 6 groups
        for (let i = 5; i >= 0; i--) {
            const end = new Date();
            end.setDate(end.getDate() - (i * 5));
            const start = new Date(end);
            start.setDate(start.getDate() - 4);

            const startStr = start.toISOString().split('T')[0];
            const endStr = end.toISOString().split('T')[0];

            labels.push(start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }));

            const rangeTotal = sales
                .filter(s => {
                    if (!s.date) return false;
                    const d = s.date.split('T')[0];
                    return d >= startStr && d <= endStr;
                })
                .reduce((sum, s) => sum + (Number(s.grandTotal) || 0), 0);
            data.push(rangeTotal);
        }
    }

    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const gridColor = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)';
    const textColor = isDark ? '#C4B5A5' : '#6B5B4F';

    salesChart = new Chart(ctx, {
        type: 'line',
        data: {
            labels: labels,
            datasets: [{
                label: 'Sales',
                data: data,
                borderColor: '#D4A373',
                backgroundColor: 'rgba(212, 163, 115, 0.12)',
                borderWidth: 2.5,
                fill: true,
                tension: 0.4,
                pointBackgroundColor: '#D4A373',
                pointBorderColor: '#fff',
                pointBorderWidth: 2,
                pointRadius: 4,
                pointHoverRadius: 6
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: {
                    backgroundColor: isDark ? '#2C1810' : '#fff',
                    titleColor: isDark ? '#F8F5F0' : '#2C1810',
                    bodyColor: isDark ? '#C4B5A5' : '#6B5B4F',
                    borderColor: isDark ? '#3D2A1F' : '#E8DFD3',
                    borderWidth: 1,
                    padding: 12,
                    callbacks: {
                        label: function(ctx) {
                            return '৳ ' + ctx.parsed.y.toLocaleString();
                        }
                    }
                }
            },
            scales: {
                x: {
                    grid: { display: false },
                    ticks: { color: textColor, font: { size: 11 } }
                },
                y: {
                    beginAtZero: true,
                    grid: { color: gridColor },
                    ticks: {
                        color: textColor,
                        font: { size: 11 },
                        callback: function(value) {
                            if (value >= 1000) return '৳' + (value / 1000) + 'k';
                            return '৳' + value;
                        }
                    }
                }
            }
        }
    });
}

/**
 * Setup chart filter buttons
 */
function setupChartFilters() {
    document.querySelectorAll('.chart-filter').forEach(btn => {
        btn.addEventListener('click', function() {
            document.querySelectorAll('.chart-filter').forEach(b => b.classList.remove('active'));
            this.classList.add('active');
            const period = this.dataset.period;
            const sales = Storage.getArray(Storage.KEYS.SALES);
            renderSalesChart(sales, period);
        });
    });
}

/**
 * Bind click on Due Amount → open Due Collection page directly
 */
function setupDueClick() {
    const dueItem = document.getElementById('totalCustomerDueCard') || document.querySelector('.payment-item.due');
    if (dueItem && !dueItem.dataset.bound) {
        dueItem.dataset.bound = '1';
        dueItem.style.cursor = 'pointer';
        dueItem.title = 'ডিউ আদায় পেজ খুলুন';
        dueItem.addEventListener('click', () => {
            if (window.App && typeof App.navigateTo === 'function') {
                App.navigateTo('due-collection');
            } else if (window.DueCollection) {
                DueCollection.render();
                const nav = document.querySelector('.nav-item[data-page="due-collection"]');
                if (nav) nav.click();
            } else {
                showDueList();
            }
        });
    }
}

/**
 * Show all outstanding dues (by sale + by customer)
 */
function showDueList() {
    const lang = window.i18n ? i18n.getCurrentLang() : 'bn';
    const isBn = lang === 'bn';
    if (window.Customers && typeof Customers.syncDuesFromSales === 'function') {
        Customers.syncDuesFromSales();
    }
    const sales = Storage.getArray(Storage.KEYS.SALES)
        .filter(s => (Number(s.dueAmount) || 0) > 0)
        .sort((a, b) => new Date(b.date) - new Date(a.date));
    const customers = Storage.getArray(Storage.KEYS.CUSTOMERS)
        .filter(c => (Number(c.due) || 0) > 0)
        .sort((a, b) => (Number(b.due) || 0) - (Number(a.due) || 0));

    const totalDueSales = sales.reduce((s, x) => s + (Number(x.dueAmount) || 0), 0);
    const totalDueCust = customers.reduce((s, c) => s + (Number(c.due) || 0), 0);

    let modal = document.getElementById('dueListModal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'dueListModal';
        modal.className = 'modal-overlay';
        modal.innerHTML = `
            <div class="modal modal-lg">
                <div class="modal-header">
                    <h2 id="dueListTitle">${isBn ? 'মোট বাকি তালিকা' : 'Total Due List'}</h2>
                    <button class="modal-close" type="button" id="dueListClose"><i class="fas fa-times"></i></button>
                </div>
                <div class="modal-body" id="dueListBody"></div>
                <div class="modal-footer">
                    <button type="button" class="btn btn-secondary" id="dueListCloseBtn">${isBn ? 'বন্ধ' : 'Close'}</button>
                </div>
            </div>`;
        document.body.appendChild(modal);
        const close = () => modal.classList.remove('active');
        modal.querySelector('#dueListClose')?.addEventListener('click', close);
        modal.querySelector('#dueListCloseBtn')?.addEventListener('click', close);
        modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
    }

    const title = modal.querySelector('#dueListTitle');
    if (title) title.textContent = isBn ? 'মোট কাস্টমার ডিউ' : 'Total Customer Due';

    const body = modal.querySelector('#dueListBody');
    const fmt = (n) => Storage.formatCurrency(n);
    const fmtDate = (d) => d ? new Date(d).toLocaleDateString(isBn ? 'bn-BD' : 'en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';

    // Per-customer due memos count
    const memoCountByCust = {};
    sales.forEach(s => {
        const key = s.customerId || '_walkin';
        memoCountByCust[key] = (memoCountByCust[key] || 0) + 1;
    });

    let html = `
        <div class="mini-stats" style="margin-bottom:16px">
            <div class="mini-stat">
                <span class="mini-stat-label">${isBn ? 'ডিউ কাস্টমার' : 'Customers with Due'}</span>
                <span class="mini-stat-value">${customers.length}</span>
            </div>
            <div class="mini-stat">
                <span class="mini-stat-label">${isBn ? 'মোট কাস্টমার ডিউ' : 'Total Customer Due'}</span>
                <span class="mini-stat-value" style="color:var(--danger)">${fmt(totalDueCust)}</span>
            </div>
            <div class="mini-stat">
                <span class="mini-stat-label">${isBn ? 'বাকি মেমো' : 'Due Memos'}</span>
                <span class="mini-stat-value">${sales.length}</span>
            </div>
            <div class="mini-stat">
                <span class="mini-stat-label">${isBn ? 'মেমো বাকি' : 'Memo Due Total'}</span>
                <span class="mini-stat-value" style="color:var(--danger)">${fmt(totalDueSales)}</span>
            </div>
        </div>

        <h4 style="margin:12px 0 8px;font-size:0.95rem">
            ${isBn ? 'কাস্টমার ডিউ লিস্ট' : 'Customer Due List'}
            <span style="font-weight:500;color:var(--text-muted);font-size:0.85rem">(${customers.length})</span>
        </h4>
    `;

    if (!customers.length) {
        html += `<p style="color:var(--text-muted);padding:12px 0">${isBn ? 'কোনো কাস্টমারের ডিউ নেই। বাকি সেলের জন্য POS-এ গ্রাহক সিলেক্ট করুন।' : 'No customer dues. Select a customer on POS for credit sales.'}</p>`;
    } else {
        html += `<p style="font-size:0.82rem;color:var(--text-muted);margin-bottom:8px">${isBn ? 'কাস্টমারে ক্লিক করুন — কী কী পণ্য নিয়েছে দেখতে পাবেন' : 'Click a customer to see products taken'}</p>`;
        html += `<div class="table-responsive"><table class="data-table">
            <thead><tr>
                <th>#</th>
                <th>${isBn ? 'কাস্টমার' : 'Customer'}</th>
                <th>${isBn ? 'মোবাইল' : 'Mobile'}</th>
                <th style="text-align:center">${isBn ? 'মেমো' : 'Memos'}</th>
                <th style="text-align:right">${isBn ? 'ডিউ' : 'Due'}</th>
                <th></th>
            </tr></thead><tbody>
            ${customers.map((c, i) => `
                <tr class="due-cust-row" data-cust-id="${c.id}" style="cursor:pointer">
                    <td>${i + 1}</td>
                    <td><strong>${escapeHtml(c.name || '')}</strong></td>
                    <td>${escapeHtml(c.mobile || '—')}</td>
                    <td style="text-align:center">${memoCountByCust[c.id] || 0}</td>
                    <td style="text-align:right;color:var(--danger);font-weight:700">${fmt(c.due)}</td>
                    <td style="white-space:nowrap">
                        <button type="button" class="btn btn-sm btn-primary due-receive-pay" data-cust-id="${c.id}">
                            <i class="fas fa-hand-holding-usd"></i> ${isBn ? 'ডিউ আদায়' : 'Collect Due'}
                        </button>
                        <i class="fas fa-chevron-down due-chevron" style="color:var(--text-muted);font-size:0.75rem;margin-left:6px"></i>
                    </td>
                </tr>
                <tr class="due-cust-detail" data-cust-id="${c.id}" style="display:none">
                    <td colspan="6" style="background:var(--bg-body);padding:12px 16px" id="due-detail-${c.id}"></td>
                </tr>`).join('')}
            <tr style="background:var(--bg-body)">
                <td colspan="4" style="text-align:right;font-weight:700">${isBn ? 'মোট' : 'Total'}</td>
                <td style="text-align:right;color:var(--danger);font-weight:700">${fmt(totalDueCust)}</td>
                <td></td>
            </tr>
            </tbody></table></div>`;
    }

    html += `<h4 style="margin:20px 0 8px;font-size:0.95rem">${isBn ? 'বাকি মেমো তালিকা' : 'Due Memos'}</h4>`;
    if (!sales.length) {
        html += `<p style="color:var(--text-muted);padding:12px 0">${isBn ? 'কোনো বাকি মেমো নেই' : 'No due memos'}</p>`;
    } else {
        html += `<div class="table-responsive"><table class="data-table">
            <thead><tr>
                <th>${isBn ? 'মেমো' : 'Memo'}</th>
                <th>${isBn ? 'তারিখ' : 'Date'}</th>
                <th>${isBn ? 'গ্রাহক' : 'Customer'}</th>
                <th style="text-align:right">${isBn ? 'মোট' : 'Total'}</th>
                <th style="text-align:right">${isBn ? 'পরিশোধ' : 'Paid'}</th>
                <th style="text-align:right">${isBn ? 'বাকি' : 'Due'}</th>
                <th></th>
            </tr></thead><tbody>
            ${sales.map(s => `
                <tr class="due-memo-row" data-sale-id="${s.id}" style="cursor:pointer">
                    <td>${escapeHtml(s.invoiceNo || '')}</td>
                    <td>${fmtDate(s.date)}</td>
                    <td>${escapeHtml(s.customerName || (isBn ? 'নগদ/Walk-in' : 'Walk-in'))}</td>
                    <td style="text-align:right">${fmt(s.grandTotal)}</td>
                    <td style="text-align:right">${fmt(s.paidAmount)}</td>
                    <td style="text-align:right;color:var(--danger);font-weight:700">${fmt(s.dueAmount)}</td>
                    <td>
                        <button type="button" class="btn btn-sm btn-secondary due-open-memo" data-id="${s.id}" title="Memo">
                            <i class="fas fa-file-invoice"></i>
                        </button>
                    </td>
                </tr>
                <tr class="due-memo-detail" data-sale-id="${s.id}" style="display:none">
                    <td colspan="7" style="background:var(--bg-body);padding:10px 14px" id="due-memo-detail-${s.id}"></td>
                </tr>`).join('')}
            </tbody></table></div>`;
    }

    body.innerHTML = html;

    // Build product detail HTML for a sale
    const productsHtml = (sale) => {
        const items = sale.items || [];
        if (!items.length) return `<span style="color:var(--text-muted)">${isBn ? 'কোনো আইটেম নেই' : 'No items'}</span>`;
        return `<table style="width:100%;font-size:0.85rem;border-collapse:collapse">
            <thead><tr style="border-bottom:1px solid var(--border-light)">
                <th style="text-align:left;padding:4px 6px">${isBn ? 'পণ্য' : 'Product'}</th>
                <th style="text-align:center;padding:4px 6px">${isBn ? 'পরিমাণ' : 'Qty'}</th>
                <th style="text-align:right;padding:4px 6px">${isBn ? 'দর' : 'Rate'}</th>
                <th style="text-align:right;padding:4px 6px">${isBn ? 'মোট' : 'Total'}</th>
            </tr></thead>
            <tbody>
            ${items.map(it => `<tr>
                <td style="padding:4px 6px">${escapeHtml(it.name || '')}</td>
                <td style="text-align:center;padding:4px 6px">${it.qty}</td>
                <td style="text-align:right;padding:4px 6px">${fmt(it.price)}</td>
                <td style="text-align:right;padding:4px 6px">${fmt(it.total != null ? it.total : (it.price * it.qty))}</td>
            </tr>`).join('')}
            </tbody></table>`;
    };

    // Receive payment from due list
    body.querySelectorAll('.due-receive-pay').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const id = btn.getAttribute('data-cust-id');
            if (window.Customers && Customers.openReceivePayment) {
                Customers.openReceivePayment(id);
            } else {
                showToast(isBn ? 'কাস্টমার মডিউল প্রস্তুত নয়' : 'Customers module not ready', 'error');
            }
        });
    });

    // Customer row → expand all their due memos + products
    body.querySelectorAll('.due-cust-row').forEach(row => {
        row.addEventListener('click', (e) => {
            if (e.target.closest('.due-receive-pay')) return;
            const custId = row.getAttribute('data-cust-id');
            const detailRow = body.querySelector(`.due-cust-detail[data-cust-id="${custId}"]`);
            const cell = document.getElementById('due-detail-' + custId);
            const chevron = row.querySelector('.due-chevron');
            if (!detailRow || !cell) return;

            const isOpen = detailRow.style.display !== 'none';
            // close others
            body.querySelectorAll('.due-cust-detail').forEach(r => { r.style.display = 'none'; });
            body.querySelectorAll('.due-cust-row .due-chevron').forEach(c => { c.className = 'fas fa-chevron-down due-chevron'; c.style.color = 'var(--text-muted)'; });

            if (isOpen) return;

            const custSales = sales.filter(s => String(s.customerId) === String(custId));
            if (!custSales.length) {
                cell.innerHTML = `<span style="color:var(--text-muted)">${isBn ? 'এই কাস্টমারের বাকি মেমো পাওয়া যায়নি' : 'No due memos for this customer'}</span>`;
            } else {
                cell.innerHTML = custSales.map(s => `
                    <div style="margin-bottom:14px;padding-bottom:12px;border-bottom:1px dashed var(--border-light)">
                        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;flex-wrap:wrap;gap:6px">
                            <strong>${escapeHtml(s.invoiceNo || '')}</strong>
                            <span style="font-size:0.8rem;color:var(--text-muted)">${fmtDate(s.date)}</span>
                            <span style="color:var(--danger);font-weight:600">${isBn ? 'বাকি' : 'Due'}: ${fmt(s.dueAmount)}</span>
                            <button type="button" class="btn btn-sm btn-secondary due-open-memo" data-id="${s.id}">
                                <i class="fas fa-file-invoice"></i> ${isBn ? 'মেমো' : 'Memo'}
                            </button>
                        </div>
                        ${productsHtml(s)}
                    </div>`).join('');
            }
            detailRow.style.display = '';
            if (chevron) { chevron.className = 'fas fa-chevron-up due-chevron'; chevron.style.color = 'var(--primary)'; }

            cell.querySelectorAll('.due-open-memo').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    if (window.POS && POS.openMemoById) POS.openMemoById(btn.getAttribute('data-id'));
                });
            });
        });
    });

    // Memo row → expand products
    body.querySelectorAll('.due-memo-row').forEach(row => {
        row.addEventListener('click', (e) => {
            if (e.target.closest('.due-open-memo')) return;
            const saleId = row.getAttribute('data-sale-id');
            const detailRow = body.querySelector(`.due-memo-detail[data-sale-id="${saleId}"]`);
            const cell = document.getElementById('due-memo-detail-' + saleId);
            if (!detailRow || !cell) return;
            const isOpen = detailRow.style.display !== 'none';
            body.querySelectorAll('.due-memo-detail').forEach(r => { r.style.display = 'none'; });
            if (isOpen) return;
            const sale = sales.find(s => s.id === saleId);
            cell.innerHTML = sale ? productsHtml(sale) : '';
            detailRow.style.display = '';
        });
    });

    body.querySelectorAll('.due-open-memo').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const id = btn.getAttribute('data-id');
            if (window.POS && POS.openMemoById) POS.openMemoById(id);
        });
    });

    modal.classList.add('active');
}

// Export
window.Dashboard = {
    update: updateDashboard,
    setupChartFilters,
    setupDueClick,
    showDueList
};

/**
 * Due Collection page — full page list + collect due
 */
const DueCollection = {
    init() {
        document.getElementById('btnRefreshDuePage')?.addEventListener('click', () => this.render());
        document.getElementById('dueCollectSearch')?.addEventListener('input', () => this.render());
    },

    render() {
        if (window.Customers && typeof Customers.syncDuesFromSales === 'function') {
            Customers.syncDuesFromSales();
        }
        const isBn = (window.i18n ? i18n.getCurrentLang() : 'bn') === 'bn';
        const fmt = (n) => Storage.formatCurrency(n);
        const body = document.getElementById('dueCollectionBody');
        if (!body) return;

        const q = (document.getElementById('dueCollectSearch')?.value || '').toLowerCase().trim();
        const sales = Storage.getArray(Storage.KEYS.SALES)
            .filter(s => (Number(s.dueAmount) || 0) > 0)
            .sort((a, b) => new Date(b.date) - new Date(a.date));

        const walkInSales = sales.filter(s => !s.customerId);
        const walkInDue = walkInSales.reduce((s, x) => s + (Number(x.dueAmount) || 0), 0);

        let customers = Storage.getArray(Storage.KEYS.CUSTOMERS)
            .filter(c => (Number(c.due) || 0) > 0)
            .sort((a, b) => (Number(b.due) || 0) - (Number(a.due) || 0));

        if (q) {
            customers = customers.filter(c =>
                (c.name || '').toLowerCase().includes(q) ||
                (c.mobile || '').includes(q)
            );
        }

        const customerDue = customers.reduce((s, c) => s + (Number(c.due) || 0), 0);
        const totalDue = customerDue + walkInDue;
        const el = (id, v) => { const e = document.getElementById(id); if (e) e.textContent = v; };
        el('duePageTotal', fmt(totalDue));
        el('duePageCount', customers.length + (walkInDue > 0 ? 1 : 0));
        el('duePageMemos', sales.length);

        if (!customers.length && !walkInSales.length) {
            body.innerHTML = `<div class="empty-state" style="padding:40px;text-align:center;color:var(--text-muted)">
                <i class="fas fa-check-circle" style="font-size:2.5rem;opacity:0.35;display:block;margin-bottom:12px"></i>
                <p>${isBn ? 'কোনো ডিউ নেই' : 'No outstanding dues'}</p>
            </div>`;
            return;
        }

        const memoCount = {};
        sales.forEach(s => {
            if (!s.customerId) return;
            const k = String(s.customerId);
            memoCount[k] = (memoCount[k] || 0) + 1;
        });

        let html = '';

        // —— Walk-in due section (this was the missing part) ——
        if (walkInSales.length) {
            html += `
                <div style="margin-bottom:20px;padding:14px 16px;border:1px solid var(--border);border-radius:12px;background:var(--warning-bg,#FDF6E3)">
                    <h4 style="margin:0 0 8px;font-size:1rem">
                        <i class="fas fa-user"></i>
                        ${isBn ? 'Walk-in / নগদ গ্রাহক ডিউ' : 'Walk-in Customer Due'}
                        <span style="color:var(--danger);font-weight:700;margin-left:8px">${fmt(walkInDue)}</span>
                    </h4>
                    <p style="font-size:0.82rem;color:var(--text-muted);margin:0 0 12px">
                        ${isBn
                            ? 'এই ডিউগুলোতে কাস্টমার সিলেক্ট ছিল না — নিচে প্রতিটি মেমো থেকে আদায় করুন। পরের বার POS-এ গ্রাহক সিলেক্ট করুন।'
                            : 'These dues have no linked customer. Collect per memo below. Next time select a customer on POS.'}
                    </p>
                    <div class="table-responsive">
                        <table class="data-table">
                            <thead>
                                <tr>
                                    <th>${isBn ? 'মেমো' : 'Memo'}</th>
                                    <th>${isBn ? 'তারিখ' : 'Date'}</th>
                                    <th>${isBn ? 'পণ্য' : 'Items'}</th>
                                    <th style="text-align:right">${isBn ? 'মোট' : 'Total'}</th>
                                    <th style="text-align:right">${isBn ? 'বাকি' : 'Due'}</th>
                                    <th></th>
                                </tr>
                            </thead>
                            <tbody>
                                ${walkInSales.map(s => {
                                    const items = (s.items || []).map(it => `${it.name}×${it.qty}`).join(', ');
                                    const d = s.date ? new Date(s.date).toLocaleDateString(isBn ? 'bn-BD' : 'en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
                                    return `<tr>
                                        <td><strong>${escapeHtml(s.invoiceNo || '')}</strong></td>
                                        <td>${d}</td>
                                        <td style="font-size:0.85rem;max-width:220px">${escapeHtml(items || '—')}</td>
                                        <td style="text-align:right">${fmt(s.grandTotal)}</td>
                                        <td style="text-align:right;color:var(--danger);font-weight:700">${fmt(s.dueAmount)}</td>
                                        <td style="white-space:nowrap">
                                            <button type="button" class="btn btn-sm btn-primary walkin-collect" data-sale-id="${s.id}">
                                                <i class="fas fa-hand-holding-usd"></i> ${isBn ? 'ডিউ আদায়' : 'Collect'}
                                            </button>
                                            <button type="button" class="btn btn-sm btn-secondary" onclick="POS.openMemoById('${s.id}')">
                                                <i class="fas fa-file-invoice"></i>
                                            </button>
                                        </td>
                                    </tr>`;
                                }).join('')}
                            </tbody>
                        </table>
                    </div>
                </div>`;
        }

        // —— Named customers ——
        if (customers.length) {
            html += `
                <h4 style="margin:8px 0 10px;font-size:0.95rem">${isBn ? 'কাস্টমার ডিউ' : 'Customer Due'}</h4>
                <div class="table-responsive">
                    <table class="data-table">
                        <thead>
                            <tr>
                                <th>#</th>
                                <th>${isBn ? 'কাস্টমার' : 'Customer'}</th>
                                <th>${isBn ? 'মোবাইল' : 'Mobile'}</th>
                                <th style="text-align:center">${isBn ? 'মেমো' : 'Memos'}</th>
                                <th style="text-align:right">${isBn ? 'ডিউ' : 'Due'}</th>
                                <th style="text-align:center">${isBn ? 'অ্যাকশন' : 'Action'}</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${customers.map((c, i) => `
                                <tr>
                                    <td>${i + 1}</td>
                                    <td><strong>${escapeHtml(c.name || '')}</strong></td>
                                    <td>${escapeHtml(c.mobile || '—')}</td>
                                    <td style="text-align:center">${memoCount[String(c.id)] || 0}</td>
                                    <td style="text-align:right;color:var(--danger);font-weight:700">${fmt(c.due)}</td>
                                    <td style="text-align:center;white-space:nowrap">
                                        <button type="button" class="btn btn-sm btn-primary due-page-collect" data-id="${c.id}">
                                            <i class="fas fa-hand-holding-usd"></i> ${isBn ? 'ডিউ আদায়' : 'Collect Due'}
                                        </button>
                                        <button type="button" class="btn btn-sm btn-secondary due-page-detail" data-id="${c.id}">
                                            <i class="fas fa-list"></i>
                                        </button>
                                    </td>
                                </tr>
                                <tr class="due-page-detail-row" data-id="${c.id}" style="display:none">
                                    <td colspan="6" style="background:var(--bg-body);padding:12px 16px" id="due-page-detail-${c.id}"></td>
                                </tr>
                            `).join('')}
                            <tr style="background:var(--bg-body)">
                                <td colspan="4" style="text-align:right;font-weight:700">${isBn ? 'কাস্টমার মোট' : 'Customer Total'}</td>
                                <td style="text-align:right;color:var(--danger);font-weight:700">${fmt(customerDue)}</td>
                                <td></td>
                            </tr>
                        </tbody>
                    </table>
                </div>`;
        } else if (!walkInSales.length) {
            html += `<p style="color:var(--text-muted)">${isBn ? 'কোনো নামধারী কাস্টমার ডিউ নেই' : 'No named customer dues'}</p>`;
        }

        body.innerHTML = html;

        // Walk-in collect
        body.querySelectorAll('.walkin-collect').forEach(btn => {
            btn.addEventListener('click', () => {
                this.collectWalkInDue(btn.getAttribute('data-sale-id'), isBn);
            });
        });

        body.querySelectorAll('.due-page-collect').forEach(btn => {
            btn.addEventListener('click', () => {
                const id = btn.getAttribute('data-id');
                if (window.Customers) Customers.openReceivePayment(id);
            });
        });

        body.querySelectorAll('.due-page-detail').forEach(btn => {
            btn.addEventListener('click', () => {
                const id = btn.getAttribute('data-id');
                const row = body.querySelector(`.due-page-detail-row[data-id="${id}"]`);
                const cell = document.getElementById('due-page-detail-' + id);
                if (!row || !cell) return;
                const open = row.style.display !== 'none';
                body.querySelectorAll('.due-page-detail-row').forEach(r => { r.style.display = 'none'; });
                if (open) return;
                const custSales = sales.filter(s => String(s.customerId) === String(id));
                if (!custSales.length) {
                    cell.innerHTML = `<span style="color:var(--text-muted)">${isBn ? 'বাকি মেমো নেই' : 'No due memos'}</span>`;
                } else {
                    cell.innerHTML = custSales.map(s => `
                        <div style="margin-bottom:10px;padding-bottom:10px;border-bottom:1px dashed var(--border-light)">
                            <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-bottom:6px">
                                <strong>${escapeHtml(s.invoiceNo || '')}</strong>
                                <span style="color:var(--text-muted);font-size:0.85rem">${s.date ? new Date(s.date).toLocaleDateString() : ''}</span>
                                <span style="color:var(--danger);font-weight:600">${isBn ? 'বাকি' : 'Due'}: ${fmt(s.dueAmount)}</span>
                                <button type="button" class="btn btn-sm btn-secondary" onclick="POS.openMemoById('${s.id}')">
                                    <i class="fas fa-file-invoice"></i> ${isBn ? 'মেমো' : 'Memo'}
                                </button>
                            </div>
                            <div style="font-size:0.85rem">
                                ${(s.items || []).map(it => `${escapeHtml(it.name)} × ${it.qty}`).join(' · ') || '—'}
                            </div>
                        </div>`).join('');
                }
                row.style.display = '';
            });
        });
    },

    /**
     * Collect due from a Walk-in sale (no customer linked)
     */
    collectWalkInDue(saleId, isBn) {
        const sales = Storage.getArray(Storage.KEYS.SALES);
        const idx = sales.findIndex(s => s.id === saleId);
        if (idx === -1) {
            showToast(isBn ? 'মেমো পাওয়া যায়নি' : 'Memo not found', 'error');
            return;
        }
        const sale = sales[idx];
        const due = Number(sale.dueAmount) || 0;
        if (due <= 0) {
            showToast(isBn ? 'এই মেমোতে বাকি নেই' : 'No due on this memo', 'info');
            this.render();
            return;
        }

        const input = prompt(
            isBn
                ? `মেমো ${sale.invoiceNo}\nবাকি: ${Storage.formatCurrency(due)}\n\nআদায়ের পরিমাণ লিখুন:`
                : `Memo ${sale.invoiceNo}\nDue: ${Storage.formatCurrency(due)}\n\nEnter amount to collect:`,
            String(due)
        );
        if (input === null) return;
        const amount = parseFloat(input);
        if (!amount || amount <= 0) {
            showToast(isBn ? 'সঠিক পরিমাণ লিখুন' : 'Enter a valid amount', 'error');
            return;
        }

        const pay = Math.min(amount, due);
        sale.paidAmount = (Number(sale.paidAmount) || 0) + pay;
        sale.dueAmount = Math.max(0, due - pay);
        sale.status = sale.dueAmount > 0 ? 'due' : 'paid';
        sales[idx] = sale;
        Storage.saveData(Storage.KEYS.SALES, sales);

        showToast(
            isBn
                ? `Walk-in ডিউ আদায়: ${Storage.formatCurrency(pay)} · বাকি ${Storage.formatCurrency(sale.dueAmount)}`
                : `Walk-in due collected: ${Storage.formatCurrency(pay)} · remaining ${Storage.formatCurrency(sale.dueAmount)}`,
            'success'
        );

        if (window.Dashboard) Dashboard.update();
        this.render();

        // Optional: show memo again
        if (window.POS && POS.showInvoice) {
            POS.showInvoice(sale);
        }
    }
};

window.DueCollection = DueCollection;
