/* ========================================
   User Management + Login Auth
   ======================================== */

const Auth = {
    /** Simple reversible obfuscation (local POS — not bank-grade) */
    hash(pw) {
        try {
            return btoa(unescape(encodeURIComponent(String(pw || ''))));
        } catch (e) {
            return String(pw || '');
        }
    },

    ensureSeedUsers() {
        let users = Storage.getArray(Storage.KEYS.USERS);
        if (!users.length) {
            users = [
                {
                    id: 'user_admin',
                    employeeId: '1000',
                    name: 'Admin',
                    password: this.hash('admin123'),
                    role: 'admin',
                    active: true,
                    createdAt: new Date().toISOString()
                },
                {
                    id: 'user_1020',
                    employeeId: '1020',
                    name: 'আঃ রহিম',
                    password: this.hash('1020'),
                    role: 'staff',
                    active: true,
                    createdAt: new Date().toISOString()
                }
            ];
            Storage.saveData(Storage.KEYS.USERS, users);
        }
        return users;
    },

    getUsers() {
        this.ensureSeedUsers();
        return Storage.getArray(Storage.KEYS.USERS);
    },

    getSession() {
        return Storage.getData(Storage.KEYS.SESSION) || null;
    },

    isLoggedIn() {
        const s = this.getSession();
        return !!(s && s.employeeId);
    },

    currentUser() {
        return this.getSession();
    },

    /** Label for memo: "আঃ রহিম 1020" */
    createdByLabel() {
        const s = this.getSession();
        if (!s) return '';
        return `${s.name || ''} ${s.employeeId || ''}`.trim();
    },

    login(employeeId, password) {
        const id = String(employeeId || '').trim();
        const pw = String(password || '');
        if (!id || !pw) {
            return { ok: false, msg: 'আইডি ও পাসওয়ার্ড দিন' };
        }
        const users = this.getUsers();
        const user = users.find(u => String(u.employeeId) === id);
        if (!user) {
            return { ok: false, msg: 'আইডি পাওয়া যায়নি' };
        }
        if (user.active === false) {
            return { ok: false, msg: 'এই ইউজার নিষ্ক্রিয়' };
        }
        if (user.password !== this.hash(pw)) {
            return { ok: false, msg: 'পাসওয়ার্ড ভুল' };
        }
        const session = {
            userId: user.id,
            employeeId: user.employeeId,
            name: user.name,
            role: user.role || 'staff',
            loginAt: new Date().toISOString()
        };
        Storage.saveData(Storage.KEYS.SESSION, session);
        return { ok: true, session };
    },

    logout() {
        Storage.saveData(Storage.KEYS.SESSION, null);
        try { localStorage.removeItem(Storage.KEYS.SESSION); } catch (e) {}
        location.reload();
    },

    showLogin() {
        const overlay = document.getElementById('loginOverlay');
        if (overlay) {
            overlay.style.display = 'flex';
            overlay.classList.add('active');
        }
        document.body.classList.add('login-locked');
        const app = document.getElementById('appShell') || document.querySelector('.main-wrapper');
        // keep shell visible under overlay
    },

    hideLogin() {
        const overlay = document.getElementById('loginOverlay');
        if (overlay) {
            overlay.style.display = 'none';
            overlay.classList.remove('active');
        }
        document.body.classList.remove('login-locked');
    },

    updateHeaderUser() {
        const s = this.getSession();
        const nameEl = document.getElementById('headerUserName');
        const idEl = document.getElementById('headerUserId');
        const box = document.getElementById('headerUserBox');
        if (nameEl) nameEl.textContent = s ? (s.name || '—') : '—';
        if (idEl) idEl.textContent = s ? (s.employeeId || '') : '';
        if (box) box.style.display = s ? '' : 'none';
        const sn = document.getElementById('sidebarUserName');
        const sr = document.getElementById('sidebarUserRole');
        if (sn) sn.textContent = s ? (s.name || '—') : '—';
        if (sr) sr.textContent = s ? `${s.role === 'admin' ? 'Admin' : 'Staff'} · ${s.employeeId || ''}` : '—';
        // Hide Users nav for non-admin
        document.querySelectorAll('.nav-item[data-page="users"]').forEach(el => {
            el.style.display = (s && s.role === 'admin') ? '' : 'none';
        });
    },

    initLoginUI() {
        this.ensureSeedUsers();
        this.bindPasswordToggles();
        const form = document.getElementById('loginForm');
        if (form) {
            form.addEventListener('submit', (e) => {
                e.preventDefault();
                const empId = document.getElementById('loginEmployeeId')?.value || '';
                const pw = document.getElementById('loginPassword')?.value || '';
                const err = document.getElementById('loginError');
                const res = this.login(empId, pw);
                if (!res.ok) {
                    if (err) {
                        err.textContent = res.msg;
                        err.style.display = 'block';
                    }
                    return;
                }
                if (err) err.style.display = 'none';
                this.hideLogin();
                this.updateHeaderUser();
                if (window.UsersUI) UsersUI.render();
            });
        }
        document.getElementById('btnLogout')?.addEventListener('click', () => {
            if (confirm('লগআউট করবেন?')) this.logout();
        });
        document.getElementById('btnChangePassword')?.addEventListener('click', () => this.openChangePassword());
        document.getElementById('changePasswordForm')?.addEventListener('submit', (e) => this.saveChangePassword(e));
        document.querySelectorAll('[data-close-modal="changePasswordModal"]').forEach(btn => {
            btn.addEventListener('click', () => this.closeChangePassword());
        });
        document.getElementById('changePasswordModal')?.addEventListener('click', (e) => {
            if (e.target.id === 'changePasswordModal') this.closeChangePassword();
        });
    },

    bindPasswordToggles() {
        if (this._pwToggleBound) return;
        this._pwToggleBound = true;
        document.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-toggle-password]');
            if (!btn) return;
            e.preventDefault();
            const id = btn.getAttribute('data-toggle-password');
            const input = document.getElementById(id);
            if (!input) return;
            const show = input.type === 'password';
            input.type = show ? 'text' : 'password';
            const icon = btn.querySelector('i');
            if (icon) icon.className = show ? 'fas fa-eye-slash' : 'fas fa-eye';
        });
    },

    openChangePassword() {
        const s = this.getSession();
        if (!s) {
            alert('আগে লগইন করুন');
            return;
        }
        const modal = document.getElementById('changePasswordModal');
        const info = document.getElementById('changePwUserInfo');
        if (info) info.textContent = `${s.name || ''} · আইডি: ${s.employeeId || ''}`;
        ['changePwOld', 'changePwNew', 'changePwConfirm'].forEach(id => {
            const el = document.getElementById(id);
            if (el) { el.value = ''; el.type = 'password'; }
        });
        document.querySelectorAll('#changePasswordModal .password-toggle i').forEach(i => {
            i.className = 'fas fa-eye';
        });
        const err = document.getElementById('changePwError');
        if (err) { err.style.display = 'none'; err.textContent = ''; }
        if (modal) {
            modal.classList.add('active');
            modal.style.display = 'flex';
            modal.style.opacity = '1';
            modal.style.visibility = 'visible';
            modal.style.zIndex = '100000';
        }
        setTimeout(() => document.getElementById('changePwOld')?.focus(), 50);
    },

    closeChangePassword() {
        const modal = document.getElementById('changePasswordModal');
        if (!modal) return;
        modal.classList.remove('active');
        modal.style.display = '';
        modal.style.opacity = '';
        modal.style.visibility = '';
    },

    saveChangePassword(e) {
        e.preventDefault();
        const err = document.getElementById('changePwError');
        const showErr = (msg) => {
            if (err) { err.textContent = msg; err.style.display = 'block'; }
            else alert(msg);
        };
        const s = this.getSession();
        if (!s) { showErr('সেশন নেই — আবার লগইন করুন'); return; }

        const oldPw = document.getElementById('changePwOld')?.value || '';
        const newPw = document.getElementById('changePwNew')?.value || '';
        const conf = document.getElementById('changePwConfirm')?.value || '';

        if (!oldPw || !newPw) { showErr('সব ঘর পূরণ করুন'); return; }
        if (newPw.length < 3) { showErr('নতুন পাসওয়ার্ড কমপক্ষে ৩ অক্ষর'); return; }
        if (newPw !== conf) { showErr('নতুন পাসওয়ার্ড দুইবার মিলছে না'); return; }

        let users = this.getUsers();
        const idx = users.findIndex(u => u.id === s.userId || String(u.employeeId) === String(s.employeeId));
        if (idx === -1) { showErr('ইউজার পাওয়া যায়নি'); return; }
        if (users[idx].password !== this.hash(oldPw)) {
            showErr('বর্তমান পাসওয়ার্ড ভুল');
            return;
        }
        users[idx].password = this.hash(newPw);
        Storage.saveData(Storage.KEYS.USERS, users);
        this.closeChangePassword();
        if (typeof showToast === 'function') showToast('পাসওয়ার্ড পরিবর্তন হয়েছে', 'success');
        else alert('পাসওয়ার্ড পরিবর্তন হয়েছে');
    },

    requireAuth() {
        this.ensureSeedUsers();
        if (this.isLoggedIn()) {
            this.hideLogin();
            this.updateHeaderUser();
            return true;
        }
        this.showLogin();
        this.updateHeaderUser();
        return false;
    }
};

