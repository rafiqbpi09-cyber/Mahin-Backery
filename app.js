/* ========================================
   Bakery Management System - Main App
   ======================================== */

document.addEventListener('DOMContentLoaded', function() {
    // Initialize storage
    Storage.initStorage();

    // Auth / Login gate
    if (window.Auth) {
        Auth.initLoginUI();
        Auth.requireAuth();
    }

    // Firebase (if configured)
    if (window.FirebaseSync) {
        FirebaseSync.init().then(ok => {
            if (ok) console.log('Firebase sync ready');
        });
    }

    // Initialize language
    const savedLang = localStorage.getItem('bms_language') || 'bn';
    i18n.setLanguage(savedLang);

    // Initialize theme
    const savedTheme = localStorage.getItem('bms_theme') || 'light';
    setTheme(savedTheme);

    // Setup UI
    setupSidebar();
    setupHeader();
    setupNavigation();
    setupLanguageToggle();
    setupThemeToggle();
    updateCurrentDate();

    // Load Dashboard
    Dashboard.update();
    Dashboard.setupChartFilters();
    if (Dashboard.setupDueClick) Dashboard.setupDueClick();

    // Init modules
    if (window.Categories) Categories.init();
    if (window.Products) Products.init();
    if (window.POS) POS.init();
    if (window.Suppliers) Suppliers.init();
    if (window.Purchases) Purchases.init();
    if (window.Customers) Customers.init();
    if (window.DueCollection) DueCollection.init();
    if (window.Expenses) Expenses.init();
    if (window.Settings) Settings.init();
    if (window.UsersUI) UsersUI.init();
    if (window.Orders) Orders.init();
    if (window.Stock) Stock.init();
    if (window.Reports) Reports.init();
    if (window.RawMaterials) RawMaterials.init();
    if (window.Production) Production.init();

    if (window.Auth) Auth.updateHeaderUser();

    // Apply bakery name to sidebar + notifications
    applyBranding();
    updateNotifications();
    initShimmerCards();

    // ESC closes topmost modal
    document.addEventListener('keydown', function(e) {
        if (e.key === 'Escape') {
            const open = document.querySelector('.modal-overlay.active');
            if (open) open.classList.remove('active');
        }
    });

    // Notifications click + live refresh
    setupNotifications();
    updateNotifications();

    // Update date & notifications periodically
    setInterval(updateCurrentDate, 60000);
    setInterval(updateNotifications, 15000);
});

function applyBranding() {
    const s = Storage.initSettings();
    const logoText = document.querySelector('.logo-text');
    if (logoText && s.bakeryName) {
        logoText.textContent = s.bakeryName.length > 14 ? s.bakeryName.slice(0, 12) + '…' : s.bakeryName;
        logoText.removeAttribute('data-i18n');
    }
    document.title = (s.bakeryName || 'Bakery') + ' — Management System';
}

function getLiveNotifications() {
    const items = [];
    const products = Storage.getArray(Storage.KEYS.PRODUCTS);
    products.forEach(p => {
        const stock = Number(p.currentStock) || 0;
        const min = Number(p.minStock) || 0;
        if (stock <= min) {
            items.push({
                type: 'warning',
                icon: 'fa-box-open',
                title: 'কম স্টক',
                text: `${p.name || 'পণ্য'}: ${stock} (মিন ${min})`,
                page: 'stock'
            });
        }
    });

    const customers = Storage.getArray(Storage.KEYS.CUSTOMERS) || [];
    const dueCustomers = customers.filter(c => (Number(c.due) || 0) > 0);
    const walkInDue = (Storage.getArray(Storage.KEYS.SALES) || [])
        .filter(s => !s.customerId && (Number(s.dueAmount) || 0) > 0);
    const totalDue = dueCustomers.reduce((s, c) => s + (Number(c.due) || 0), 0)
        + walkInDue.reduce((s, x) => s + (Number(x.dueAmount) || 0), 0);
    if (totalDue > 0) {
        items.push({
            type: 'danger',
            icon: 'fa-hand-holding-usd',
            title: 'কাস্টমার ডিউ',
            text: `${Storage.formatCurrency(totalDue)} · ${dueCustomers.length + (walkInDue.length ? 1 : 0)} এন্ট্রি`,
            page: 'due-collection'
        });
    }

    const pending = (Storage.getArray(Storage.KEYS.ORDERS) || []).filter(o => o.status === 'pending');
    if (pending.length) {
        items.push({
            type: 'info',
            icon: 'fa-clipboard-list',
            title: 'পেন্ডিং অর্ডার',
            text: `${pending.length} টি অর্ডার অপেক্ষমাণ`,
            page: 'orders'
        });
    }

    // Today's sales count
    const today = Storage.getToday ? Storage.getToday() : new Date().toISOString().slice(0, 10);
    const todaySales = (Storage.getArray(Storage.KEYS.SALES) || []).filter(s => (s.date || '').startsWith(today));
    if (todaySales.length) {
        const sum = todaySales.reduce((a, s) => a + (Number(s.grandTotal) || 0), 0);
        items.push({
            type: 'success',
            icon: 'fa-cash-register',
            title: 'আজকের বিক্রয়',
            text: `${todaySales.length} মেমো · ${Storage.formatCurrency(sum)}`,
            page: 'reports'
        });
    }

    return items;
}

