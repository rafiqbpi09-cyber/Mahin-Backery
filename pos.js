/* ========================================
   POS / Sales Module
   ======================================== */

const POS = {
    cart: [],
    paymentMethod: 'Cash',
    selectedCategory: '',

    init() {
        this.bindEvents();
        this.loadCustomers();
        this.renderCategoryTabs();
        this.renderProducts();
        this.renderCart();
    },

    bindEvents() {
        const search = document.getElementById('posSearch');
        if (search) {
            search.addEventListener('input', () => this.renderProducts());
        }

        const clearBtn = document.getElementById('posClearCart');
        if (clearBtn) {
            clearBtn.addEventListener('click', () => {
                if (this.cart.length === 0) return;
                if (confirm('Clear entire cart?')) {
                    this.cart = [];
                    this.renderCart();
                }
            });
        }

        const discount = document.getElementById('posDiscount');
        if (discount) {
            discount.addEventListener('input', () => this.updateTotals());
        }

        const paid = document.getElementById('posPaid');
        if (paid) {
            paid.addEventListener('input', () => this.updateTotals());
        }

        document.querySelectorAll('#posPaymentMethods .pay-method').forEach(btn => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('#posPaymentMethods .pay-method').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                this.paymentMethod = btn.dataset.method;
                this.showPayRefFields(this.paymentMethod);
            });
        });
        this.showPayRefFields(this.paymentMethod || 'Cash');

        const checkout = document.getElementById('posCheckout');
        if (checkout) {
            checkout.addEventListener('click', () => this.completeSale());
        }

        // Print button is bound per-memo in showInvoice (clean 1-page print)
    },

    loadCustomers() {
        const select = document.getElementById('posCustomer');
        if (!select) return;
        const customers = Storage.getArray(Storage.KEYS.CUSTOMERS);
        const current = select.value;
        select.innerHTML = '<option value="">Walk-in Customer</option>';
        customers.forEach(c => {
            const due = Number(c.due) || 0;
            const dueTag = due > 0 ? ` · বাকি ${Storage.formatCurrency(due)}` : '';
            select.innerHTML += `<option value="${c.id}">${escapeHtml(c.name)}${c.mobile ? ' (' + c.mobile + ')' : ''}${dueTag}</option>`;
        });
        if (current) select.value = current;
        if (!select.dataset.prevDueBound) {
            select.dataset.prevDueBound = '1';
            select.addEventListener('change', () => this.updateCustomerPrevDueHint());
        }
        this.updateCustomerPrevDueHint();
    },

    updateCustomerPrevDueHint() {
        const hint = document.getElementById('posCustomerPrevDue');
        const select = document.getElementById('posCustomer');
        if (!hint || !select) return;
        const id = select.value;
        if (!id) {
            hint.hidden = true;
            hint.textContent = '';
            return;
        }
        const cust = Storage.getArray(Storage.KEYS.CUSTOMERS).find(c => c.id === id);
        const due = cust ? (Number(cust.due) || 0) : 0;
        const isBn = (window.i18n ? i18n.getCurrentLang() : 'bn') === 'bn';
        if (due > 0) {
            hint.hidden = false;
            hint.innerHTML = `<i class="fas fa-exclamation-circle"></i> ${isBn ? 'পূর্বের বাকি' : 'Previous due'}: <strong>${Storage.formatCurrency(due)}</strong>`;
        } else {
            hint.hidden = true;
            hint.textContent = '';
        }
    },

    renderCategoryTabs() {
        const sel = document.getElementById('posCategorySelect');
        if (!sel) return;

        const categories = Categories.getAll().filter(c => c.status === 'active');
        const lang = window.i18n ? i18n.getCurrentLang() : 'en';
        const current = this.selectedCategory || '';

        let html = `<option value="">All Categories</option>`;
        categories.forEach(c => {
            const name = lang === 'bn' && c.nameBn ? c.nameBn : c.name;
            html += `<option value="${c.id}">${escapeHtml(name)}</option>`;
        });
        sel.innerHTML = html;
        sel.value = current;

        // Bind once
        if (!sel.dataset.bound) {
            sel.dataset.bound = '1';
            sel.addEventListener('change', () => {
                this.selectedCategory = sel.value || '';
                this.renderProducts();
            });
        }
    },

    renderProducts() {
        const grid = document.getElementById('posProductsGrid');
        if (!grid) return;

        const search = (document.getElementById('posSearch')?.value || '').toLowerCase();
        let products = Products.getAll().filter(p => p.status === 'active');

        if (this.selectedCategory) {
            products = products.filter(p => p.categoryId === this.selectedCategory);
        }
        if (search) {
            products = products.filter(p =>
                (p.name || '').toLowerCase().includes(search) ||
                (p.code || '').toLowerCase().includes(search)
            );
        }

        if (products.length === 0) {
            grid.innerHTML = `
                <div style="grid-column:1/-1;text-align:center;padding:40px;color:var(--text-muted)">
                    <i class="fas fa-box-open" style="font-size:2rem;opacity:0.3;display:block;margin-bottom:10px"></i>
                    <p>No products found</p>
                </div>
            `;
            return;
        }

        grid.innerHTML = products.map(p => {
            const stock = Number(p.currentStock) || 0;
            const min = Number(p.minStock) || 0;
            const lang = window.i18n ? i18n.getCurrentLang() : 'bn';
            let stockClass = '';
            let stockText = lang === 'bn' ? `স্টক: ${stock}` : `Stock: ${stock}`;
            if (stock <= 0) {
                stockClass = 'out';
                stockText = lang === 'bn' ? 'স্টক শেষ' : 'Out of stock';
            } else if (stock <= min) {
                stockClass = 'low';
                stockText = lang === 'bn' ? `কম: ${stock}` : `Low: ${stock}`;
            }

            let img = `<i class="fas fa-cookie-bite"></i>`;
            if (p.image) img = `<img src="${p.image}" alt="">`;

            return `
                <div class="pos-product-card ${stock <= 0 ? 'out-of-stock' : ''}"
                     data-id="${p.id}"
                     onclick="POS.addToCart('${p.id}')">
                    <div class="pos-product-img">${img}</div>
                    <div class="pos-product-name">${escapeHtml(p.name)}</div>
                    <div class="pos-product-price">${Storage.formatCurrency(p.sellingPrice)}</div>
                    <div class="pos-product-stock ${stockClass}">${stockText}</div>
                </div>
            `;
        }).join('');
    },

    addToCart(productId) {
        const product = Products.getById(productId);
        if (!product) return;

        const stock = Number(product.currentStock) || 0;
        if (stock <= 0) {
            const lang = window.i18n ? i18n.getCurrentLang() : 'bn';
            showToast(lang === 'bn' ? 'পণ্যের স্টক শেষ' : 'Product is out of stock', 'warning');
            return;
        }

        const existing = this.cart.find(item => item.productId === productId);
        if (existing) {
            if (existing.qty >= stock) {
                showToast('Not enough stock', 'warning');
                return;
            }
            existing.qty += 1;
        } else {
            this.cart.push({
                productId: product.id,
                name: product.name,
                price: Number(product.sellingPrice) || 0,
                purchasePrice: Number(product.purchasePrice) || 0,
                qty: 1,
                unit: product.unit || 'pcs',
                maxStock: stock
            });
        }

        this.renderCart();
    },

    changeQty(productId, delta) {
        const item = this.cart.find(i => i.productId === productId);
        if (!item) return;

        const product = Products.getById(productId);
        const stock = product ? (Number(product.currentStock) || 0) : item.maxStock;

        const newQty = item.qty + delta;
        if (newQty <= 0) {
            this.cart = this.cart.filter(i => i.productId !== productId);
        } else if (newQty > stock) {
            showToast('Not enough stock', 'warning');
            return;
        } else {
            item.qty = newQty;
        }
        this.renderCart();
    },

    removeFromCart(productId) {
        this.cart = this.cart.filter(i => i.productId !== productId);
        this.renderCart();
    },

    getSubtotal() {
        return this.cart.reduce((sum, item) => sum + item.price * item.qty, 0);
    },

    updateTotals() {
        const subtotal = this.getSubtotal();
        let discount = parseFloat(document.getElementById('posDiscount')?.value) || 0;
        if (discount < 0) discount = 0;
        if (discount > subtotal) discount = subtotal;

        const grand = Math.max(0, subtotal - discount);
        let paid = parseFloat(document.getElementById('posPaid')?.value);
        if (isNaN(paid)) paid = 0;
        if (paid < 0) paid = 0;

        const due = Math.max(0, grand - paid);
        const change = Math.max(0, paid - grand);

        const subEl = document.getElementById('posSubtotal');
        const grandEl = document.getElementById('posGrandTotal');
        const dueEl = document.getElementById('posDue');
        if (subEl) subEl.textContent = Storage.formatCurrency(subtotal);
        if (grandEl) grandEl.textContent = Storage.formatCurrency(grand);
        if (dueEl) dueEl.textContent = Storage.formatCurrency(due);

        const changeRow = document.getElementById('posChangeRow');
        const changeEl = document.getElementById('posChange');
        if (changeEl) changeEl.textContent = Storage.formatCurrency(change);
        if (changeRow) changeRow.style.display = change > 0 ? '' : 'none';

        const checkout = document.getElementById('posCheckout');
        if (checkout) {
            checkout.disabled = this.cart.length === 0;
        }

        return { subtotal, discount, grand, paid, due, change };
    },

    updateCartCount() {
        const el = document.getElementById('posCartCount');
        if (!el) return;
        const isBn = (window.i18n ? i18n.getCurrentLang() : 'bn') === 'bn';
        const lines = this.cart.length;
        const qty = this.cart.reduce((s, it) => s + (Number(it.qty) || 0), 0);
        el.textContent = isBn
            ? `${lines} আইটেম · ${qty} পিস`
            : `${lines} items · ${qty} pcs`;
        el.classList.toggle('has-items', lines > 0);
    },

    renderCart() {
        const container = document.getElementById('posCartItems');
        if (!container) return;

        this.updateCartCount();

        if (this.cart.length === 0) {
            container.innerHTML = `
                <div class="pos-cart-empty">
                    <i class="fas fa-shopping-basket"></i>
                    <p data-i18n="cartEmpty">Cart is empty. Add products.</p>
                </div>
            `;
            this.updateTotals();
            return;
        }

        container.innerHTML = this.cart.map(item => `
            <div class="pos-cart-item">
                <div class="pos-cart-item-info">
                    <strong>${escapeHtml(item.name)}</strong>
                    <small>${Storage.formatCurrency(item.price)} × ${item.qty}</small>
                </div>
                <div class="pos-qty-controls">
                    <button class="pos-qty-btn" onclick="POS.changeQty('${item.productId}', -1)">
                        <i class="fas fa-minus"></i>
                    </button>
                    <span class="pos-qty-val">${item.qty}</span>
                    <button class="pos-qty-btn" onclick="POS.changeQty('${item.productId}', 1)">
                        <i class="fas fa-plus"></i>
                    </button>
                </div>
                <div class="pos-cart-item-total">${Storage.formatCurrency(item.price * item.qty)}</div>
                <button class="pos-cart-item-remove" onclick="POS.removeFromCart('${item.productId}')" title="Remove">
                    <i class="fas fa-times"></i>
                </button>
            </div>
        `).join('');

        this.updateTotals();
    },

    generateInvoiceNo() {
        const sales = Storage.getArray(Storage.KEYS.SALES);
        const today = Storage.getToday().replace(/-/g, '');
        const todayCount = sales.filter(s => s.invoiceNo && s.invoiceNo.includes(today)).length + 1;
        return `INV-${today}-${String(todayCount).padStart(3, '0')}`;
    },

    showPayRefFields(method, rootId) {
        const root = document.getElementById(rootId || 'posPayRefBox');
        if (!root) return;
        root.querySelectorAll('.pos-pay-ref-fields').forEach(el => {
            el.hidden = el.getAttribute('data-for') !== method;
        });
    },

    collectPaymentRef(prefix) {
        // prefix: '' for POS (posRef*), 'recv' for receive modal
        const method = this.paymentMethod || 'Cash';
        const g = (id) => (document.getElementById(id)?.value || '').trim();
        const ref = { method, receivedBy: '', accountNo: '', trxId: '', cardLast4: '', authCode: '', otherRef: '', summary: '' };

        if (prefix === 'recv') {
            const m = document.getElementById('receivePaymentMethod')?.value || 'Cash';
            ref.method = m;
            if (m === 'Cash') {
                ref.receivedBy = g('recvRefCashBy');
                ref.summary = ref.receivedBy ? `Cash · ${ref.receivedBy}` : 'Cash';
            } else if (m === 'bKash') {
                ref.accountNo = g('recvRefBkashNo');
                ref.trxId = g('recvRefBkashTrx');
                ref.summary = [ref.accountNo && `bKash ${ref.accountNo}`, ref.trxId && `Trx ${ref.trxId}`].filter(Boolean).join(' · ') || 'bKash';
            } else if (m === 'Nagad') {
                ref.accountNo = g('recvRefNagadNo');
                ref.trxId = g('recvRefNagadTrx');
                ref.summary = [ref.accountNo && `Nagad ${ref.accountNo}`, ref.trxId && `Trx ${ref.trxId}`].filter(Boolean).join(' · ') || 'Nagad';
            } else if (m === 'Card') {
                ref.cardLast4 = g('recvRefCardLast4');
                ref.authCode = g('recvRefCardAuth');
                ref.summary = [ref.cardLast4 && `Card ****${ref.cardLast4}`, ref.authCode && `Auth ${ref.authCode}`].filter(Boolean).join(' · ') || 'Card';
            } else {
                ref.otherRef = g('recvRefOther');
                ref.summary = ref.otherRef || 'Other';
            }
            return ref;
        }

        if (method === 'Cash') {
            ref.receivedBy = g('posRefCashBy');
            ref.summary = ref.receivedBy ? `Cash · Received by: ${ref.receivedBy}` : 'Cash';
        } else if (method === 'bKash') {
            ref.accountNo = g('posRefBkashNo');
            ref.trxId = g('posRefBkashTrx');
            ref.summary = [ref.accountNo && `bKash ${ref.accountNo}`, ref.trxId && `Trx ${ref.trxId}`].filter(Boolean).join(' · ') || 'bKash';
        } else if (method === 'Nagad') {
            ref.accountNo = g('posRefNagadNo');
            ref.trxId = g('posRefNagadTrx');
            ref.summary = [ref.accountNo && `Nagad ${ref.accountNo}`, ref.trxId && `Trx ${ref.trxId}`].filter(Boolean).join(' · ') || 'Nagad';
        } else if (method === 'Card') {
            ref.cardLast4 = g('posRefCardLast4');
            ref.authCode = g('posRefCardAuth');
            ref.summary = [ref.cardLast4 && `Card ****${ref.cardLast4}`, ref.authCode && `Auth ${ref.authCode}`].filter(Boolean).join(' · ') || 'Card';
        } else {
            ref.otherRef = g('posRefOther');
            ref.summary = ref.otherRef || 'Other';
        }
        return ref;
    },

    clearPayRefFields() {
        ['posRefCashBy', 'posRefBkashNo', 'posRefBkashTrx', 'posRefNagadNo', 'posRefNagadTrx',
            'posRefCardLast4', 'posRefCardAuth', 'posRefOther'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.value = '';
        });
    },

    /**
     * Rule:
     * - পরিশোধ 0 → মেমো OK (ডিউ)
     * - পরিশোধ > 0 → ক্যাশ গ্রহণকারী নাম / bKash Trx / ইত্যাদি বাধ্যতামূলক, নাহলে মেমো আটকে
     */
    validatePaymentSecurity() {
        const langBn = (window.i18n ? i18n.getCurrentLang() : 'bn') === 'bn';
        const activePayBtn = document.querySelector('#posPaymentMethods .pay-method.active');
        if (activePayBtn && activePayBtn.dataset.method) {
            this.paymentMethod = activePayBtn.dataset.method;
        }
        const m = this.paymentMethod || 'Cash';
        this.showPayRefFields(m);

        // Always re-read paid from DOM
        const paidEl = document.getElementById('posPaid');
        let paidNow = paidEl ? parseFloat(String(paidEl.value).replace(/,/g, '')) : 0;
        if (isNaN(paidNow) || paidNow < 0) paidNow = 0;
        paidNow = Math.round(paidNow * 100) / 100;

        const payRef = this.collectPaymentRef();

        // Paid = 0 → allow memo (full due)
        if (paidNow <= 0) {
            return { ok: true, msg: '', focusId: '', method: m, payRef, paid: 0 };
        }

        // Paid > 0 → require security fields
        let msg = '';
        let focusId = '';
        if (m === 'Cash') {
            const name = (document.getElementById('posRefCashBy')?.value || payRef.receivedBy || '').trim();
            if (!name) {
                msg = langBn
                    ? 'পরিশোধ টাকা আছে — ক্যাশ গ্রহণকারীর নাম লিখুন। নাম ছাড়া মেমো তৈরি হবে না।'
                    : 'Paid amount > 0 — enter cash receiver name. Memo blocked.';
                focusId = 'posRefCashBy';
            }
        } else if (m === 'bKash') {
            const trx = (document.getElementById('posRefBkashTrx')?.value || payRef.trxId || '').trim();
            if (!trx) {
                msg = langBn
                    ? 'পরিশোধ আছে — bKash TrxID লিখুন। ছাড়া মেমো হবে না।'
                    : 'Paid amount > 0 — enter bKash TrxID. Memo blocked.';
                focusId = 'posRefBkashTrx';
            }
        } else if (m === 'Nagad') {
            const trx = (document.getElementById('posRefNagadTrx')?.value || payRef.trxId || '').trim();
            if (!trx) {
                msg = langBn
                    ? 'পরিশোধ আছে — Nagad ট্রানজেকশন নম্বর লিখুন। ছাড়া মেমো হবে না।'
                    : 'Paid amount > 0 — enter Nagad TrxID. Memo blocked.';
                focusId = 'posRefNagadTrx';
            }
        } else if (m === 'Card') {
            const last4 = (document.getElementById('posRefCardLast4')?.value || '').trim();
            const auth = (document.getElementById('posRefCardAuth')?.value || '').trim();
            if (!last4 || !auth) {
                msg = langBn
                    ? 'পরিশোধ আছে — কার্ড শেষ ৪ ডিজিট ও অ্যাপ্রুভাল কোড লিখুন।'
                    : 'Paid amount > 0 — enter card details. Memo blocked.';
                focusId = !last4 ? 'posRefCardLast4' : 'posRefCardAuth';
            }
        } else {
            const other = (document.getElementById('posRefOther')?.value || '').trim();
            if (!other) {
                msg = langBn
                    ? 'পরিশোধ আছে — রেফারেন্স/তথ্য লিখুন। ছাড়া মেমো হবে না।'
                    : 'Paid amount > 0 — enter reference. Memo blocked.';
                focusId = 'posRefOther';
            }
        }

        // Refresh payRef after possible empty check
        const finalRef = this.collectPaymentRef();
        return { ok: !msg, msg, focusId, method: m, payRef: finalRef, paid: paidNow };
    },

    completeSale() {
        if (this.cart.length === 0) {
            showToast(window.i18n?.getCurrentLang() === 'bn' ? 'কার্টে কোনো পণ্য নেই' : 'Cart is empty', 'warning');
            return;
        }

        // HARD RULE: paid > 0 must have receiver/ref — else block memo
        const sec = this.validatePaymentSecurity();
        if (!sec.ok) {
            if (typeof showToast === 'function') showToast(sec.msg, 'error');
            try { alert(sec.msg); } catch (e) { /* ignore */ }
            this.showPayRefFields(sec.method || 'Cash');
            const el = document.getElementById(sec.focusId);
            if (el) {
                try { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e2) {}
                el.focus();
                el.classList.add('ref-required-flash');
                setTimeout(() => el.classList.remove('ref-required-flash'), 2500);
            }
            return; // STOP — no memo created
        }
        const payRef = sec.payRef;
        this.paymentMethod = sec.method;

        let totals = this.updateTotals();

        let paidNow = typeof sec.paid === 'number' ? sec.paid : parseFloat(document.getElementById('posPaid')?.value);
        if (isNaN(paidNow) || paidNow < 0) paidNow = 0;
        totals.paid = paidNow;
        totals.due = Math.max(0, (totals.grand || 0) - paidNow);
        totals.change = Math.max(0, paidNow - (totals.grand || 0));

        // Validate stock again
        for (const item of this.cart) {
            const product = Products.getById(item.productId);
            const stock = product ? (Number(product.currentStock) || 0) : 0;
            if (item.qty > stock) {
                const lang = window.i18n ? i18n.getCurrentLang() : 'bn';
                showToast(lang === 'bn' ? `${item.name} এর পর্যাপ্ত স্টক নেই` : `Not enough stock for ${item.name}`, 'error');
                return;
            }
        }

        const customerSelect = document.getElementById('posCustomer');
        const customerId = customerSelect?.value || '';
        let customerName = 'Walk-in Customer';
        const langSale = window.i18n ? i18n.getCurrentLang() : 'bn';
        // Credit sale without customer — soft warning
        if (totals.due > 0 && !customerId) {
            const ok = confirm(langSale === 'bn'
                ? 'গ্রাহক সিলেক্ট করা হয়নি। বাকি Walk-in হিসেবে সেভ হবে। চালিয়ে যাবেন?'
                : 'No customer selected. Due will be saved as Walk-in. Continue?');
            if (!ok) return;
        }
        // Capture previous outstanding due BEFORE this sale updates balance
        let previousDue = 0;
        let previousAdvance = 0;
        if (customerId) {
            const customers = Storage.getArray(Storage.KEYS.CUSTOMERS);
            const cust = customers.find(c => c.id === customerId);
            if (cust) {
                customerName = cust.name;
                previousDue = Math.max(0, Number(cust.due) || 0);
                previousAdvance = Math.max(0, Number(cust.advance) || 0);
            }
        }
        // This bill's new due + previous remaining after any overpay logic shown on memo:
        // simple display: previousDue (before sale), thisDue (this invoice), totalDue after = previousDue + thisDue
        // (actual ledger may reduce previousDue if paid > bill — we recompute after update below)
        const thisDue = totals.due;

        const invoiceNo = this.generateInvoiceNo();
        const now = new Date().toISOString();

        const sale = {
            id: Storage.generateId('sale'),
            invoiceNo,
            date: now,
            customerId: customerId || null,
            customerName,
            items: this.cart.map(item => ({
                productId: item.productId,
                name: item.name,
                price: item.price,
                purchasePrice: item.purchasePrice,
                qty: item.qty,
                total: item.price * item.qty
            })),
            subtotal: totals.subtotal,
            discount: totals.discount,
            grandTotal: totals.grand,
            paidAmount: totals.paid,
            dueAmount: totals.due,
            changeAmount: totals.change || 0,
            previousDue: previousDue,
            previousAdvance: previousAdvance,
            totalDueAfter: previousDue + thisDue, // updated after customer ledger if needed
            paymentMethod: this.paymentMethod,
            paymentRef: payRef,
            status: totals.due > 0 ? 'due' : 'paid',
            createdAt: now,
            createdBy: window.Auth ? Auth.createdByLabel() : '',
            createdByName: window.Auth?.currentUser()?.name || '',
            createdById: window.Auth?.currentUser()?.employeeId || ''
        };

        // Save sale
        const sales = Storage.getArray(Storage.KEYS.SALES);
        sales.push(sale);
        Storage.saveData(Storage.KEYS.SALES, sales);

        // Decrease stock
        let products = Products.getAll();
        this.cart.forEach(item => {
            const idx = products.findIndex(p => p.id === item.productId);
            if (idx !== -1) {
                products[idx].currentStock = Math.max(0, (Number(products[idx].currentStock) || 0) - item.qty);
                products[idx].updatedAt = now;
            }
        });
        Storage.saveData(Storage.KEYS.PRODUCTS, products);

        // Stock movement history
        let movements = Storage.getArray(Storage.KEYS.STOCK_MOVEMENTS);
        this.cart.forEach(item => {
            movements.push({
                id: Storage.generateId('mov'),
                productId: item.productId,
                productName: item.name,
                type: 'out',
                quantity: item.qty,
                reason: 'Sale',
                reference: invoiceNo,
                date: now
            });
        });
        Storage.saveData(Storage.KEYS.STOCK_MOVEMENTS, movements);

        // Update customer: Due + Advance
        if (customerId) {
            let customers = Storage.getArray(Storage.KEYS.CUSTOMERS);
            const cIdx = customers.findIndex(c => c.id === customerId);
            if (cIdx !== -1) {
                const c = customers[cIdx];
                let due = Number(c.due) || 0;
                let advance = Number(c.advance) || 0;
                const grand = totals.grand;
                let paid = totals.paid;

                c.totalPurchase = (Number(c.totalPurchase) || 0) + grand;
                c.paid = (Number(c.paid) || 0) + paid;

                // 1) Use existing advance against this bill first
                const useAdv = Math.min(advance, grand);
                advance -= useAdv;
                let remainBill = grand - useAdv;

                // 2) Apply paid cash to remaining bill
                if (paid >= remainBill) {
                    const extra = paid - remainBill;
                    remainBill = 0;
                    // 3) Extra pays old due, then becomes advance
                    const payOldDue = Math.min(extra, due);
                    due -= payOldDue;
                    advance += (extra - payOldDue);
                } else {
                    due += (remainBill - paid);
                }

                c.due = Math.max(0, due);
                c.advance = Math.max(0, advance);
                c.lastPurchaseDate = now;
                customers[cIdx] = c;
                Storage.saveData(Storage.KEYS.CUSTOMERS, customers);
                // Sync memo totals with actual ledger after this sale
                sale.totalDueAfter = Math.max(0, Number(c.due) || 0);
                sale.totalAdvanceAfter = Math.max(0, Number(c.advance) || 0);
                // Persist updated sale fields
                const salesUpd = Storage.getArray(Storage.KEYS.SALES);
                const sIdx = salesUpd.findIndex(s => s.id === sale.id);
                if (sIdx !== -1) {
                    salesUpd[sIdx].previousDue = sale.previousDue;
                    salesUpd[sIdx].totalDueAfter = sale.totalDueAfter;
                    salesUpd[sIdx].totalAdvanceAfter = sale.totalAdvanceAfter;
                    Storage.saveData(Storage.KEYS.SALES, salesUpd);
                }
                if (window.Customers) Customers.render();
            }
        }

        // Clear cart
        this.cart = [];
        document.getElementById('posDiscount').value = 0;
        document.getElementById('posPaid').value = 0;
        this.clearPayRefFields();
        this.renderCart();
        this.renderProducts();

        // Show professional memo
        this.showInvoice(sale);

        // Refresh other modules
        if (window.Dashboard) Dashboard.update();
        if (window.Products) Products.render();

        const lang = window.i18n ? i18n.getCurrentLang() : 'bn';
        showToast(lang === 'bn' ? 'বিক্রয় সম্পন্ন! মেমো তৈরি হয়েছে' : 'Sale completed! Memo created', 'success');
    },

    /**
     * Professional bilingual sales memo (মেমো)
     * Supports on-screen preview, A4 print, thermal-style print, WhatsApp share
     */
    showInvoice(sale) {
        const settings = Storage.initSettings();
        const content = document.getElementById('invoiceContent');
        if (!content) return;

        const lang = window.i18n ? i18n.getCurrentLang() : 'bn';
        const isBn = lang === 'bn';

        const dateStr = new Date(sale.date).toLocaleString(isBn ? 'bn-BD' : 'en-GB', {
            day: '2-digit', month: 'short', year: 'numeric',
            hour: '2-digit', minute: '2-digit'
        });

        const statusLabel = sale.status === 'due'
            ? (isBn ? 'বাকি আছে' : 'DUE')
            : (isBn ? 'পরিশোধিত' : 'PAID');
        const statusClass = sale.status === 'due' ? 'memo-status-due' : 'memo-status-paid';

        const L = {
            memo: isBn ? 'বিক্রয় মেমো' : 'SALES MEMO',
            memoNo: isBn ? 'মেমো নং' : 'Memo No',
            date: isBn ? 'তারিখ' : 'Date',
            customer: isBn ? 'গ্রাহক' : 'Customer',
            payment: isBn ? 'পেমেন্ট' : 'Payment',
            sl: isBn ? 'ক্রম' : '#',
            product: isBn ? 'পণ্যের নাম' : 'Product',
            qty: isBn ? 'পরিমাণ' : 'Qty',
            rate: isBn ? 'দর' : 'Rate',
            total: isBn ? 'মোট' : 'Total',
            subtotal: isBn ? 'সাবটোটাল' : 'Subtotal',
            discount: isBn ? 'ডিসকাউন্ট' : 'Discount',
            grand: isBn ? 'সর্বমোট' : 'Grand Total',
            paid: isBn ? 'পরিশোধিত' : 'Paid',
            due: isBn ? 'এই মেমোর বাকি' : 'This bill due',
            prevDue: isBn ? 'পূর্বের বাকি' : 'Previous due',
            totalDue: isBn ? 'মোট বাকি' : 'Total due',
            change: isBn ? 'ফেরত' : 'Change',
            thanks: isBn ? 'আবার আসবেন!' : 'Thank you! Visit again!',
            signature: isBn ? 'বিক্রেতার স্বাক্ষর' : 'Seller Signature',
            customerSign: isBn ? 'গ্রাহকের স্বাক্ষর' : 'Customer Signature',
            items: isBn ? 'আইটেম' : 'Items'
        };

        const prevDue = Math.max(0, Number(sale.previousDue) || 0);
        const thisDue = Math.max(0, Number(sale.dueAmount) || 0);
        const totalDueAfter = sale.totalDueAfter != null
            ? Math.max(0, Number(sale.totalDueAfter) || 0)
            : (prevDue + thisDue);
        const showPrevDueBlock = sale.customerId && (prevDue > 0 || totalDueAfter > 0);

        const itemRows = sale.items.map((item, i) => `
            <tr>
                <td class="c">${i + 1}</td>
                <td>${escapeHtml(item.name)}</td>
                <td class="c">${item.qty}</td>
                <td class="r">${Storage.formatCurrency(item.price)}</td>
                <td class="r">${Storage.formatCurrency(item.total)}</td>
            </tr>
        `).join('');

        const changeAmt = sale.changeAmount || Math.max(0, (sale.paidAmount || 0) - (sale.grandTotal || 0));

        content.innerHTML = `
            <div class="memo-toolbar no-print">
                <button type="button" class="btn btn-primary btn-sm" id="btnMemoPrintA4" title="A4 Print">
                    <i class="fas fa-print"></i> ${isBn ? 'প্রিন্ট (A4)' : 'Print A4'}
                </button>
                <button type="button" class="btn btn-secondary btn-sm" id="btnMemoPrintThermal" title="80mm Thermal">
                    <i class="fas fa-receipt"></i> ${isBn ? 'থার্মাল রিসিট' : 'Thermal'}
                </button>
                <button type="button" class="btn btn-sm" id="btnMemoWhatsApp" style="background:#25D366;color:#fff;border:none;box-shadow:0 2px 8px rgba(37,211,102,0.35)">
                    <i class="fab fa-whatsapp"></i> WhatsApp
                </button>
                <button type="button" class="btn btn-secondary btn-sm" id="btnMemoCopy">
                    <i class="fas fa-copy"></i> ${isBn ? 'কপি' : 'Copy'}
                </button>
            </div>

            <div class="invoice-paper memo-paper" id="invoicePrintArea" data-print-mode="a4">
                <div class="memo-top-bar"></div>
                <div class="invoice-header memo-header">
                    ${settings.logo ? `<img src="${settings.logo}" alt="Logo" class="memo-logo">` : `<div class="memo-logo-icon"><i class="fas fa-bread-slice"></i></div>`}
                    <h1>${escapeHtml(settings.bakeryName || 'Mahin Foods')}</h1>
                    <p class="memo-tagline">${escapeHtml(settings.address || '')}</p>
                    <p class="memo-contact">
                        ${settings.phone ? `<span><i class="fas fa-phone"></i> ${escapeHtml(settings.phone)}</span>` : ''}
                        ${settings.email ? `<span><i class="fas fa-envelope"></i> ${escapeHtml(settings.email)}</span>` : ''}
                    </p>
                    <div class="memo-title-badge">${L.memo}</div>
                </div>

                <div class="memo-info-grid">
                    <div class="memo-info-box">
                        <div><span class="lbl">${L.memoNo}</span> <strong>${escapeHtml(sale.invoiceNo)}</strong></div>
                        <div><span class="lbl">${L.date}</span> ${dateStr}</div>
                    </div>
                    <div class="memo-info-box right">
                        <div><span class="lbl">${L.customer}</span> <strong>${escapeHtml(sale.customerName || (isBn ? 'নগদ গ্রাহক' : 'Walk-in'))}</strong></div>
                        <div><span class="lbl">${L.payment}</span> ${escapeHtml(sale.paymentMethod || 'Cash')}${(sale.paymentRef && sale.paymentRef.summary) ? `<br><small style="color:#555">${escapeHtml(sale.paymentRef.summary)}</small>` : ''}</div>
                        <div><span class="memo-status ${statusClass}">${statusLabel}</span></div>
                    </div>
                </div>

                <table class="invoice-table memo-table">
                    <thead>
                        <tr>
                            <th class="c" style="width:40px">${L.sl}</th>
                            <th>${L.product}</th>
                            <th class="c" style="width:60px">${L.qty}</th>
                            <th class="r" style="width:90px">${L.rate}</th>
                            <th class="r" style="width:100px">${L.total}</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${itemRows}
                    </tbody>
                </table>

                <div class="memo-bottom">
                    <div class="memo-notes">
                        <div class="memo-items-count">${L.items}: ${sale.items.length}</div>
                        ${sale.discount > 0 ? `<div class="memo-discount-tag"><i class="fas fa-tag"></i> ${L.discount}: ${Storage.formatCurrency(sale.discount)}</div>` : ''}
                    </div>
                    <div class="invoice-totals memo-totals">
                        <div class="row"><span>${L.subtotal}</span><span>${Storage.formatCurrency(sale.subtotal)}</span></div>
                        ${sale.discount > 0 ? `<div class="row discount-row"><span>${L.discount}</span><span>− ${Storage.formatCurrency(sale.discount)}</span></div>` : ''}
                        <div class="row grand"><span>${L.grand}</span><span>${Storage.formatCurrency(sale.grandTotal)}</span></div>
                        <div class="row"><span>${L.paid}</span><span>${Storage.formatCurrency(sale.paidAmount)}</span></div>
                        ${thisDue > 0 ? `<div class="row due-row"><span>${L.due}</span><span>${Storage.formatCurrency(thisDue)}</span></div>` : ''}
                        ${changeAmt > 0 ? `<div class="row change-row"><span>${L.change}</span><span>${Storage.formatCurrency(changeAmt)}</span></div>` : ''}
                        ${showPrevDueBlock ? `
                        <div class="row prev-due-row"><span>${L.prevDue}</span><span>${Storage.formatCurrency(prevDue)}</span></div>
                        <div class="row total-due-row"><span><strong>${L.totalDue}</strong></span><span><strong>${Storage.formatCurrency(totalDueAfter)}</strong></span></div>
                        ` : ''}
                    </div>
                </div>

                <div class="memo-signatures">
                    <div class="sig-box">
                        <div class="sig-line"></div>
                        <span>${L.customerSign}</span>
                    </div>
                    <div class="sig-box">
                        <div class="sig-line"></div>
                        <span>${L.signature}</span>
                    </div>
                </div>

                <div class="invoice-footer memo-footer">
                    <p>${escapeHtml(settings.invoiceFooter || L.thanks)}</p>
                    <p class="memo-soft">${escapeHtml(sale.invoiceNo)} · ${dateStr}</p>
                    ${(sale.createdBy || sale.createdByName) ? `<p class="memo-created-by"><strong>Created by:</strong> ${escapeHtml(sale.createdBy || `${sale.createdByName || ''} ${sale.createdById || ''}`.trim())}</p>` : ''}
                </div>
            </div>
        `;

        // Store for reprint from Reports
        this.lastSale = sale;

        // Bind toolbar — clean 1-page print (no extra blank pages)
        const doPrint = (mode) => this.printMemoClean(sale, mode);
        document.getElementById('btnMemoPrintA4')?.addEventListener('click', () => doPrint('a4'));
        document.getElementById('btnMemoPrintThermal')?.addEventListener('click', () => doPrint('thermal'));
        const headerPrint = document.getElementById('btnPrintInvoice');
        if (headerPrint) headerPrint.onclick = () => doPrint('a4');

        document.getElementById('btnMemoWhatsApp')?.addEventListener('click', () => {
            this.shareMemoWhatsApp(sale, settings, isBn);
        });
        document.getElementById('btnMemoCopy')?.addEventListener('click', async () => {
            const text = this.buildMemoText(sale, settings, isBn);
            try {
                await navigator.clipboard.writeText(text);
                showToast(isBn ? 'মেমো কপি হয়েছে' : 'Memo copied', 'success');
            } catch {
                showToast(isBn ? 'কপি করা যায়নি' : 'Copy failed', 'error');
            }
        });

        const titleEl = document.querySelector('#invoiceModal .modal-header h2');
        if (titleEl) titleEl.textContent = isBn ? 'বিক্রয় মেমো' : 'Sales Memo';

        document.getElementById('invoiceModal').classList.add('active');
    },

    /**
     * Direct system print dialog via hidden iframe (no blank tab, 1 page only)
     */
    printMemoClean(sale, mode) {
        const area = document.getElementById('invoicePrintArea');
        if (!area) {
            showToast('Memo not ready', 'error');
            return;
        }
        const isThermal = mode === 'thermal';
        const html = area.outerHTML;
        const lang = window.i18n ? i18n.getCurrentLang() : 'bn';

        // Remove old print iframe if any
        const old = document.getElementById('memoPrintFrame');
        if (old) old.remove();

        const iframe = document.createElement('iframe');
        iframe.id = 'memoPrintFrame';
        iframe.setAttribute('aria-hidden', 'true');
        iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0;pointer-events:none;';
        document.body.appendChild(iframe);

        const doc = iframe.contentDocument || iframe.contentWindow.document;
        doc.open();
        doc.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${sale.invoiceNo || 'Memo'}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: 'Hind Siliguri', 'Segoe UI', system-ui, sans-serif;
    color: #1a1a1a;
    background: #fff;
    ${isThermal ? 'width: 80mm; max-width: 80mm; margin: 0 auto; font-size: 11px;' : 'padding: 10mm 12mm;'}
  }
  .memo-toolbar, .no-print { display: none !important; }
  .memo-paper, .invoice-paper { border: none !important; padding: ${isThermal ? '3mm' : '0'} !important; box-shadow: none !important; }
  .memo-top-bar { height: 3px; background: linear-gradient(90deg,#d4a373,#e9c46a,#d4a373); margin-bottom: 10px; }
  .memo-header, .invoice-header { text-align: center; margin-bottom: 10px; padding-bottom: 8px; border-bottom: 2px solid #d4a373; }
  .memo-header h1, .invoice-header h1 { font-size: ${isThermal ? '13px' : '1.35rem'}; margin-bottom: 3px; color: #2c1810; }
  .memo-logo-icon { width: 36px; height: 36px; margin: 0 auto 4px; border-radius: 8px; background: #f5e6d3; display: flex; align-items: center; justify-content: center; font-size: 1.1rem; }
  .memo-tagline, .memo-contact { font-size: ${isThermal ? '9px' : '0.82rem'}; color: #555; }
  .memo-title-badge { display: inline-block; margin-top: 6px; padding: 2px 10px; background: #2c1810; color: #fff; font-size: 0.7rem; font-weight: 700; border-radius: 14px; }
  .memo-info-grid { display: flex; justify-content: space-between; gap: 10px; margin-bottom: 10px; font-size: ${isThermal ? '9px' : '0.85rem'}; }
  .memo-info-box .lbl { color: #888; margin-right: 4px; }
  .memo-info-box.right { text-align: right; }
  .memo-status { display: inline-block; margin-top: 2px; padding: 1px 7px; border-radius: 8px; font-size: 0.68rem; font-weight: 700; }
  .memo-status-paid { background: #e6f6ec; color: #1b7a3d; }
  .memo-status-due { background: #fdecea; color: #c0392b; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 8px; font-size: ${isThermal ? '9px' : '0.85rem'}; }
  th { background: #f8f5f0; padding: ${isThermal ? '3px 2px' : '7px'}; text-align: left; border-bottom: 2px solid #e8dfd3; font-size: 0.7rem; text-transform: uppercase; }
  td { padding: ${isThermal ? '3px 2px' : '7px'}; border-bottom: 1px solid #f0e9df; }
  .c { text-align: center; } .r, .text-right { text-align: right; }
  .memo-bottom { display: flex; justify-content: space-between; gap: 12px; margin-top: 4px; }
  .memo-totals, .invoice-totals { margin-left: auto; width: ${isThermal ? '100%' : '230px'}; font-size: ${isThermal ? '10px' : '0.88rem'}; }
  .memo-totals .row, .invoice-totals .row { display: flex; justify-content: space-between; padding: 2px 0; }
  .memo-totals .row.grand, .invoice-totals .row.grand { font-size: ${isThermal ? '11px' : '1.08rem'}; font-weight: 700; border-top: 2px solid #2c1810; margin-top: 3px; padding-top: 5px; }
  .discount-row, .due-row { color: #c0392b; }
  .change-row { color: #1b7a3d; }
  .memo-signatures { display: flex; justify-content: space-between; gap: 20px; margin-top: ${isThermal ? '12px' : '20px'}; }
  .sig-box { flex: 1; text-align: center; font-size: 0.72rem; color: #888; }
  .sig-line { border-top: 1px solid #ccc; margin: 0 auto 4px; width: 75%; padding-top: ${isThermal ? '12px' : '20px'}; }
  .memo-footer, .invoice-footer { text-align: center; margin-top: 12px; padding-top: 8px; border-top: 1px dashed #e8dfd3; font-size: 0.78rem; color: #666; }
  .memo-soft { font-size: 0.68rem; color: #aaa; margin-top: 2px; }
  @page { margin: ${isThermal ? '2mm' : '8mm'}; }
</style>
</head><body>${html}</body></html>`);
        doc.close();

        const triggerPrint = () => {
            try {
                iframe.contentWindow.focus();
                iframe.contentWindow.print();
            } catch (e) {
                console.error(e);
                showToast(lang === 'bn' ? 'প্রিন্ট খোলা যায়নি' : 'Could not open print', 'error');
            }
            // cleanup after print dialog closes
            setTimeout(() => {
                const f = document.getElementById('memoPrintFrame');
                if (f) f.remove();
            }, 60000);
        };

        // Wait for iframe content to be ready, then open system print dialog
        if (iframe.contentWindow.document.readyState === 'complete') {
            setTimeout(triggerPrint, 150);
        } else {
            iframe.onload = () => setTimeout(triggerPrint, 150);
            // fallback
            setTimeout(triggerPrint, 400);
        }
    },

    /**
     * Full memo text — same structure as A4 printed memo (for WhatsApp)
     */
    buildMemoText(sale, settings, isBn) {
        const dateStr = new Date(sale.date).toLocaleString(isBn ? 'bn-BD' : 'en-GB', {
            day: '2-digit', month: 'short', year: 'numeric',
            hour: '2-digit', minute: '2-digit'
        });
        const status = sale.status === 'due' || (sale.dueAmount > 0)
            ? (isBn ? 'বাকি আছে' : 'DUE')
            : (isBn ? 'পরিশোধিত' : 'PAID');
        const changeAmt = sale.changeAmount || Math.max(0, (sale.paidAmount || 0) - (sale.grandTotal || 0));
        const line = '────────────────────────';
        const lines = [];

        lines.push(`*${settings.bakeryName || 'Bakery'}*`);
        if (settings.address) lines.push(settings.address);
        if (settings.phone) lines.push(`${isBn ? 'ফোন' : 'Phone'}: ${settings.phone}`);
        if (settings.email) lines.push(settings.email);
        lines.push(line);
        lines.push(`*${isBn ? 'বিক্রয় মেমো' : 'SALES MEMO'}*`);
        lines.push(line);
        lines.push(`${isBn ? 'মেমো নং' : 'Memo No'}: *${sale.invoiceNo}*`);
        lines.push(`${isBn ? 'তারিখ' : 'Date'}: ${dateStr}`);
        lines.push(`${isBn ? 'গ্রাহক' : 'Customer'}: ${sale.customerName || (isBn ? 'নগদ গ্রাহক' : 'Walk-in')}`);
        lines.push(`${isBn ? 'পেমেন্ট' : 'Payment'}: ${sale.paymentMethod || 'Cash'}${(sale.paymentRef && sale.paymentRef.summary) ? ' · ' + sale.paymentRef.summary : ''}`);
        lines.push(`${isBn ? 'স্ট্যাটাস' : 'Status'}: *${status}*`);
        lines.push(line);
        lines.push(`*${isBn ? 'পণ্য তালিকা' : 'Items'}*`);
        (sale.items || []).forEach((it, i) => {
            const total = it.total != null ? it.total : (Number(it.price) || 0) * (Number(it.qty) || 0);
            lines.push(`${i + 1}. ${it.name}`);
            lines.push(`   ${it.qty} × ${Storage.formatCurrency(it.price)} = *${Storage.formatCurrency(total)}*`);
        });
        lines.push(line);
        lines.push(`${isBn ? 'সাবটোটাল' : 'Subtotal'}: ${Storage.formatCurrency(sale.subtotal)}`);
        if (sale.discount > 0) {
            lines.push(`${isBn ? 'ডিসকাউন্ট' : 'Discount'}: −${Storage.formatCurrency(sale.discount)}`);
        }
        lines.push(`*${isBn ? 'সর্বমোট' : 'Grand Total'}: ${Storage.formatCurrency(sale.grandTotal)}*`);
        lines.push(`${isBn ? 'পরিশোধিত' : 'Paid'}: ${Storage.formatCurrency(sale.paidAmount)}`);
        const prevDueT = Math.max(0, Number(sale.previousDue) || 0);
        const thisDueT = Math.max(0, Number(sale.dueAmount) || 0);
        const totalDueT = sale.totalDueAfter != null ? Math.max(0, Number(sale.totalDueAfter) || 0) : (prevDueT + thisDueT);
        if (thisDueT > 0) lines.push(`${isBn ? 'এই মেমোর বাকি' : 'This bill due'}: ${Storage.formatCurrency(thisDueT)}`);
        if (sale.customerId && (prevDueT > 0 || totalDueT > 0)) {
            lines.push(`${isBn ? 'পূর্বের বাকি' : 'Previous due'}: ${Storage.formatCurrency(prevDueT)}`);
            lines.push(`*${isBn ? 'মোট বাকি' : 'Total due'}: ${Storage.formatCurrency(totalDueT)}*`);
        }
        if ((sale.dueAmount || 0) > 0) {
            lines.push(`*${isBn ? 'বাকি' : 'Due'}: ${Storage.formatCurrency(sale.dueAmount)}*`);
        }
        if (changeAmt > 0) {
            lines.push(`${isBn ? 'ফেরত' : 'Change'}: ${Storage.formatCurrency(changeAmt)}`);
        }
        lines.push(line);
        lines.push(settings.invoiceFooter || (isBn ? 'ধন্যবাদ! আবার আসবেন।' : 'Thank you! Visit again.'));
        lines.push(`${sale.invoiceNo} · ${dateStr}`);
        if (sale.createdBy || sale.createdByName) {
            lines.push(`Created by: ${sale.createdBy || `${sale.createdByName || ''} ${sale.createdById || ''}`.trim()}`);
        }
        return lines.join('\n');
    },

    /** Load html2canvas once (for memo → image) */
    async loadHtml2Canvas() {
        if (window.html2canvas) return window.html2canvas;
        return new Promise((resolve, reject) => {
            const s = document.createElement('script');
            s.src = 'https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js';
            s.onload = () => resolve(window.html2canvas);
            s.onerror = () => reject(new Error('html2canvas load failed'));
            document.head.appendChild(s);
        });
    },

    /**
     * Capture memo area as PNG Blob
     */
    async captureMemoImage() {
        const area = document.getElementById('invoicePrintArea');
        if (!area) throw new Error('Memo not found');
        const html2canvas = await this.loadHtml2Canvas();

        // Hide non-print UI while capturing
        const toolbar = document.querySelector('.memo-toolbar');
        const prevDisplay = toolbar ? toolbar.style.display : '';
        if (toolbar) toolbar.style.display = 'none';

        try {
            const canvas = await html2canvas(area, {
                backgroundColor: '#ffffff',
                scale: 2,
                useCORS: true,
                allowTaint: true,
                logging: false,
                scrollX: 0,
                scrollY: -window.scrollY
            });
            return await new Promise((resolve) => {
                canvas.toBlob((blob) => resolve(blob), 'image/png', 1.0);
            });
        } finally {
            if (toolbar) toolbar.style.display = prevDisplay;
        }
    },

    /**
     * Share memo as IMAGE on WhatsApp (not text)
     */
    async shareMemoWhatsApp(sale, settings, isBn) {
        const btn = document.getElementById('btnMemoWhatsApp');
        const resetBtn = () => {
            if (!btn) return;
            btn.disabled = false;
            btn.innerHTML = `<i class="fab fa-whatsapp"></i> WhatsApp`;
            btn.style.background = '#25D366';
            btn.style.color = '#fff';
            btn.style.border = 'none';
        };

        if (btn) {
            btn.disabled = true;
            btn.innerHTML = `<i class="fab fa-whatsapp"></i> ${isBn ? 'ইমেজ তৈরি হচ্ছে...' : 'Creating image...'}`;
        }

        const fileName = `Memo-${(sale.invoiceNo || 'sale').replace(/[^\w\-]+/g, '_')}.png`;
        const caption = `*${settings.bakeryName || 'Bakery'}*\n${isBn ? 'মেমো' : 'Memo'}: ${sale.invoiceNo || ''}\n${isBn ? 'মোট' : 'Total'}: ${Storage.formatCurrency(sale.grandTotal || 0)}`;

        try {
            const blob = await this.captureMemoImage();
            if (!blob) throw new Error('Image create failed');

            const file = new File([blob], fileName, { type: 'image/png' });

            // 1) Best: native share with image file (mobile → pick WhatsApp)
            if (navigator.canShare && navigator.canShare({ files: [file] })) {
                await navigator.share({
                    files: [file],
                    title: (settings.bakeryName || 'Memo') + ' — ' + (sale.invoiceNo || ''),
                    text: caption
                });
                showToast(isBn ? 'মেমো ইমেজ শেয়ার হয়েছে' : 'Memo image shared', 'success');
                resetBtn();
                return;
            }

            // 2) navigator.share without canShare check (some browsers)
            if (navigator.share) {
                try {
                    await navigator.share({
                        files: [file],
                        title: (settings.bakeryName || 'Memo') + ' — ' + (sale.invoiceNo || ''),
                        text: caption
                    });
                    showToast(isBn ? 'মেমো ইমেজ শেয়ার হয়েছে' : 'Memo image shared', 'success');
                    resetBtn();
                    return;
                } catch (e) {
                    if (e && e.name === 'AbortError') {
                        resetBtn();
                        return;
                    }
                    // fall through to download
                }
            }

            // 3) Desktop fallback: download PNG, then open WhatsApp
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = fileName;
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 3000);

            // Open WhatsApp chat so user can attach the downloaded image
            const waText = isBn
                ? `${settings.bakeryName || 'Bakery'}\nমেমো: ${sale.invoiceNo || ''}\nমোট: ${Storage.formatCurrency(sale.grandTotal || 0)}\n\n(মেমোর ছবি ডাউনলোড হয়েছে — এখানে অ্যাটাচ করুন)`
                : `${settings.bakeryName || 'Bakery'}\nMemo: ${sale.invoiceNo || ''}\nTotal: ${Storage.formatCurrency(sale.grandTotal || 0)}\n\n(Memo image downloaded — please attach it here)`;
            window.open('https://api.whatsapp.com/send?text=' + encodeURIComponent(waText), '_blank', 'noopener');

            showToast(
                isBn
                    ? 'মেমো ছবি ডাউনলোড হয়েছে — WhatsApp-এ অ্যাটাচ করুন'
                    : 'Memo image downloaded — attach in WhatsApp',
                'success'
            );
        } catch (err) {
            console.error(err);
            showToast(isBn ? 'ইমেজ তৈরি ব্যর্থ — আবার চেষ্টা করুন' : 'Image failed — try again', 'error');
        } finally {
            resetBtn();
        }
    },

    /** Open memo by sale id or invoice no (for Reports) */
    openMemoById(saleId) {
        const sales = Storage.getArray(Storage.KEYS.SALES);
        const sale = sales.find(s => s.id === saleId || s.invoiceNo === saleId);
        if (!sale) {
            showToast('Memo not found', 'error');
            return;
        }
        this.showInvoice(sale);
    },

    refresh() {
        this.loadCustomers();
        this.renderCategoryTabs();
        this.renderProducts();
        this.renderCart();
    }
};

window.POS = POS;
