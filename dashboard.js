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
    const customers = Storage.getArray(Storage.KEYS.CUSTOMERS);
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

    // Payment Summary
    const allPaid = sales.reduce((sum, s) => sum + (Number(s.paidAmount) || 0), 0);
    // Total Customer Due = sum of each customer's due balance
    const dueCustomers = customers.filter(c => (Number(c.due) || 0) > 0);
    const allCustomerDue = dueCustomers.reduce((sum, c) => sum + (Number(c.due) || 0), 0);
    document.getElementById('paidAmount').textContent = Storage.formatCurrency(allPaid);
    document.getElementById('dueAmount').textContent = Storage.formatCurrency(allCustomerDue);
    const dueCountEl = document.getElementById('dueCustomerCount');
    if (dueCountEl) {
        const lang = window.i18n ? i18n.getCurrentLang() : 'bn';
        dueCountEl.textContent = lang === 'bn'
            ? `${dueCustomers.length} জন কাস্টমার`
            : `${dueCustomers.length} customers`;
    }

    const totalPayment = allPaid + allCustomerDue;
    const paidPercent = totalPayment > 0 ? Math.round((allPaid / totalPayment) * 100) : 0;
    document.getElementById('paymentProgress').style.width = paidPercent + '%';
    document.getElementById('paymentProgressText').textContent = paidPercent + '% Paid';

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
 * Bind click on Due Amount → open full due list
 */
function setupDueClick() {
    const dueItem = document.getElementById('totalCustomerDueCard') || document.querySelector('.payment-item.due');
    if (dueItem && !dueItem.dataset.bound) {
        dueItem.dataset.bound = '1';
        dueItem.style.cursor = 'pointer';
        dueItem.title = 'Click to view customer due list';
        dueItem.addEventListener('click', () => showDueList());
    }
}

/**
 * Show all outstanding dues (by sale + by customer)
 */
function showDueList() {
    const lang = window.i18n ? i18n.getCurrentLang() : 'bn';
    const isBn = lang === 'bn';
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
        html += `<div class="table-responsive"><table class="data-table">
            <thead><tr>
                <th>#</th>
                <th>${isBn ? 'কাস্টমার' : 'Customer'}</th>
                <th>${isBn ? 'মোবাইল' : 'Mobile'}</th>
                <th style="text-align:center">${isBn ? 'মেমো' : 'Memos'}</th>
                <th style="text-align:right">${isBn ? 'ডিউ' : 'Due'}</th>
            </tr></thead><tbody>
            ${customers.map((c, i) => `
                <tr>
                    <td>${i + 1}</td>
                    <td><strong>${escapeHtml(c.name || '')}</strong></td>
                    <td>${escapeHtml(c.mobile || '—')}</td>
                    <td style="text-align:center">${memoCountByCust[c.id] || 0}</td>
                    <td style="text-align:right;color:var(--danger);font-weight:700">${fmt(c.due)}</td>
                </tr>`).join('')}
            <tr style="background:var(--bg-body)">
                <td colspan="4" style="text-align:right;font-weight:700">${isBn ? 'মোট' : 'Total'}</td>
                <td style="text-align:right;color:var(--danger);font-weight:700">${fmt(totalDueCust)}</td>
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
                <tr>
                    <td>${escapeHtml(s.invoiceNo || '')}</td>
                    <td>${fmtDate(s.date)}</td>
                    <td>${escapeHtml(s.customerName || (isBn ? 'নগদ/Walk-in' : 'Walk-in'))}</td>
                    <td style="text-align:right">${fmt(s.grandTotal)}</td>
                    <td style="text-align:right">${fmt(s.paidAmount)}</td>
                    <td style="text-align:right;color:var(--danger);font-weight:700">${fmt(s.dueAmount)}</td>
                    <td>
                        <button type="button" class="btn btn-sm btn-secondary due-open-memo" data-id="${s.id}">
                            <i class="fas fa-file-invoice"></i>
                        </button>
                    </td>
                </tr>`).join('')}
            </tbody></table></div>`;
    }

    body.innerHTML = html;

    body.querySelectorAll('.due-open-memo').forEach(btn => {
        btn.addEventListener('click', () => {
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