function updateNotifications() {
    const badge = document.getElementById('notificationBadge');
    const list = document.getElementById('notificationList');
    const items = getLiveNotifications();
    const total = items.filter(i => i.type === 'warning' || i.type === 'danger' || i.type === 'info').length
        || items.length;

    if (badge) {
        const alertCount = items.filter(i => i.type !== 'success').length;
        badge.textContent = alertCount > 99 ? '99+' : String(alertCount);
        badge.style.display = alertCount > 0 ? 'flex' : 'none';
        badge.setAttribute('data-count', String(alertCount));
    }

    if (list) {
        if (!items.length) {
            list.innerHTML = '<p class="notif-empty">কোনো নোটিফিকেশন নেই</p>';
        } else {
            list.innerHTML = items.map(it => `
                <button type="button" class="notif-item notif-${it.type}" data-page="${it.page || ''}">
                    <i class="fas ${it.icon}"></i>
                    <span>
                        <strong>${it.title}</strong>
                        <small>${it.text}</small>
                    </span>
                </button>
            `).join('');
            list.querySelectorAll('.notif-item[data-page]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const page = btn.getAttribute('data-page');
                    closeNotificationPanel();
                    if (page && window.App) App.navigateTo(page);
                });
            });
        }
    }
}

function closeNotificationPanel() {
    const panel = document.getElementById('notificationPanel');
    if (panel) {
        panel.hidden = true;
        panel.classList.remove('open');
    }
}

function setupNotifications() {
    const btn = document.getElementById('notificationBtn');
    const panel = document.getElementById('notificationPanel');
    if (!btn || !panel) return;

    btn.addEventListener('click', (e) => {
        e.stopPropagation();
        updateNotifications();
        const open = !panel.hidden;
        if (open) {
            closeNotificationPanel();
        } else {
            panel.hidden = false;
            panel.classList.add('open');
        }
    });

    document.getElementById('btnNotifRefresh')?.addEventListener('click', (e) => {
        e.stopPropagation();
        updateNotifications();
    });

    document.addEventListener('click', (e) => {
        if (!e.target.closest('.notification-wrap')) closeNotificationPanel();
    });
}

window.applyBranding = applyBranding;
window.updateNotifications = updateNotifications;

/**
 * Sidebar: mobile drawer + desktop collapse/expand
 */