const UsersUI = {
    editingId: null,
    _bound: false,

    init() {
        if (this._bound) return;
        this._bound = true;
        document.addEventListener('click', (e) => {
            if (e.target.closest('#btnAddUser')) {
                e.preventDefault();
                this.openModal();
                return;
            }
            if (e.target.closest('[data-close-modal="userModal"]')) {
                e.preventDefault();
                this.closeModal();
            }
        });
        document.getElementById('userForm')?.addEventListener('submit', (e) => this.save(e));
        document.getElementById('userSearch')?.addEventListener('input', () => this.render());
        document.getElementById('userModal')?.addEventListener('click', (e) => {
            if (e.target.id === 'userModal') this.closeModal();
        });
    },

    closeModal() {
        const modal = document.getElementById('userModal');
        if (!modal) return;
        modal.classList.remove('active');
        modal.style.display = '';
        modal.style.opacity = '';
        modal.style.visibility = '';
    },

    render() {
        this.init();
        const tbody = document.getElementById('usersTableBody');
        if (!tbody) return;
        const esc = (typeof escapeHtml === 'function')
            ? escapeHtml
            : (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        const q = (document.getElementById('userSearch')?.value || '').toLowerCase().trim();
        let users = Auth.getUsers();
        if (q) {
            users = users.filter(u =>
                (u.name || '').toLowerCase().includes(q) ||
                String(u.employeeId || '').includes(q)
            );
        }
        if (!users.length) {
            tbody.innerHTML = `<tr class="empty-row"><td colspan="5" class="empty-state"><p>কোনো ইউজার নেই</p></td></tr>`;
            return;
        }
        tbody.innerHTML = users.map(u => `
            <tr>
                <td><strong>${esc(u.employeeId || '')}</strong></td>
                <td>${esc(u.name || '')}</td>
                <td>${u.role === 'admin' ? 'Admin' : 'Staff'}</td>
                <td>${u.active === false ? '<span style="color:var(--danger)">নিষ্ক্রিয়</span>' : '<span style="color:var(--success)">সক্রিয়</span>'}</td>
                <td style="white-space:nowrap">
                    <button type="button" class="btn btn-sm btn-secondary" onclick="UsersUI.openModal('${u.id}')"><i class="fas fa-edit"></i></button>
                    <button type="button" class="btn btn-sm btn-secondary" onclick="UsersUI.toggleActive('${u.id}')"><i class="fas fa-power-off"></i></button>
                    ${u.employeeId === '1000' ? '' : `<button type="button" class="btn btn-sm btn-danger" onclick="UsersUI.remove('${u.id}')"><i class="fas fa-trash"></i></button>`}
                </td>
            </tr>
        `).join('');
    },

    openModal(id) {
        this.init();
        if (id && typeof id === 'object') id = null;
        this.editingId = id || null;
        const modal = document.getElementById('userModal');
        if (!modal) {
            alert('ইউজার মডাল পাওয়া যায়নি। Ctrl+Shift+R করে রিফ্রেশ করুন।');
            return;
        }
        const title = document.getElementById('userModalTitle');
        const u = id ? Auth.getUsers().find(x => x.id === id) : null;
        if (title) title.textContent = u ? 'ইউজার সম্পাদনা' : 'নতুন ইউজার';

        const emp = document.getElementById('userEmployeeId');
        const nameEl = document.getElementById('userName');
        const pw = document.getElementById('userPassword');
        const role = document.getElementById('userRole');
        const active = document.getElementById('userActive');
        const err = document.getElementById('userFormError');

        if (emp) { emp.value = u ? (u.employeeId || '') : ''; emp.readOnly = !!u; }
        if (nameEl) nameEl.value = u ? (u.name || '') : '';
        if (pw) {
            pw.value = '';
            pw.placeholder = u ? 'খালি রাখলে আগের পাসওয়ার্ড থাকবে' : 'পাসওয়ার্ড';
        }
        if (role) role.value = u ? (u.role || 'staff') : 'staff';
        if (active) active.checked = u ? u.active !== false : true;
        if (err) { err.style.display = 'none'; err.textContent = ''; }

        modal.classList.add('active');
        modal.style.display = 'flex';
        modal.style.opacity = '1';
        modal.style.visibility = 'visible';
        modal.style.zIndex = '100000';
        setTimeout(() => { try { (u ? nameEl : emp)?.focus(); } catch (e) {} }, 30);
    },

    save(e) {
        e.preventDefault();
        const err = document.getElementById('userFormError');
        const employeeId = (document.getElementById('userEmployeeId')?.value || '').trim();
        const name = (document.getElementById('userName')?.value || '').trim();
        const password = document.getElementById('userPassword')?.value || '';
        const role = document.getElementById('userRole')?.value || 'staff';
        const active = document.getElementById('userActive')?.checked !== false;

        if (!employeeId || !name) {
            if (err) { err.textContent = 'আইডি ও নাম আবশ্যক'; err.style.display = 'block'; }
            return;
        }

        let users = Auth.getUsers();
        if (this.editingId) {
            const idx = users.findIndex(u => u.id === this.editingId);
            if (idx === -1) return;
            users[idx].name = name;
            users[idx].role = role;
            users[idx].active = active;
            if (password.trim()) users[idx].password = Auth.hash(password.trim());
        } else {
            if (!password.trim()) {
                if (err) { err.textContent = 'নতুন ইউজারের পাসওয়ার্ড দিন'; err.style.display = 'block'; }
                return;
            }
            if (users.some(u => String(u.employeeId) === employeeId)) {
                if (err) { err.textContent = 'এই আইডি আগেই আছে'; err.style.display = 'block'; }
                return;
            }
            users.push({
                id: Storage.generateId('user'),
                employeeId,
                name,
                password: Auth.hash(password.trim()),
                role,
                active,
                createdAt: new Date().toISOString()
            });
        }
        Storage.saveData(Storage.KEYS.USERS, users);
        this.closeModal();
        this.render();
        if (typeof showToast === 'function') showToast('ইউজার সেভ হয়েছে', 'success');
        else alert('ইউজার সেভ হয়েছে');
    },

    toggleActive(id) {
        let users = Auth.getUsers();
        const idx = users.findIndex(u => u.id === id);
        if (idx === -1) return;
        if (users[idx].employeeId === '1000') {
            showToast('মেইন অ্যাডমিন নিষ্ক্রিয় করা যাবে না', 'warning');
            return;
        }
        users[idx].active = users[idx].active === false;
        Storage.saveData(Storage.KEYS.USERS, users);
        this.render();
    },

    remove(id) {
        let users = Auth.getUsers();
        const u = users.find(x => x.id === id);
        if (!u) return;
        if (u.employeeId === '1000') {
            showToast('মেইন অ্যাডমিন মুছা যাবে না', 'warning');
            return;
        }
        if (!confirm(`ইউজার মুছবেন? ${u.name} (${u.employeeId})`)) return;
        users = users.filter(x => x.id !== id);
        Storage.saveData(Storage.KEYS.USERS, users);
        this.render();
        showToast('মুছে ফেলা হয়েছে', 'success');
    }
};

window.Auth = Auth;
window.UsersUI = UsersUI;
