
// -----------------------------
// GameEngine
// -----------------------------
class GameEngine {
  constructor() {
    this.db = new LocalDB();
    this.api = new ApiService(this.db);
    this.ui = new UIRenderer();
    this.studio = null;
    this.pm = new ProjectManager(this.api, this.ui);
    this.tickHandle = null;
    this.tickCountLocal = 0;
    this.currentPage = 'dashboard';
  }

  async start() {
    this.bindAuth();
    this.bindNav();
    this.bindGlobalActions();

    const sessionId = localStorage.getItem(SESSION_KEY);
    if (sessionId) {
      const profile = await this.api.getProfile(sessionId);
      if (profile) { await this.enterGame(profile); return; }
      localStorage.removeItem(SESSION_KEY);
    }
    this.ui.showScreen('auth-screen');
  }

  bindAuth() {
    document.querySelectorAll('[data-auth-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-auth-tab]').forEach(b => b.classList.toggle('active', b === btn));
        const tab = btn.dataset.authTab;
        document.getElementById('login-form').classList.toggle('hidden', tab !== 'login');
        document.getElementById('register-form').classList.toggle('hidden', tab !== 'register');
        document.getElementById('auth-error').textContent = '';
      });
    });

    document.getElementById('login-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const err = document.getElementById('auth-error');
      err.textContent = '';
      try {
        const email = document.getElementById('login-email').value;
        const password = document.getElementById('login-password').value;
        const profile = await this.api.login({ email, password });
        localStorage.setItem(SESSION_KEY, profile.id);
        await this.enterGame(profile);
      } catch (ex) { err.textContent = ex.message; this.ui.toast(ex.message, 'error'); }
    });

    document.getElementById('register-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const err = document.getElementById('auth-error');
      err.textContent = '';
      try {
        const companyName = document.getElementById('reg-company').value;
        const email = document.getElementById('reg-email').value;
        const password = document.getElementById('reg-password').value;
        const profile = await this.api.register({ companyName, email, password });
        localStorage.setItem(SESSION_KEY, profile.id);
        this.ui.toast('Компания создана. Добро пожаловать!', 'success');
        await this.enterGame(profile);
      } catch (ex) { err.textContent = ex.message; this.ui.toast(ex.message, 'error'); }
    });
  }

  bindNav() {
    document.querySelectorAll('.nav-item[data-page]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const page = btn.dataset.page;
        this.currentPage = page;
        this.ui.setPage(page);
        await this.renderCurrentPage();
      });
    });
    document.getElementById('logout-btn').addEventListener('click', () => this.logout());
    document.body.addEventListener('click', async (e) => {
      const go = e.target.closest('[data-goto]');
      if (go) { this.currentPage = go.dataset.goto; this.ui.setPage(this.currentPage); await this.renderCurrentPage(); }
      const goInline = e.target.closest('#go-contracts-inline');
      if (goInline) { this.currentPage = 'contracts'; this.ui.setPage('contracts'); await this.renderCurrentPage(); }
    });
  }

  bindGlobalActions() {
    // take contract
    document.body.addEventListener('click', async (e) => {
      const take = e.target.closest('.take-contract');
      if (take) {
        try {
          await this.pm.takeContract(this.studio.id, take.dataset.contractId);
          this.ui.toast('Контракт взят. Команда приступила к работе.', 'success');
          this.currentPage = 'dashboard';
          this.ui.setPage('dashboard');
          await this.renderCurrentPage();
        } catch (ex) { this.ui.toast(ex.message, 'error'); }
      }
    });

    // hire
    document.body.addEventListener('click', async (e) => {
      const hire = e.target.closest('.hire-btn');
      if (hire) {
        try {
          await this.api.hireEmployee(this.studio.id, hire.dataset.employeeId);
          this.ui.toast('Сотрудник нанят.', 'success');
          await this.renderCurrentPage(); await this.refreshTopbar();
        } catch (ex) { this.ui.toast(ex.message, 'error'); }
      }
    });

    // fire/rest/train
    document.body.addEventListener('click', async (e) => {
      const fire = e.target.closest('.staff-fire');
      if (fire) { try { await this.api.fireEmployee(this.studio.id, fire.dataset.id); this.ui.toast('Сотрудник уволен.', 'warn'); await this.renderCurrentPage(); await this.refreshTopbar(); } catch(ex){ this.ui.toast(ex.message,'error'); } }
      const rest = e.target.closest('.staff-rest');
      if (rest) { try { await this.api.setStaffStatus(this.studio.id, rest.dataset.id, rest.dataset.status); await this.renderCurrentPage(); } catch(ex){ this.ui.toast(ex.message,'error'); } }
      const train = e.target.closest('.staff-train');
      if (train) { try { await this.api.trainStaff(this.studio.id, train.dataset.id); this.ui.toast('Сотрудник обучен (+уровень).', 'success'); await this.renderCurrentPage(); await this.refreshTopbar(); } catch(ex){ this.ui.toast(ex.message,'error'); } }
    });

    // bug click (canvas)
    document.body.addEventListener('click', async (e) => {
      if (e.target.id !== 'bugs-canvas') return;
      if (!this.pm.active) return;
      const rect = e.target.getBoundingClientRect();
      const scaleX = e.target.width / rect.width;
      const scaleY = e.target.height / rect.height;
      const x = (e.clientX - rect.left) * scaleX;
      const y = (e.clientY - rect.top) * scaleY;
      const hit = this.pm.bugs.find(b => Math.hypot(b.x - x, b.y - y) <= b.r * 1.5);
      if (hit) { await this.pm.squashBug(this.studio.id, hit.id); await this.renderCurrentPage(); }
    });

    // market bid
    document.body.addEventListener('click', async (e) => {
      if (e.target.id === 'bid-btn') {
        try {
          const amount = Number(document.getElementById('bid-input').value);
          await this.api.placeBid(this.studio.id, amount);
          this.ui.toast('Ставка принята.', 'success');
          await this.renderCurrentPage();
        } catch(ex) { this.ui.toast(ex.message,'error'); }
      }
    });

    document.getElementById('refresh-contracts-btn').addEventListener('click', () => this.renderCurrentPage());
    document.getElementById('refresh-leaderboard-btn').addEventListener('click', () => this.renderCurrentPage());

    // admin forms
    document.getElementById('admin-contract-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await this.api.adminAddContract({
          title: document.getElementById('ac-title').value,
          difficulty: document.getElementById('ac-difficulty').value,
          reward: document.getElementById('ac-reward').value,
          required_points: document.getElementById('ac-points').value,
          deadline_sec: document.getElementById('ac-deadline').value,
        });
        e.target.reset(); this.ui.toast('Контракт добавлен.', 'success'); await this.renderCurrentPage();
      } catch(ex){ this.ui.toast(ex.message,'error'); }
    });
    document.getElementById('admin-employee-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await this.api.adminAddEmployee({
          name: document.getElementById('ae-name').value,
          specialty: document.getElementById('ae-specialty').value,
          base_salary: document.getElementById('ae-salary').value,
          dev_speed: document.getElementById('ae-speed').value,
          rarity: document.getElementById('ae-rarity').value,
        });
        e.target.reset(); this.ui.toast('Сотрудник добавлен в справочник.', 'success'); await this.renderCurrentPage();
      } catch(ex){ this.ui.toast(ex.message,'error'); }
    });
    document.body.addEventListener('click', async (e) => {
      const b = e.target.closest('.admin-block');
      if (b) { try { await this.api.adminToggleBlock(b.dataset.id); await this.renderCurrentPage(); this.ui.toast('Статус пользователя обновлён.'); } catch(ex){ this.ui.toast(ex.message,'error'); } }
    });
    document.getElementById('admin-reset-season').addEventListener('click', async () => {
      if (!confirm('Сбросить сезон? Прогресс игроков будет обнулён (аккаунты сохранятся).')) return;
      try { await this.api.adminResetSeason(); this.ui.toast('Сезон сброшен.', 'success'); await this.renderCurrentPage(); await this.refreshTopbar(); } catch(ex){ this.ui.toast(ex.message,'error'); }
    });
  }

  async enterGame(profile) {
    this.studio = new PlayerStudio(profile);
    this.ui.showScreen('game-screen');
    this.ui.setPage('dashboard');
    this.currentPage = 'dashboard';
    await this.refreshTopbar();
    await this.renderCurrentPage();
    this.startLoop();
  }

  logout() {
    this.stopLoop();
    localStorage.removeItem(SESSION_KEY);
    this.studio = null;
    this.ui.showScreen('auth-screen');
  }

  async refreshTopbar() {
    const profile = await this.api.getProfile(this.studio.id);
    if (!profile) { this.logout(); return; }
    this.studio.profile = profile;
    const staff = await this.api.getCompanyStaff(this.studio.id);
    this.ui.updateTopbar(profile, staff.length);
  }

  async renderCurrentPage() {
    if (!this.studio) return;
    const userId = this.studio.id;
    const [profile, staff, txs, activeProject] = await Promise.all([
      this.api.getProfile(userId),
      this.api.getCompanyStaff(userId),
      this.api.getTransactions(userId, 20),
      this.api.getActiveProject(userId)
    ]);
    if (!profile) { this.logout(); return; }
    this.studio.profile = profile;
    this.pm.active = activeProject;
    this.pm.syncBugs();
    this.ui.updateTopbar(profile, staff.length);

    switch (this.currentPage) {
      case 'dashboard':
        this.ui.renderDashboard(activeProject, staff, txs);
        this.ui.renderBugs(this.pm.bugs);
        break;
      case 'contracts': {
        const contracts = await this.api.getContracts();
        this.ui.renderContracts(contracts, activeProject);
        break;
      }
      case 'staff': {
        const catalog = await this.api.getEmployeesCatalog();
        this.ui.renderStaffPage(staff, catalog);
        break;
      }
      case 'market': {
        const auction = await this.api.getAuction();
        this.ui.renderAuction(auction, profile);
        break;
      }
      case 'leaderboard': {
        const rows = await this.api.getLeaderboard();
        this.ui.renderLeaderboard(rows, userId);
        break;
      }
      case 'admin': {
        if (profile.role !== 'admin') { this.currentPage='dashboard'; this.ui.setPage('dashboard'); await this.renderCurrentPage(); return; }
        const [users, allTx, contracts, employees] = await Promise.all([
          this.api.adminGetUsers(), this.api.adminGetTransactions(60), this.api.getContracts(), this.api.getEmployeesCatalog()
        ]);
        this.ui.renderAdmin(users, allTx, contracts, employees);
        break;
      }
    }
  }

  startLoop() {
    this.stopLoop();
    this.tickHandle = setInterval(() => this.tick().catch(err => {
      console.error(err);
      this.ui.toast('Ошибка соединения/тик-цикла. Локальные данные сохранены.', 'error');
    }), TICK_MS);
    // лёгкий рендер анимации багов
    this.animHandle = setInterval(() => { if (this.currentPage === 'dashboard') this.ui.renderBugs(this.pm.bugs); }, 120);
  }

  stopLoop() {
    if (this.tickHandle) clearInterval(this.tickHandle);
    if (this.animHandle) clearInterval(this.animHandle);
    this.tickHandle = null; this.animHandle = null;
  }

  async tick() {
    if (!this.studio) return;
    const result = await this.api.tick(this.studio.id);
    if (result && result.blocked) { this.ui.toast('Аккаунт заблокирован.', 'error'); this.logout(); return; }
    if (result && result.events) {
      for (const ev of result.events) this.ui.toast(ev.text, ev.type === 'error' ? 'error' : ev.type);
    }
    // refresh view (без мерцания всей страницы слишком часто)
    await this.refreshTopbar();
    if (this.currentPage === 'dashboard' || this.currentPage === 'market' || this.currentPage === 'leaderboard') {
      await this.renderCurrentPage();
    } else {
      // лёгкое обновление проекта/багов
      this.pm.active = await this.api.getActiveProject(this.studio.id);
      this.pm.syncBugs();
    }
  }
}

// Bootstrap
window.addEventListener('DOMContentLoaded', () => {
  const game = new GameEngine();
  game.start().catch(err => {
    console.error(err);
    alert('Ошибка запуска приложения: ' + err.message);
  });
});