function setupSidebar() {
    const sidebar = document.getElementById('sidebar');
    const overlay = document.getElementById('sidebarOverlay');
    const menuToggle = document.getElementById('menuToggle');
    const sidebarClose = document.getElementById('sidebarClose');
    const collapseBtn = document.getElementById('sidebarCollapseBtn');
    const mainWrapper = document.querySelector('.main-wrapper');
    const STORAGE_KEY = 'bakery_sidebar_collapsed';

    function openSidebar() {
        if (window.innerWidth > 768 && sidebar.classList.contains('collapsed')) {
            setCollapsed(false);
            return;
        }
        sidebar.classList.add('open');
        if (overlay) overlay.classList.add('active');
        document.body.style.overflow = 'hidden';
    }

    function closeSidebar() {
        sidebar.classList.remove('open');
        if (overlay) overlay.classList.remove('active');
        document.body.style.overflow = '';
    }

    function setCollapsed(collapsed) {
        if (!sidebar) return;
        if (window.innerWidth <= 768) {
            sidebar.classList.remove('collapsed');
            if (mainWrapper) mainWrapper.classList.remove('sidebar-collapsed');
            return;
        }
        sidebar.classList.toggle('collapsed', !!collapsed);
        if (mainWrapper) mainWrapper.classList.toggle('sidebar-collapsed', !!collapsed);
        try { localStorage.setItem(STORAGE_KEY, collapsed ? '1' : '0'); } catch (e) {}
        if (collapseBtn) {
            collapseBtn.title = collapsed ? 'Expand menu' : 'Minimize menu';
            collapseBtn.setAttribute('aria-label', collapsed ? 'Expand sidebar' : 'Minimize sidebar');
        }
        if (menuToggle && window.innerWidth > 768) {
            menuToggle.style.display = collapsed ? 'flex' : '';
        }
    }

    function toggleCollapsed() {
        setCollapsed(!sidebar.classList.contains('collapsed'));
    }

    try {
        if (localStorage.getItem(STORAGE_KEY) === '1' && window.innerWidth > 768) {
            setCollapsed(true);
        }
    } catch (e) {}

    document.querySelectorAll('.sidebar .nav-item .nav-link').forEach(link => {
        const span = link.querySelector('span');
        if (span) link.setAttribute('data-tooltip', span.textContent.trim());
    });

    if (menuToggle) menuToggle.addEventListener('click', openSidebar);
    if (sidebarClose) sidebarClose.addEventListener('click', closeSidebar);
    if (overlay) overlay.addEventListener('click', closeSidebar);
    if (collapseBtn) {
        collapseBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            toggleCollapsed();
        });
    }

    document.querySelectorAll('.nav-item').forEach(item => {
        item.addEventListener('click', () => {
            if (window.innerWidth <= 768) closeSidebar();
        });
    });

    window.addEventListener('resize', () => {
        if (window.innerWidth <= 768) {
            sidebar.classList.remove('collapsed');
            if (mainWrapper) mainWrapper.classList.remove('sidebar-collapsed');
            if (menuToggle) menuToggle.style.display = '';
        } else {
            try {
                setCollapsed(localStorage.getItem(STORAGE_KEY) === '1');
            } catch (e) {
                setCollapsed(false);
            }
            closeSidebar();
        }
    });
}

/**
 * Header related
 */
function setupHeader() {
    // Global search (placeholder for now)
    const searchInput = document.getElementById('globalSearch');
    if (searchInput) {
        searchInput.addEventListener('input', function() {
            // Will be implemented with modules
            console.log('Search:', this.value);
        });
    }
}

/**
 * Navigation between pages
 */
function setupNavigation() {
    const navItems = document.querySelectorAll('.nav-item');
    const pages = document.querySelectorAll('.page');
    const pageTitle = document.getElementById('pageTitle');
    const pageSubtitle = document.getElementById('pageSubtitle');

    const pageTitles = {
        dashboard: { title: 'dashboard', subtitle: 'dashboardSubtitle' },
        pos: { title: 'pos', subtitle: null },
        orders: { title: 'orders', subtitle: null },
        products: { title: 'products', subtitle: null },
        categories: { title: 'categories', subtitle: null },
        purchases: { title: 'purchases', subtitle: null },
        customers: { title: 'customers', subtitle: null },
        'due-collection': { title: 'dueCollection', subtitle: 'dueCollectionSubtitle' },
        users: { title: 'users', subtitle: null },
        suppliers: { title: 'suppliers', subtitle: null },
        production: { title: 'production', subtitle: null },
        'raw-materials': { title: 'rawMaterials', subtitle: null },
        stock: { title: 'stock', subtitle: null },
        expenses: { title: 'expenses', subtitle: null },
        reports: { title: 'reports', subtitle: null },
        settings: { title: 'settings', subtitle: null }
    };

    function navigateTo(pageId) {
        // Update nav active
        navItems.forEach(item => {
            item.classList.toggle('active', item.dataset.page === pageId);
        });

        // Show page
        pages.forEach(page => {
            page.classList.toggle('active', page.id === `page-${pageId}`);
        });

        // Update title
        const info = pageTitles[pageId] || { title: pageId };
        if (pageTitle) {
            pageTitle.setAttribute('data-i18n', info.title);
            pageTitle.textContent = i18n.t(info.title);
        }
        if (pageSubtitle) {
            if (info.subtitle) {
                pageSubtitle.style.display = '';
                pageSubtitle.setAttribute('data-i18n', info.subtitle);
                pageSubtitle.textContent = i18n.t(info.subtitle);
            } else {
                pageSubtitle.style.display = 'none';
            }
        }

        // Refresh modules when navigating
        if (pageId === 'dashboard') {
            Dashboard.update();
        } else if (pageId === 'pos') {
            if (window.POS) POS.refresh();
        } else if (pageId === 'raw-materials') {
            if (window.RawMaterials) RawMaterials.render();
        } else if (pageId === 'production') {
            if (window.Production) Production.render();
        } else if (pageId === 'orders') {
            if (window.Orders) Orders.render();
        } else if (pageId === 'stock') {
            if (window.Stock) Stock.render();
        } else if (pageId === 'reports') {
            if (window.Reports) Reports.init();
    if (window.RawMaterials) RawMaterials.init();
    if (window.Production) Production.init();
        } else if (pageId === 'settings') {
            if (window.Settings) Settings.load();
        } else if (pageId === 'expenses') {
            if (window.Expenses) Expenses.render();
        } else if (pageId === 'customers') {
            if (window.Customers) Customers.render();
        } else if (pageId === 'due-collection') {
            if (window.DueCollection) DueCollection.render();
        } else if (pageId === 'users') {
            if (window.UsersUI) UsersUI.render();
        } else if (pageId === 'suppliers') {
            if (window.Suppliers) Suppliers.render();
        } else if (pageId === 'purchases') {
            if (window.Purchases) Purchases.render();
        } else if (pageId === 'products') {
            if (window.Products) {
                Products.populateCategoryDropdowns();
                Products.render();
            }
        } else if (pageId === 'categories') {
            if (window.Categories) Categories.render();
        }
    }

    navItems.forEach(item => {
        item.addEventListener('click', function(e) {
            e.preventDefault();
            const pageId = this.dataset.page;
            if (pageId) {
                navigateTo(pageId);
            }
        });
    });

    // View All links
    document.querySelectorAll('.view-all[data-page]').forEach(link => {
        link.addEventListener('click', function(e) {
            e.preventDefault();
            navigateTo(this.dataset.page);
        });
    });
}

