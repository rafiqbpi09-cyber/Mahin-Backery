/* ========================================
   Settings Module
   ======================================== */

const Settings = {
    logoData: null,

    init() {
        this.bindEvents();
        this.load();
    },

    bindEvents() {
        const form = document.getElementById('settingsForm');
        if (form) form.addEventListener('submit', (e) => this.save(e));

        const logoInput = document.getElementById('setLogo');
        if (logoInput) {
            logoInput.addEventListener('change', (e) => this.handleLogo(e));
        }

        document.getElementById('setLangBn')?.addEventListener('click', () => {
            i18n.setLanguage('bn');
            this.syncLangButtons();
            updateCurrentDate();
        });
        document.getElementById('setLangEn')?.addEventListener('click', () => {
            i18n.setLanguage('en');
            this.syncLangButtons();
            updateCurrentDate();
        });

        document.getElementById('setThemeLight')?.addEventListener('click', () => setTheme('light'));
        document.getElementById('setThemeDark')?.addEventListener('click', () => setTheme('dark'));

        document.getElementById('btnExportData')?.addEventListener('click', () => this.exportData());
        document.getElementById('btnImportData')?.addEventListener('click', () => {
            document.getElementById('importFileInput')?.click();
        });
        document.getElementById('importFileInput')?.addEventListener('change', (e) => this.importData(e));
        document.getElementById('btnLoadDemo')?.addEventListener('click', () => this.loadDemoData());
        document.getElementById('btnClearData')?.addEventListener('click', () => this.clearAllData());

        document.getElementById('btnFirebaseSave')?.addEventListener('click', () => this.saveFirebaseConfig());
        document.getElementById('btnFirebaseUpload')?.addEventListener('click', () => {
            if (window.FirebaseSync) FirebaseSync.pushAll();
        });
        document.getElementById('btnFirebaseDownload')?.addEventListener('click', () => {
            if (window.FirebaseSync) FirebaseSync.pullAll();
        });
        document.getElementById('btnFirebaseTest')?.addEventListener('click', async () => {
            const ok = window.FirebaseSync && await FirebaseSync.init();
            const status = document.getElementById('firebaseStatus');
            if (status) {
                status.textContent = ok ? 'Connected ✓' : 'Not connected';
                status.style.color = ok ? 'var(--success)' : 'var(--danger)';
            }
            showToast(ok ? 'Firebase connected' : 'Connection failed — check config', ok ? 'success' : 'error');
        });
    },

    load() {
        const s = Storage.initSettings();
        this.logoData = s.logo || null;

        const set = (id, val) => {
            const el = document.getElementById(id);
            if (el) el.value = val || '';
        };
        set('setBakeryName', s.bakeryName);
        set('setPhone', s.phone);
        set('setAddress', s.address);
        set('setEmail', s.email);
        set('setCurrency', s.currency || 'BDT');
        set('setInvoiceFooter', s.invoiceFooter);

        const preview = document.getElementById('setLogoPreview');
        if (preview) {
            if (this.logoData) {
                preview.innerHTML = `<img src="${this.logoData}" alt="Logo">`;
                preview.classList.add('has-image');
            } else {
                preview.innerHTML = `<i class="fas fa-store"></i><span data-i18n="clickToUpload">Click to upload logo</span>`;
                preview.classList.remove('has-image');
            }
        }

        this.syncLangButtons();
        this.updateSidebarLogo(s);
        this.loadFirebaseForm();
    },

    syncLangButtons() {
        const lang = i18n.getCurrentLang();
        document.getElementById('setLangBn')?.classList.toggle('active', lang === 'bn');
        document.getElementById('setLangEn')?.classList.toggle('active', lang === 'en');
    },

    handleLogo(e) {
        const file = e.target.files[0];
        if (!file) return;
        if (file.size > 300 * 1024) {
            showToast('Logo should be under 300KB', 'warning');
            e.target.value = '';
            return;
        }
        const reader = new FileReader();
        reader.onload = (ev) => {
            this.logoData = ev.target.result;
            const preview = document.getElementById('setLogoPreview');
            preview.innerHTML = `<img src="${this.logoData}" alt="Logo">`;
            preview.classList.add('has-image');
        };
        reader.readAsDataURL(file);
    },

    save(e) {
        e.preventDefault();
        const settings = {
            bakeryName: document.getElementById('setBakeryName').value.trim() || 'Mahin Foods Products',
            phone: document.getElementById('setPhone').value.trim(),
            address: document.getElementById('setAddress').value.trim(),
            email: document.getElementById('setEmail').value.trim(),
            currency: document.getElementById('setCurrency').value || 'BDT',
            currencySymbol: document.getElementById('setCurrency').value === 'USD' ? '$'
                : document.getElementById('setCurrency').value === 'INR' ? '₹' : '৳',
            invoiceFooter: document.getElementById('setInvoiceFooter').value.trim() || 'Thank you for your purchase!',
            logo: this.logoData
        };

        Storage.saveData(Storage.KEYS.SETTINGS, settings);
        this.updateSidebarLogo(settings);
        if (window.applyBranding) applyBranding();
        showToast('Settings saved', 'success');
    },

    updateSidebarLogo(s) {
        const logoText = document.querySelector('.logo-text');
        if (logoText && s.bakeryName) {
            // keep short for sidebar
            const name = s.bakeryName.length > 14 ? s.bakeryName.slice(0, 12) + '…' : s.bakeryName;
            logoText.textContent = name;
        }
    },

    exportData() {
        const data = {};
        Object.values(Storage.KEYS).forEach(key => {
            const val = Storage.getData(key);
            if (val !== null) data[key] = val;
        });
        data._exportedAt = new Date().toISOString();
        data._app = 'Bakery Management System';

        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `bakery-backup-${Storage.getToday()}.json`;
        a.click();
        URL.revokeObjectURL(url);
        showToast('Data exported', 'success');
    },

    importData(e) {
        const file = e.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (ev) => {
            try {
                const data = JSON.parse(ev.target.result);
                if (!data || typeof data !== 'object') throw new Error('Invalid file');

                let count = 0;
                Object.values(Storage.KEYS).forEach(key => {
                    if (data[key] !== undefined) {
                        Storage.saveData(key, data[key]);
                        count++;
                    }
                });

                showToast(`Imported ${count} data sets. Reloading...`, 'success');
                setTimeout(() => location.reload(), 1000);
            } catch (err) {
                showToast('Invalid backup file', 'error');
            }
            e.target.value = '';
        };
        reader.readAsText(file);
    },

    loadDemoData() {
        const lang = window.i18n ? i18n.getCurrentLang() : 'bn';
        const msg = lang === 'bn'
            ? 'ডেমো ডেটা লোড হবে (কাস্টমার, সাপ্লায়ার, কিছু বিক্রয়)। চালিয়ে যাবেন?'
            : 'Load demo data (customers, suppliers, sample sales). Continue?';

        document.getElementById('confirmMessage').textContent = msg;
        Categories.deleteCallback = () => {
            // Ensure factory products with prices/stock
            if (window.Products && Products.seedFactoryProducts) {
                Products.seedFactoryProducts();
            }

            // Sample customers
            let customers = Storage.getArray(Storage.KEYS.CUSTOMERS);
            const demoCustomers = [
                { name: 'করিম ভাই', mobile: '01711111111', address: 'মিরপুর, ঢাকা', due: 0 },
                { name: 'রহিম স্টোর', mobile: '01822222222', address: 'মোহাম্মদপুর', due: 150 },
                { name: 'আল-আমিন শপ', mobile: '01933333333', address: 'গুলশান', due: 0 },
                { name: 'Walk-in Regular', mobile: '01644444444', address: 'ধানমন্ডি', due: 50 }
            ];
            const existingMobiles = new Set(customers.map(c => c.mobile));
            demoCustomers.forEach(c => {
                if (!existingMobiles.has(c.mobile)) {
                    customers.push({
                        id: Storage.generateId('cus'),
                        name: c.name,
                        mobile: c.mobile,
                        address: c.address,
                        email: '',
                        dueAmount: c.due,
                        totalPurchased: 0,
                        status: 'active',
                        createdAt: new Date().toISOString()
                    });
                }
            });
            Storage.saveData(Storage.KEYS.CUSTOMERS, customers);

            // Sample suppliers
            let suppliers = Storage.getArray(Storage.KEYS.SUPPLIERS);
            const demoSuppliers = [
                { name: 'ঢাকা ফ্লাওয়ার মিল', mobile: '01755555555', address: 'সাভার' },
                { name: 'সুইট সুগার ট্রেডার্স', mobile: '01866666666', address: 'নারায়ণগঞ্জ' }
            ];
            const existingSup = new Set(suppliers.map(s => s.mobile));
            demoSuppliers.forEach(s => {
                if (!existingSup.has(s.mobile)) {
                    suppliers.push({
                        id: Storage.generateId('sup'),
                        name: s.name,
                        mobile: s.mobile,
                        address: s.address,
                        email: '',
                        dueAmount: 0,
                        status: 'active',
                        createdAt: new Date().toISOString()
                    });
                }
            });
            Storage.saveData(Storage.KEYS.SUPPLIERS, suppliers);

            // Sample sales (last few days) from products with stock
            const products = Storage.getArray(Storage.KEYS.PRODUCTS).filter(p => Number(p.sellingPrice) > 0);
            let sales = Storage.getArray(Storage.KEYS.SALES);
            if (sales.length < 5 && products.length > 0) {
                const today = new Date();
                for (let d = 0; d < 5; d++) {
                    const date = new Date(today);
                    date.setDate(date.getDate() - d);
                    const p = products[d % products.length];
                    const qty = 2 + (d % 4);
                    const total = qty * Number(p.sellingPrice);
                    sales.push({
                        id: Storage.generateId('sale'),
                        invoiceNo: 'INV-' + date.toISOString().slice(0, 10).replace(/-/g, '') + '-' + (d + 1),
                        customerId: customers[d % customers.length]?.id || null,
                        customerName: customers[d % customers.length]?.name || 'Walk-in',
                        items: [{
                            productId: p.id,
                            name: p.name,
                            qty,
                            price: Number(p.sellingPrice),
                            purchasePrice: Number(p.purchasePrice) || 0,
                            total
                        }],
                        subtotal: total,
                        discount: 0,
                        total,
                        paid: total,
                        due: 0,
                        paymentMethod: ['Cash', 'bKash', 'Nagad', 'Cash', 'Card'][d],
                        status: 'paid',
                        createdAt: date.toISOString(),
                        date: date.toISOString().slice(0, 10)
                    });
                }
                Storage.saveData(Storage.KEYS.SALES, sales);
            }

            // Sample expense
            let expenses = Storage.getArray(Storage.KEYS.EXPENSES);
            if (expenses.length === 0) {
                expenses.push(
                    { id: Storage.generateId('exp'), title: 'বিদ্যুৎ বিল', category: 'Utility', amount: 3500, date: Storage.getToday(), note: '', createdAt: new Date().toISOString() },
                    { id: Storage.generateId('exp'), title: 'গ্যাস', category: 'Utility', amount: 1200, date: Storage.getToday(), note: '', createdAt: new Date().toISOString() },
                    { id: Storage.generateId('exp'), title: 'কর্মী বেতন অগ্রিম', category: 'Salary', amount: 5000, date: Storage.getToday(), note: '', createdAt: new Date().toISOString() }
                );
                Storage.saveData(Storage.KEYS.EXPENSES, expenses);
            }

            showToast(lang === 'bn' ? 'ডেমো ডেটা লোড হয়েছে। রিলোড হচ্ছে...' : 'Demo data loaded. Reloading...', 'success');
            setTimeout(() => location.reload(), 900);
        };
        document.getElementById('confirmModal').classList.add('active');
    },

    clearAllData() {
        document.getElementById('confirmMessage').textContent =
            'Delete ALL data (products, sales, customers…)? This cannot be undone!';

        Categories.deleteCallback = () => {
            Object.values(Storage.KEYS).forEach(key => {
                if (key !== Storage.KEYS.LANGUAGE && key !== Storage.KEYS.THEME) {
                    localStorage.removeItem(key);
                }
            });
            Storage.initStorage();
            showToast('All data cleared. Reloading...', 'success');
            setTimeout(() => location.reload(), 800);
        };
        document.getElementById('confirmModal').classList.add('active');
    }
};

window.Settings = Settings;