/**
 * Language toggle
 */
function setupLanguageToggle() {
    document.querySelectorAll('.lang-btn').forEach(btn => {
        btn.addEventListener('click', function() {
            const lang = this.dataset.lang;
            i18n.setLanguage(lang);
            updateCurrentDate();
            // Re-render lists that show category names
            if (window.Products) {
                Products.populateCategoryDropdowns();
                Products.render();
            }
            if (window.Categories) Categories.render();
        });
    });
}

/**
 * Theme toggle
 */
function setupThemeToggle() {
    const btn = document.getElementById('themeToggle');
    if (!btn) return;

    btn.addEventListener('click', function() {
        const current = document.documentElement.getAttribute('data-theme') || 'light';
        const next = current === 'dark' ? 'light' : 'dark';
        setTheme(next);
    });
}

window.setTheme = function setTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('bms_theme', theme);

    const icon = document.querySelector('#themeToggle i');
    if (icon) {
        icon.className = theme === 'dark' ? 'fas fa-sun' : 'fas fa-moon';
    }

    // Re-render chart with new colors if on dashboard
    if (window.Dashboard && document.getElementById('page-dashboard')?.classList.contains('active')) {
        const sales = Storage.getArray(Storage.KEYS.SALES);
        const activeFilter = document.querySelector('.chart-filter.active');
        const period = activeFilter ? activeFilter.dataset.period : 'week';
        Dashboard.update(); // will re-render chart
    }
}

/**
 * Update current date in header
 */
window.updateCurrentDate = function updateCurrentDate() {
    const el = document.getElementById('currentDate');
    if (!el) return;

    const now = new Date();
    const lang = (window.i18n ? i18n.getCurrentLang() : 'bn');

    // Full date + time so it is not cut off
    if (lang === 'bn') {
        el.textContent = now.toLocaleString('bn-BD', {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
    } else {
        el.textContent = now.toLocaleString('en-GB', {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
    }
    el.title = el.textContent;
}

// Expose navigate for other modules
window.App = {
    navigateTo: function(pageId) {
        const item = document.querySelector(`.nav-item[data-page="${pageId}"]`);
        if (item) item.click();
    }
};

/** Touch/click shimmer glow on cards */
function initShimmerCards() {
    const selector = '.summary-card, .stat-card, .mini-stat, .category-card, .pos-product-card, .card';
    document.addEventListener('touchstart', function(e) {
        const card = e.target.closest(selector);
        if (!card) return;
        card.classList.add('shimmer-on');
        clearTimeout(card._shimmerTimer);
        card._shimmerTimer = setTimeout(() => card.classList.remove('shimmer-on'), 900);
    }, { passive: true });

    document.addEventListener('mousedown', function(e) {
        if (e.button !== 0) return;
        const card = e.target.closest(selector);
        if (!card) return;
        // mouse already has :hover; still trigger shine once on click
        card.classList.add('shimmer-on');
        clearTimeout(card._shimmerTimer);
        card._shimmerTimer = setTimeout(() => card.classList.remove('shimmer-on'), 900);
    });
}
window.initShimmerCards = initShimmerCards;
