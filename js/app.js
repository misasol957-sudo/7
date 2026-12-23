// IT-Империя: Симулятор разработки
// Модульная архитектура (ES module) + ООП-классы: ApiService, PlayerStudio, ProjectManager, GameEngine, UIRenderer.

const DB_KEY = 'it_empire_db_v1';
const SESSION_KEY = 'it_empire_session_v1';
const TICK_MS = 1000;
const SALARY_INTERVAL_TICKS = 30; // зарплата каждые 30 тиков
const BASE_BUG_CHANCE = 0.16; // базовый шанс бага на тик при активном проекте
const BASE_STRESS_PER_TICK = 1.0;
const REST_PER_TICK = 4;

function getDifficulty(profile, db) {
  const ticks = Number(profile.tick_count || 0);
  const done = db.table('active_projects').filter(p => p.user_id === profile.id && p.status === 'done').length;
  const byTime = Math.floor(ticks / 45);      // каждые ~45 сек +1
  const byDone = Math.floor(done / 2);         // каждые 2 проекта +1
  const level = 1 + byTime + byDone;
  return {
    level,
    bugChance: Math.min(0.45, BASE_BUG_CHANCE + level * 0.015),
    stressPerTick: Math.min(2.8, BASE_STRESS_PER_TICK + level * 0.08),
    salaryMult: 1 + Math.min(1.2, level * 0.04),
    speedPenalty: 1 + Math.min(0.8, level * 0.025), // сложность: проекты идут медленнее
    rewardBonus: 1 + Math.min(0.5, level * 0.02)
  };
}

function uid(prefix = 'id') {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
}
function nowIso() { return new Date().toISOString(); }
function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }
function fmtMoney(n) {
  const sign = n < 0 ? '-' : '';
  const v = Math.abs(Math.round(n));
  return sign + '$' + v.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}
function fmtTime(ts) {
  const d = new Date(ts);
  return d.toLocaleString('ru-RU', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });
}
function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

// -----------------------------
// Local DB (зеркало схемы)
// -----------------------------
class LocalDB {
  constructor() {
    this.data = this.load();
  }

  defaultData() {
    const adminId = 'u_admin';
    const playerId = 'u_player';
    const ts = nowIso();
    return {
      profiles: [
        { id: adminId, email: 'admin@demo.dev', password: 'admin1234', company_name: 'Platform Admin', balance: 0, reputation: 0, role: 'admin', is_blocked: false, created_at: ts, last_active_at: ts },
        { id: playerId, email: 'player@demo.dev', password: 'demo1234', company_name: 'Neon Byte Studio', balance: 10000, reputation: 10, role: 'user', is_blocked: false, created_at: ts, last_active_at: ts },
        { id: 'u_rival1', email: 'rival1@demo.dev', password: 'demo1234', company_name: 'Pixel Forge', balance: 14500, reputation: 35, role: 'user', is_blocked: false, created_at: ts, last_active_at: ts },
        { id: 'u_rival2', email: 'rival2@demo.dev', password: 'demo1234', company_name: 'Code Rockets', balance: 8200, reputation: 18, role: 'user', is_blocked: false, created_at: ts, last_active_at: ts },
      ],
      employees_catalog: [
        { id: 'e1', name: 'Алина Коваль', specialty: 'Frontend', base_salary: 700, dev_speed: 7, rarity: 'common' },
        { id: 'e2', name: 'Илья Романов', specialty: 'Backend', base_salary: 850, dev_speed: 8, rarity: 'common' },
        { id: 'e3', name: 'Мария Светлова', specialty: 'Design', base_salary: 600, dev_speed: 6, rarity: 'common' },
        { id: 'e4', name: 'Денис Орлов', specialty: 'QA', base_salary: 550, dev_speed: 5, rarity: 'common' },
        { id: 'e5', name: 'Никита Белов', specialty: 'Backend', base_salary: 1200, dev_speed: 11, rarity: 'rare' },
        { id: 'e6', name: 'София Лис', specialty: 'Frontend', base_salary: 1100, dev_speed: 10, rarity: 'rare' },
        { id: 'e7', name: 'Артур Вега', specialty: 'QA', base_salary: 950, dev_speed: 9, rarity: 'rare' },
        { id: 'e8', name: 'Кира Нова', specialty: 'Design', base_salary: 1400, dev_speed: 12, rarity: 'epic' },
      ],
      company_staff: [
        { id: 's1', user_id: playerId, employee_id: 'e1', level: 1, stress: 10, status: 'working', hired_at: ts },
        { id: 's2', user_id: playerId, employee_id: 'e4', level: 1, stress: 5, status: 'working', hired_at: ts },
        { id: 's3', user_id: 'u_rival1', employee_id: 'e2', level: 2, stress: 20, status: 'working', hired_at: ts },
        { id: 's4', user_id: 'u_rival1', employee_id: 'e6', level: 2, stress: 15, status: 'working', hired_at: ts },
        { id: 's5', user_id: 'u_rival2', employee_id: 'e3', level: 1, stress: 10, status: 'working', hired_at: ts },
      ],
      contracts: [
        { id: 'c1', title: 'Лендинг для кофейни', difficulty: 1, reward: 1800, required_points: 120, deadline_sec: 90 },
        { id: 'c2', title: 'CRM для доставки', difficulty: 2, reward: 3200, required_points: 220, deadline_sec: 110 },
        { id: 'c3', title: 'Мобильный банк MVP', difficulty: 3, reward: 5200, required_points: 360, deadline_sec: 130 },
        { id: 'c4', title: 'Маркетплейс MVP', difficulty: 4, reward: 8000, required_points: 520, deadline_sec: 150 },
        { id: 'c5', title: 'AI-платформа аналитики', difficulty: 5, reward: 13000, required_points: 800, deadline_sec: 180 },
      ],
      active_projects: [],
      transactions: [
        { id: 't1', user_id: playerId, amount: 10000, type: 'income', description: 'Стартовый капитал', created_at: ts },
        { id: 't2', user_id: 'u_rival1', amount: 14500, type: 'income', description: 'Стартовый капитал', created_at: ts },
        { id: 't3', user_id: 'u_rival2', amount: 8200, type: 'income', description: 'Стартовый капитал', created_at: ts },
      ],
      auction: {
        id: 'a1',
        employee_name: 'Виктор Крафт',
        specialty: 'Backend',
        base_salary: 1500,
        dev_speed: 14,
        rarity: 'epic',
        current_bid: 2500,
        leader_user_id: null,
        ends_at: Date.now() + 45000,
        status: 'open'
      },
      settings: { season: 1 }
    };
  }

  load() {
    try {
      const raw = localStorage.getItem(DB_KEY);
      if (!raw) {
        const d = this.defaultData();
        localStorage.setItem(DB_KEY, JSON.stringify(d));
        return d;
      }
      const parsed = JSON.parse(raw);
      // простая валидация кэша
      if (!parsed || !Array.isArray(parsed.profiles) || !Array.isArray(parsed.contracts)) throw new Error('bad cache');
      return parsed;
    } catch (e) {
      console.warn('DB cache reset:', e);
      const d = this.defaultData();
      localStorage.setItem(DB_KEY, JSON.stringify(d));
      return d;
    }
  }

  save() { localStorage.setItem(DB_KEY, JSON.stringify(this.data)); }
  reset() { this.data = this.defaultData(); this.save(); }

  table(name) { return this.data[name]; }
  getById(name, id) { return this.table(name).find(x => x.id === id) || null; }
  insert(name, row) { this.table(name).push(row); this.save(); return row; }
  update(name, id, patch) {
    const t = this.table(name);
    const i = t.findIndex(x => x.id === id);
    if (i === -1) return null;
    t[i] = { ...t[i], ...patch };
    this.save();
    return t[i];
  }
  remove(name, id) {
    const t = this.table(name);
    const i = t.findIndex(x => x.id === id);
    if (i === -1) return false;
    t.splice(i, 1);
    this.save();
    return true;
  }
}

// -----------------------------
// ApiService (адаптер к локальной БД; легко заменить на Supabase)
// -----------------------------
class ApiService {
  constructor(db) { this.db = db; }

  // --- Auth ---
  async register({ companyName, email, password }) {
    email = email.trim().toLowerCase();
    if (!companyName.trim() || companyName.trim().length < 2) throw new Error('Введите название компании (минимум 2 символа).');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Некорректный email.');
    if (String(password).length < 4) throw new Error('Пароль должен быть не короче 4 символов.');
    if (this.db.table('profiles').some(p => p.email.toLowerCase() === email)) throw new Error('Пользователь с таким email уже существует.');
    const profile = {
      id: uid('u'), email, password: String(password), company_name: companyName.trim(),
      balance: 10000, reputation: 0, role: 'user', is_blocked: false, created_at: nowIso(), last_active_at: nowIso()
    };
    this.db.insert('profiles', profile);
    this.db.insert('transactions', { id: uid('tx'), user_id: profile.id, amount: 10000, type: 'income', description: 'Стартовый капитал', created_at: nowIso() });
    // стартовый сотрудник
    const starter = this.db.table('employees_catalog')[0];
    this.db.insert('company_staff', { id: uid('s'), user_id: profile.id, employee_id: starter.id, level: 1, stress: 0, status: 'working', hired_at: nowIso() });
    return this.safeProfile(profile);
  }

  async login({ email, password }) {
    email = String(email).trim().toLowerCase();
    const profile = this.db.table('profiles').find(p => p.email.toLowerCase() === email);
    if (!profile || profile.password !== String(password)) throw new Error('Неверный email или пароль.');
    if (profile.is_blocked) throw new Error('Аккаунт заблокирован администратором.');
    this.db.update('profiles', profile.id, { last_active_at: nowIso() });
    return this.safeProfile(this.db.getById('profiles', profile.id));
  }

  safeProfile(p) {
    if (!p) return null;
    const { password, ...safe } = p;
    return safe;
  }

  async updateProfileSettings(userId, { founder_name, company_name, theme, motto, mode }) {
    const p = this.db.getById('profiles', userId);
    if (!p) throw new Error('Профиль не найден.');
    const patch = {};
    if (typeof founder_name === 'string') patch.founder_name = founder_name.trim().slice(0,40);
    if (typeof company_name === 'string' && company_name.trim().length >= 2) patch.company_name = company_name.trim().slice(0,40);
    if (typeof theme === 'string') patch.theme = theme;
    if (typeof motto === 'string') patch.motto = motto.trim().slice(0,80);
    if (typeof mode === 'string') patch.mode = mode === 'dark' ? 'dark' : 'light';
    const updated = this.db.update('profiles', userId, patch);
    return this.safeProfile(updated);
  }

  async getProfile(userId) { return this.safeProfile(this.db.getById('profiles', userId)); }

  // --- Catalog / staff ---
  async getEmployeesCatalog() { return [...this.db.table('employees_catalog')]; }
  async getCompanyStaff(userId) {
    return this.db.table('company_staff')
      .filter(s => s.user_id === userId)
      .map(s => ({ ...s, employee: this.db.getById('employees_catalog', s.employee_id) }))
      .filter(s => s.employee);
  }

  async hireEmployee(userId, employeeId) {
    const profile = this.db.getById('profiles', userId);
    const emp = this.db.getById('employees_catalog', employeeId);
    if (!profile || !emp) throw new Error('Сотрудник не найден.');
    if (profile.is_blocked) throw new Error('Аккаунт заблокирован.');
    const already = this.db.table('company_staff').some(s => s.user_id === userId && s.employee_id === employeeId);
    if (already) throw new Error('Этот специалист уже в вашей команде.');
    const cost = emp.base_salary * 2;
    if (profile.balance < cost) throw new Error('Недостаточно средств для найма.');
    // античит: баланс меняется только через сервис
    this.db.update('profiles', userId, { balance: profile.balance - cost });
    const staff = { id: uid('s'), user_id: userId, employee_id: employeeId, level: 1, stress: 0, status: 'working', hired_at: nowIso() };
    this.db.insert('company_staff', staff);
    this.db.insert('transactions', { id: uid('tx'), user_id: userId, amount: -cost, type: 'expense', description: `Найм: ${emp.name}`, created_at: nowIso() });
    return { ...staff, employee: emp };
  }

  async fireEmployee(userId, staffId) {
    const staff = this.db.getById('company_staff', staffId);
    if (!staff || staff.user_id !== userId) throw new Error('Сотрудник не найден.');
    this.db.remove('company_staff', staffId);
    const emp = this.db.getById('employees_catalog', staff.employee_id);
    this.db.insert('transactions', { id: uid('tx'), user_id: userId, amount: 0, type: 'info', description: `Увольнение: ${emp ? emp.name : 'сотрудник'}`, created_at: nowIso() });
    return true;
  }

  async setStaffStatus(userId, staffId, status) {
    const staff = this.db.getById('company_staff', staffId);
    if (!staff || staff.user_id !== userId) throw new Error('Сотрудник не найден.');
    if (!['working', 'resting'].includes(status)) throw new Error('Некорректный статус.');
    return this.db.update('company_staff', staffId, { status });
  }

  async trainStaff(userId, staffId) {
    const staff = this.db.getById('company_staff', staffId);
    if (!staff || staff.user_id !== userId) throw new Error('Сотрудник не найден.');
    const profile = this.db.getById('profiles', userId);
    const cost = 800 * staff.level;
    if (profile.balance < cost) throw new Error('Недостаточно средств для обучения.');
    this.db.update('profiles', userId, { balance: profile.balance - cost });
    const updated = this.db.update('company_staff', staffId, { level: staff.level + 1, stress: clamp(staff.stress + 10, 0, 100) });
    const emp = this.db.getById('employees_catalog', staff.employee_id);
    this.db.insert('transactions', { id: uid('tx'), user_id: userId, amount: -cost, type: 'expense', description: `Обучение: ${emp ? emp.name : 'сотрудник'} (ур. ${updated.level})`, created_at: nowIso() });
    return updated;
  }

  // --- Contracts / projects ---
  async getContracts() { return [...this.db.table('contracts')]; }
  async getActiveProject(userId) {
    const p = this.db.table('active_projects').find(x => x.user_id === userId && x.status === 'active');
    if (!p) return null;
    return { ...p, contract: this.db.getById('contracts', p.contract_id) };
  }

  async startProject(userId, contractId) {
    const profile = this.db.getById('profiles', userId);
    if (!profile || profile.is_blocked) throw new Error('Аккаунт недоступен.');
    const existing = await this.getActiveProject(userId);
    if (existing) throw new Error('У вас уже есть активный проект.');
    const contract = this.db.getById('contracts', contractId);
    if (!contract) throw new Error('Контракт не найден.');
    const staff = await this.getCompanyStaff(userId);
    if (staff.length === 0) throw new Error('Нужен хотя бы один сотрудник.');
    const project = {
      id: uid('p'), user_id: userId, contract_id: contractId,
      progress: 0, bugs_count: 0, started_at: nowIso(), deadline_at: new Date(Date.now() + contract.deadline_sec * 1000).toISOString(),
      status: 'active'
    };
    this.db.insert('active_projects', project);
    this.db.insert('transactions', { id: uid('tx'), user_id: userId, amount: 0, type: 'info', description: `Старт проекта: ${contract.title}`, created_at: nowIso() });
    return { ...project, contract };
  }

  async resolveBug(userId, projectId) {
    const p = this.db.getById('active_projects', projectId);
    if (!p || p.user_id !== userId || p.status !== 'active') throw new Error('Проект не найден.');
    if (p.bugs_count <= 0) return p;
    return this.db.update('active_projects', projectId, { bugs_count: Math.max(0, p.bugs_count - 1) });
  }

  // Тиковая обработка (серверная/доверенная логика)
  async tick(userId) {
    const profile = this.db.getById('profiles', userId);
    if (!profile || profile.is_blocked) return { blocked: true };

    const diff = getDifficulty(profile, this.db);
    const staff = this.db.table('company_staff').filter(s => s.user_id === userId);
    const catalog = this.db.table('employees_catalog');
    let balance = profile.balance;
    let reputation = profile.reputation;
    let dirty = false;
    const events = [];

    // усталость/отдых (со временем усталость растёт быстрее)
    for (const s of staff) {
      if (s.status === 'working') {
        s.stress = clamp(s.stress + diff.stressPerTick, 0, 100);
        if (s.stress >= 100) { s.status = 'resting'; events.push({ type: 'warn', text: 'Сотрудник выгорел и ушёл на отдых.' }); }
      } else {
        s.stress = clamp(s.stress - REST_PER_TICK, 0, 100);
        if (s.stress <= 20) { s.status = 'working'; events.push({ type: 'info', text: 'Сотрудник восстановился и вернулся к работе.' }); }
      }
      this.db.update('company_staff', s.id, { stress: s.stress, status: s.status });
    }

    // зарплаты (со временем расходы растут)
    const tickCount = (profile.tick_count || 0) + 1;
    if (tickCount % SALARY_INTERVAL_TICKS === 0 && staff.length > 0) {
      let payroll = 0;
      for (const s of staff) {
        const emp = catalog.find(e => e.id === s.employee_id);
        if (emp) payroll += emp.base_salary;
      }
      payroll = Math.round(payroll * 0.25 * diff.salaryMult); // периодическое списание
      if (payroll > 0) {
        balance -= payroll;
        this.db.insert('transactions', { id: uid('tx'), user_id: userId, amount: -payroll, type: 'expense', description: `Расходы на зарплаты команды (сложность x${diff.level})`, created_at: nowIso() });
        events.push({ type: 'info', text: `Списаны зарплаты: ${fmtMoney(payroll)}` });
        dirty = true;
      }
    }

    // проект
    const project = this.db.table('active_projects').find(p => p.user_id === userId && p.status === 'active');
    let projectResult = null;
    if (project) {
      const contract = this.db.getById('contracts', project.contract_id);
      const now = Date.now();
      const deadline = new Date(project.deadline_at).getTime();
      if (now >= deadline && project.progress < 100) {
        project.status = 'failed';
        reputation = Math.max(0, reputation - 5);
        this.db.update('active_projects', project.id, { status: 'failed' });
        this.db.insert('transactions', { id: uid('tx'), user_id: userId, amount: 0, type: 'penalty', description: `Дедлайн сорван: ${contract ? contract.title : 'проект'}`, created_at: nowIso() });
        events.push({ type: 'error', text: 'Дедлайн сорван. Репутация снижена.' });
        dirty = true;
        projectResult = 'failed';
      } else {
        const working = staff.filter(s => s.status === 'working');
        let speed = 0;
        for (const s of working) {
          const emp = catalog.find(e => e.id === s.employee_id);
          if (emp) speed += emp.dev_speed * (1 + (s.level - 1) * 0.15);
        }
        // штраф за баги и усталость + рост сложности со временем
        const bugPenalty = 1 + project.bugs_count * 0.35;
        const avgStress = staff.length ? staff.reduce((a, s) => a + s.stress, 0) / staff.length : 0;
        const stressPenalty = 1 + (avgStress / 200);
        const deltaPoints = speed > 0 ? (speed / bugPenalty / stressPenalty / diff.speedPenalty) : 0;
        const deltaProgress = contract ? (deltaPoints / contract.required_points) * 100 : 0;
        project.progress = clamp(project.progress + deltaProgress, 0, 100);

        // случайный баг (шанс растёт со временем)
        if (Math.random() < diff.bugChance && project.progress < 100) {
          project.bugs_count = Math.min(5, project.bugs_count + 1);
          events.push({ type: 'warn', text: `Появился критический баг! (сложность ${diff.level})` });
        }

        if (project.progress >= 100) {
          project.progress = 100;
          project.status = 'done';
          const baseReward = contract ? contract.reward : 0;
          const reward = Math.round(baseReward * diff.rewardBonus);
          balance += reward;
          reputation += contract ? (2 + contract.difficulty) : 2;
          this.db.insert('transactions', { id: uid('tx'), user_id: userId, amount: reward, type: 'income', description: `Проект завершён: ${contract ? contract.title : ''}`, created_at: nowIso() });
          events.push({ type: 'success', text: `Проект сдан! Награда ${fmtMoney(reward)}.` });
          projectResult = 'done';
          dirty = true;
        }
        this.db.update('active_projects', project.id, { progress: project.progress, bugs_count: project.bugs_count, status: project.status });
      }
    }

    // античит/целостность: не даём балансу стать NaN
    if (!Number.isFinite(balance)) balance = profile.balance;
    this.db.update('profiles', userId, { balance: Math.round(balance), reputation, tick_count: tickCount, last_active_at: nowIso() });
    this.db.save();
    return { ok: true, events, projectResult, difficulty: diff.level };
  }

  // --- Leaderboard / market ---
  async getLeaderboard() {
    const profiles = this.db.table('profiles').filter(p => p.role !== 'admin' && !p.is_blocked);
    const staff = this.db.table('company_staff');
    const catalog = this.db.table('employees_catalog');
    return profiles.map(p => {
      const myStaff = staff.filter(s => s.user_id === p.id);
      const staffValue = myStaff.reduce((sum, s) => {
        const emp = catalog.find(e => e.id === s.employee_id);
        return sum + (emp ? emp.base_salary * 2 + s.level * 250 : 0);
      }, 0);
      return {
        id: p.id,
        company_name: p.company_name,
        balance: p.balance,
        reputation: p.reputation,
        staff_count: myStaff.length,
        capital: p.balance + staffValue
      };
    }).sort((a, b) => b.capital - a.capital);
  }

  async getAuction() {
    const a = this.db.data.auction;
    // если аукцион закончился — авторазрешение
    if (a.status === 'open' && Date.now() >= a.ends_at) {
      await this.resolveAuction();
    }
    return { ...this.db.data.auction };
  }

  async placeBid(userId, amount) {
    const profile = this.db.getById('profiles', userId);
    if (!profile || profile.is_blocked) throw new Error('Аккаунт недоступен.');
    const a = this.db.data.auction;
    if (a.status !== 'open') throw new Error('Аукцион сейчас закрыт.');
    if (Date.now() >= a.ends_at) { await this.resolveAuction(); throw new Error('Аукцион завершился. Обновите страницу.'); }
    amount = Math.round(Number(amount));
    const minBid = a.current_bid + 100;
    if (!Number.isFinite(amount) || amount < minBid) throw new Error(`Минимальная ставка: ${fmtMoney(minBid)}.`);
    if (profile.balance < amount) throw new Error('Недостаточно средств для ставки.');
    // ставка фиксируется как лидерство (списание при победе в resolveAuction)
    a.current_bid = amount;
    a.leader_user_id = userId;
    // небольшой анти-снайпер: +5 сек если осталось мало
    if (a.ends_at - Date.now() < 5000) a.ends_at += 5000;
    this.db.save();
    return { ...a };
  }

  async resolveAuction() {
    const a = this.db.data.auction;
    if (a.status !== 'open') return a;
    a.status = 'closed';
    if (a.leader_user_id) {
      const winner = this.db.getById('profiles', a.leader_user_id);
      if (winner && winner.balance >= a.current_bid) {
        this.db.update('profiles', winner.id, { balance: winner.balance - a.current_bid });
        // создаём сотрудника в каталоге (уникальный) и нанимаем победителю
        const emp = { id: uid('e'), name: a.employee_name, specialty: a.specialty, base_salary: a.base_salary, dev_speed: a.dev_speed, rarity: a.rarity };
        this.db.insert('employees_catalog', emp);
        this.db.insert('company_staff', { id: uid('s'), user_id: winner.id, employee_id: emp.id, level: 1, stress: 0, status: 'working', hired_at: nowIso() });
        this.db.insert('transactions', { id: uid('tx'), user_id: winner.id, amount: -a.current_bid, type: 'expense', description: `Победа на аукционе: ${emp.name}`, created_at: nowIso() });
        a.winner_name = winner.company_name;
      } else {
        a.winner_name = null;
      }
    } else {
      a.winner_name = null;
    }
    // создаём следующий аукцион
    const names = ['Виктор Крафт','Ева Логинова','Макс Токен','Олег Ассемблер','Лена Рендер','Роман Кэш'];
    const specs = ['Frontend','Backend','Design','QA'];
    const rarity = pick(['rare','epic','epic']);
    const next = {
      id: uid('a'),
      employee_name: pick(names),
      specialty: pick(specs),
      base_salary: rarity === 'epic' ? 1500 : 1100,
      dev_speed: rarity === 'epic' ? 14 : 11,
      rarity,
      current_bid: rarity === 'epic' ? 2600 : 1800,
      leader_user_id: null,
      ends_at: Date.now() + 60000,
      status: 'open'
    };
    this.db.data.auction = next;
    this.db.save();
    return a;
  }

  async getTransactions(userId, limit = 20) {
    return this.db.table('transactions')
      .filter(t => t.user_id === userId)
      .sort((a,b) => new Date(b.created_at) - new Date(a.created_at))
      .slice(0, limit);
  }

  // --- Admin ---
  async adminGetUsers() { return this.db.table('profiles').map(p => this.safeProfile(p)); }
  async adminGetTransactions(limit = 50) {
    const tx = [...this.db.table('transactions')].sort((a,b) => new Date(b.created_at)-new Date(a.created_at)).slice(0,limit);
    return tx.map(t => ({ ...t, user: this.safeProfile(this.db.getById('profiles', t.user_id)) }));
  }
  async adminToggleBlock(userId) {
    const p = this.db.getById('profiles', userId);
    if (!p || p.role === 'admin') throw new Error('Нельзя блокировать этого пользователя.');
    return this.safeProfile(this.db.update('profiles', userId, { is_blocked: !p.is_blocked }));
  }
  async adminAddContract(data) {
    const c = {
      id: uid('c'),
      title: String(data.title).trim(),
      difficulty: clamp(Number(data.difficulty)||1,1,5),
      reward: Math.max(100, Math.round(Number(data.reward)||100)),
      required_points: Math.max(10, Math.round(Number(data.required_points)||100)),
      deadline_sec: Math.max(20, Math.round(Number(data.deadline_sec)||60))
    };
    if (!c.title) throw new Error('Название контракта обязательно.');
    return this.db.insert('contracts', c);
  }
  async adminAddEmployee(data) {
    const e = {
      id: uid('e'),
      name: String(data.name).trim(),
      specialty: data.specialty,
      base_salary: Math.max(100, Math.round(Number(data.base_salary)||500)),
      dev_speed: clamp(Math.round(Number(data.dev_speed)||5),1,20),
      rarity: data.rarity
    };
    if (!e.name) throw new Error('Имя обязательно.');
    return this.db.insert('employees_catalog', e);
  }
  async adminResetSeason() {
    const keep = this.db.table('profiles').map(p => ({
      ...p, balance: p.role === 'admin' ? 0 : 10000, reputation: 0, is_blocked: false, tick_count: 0
    }));
    const catalog = this.defaultData().employees_catalog;
    const contracts = this.defaultData().contracts;
    const staff = [];
    const tx = [];
    for (const p of keep) {
      if (p.role !== 'admin') {
        staff.push({ id: uid('s'), user_id: p.id, employee_id: catalog[0].id, level: 1, stress: 0, status: 'working', hired_at: nowIso() });
        tx.push({ id: uid('tx'), user_id: p.id, amount: 10000, type: 'income', description: 'Сброс сезона: стартовый капитал', created_at: nowIso() });
      }
    }
    this.db.data.profiles = keep;
    this.db.data.employees_catalog = catalog;
    this.db.data.contracts = contracts;
    this.db.data.company_staff = staff;
    this.db.data.active_projects = [];
    this.db.data.transactions = tx;
    this.db.data.auction = this.defaultData().auction;
    this.db.save();
    return true;
  }
}

// -----------------------------
// Domain models
// -----------------------------
class PlayerStudio {
  constructor(profile) { this.profile = profile; this.staff = []; }
  get id() { return this.profile.id; }
}

class ProjectManager {
  constructor(api, ui) {
    this.api = api;
    this.ui = ui;
    this.active = null;
    this.bugs = []; // визуальные баги для клика
  }

  async refresh(userId) {
    this.active = await this.api.getActiveProject(userId);
    this.syncBugs();
    return this.active;
  }

  syncBugs() {
    if (!this.active) { this.bugs = []; return; }
    const count = this.active.bugs_count || 0;
    while (this.bugs.length < count) this.bugs.push(this.makeBug());
    while (this.bugs.length > count) this.bugs.pop();
  }

  makeBug() {
    return {
      id: uid('bug'),
      x: 40 + Math.random() * 520,
      y: 40 + Math.random() * 130,
      r: 18 + Math.random() * 10,
      born: Date.now()
    };
  }

  async takeContract(userId, contractId) {
    this.active = await this.api.startProject(userId, contractId);
    this.bugs = [];
    return this.active;
  }

  async squashBug(userId, bugId) {
    if (!this.active) return;
    const idx = this.bugs.findIndex(b => b.id === bugId);
    if (idx === -1) return;
    this.bugs.splice(idx, 1);
    this.active.bugs_count = Math.max(0, (this.active.bugs_count || 0) - 1);
    try {
      await this.api.resolveBug(userId, this.active.id);
      this.ui.toast('Баг устранён. Скорость разработки восстановлена.', 'success');
    } catch (e) {
      this.ui.toast(e.message, 'error');
    }
  }
}

// -----------------------------
// UIRenderer
// -----------------------------
class UIRenderer {
  constructor() {
    this.toastContainer = document.getElementById('toast-container');
    this.chart = document.getElementById('finance-chart');
    this.chartCtx = this.chart.getContext('2d');
    this.bugCanvas = null;
    this.bugCtx = null;
  }

  applyTheme(theme) {
    const map = {
      green: ['#b7ff4a', '#d6ff8a'],
      blue: ['#6ea8ff', '#a9c8ff'],
      amber: ['#ffbf69', '#ffd89a'],
      pink: ['#ff7eb6', '#ffb3d1']
    };
    const t = map[theme] || map.green;
    document.documentElement.style.setProperty('--accent', t[0]);
    document.documentElement.style.setProperty('--accent-2', t[1]);
  }

  applyMode(mode) {
    const m = mode === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', m);
    document.body.setAttribute('data-theme', m);
  }

  renderProfile(profile) {
    const f = (id) => document.getElementById(id);
    if (f('pf-founder')) f('pf-founder').value = profile.founder_name || '';
    if (f('pf-company')) f('pf-company').value = profile.company_name || '';
    if (f('pf-theme')) f('pf-theme').value = profile.theme || 'green';
    if (f('pf-mode')) f('pf-mode').value = profile.mode || 'light';
    if (f('pf-motto')) f('pf-motto').value = profile.motto || '';
    const prev = f('profile-preview');
    if (prev) prev.textContent = `Основатель: ${profile.founder_name || '—'} · Компания: ${profile.company_name || '—'}${profile.motto ? ' · «' + profile.motto + '»' : ''}`;
  }

  toast(message, type = 'info') {
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    this.toastContainer.appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .2s'; }, 2600);
    setTimeout(() => el.remove(), 2900);
  }

  showScreen(id) {
    document.querySelectorAll('.screen').forEach(s => s.classList.add('hidden'));
    document.getElementById(id).classList.remove('hidden');
  }

  setPage(name) {
    document.querySelectorAll('.page').forEach(p => p.classList.add('hidden'));
    const page = document.getElementById(`page-${name}`);
    if (page) page.classList.remove('hidden');
    document.querySelectorAll('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.page === name));
    const titles = {
      dashboard: ['Студия', 'Управляйте командой и доведите проекты до релиза'],
      contracts: ['Биржа контрактов', 'Берите заказы и зарабатывайте капитал'],
      staff: ['Отдел кадров', 'Нанимайте, обучайте и следите за выгоранием'],
      market: ['Рынок кадров', 'Соревнуйтесь за редких специалистов'],
      leaderboard: ['Глобальный рейтинг', 'Лучшие IT-студии по капиталу'],
      profile: ['Профиль', 'Персонализация студии и основателя'],
      admin: ['Панель администратора', 'Игроки, транзакции, справочники и сезон']
    };
    const t = titles[name] || ['IT-Империя', ''];
    document.getElementById('page-title').textContent = t[0];
    document.getElementById('page-subtitle').textContent = t[1];
  }

  updateTopbar(profile, staffCount, difficultyLevel) {
    document.getElementById('sidebar-company-name').textContent = profile.company_name;
    document.getElementById('stat-balance').textContent = fmtMoney(profile.balance);
    document.getElementById('stat-reputation').textContent = String(profile.reputation);
    document.getElementById('stat-staff').textContent = String(staffCount);
    const diffEl = document.getElementById('stat-diff');
    if (diffEl) diffEl.textContent = String(difficultyLevel || 1);
    const sub = document.querySelector('.brand-sub');
    if (sub) sub.textContent = profile.founder_name ? `основатель: ${profile.founder_name}` : 'симулятор разработки';
    document.querySelectorAll('.admin-only').forEach(el => el.classList.toggle('hidden', profile.role !== 'admin'));
  }

  renderDashboard(project, staff, transactions) {
    this.renderProject(project);
    this.renderStaffMini(staff);
    this.renderTransactions(transactions);
    this.renderChart(transactions);
  }

  renderProject(project) {
    const area = document.getElementById('project-area');
    const badge = document.getElementById('project-status-badge');
    if (!project) {
      badge.className = 'badge badge-muted';
      badge.textContent = 'Нет проекта';
      area.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">▣</div>
          <div class="empty-title">Нет активного контракта</div>
          <div class="empty-text">Возьмите контракт на бирже, чтобы команда начала работу.</div>
          <button class="btn btn-primary" id="go-contracts-inline">Перейти к контрактам</button>
        </div>`;
      return;
    }
    const c = project.contract || {};
    const deadline = new Date(project.deadline_at).getTime();
    const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
    const mins = Math.floor(left / 60);
    const secs = left % 60;
    const progress = clamp(project.progress || 0, 0, 100);
    const danger = left < 20;
    badge.className = 'badge ' + (danger ? 'badge-danger' : 'badge-accent');
    badge.textContent = project.status === 'active' ? 'В работе' : project.status;

    area.innerHTML = `
      <div class="project-live">
        <div class="project-meta">
          <div class="meta-box"><div class="meta-label">Контракт</div><div class="meta-value" style="font-size:16px">${escapeHtml(c.title || 'Проект')}</div></div>
          <div class="meta-box"><div class="meta-label">Награда</div><div class="meta-value">${fmtMoney(c.reward || 0)}</div></div>
          <div class="meta-box"><div class="meta-label">Дедлайн</div><div class="meta-value" style="color:${danger ? '#ff8f9a' : '#eef4fb'}">${mins}:${String(secs).padStart(2,'0')}</div></div>
          <div class="meta-box"><div class="meta-label">Баги</div><div class="meta-value" style="color:${(project.bugs_count||0)>0 ? '#ffbf69':'#eef4fb'}">${project.bugs_count || 0}</div></div>
        </div>
        <div>
          <div class="progress-row"><span>Прогресс разработки</span><span>${progress.toFixed(1)}% / 100%</span></div>
          <div class="progress-track"><div class="progress-fill" style="width:${progress}%"></div></div>
        </div>
        <div class="bugs-wrap">
          <div class="bugs-header">
            <div class="bugs-title">Панель отладки (кликните по багу)</div>
            <div class="badge ${project.bugs_count>0?'badge-warn':'badge-muted'}">${project.bugs_count>0 ? 'Нужна отладка' : 'Стабильно'}</div>
          </div>
          <canvas id="bugs-canvas" class="bugs-canvas" width="900" height="220"></canvas>
          <div class="bugs-hint">Баги замедляют прогресс. Устраняйте их кликом, пока не истёк дедлайн.</div>
        </div>
      </div>`;
    this.bugCanvas = document.getElementById('bugs-canvas');
    this.bugCtx = this.bugCanvas ? this.bugCanvas.getContext('2d') : null;
  }

  renderBugs(bugs) {
    if (!this.bugCanvas || !this.bugCtx) return;
    const ctx = this.bugCtx;
    const w = this.bugCanvas.width;
    const h = this.bugCanvas.height;
    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    const bg = dark ? '#181816' : '#f7f6f2';
    const grid = dark ? 'rgba(242,241,236,0.07)' : 'rgba(17,17,17,0.07)';
    const codeCol = dark ? 'rgba(242,241,236,0.16)' : 'rgba(17,17,17,0.18)';
    const ink = dark ? '#f2f1ec' : '#111';
    ctx.clearRect(0,0,w,h);
    // grid
    ctx.fillStyle = bg;
    ctx.fillRect(0,0,w,h);
    ctx.strokeStyle = grid;
    ctx.lineWidth = 1;
    for (let x=0;x<w;x+=40){ ctx.beginPath(); ctx.moveTo(x,0); ctx.lineTo(x,h); ctx.stroke(); }
    for (let y=0;y<h;y+=40){ ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(w,y); ctx.stroke(); }

    // decorative code lines
    ctx.font = '12px IBM Plex Mono, monospace';
    ctx.fillStyle = codeCol;
    const lines = ['> build module...', '> compiling services...', '> deploy pipeline: running', '> warning: unstable branch'];
    lines.forEach((l,i)=>ctx.fillText(l, 18, 24+i*18));

    for (const b of bugs) {
      const pulse = 1 + Math.sin((Date.now()-b.born)/180) * 0.08;
      const r = b.r * pulse;
      // bug body (brutalist)
      ctx.fillStyle = '#ff4d4d';
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.rect(b.x-r, b.y-r, r*2, r*2); ctx.fill(); ctx.stroke();
      // shadow
      ctx.fillStyle = ink;
      ctx.fillRect(b.x-r+4, b.y+r, r*2, 3);
      ctx.fillRect(b.x+r, b.y-r+4, 3, r*2);
      // X
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(b.x-r*0.55,b.y-r*0.55); ctx.lineTo(b.x+r*0.55,b.y+r*0.55);
      ctx.moveTo(b.x+r*0.55,b.y-r*0.55); ctx.lineTo(b.x-r*0.55,b.y+r*0.55);
      ctx.stroke();
      ctx.fillStyle = ink;
      ctx.font = 'bold 10px IBM Plex Mono, monospace';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('BUG', b.x, b.y);
    }

    if (bugs.length === 0) {
      ctx.fillStyle = ink;
      ctx.font = '600 14px IBM Plex Mono, monospace';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('[ OK ] Критических багов нет', w/2, h/2 + 20);
    }
  }

  renderStaffMini(staff) {
    const root = document.getElementById('dashboard-staff');
    if (!staff.length) { root.innerHTML = '<div class="empty-text">Нет сотрудников.</div>'; return; }
    root.innerHTML = staff.slice(0,5).map(s => this.staffRowMini(s)).join('');
  }

  staffRowMini(s) {
    const e = s.employee;
    const stress = Math.round(s.stress || 0);
    const high = stress >= 70;
    return `
      <div class="staff-row">
        <div class="staff-person">
          <div class="avatar ${this.avatarClass(e.specialty)}">${escapeHtml(e.specialty.slice(0,2).toUpperCase())}</div>
          <div style="min-width:0">
            <div class="staff-name">${escapeHtml(e.name)}</div>
            <div class="staff-meta">${escapeHtml(e.specialty)} · ур. ${s.level} · ${s.status === 'resting' ? 'отдых' : 'работа'}</div>
          </div>
        </div>
        <div class="staff-right">
          <div class="stress-bar"><div class="stress-fill ${high?'high':''}" style="width:${stress}%"></div></div>
          <div class="mono">${stress}%</div>
        </div>
      </div>`;
  }

  avatarClass(spec) {
    return ({Frontend:'green', Backend:'', Design:'amber', QA:'pink'})[spec] || '';
  }

  renderTransactions(transactions) {
    const root = document.getElementById('tx-log');
    if (!transactions.length) { root.innerHTML = '<div class="empty-text">Операций пока нет.</div>'; return; }
    root.innerHTML = transactions.slice(0,8).map(t => `
      <div class="tx-item">
        <div>
          <div class="tx-desc">${escapeHtml(t.description)}</div>
          <div class="tx-time">${fmtTime(t.created_at)}</div>
        </div>
        <div class="tx-amount ${t.amount >= 0 ? 'pos':'neg'}">${t.amount >= 0 ? '+' : ''}${fmtMoney(t.amount)}</div>
      </div>`).join('');
  }

  renderChart(transactions) {
    const ctx = this.chartCtx;
    const c = this.chart;
    const w = c.width, h = c.height;
    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    const C = dark
      ? { bg:'#1c1c19', ink:'#f2f1ec', grid:'rgba(242,241,236,0.10)', muted:'#b8b7b1', area:'rgba(183,255,74,0.18)' }
      : { bg:'#fffef9', ink:'#111111', grid:'rgba(17,17,17,0.10)', muted:'#555555', area:'rgba(183,255,74,0.45)' };
    ctx.clearRect(0,0,w,h);
    // background
    ctx.fillStyle = C.bg;
    ctx.fillRect(0,0,w,h);
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 2;
    ctx.strokeRect(1,1,w-2,h-2);

    const items = [...transactions].reverse().slice(-12);
    const pad = {l:50,r:20,t:20,b:36};
    const iw = w - pad.l - pad.r;
    const ih = h - pad.t - pad.b;

    // axes/grid
    ctx.strokeStyle = C.grid;
    ctx.lineWidth = 1;
    for (let i=0;i<=4;i++){ const y=pad.t + (ih*i/4); ctx.beginPath(); ctx.moveTo(pad.l,y); ctx.lineTo(w-pad.r,y); ctx.stroke(); }

    if (!items.length) {
      ctx.fillStyle = C.muted; ctx.font = '13px IBM Plex Mono, monospace'; ctx.textAlign='center';
      ctx.fillText('Недостаточно данных для графика', w/2, h/2);
      return;
    }

    // cumulative balance-ish series
    let acc = 0;
    const points = items.map((t, i) => { acc += Number(t.amount)||0; return { x: i, y: acc, label: new Date(t.created_at).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'}) }; });
    let minY = Math.min(0, ...points.map(p=>p.y));
    let maxY = Math.max(1, ...points.map(p=>p.y));
    if (maxY === minY) maxY = minY + 1;
    const yPad = (maxY-minY)*0.2 || 10;
    minY -= yPad; maxY += yPad;
    const xFor = i => pad.l + (items.length===1 ? iw/2 : (i*(iw/(items.length-1))));
    const yFor = v => pad.t + ih - ((v-minY)/(maxY-minY))*ih;

    // zero line
    const y0 = yFor(0);
    ctx.strokeStyle = C.muted;
    ctx.beginPath(); ctx.moveTo(pad.l,y0); ctx.lineTo(w-pad.r,y0); ctx.stroke();

    // area
    ctx.beginPath();
    points.forEach((p,i)=>{ const x=xFor(i), y=yFor(p.y); i?ctx.lineTo(x,y):ctx.moveTo(x,y); });
    ctx.lineTo(xFor(points.length-1), y0);
    ctx.lineTo(xFor(0), y0);
    ctx.closePath();
    const grad = ctx.createLinearGradient(0,pad.t,0,pad.t+ih);
    grad.addColorStop(0, C.area);
    grad.addColorStop(1,'rgba(183,255,74,0.0)');
    ctx.fillStyle = grad; ctx.fill();

    // line
    ctx.strokeStyle = C.ink; ctx.lineWidth = 2.5; ctx.beginPath();
    points.forEach((p,i)=>{ const x=xFor(i), y=yFor(p.y); i?ctx.lineTo(x,y):ctx.moveTo(x,y); });
    ctx.stroke();

    // points + labels
    ctx.fillStyle = C.muted; ctx.font = '11px IBM Plex Mono, monospace'; ctx.textAlign='center';
    points.forEach((p,i)=>{
      const x=xFor(i), y=yFor(p.y);
      ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#b7ff4a';
      ctx.strokeStyle=C.ink; ctx.lineWidth=1.5; ctx.beginPath(); ctx.rect(x-4,y-4,8,8); ctx.fill(); ctx.stroke();
      ctx.fillStyle = C.muted;
      if (i % Math.ceil(points.length/6) === 0 || i===points.length-1) ctx.fillText(p.label, x, h-10);
    });

    // y labels
    ctx.textAlign='right'; ctx.textBaseline='middle'; ctx.fillStyle=C.muted; ctx.font='11px IBM Plex Mono, monospace';
    for(let i=0;i<=4;i++){ const v=minY + (maxY-minY)*(1-i/4); ctx.fillText(Math.round(v).toString(), pad.l-8, pad.t + (ih*i/4)); }
  }

  renderContracts(contracts, activeProject) {
    const root = document.getElementById('contracts-list');
    root.innerHTML = contracts.map(c => {
      const disabled = !!activeProject;
      return `
      <div class="contract-card">
        <div class="contract-top">
          <h3 class="contract-title">${escapeHtml(c.title)}</h3>
          <span class="badge ${c.difficulty>=4?'badge-danger':c.difficulty>=3?'badge-warn':'badge-accent'}">Сложность ${c.difficulty}</span>
        </div>
        <p class="contract-desc">Нужен рабочий продукт с объёмом ${c.required_points} pts. Уложитесь в дедлайн.</p>
        <div class="contract-stats">
          <div class="contract-stat"><span class="contract-stat-label">Награда</span><span class="contract-stat-value">${fmtMoney(c.reward)}</span></div>
          <div class="contract-stat"><span class="contract-stat-label">Дедлайн</span><span class="contract-stat-value">${c.deadline_sec} сек</span></div>
          <div class="contract-stat"><span class="contract-stat-label">Объём</span><span class="contract-stat-value">${c.required_points} pts</span></div>
          <div class="contract-stat"><span class="contract-stat-label">Риск</span><span class="contract-stat-value">${c.difficulty*20}%</span></div>
        </div>
        <div class="contract-footer">
          <button class="btn btn-primary btn-full ${disabled?'':'take-contract'}" data-contract-id="${c.id}" ${disabled?'disabled':''}>${disabled?'Уже есть активный проект':'Взять контракт'}</button>
        </div>
      </div>`;
    }).join('');
  }

  renderStaffPage(staff, catalog) {
    const myRoot = document.getElementById('my-staff-list');
    const hireRoot = document.getElementById('hire-list');
    if (!staff.length) {
      myRoot.innerHTML = '<div class="empty-text">Штат пуст. Наймите специалиста.</div>';
    } else {
      myRoot.innerHTML = staff.map(s => {
        const e = s.employee; const stress = Math.round(s.stress||0);
        const restLabel = s.status === 'resting' ? 'Вернуть в работу' : 'Отправить отдыхать';
        const restStatus = s.status === 'resting' ? 'working' : 'resting';
        return `
        <div class="staff-row">
          <div class="staff-person">
            <div class="avatar ${this.avatarClass(e.specialty)}">${escapeHtml(e.specialty.slice(0,2).toUpperCase())}</div>
            <div>
              <div class="staff-name">${escapeHtml(e.name)}</div>
              <div class="staff-meta">${escapeHtml(e.specialty)} · ур. ${s.level} · зарплата ${fmtMoney(e.base_salary)} · скорость ${e.dev_speed}</div>
            </div>
          </div>
          <div class="staff-right">
            <div class="stress-bar"><div class="stress-fill ${stress>=70?'high':''}" style="width:${stress}%"></div></div>
            <span class="mono">${stress}%</span>
            <button class="btn btn-ghost btn-sm staff-rest" data-id="${s.id}" data-status="${restStatus}">${restLabel}</button>
            <button class="btn btn-ghost btn-sm staff-train" data-id="${s.id}">Обучить</button>
            <button class="btn btn-danger btn-sm staff-fire" data-id="${s.id}">Уволить</button>
          </div>
        </div>`;
      }).join('');
    }

    const hiredIds = new Set(staff.map(s => s.employee_id));
    const available = catalog.filter(e => !hiredIds.has(e.id));
    hireRoot.innerHTML = available.map(e => `
      <div class="hire-row">
        <div class="staff-person">
          <div class="avatar ${this.avatarClass(e.specialty)}">${escapeHtml(e.specialty.slice(0,2).toUpperCase())}</div>
          <div>
            <div class="staff-name">${escapeHtml(e.name)} <span class="mono">(${escapeHtml(e.rarity)})</span></div>
            <div class="staff-meta">${escapeHtml(e.specialty)} · скорость ${e.dev_speed} · зарплата ${fmtMoney(e.base_salary)}</div>
          </div>
        </div>
        <div class="staff-right">
          <span class="mono">найм: ${fmtMoney(e.base_salary*2)}</span>
          <button class="btn btn-primary btn-sm hire-btn" data-employee-id="${e.id}">Нанять</button>
        </div>
      </div>`).join('') || '<div class="empty-text">Свободных кандидатов нет.</div>';
  }

  renderAuction(auction, profile) {
    const root = document.getElementById('auction-area');
    const timer = document.getElementById('auction-timer');
    const left = Math.max(0, Math.ceil((auction.ends_at - Date.now())/1000));
    timer.textContent = left > 0 ? `Осталось ${left} сек` : 'Завершение...';
    timer.className = 'badge ' + (left < 10 ? 'badge-danger' : 'badge-accent');
    const isLeader = auction.leader_user_id === profile.id;
    root.innerHTML = `
      <div class="auction-card">
        <div class="auction-head">
          <div>
            <h3 class="auction-name">${escapeHtml(auction.employee_name)}</h3>
            <div class="auction-sub">${escapeHtml(auction.specialty)} · ${escapeHtml(auction.rarity)} · скорость ${auction.dev_speed}</div>
          </div>
          <span class="badge ${isLeader?'badge-accent':'badge-muted'}">${isLeader ? 'Вы лидируете' : 'Аукцион открыт'}</span>
        </div>
        <div class="auction-grid">
          <div class="meta-box"><div class="meta-label">Текущая ставка</div><div class="meta-value">${fmtMoney(auction.current_bid)}</div></div>
          <div class="meta-box"><div class="meta-label">Мин. следующая</div><div class="meta-value">${fmtMoney(auction.current_bid + 100)}</div></div>
          <div class="meta-box"><div class="meta-label">Зарплата</div><div class="meta-value">${fmtMoney(auction.base_salary)}</div></div>
          <div class="meta-box"><div class="meta-label">Статус</div><div class="meta-value" style="font-size:16px">${auction.status === 'open' ? 'Идут торги' : 'Закрыт'}</div></div>
        </div>
        <div class="bid-row">
          <input id="bid-input" class="input" type="number" min="${auction.current_bid + 100}" step="100" value="${auction.current_bid + 100}">
          <button id="bid-btn" class="btn btn-primary">Сделать ставку</button>
        </div>
      </div>`;
  }

  renderLeaderboard(rows, myId) {
    const root = document.getElementById('leaderboard-body');
    root.innerHTML = rows.map((r, i) => `
      <tr style="${r.id===myId?'background:rgba(70,211,154,0.06);':''}">
        <td>${i+1}</td>
        <td><strong>${escapeHtml(r.company_name)}</strong>${r.id===myId?' <span class="badge badge-accent">вы</span>':''}</td>
        <td>${fmtMoney(r.balance)}</td>
        <td>${r.reputation}</td>
        <td>${r.staff_count}</td>
        <td><strong>${fmtMoney(r.capital)}</strong></td>
      </tr>`).join('') || '<tr><td colspan="6">Нет данных.</td></tr>';
  }

  renderAdmin(users, txs, contracts, employees) {
    const usersRoot = document.getElementById('admin-users-body');
    usersRoot.innerHTML = users.map(u => `
      <tr>
        <td><strong>${escapeHtml(u.company_name)}</strong></td>
        <td>${escapeHtml(u.email)}</td>
        <td>${fmtMoney(u.balance)}</td>
        <td>${u.reputation}</td>
        <td>${escapeHtml(u.role)}</td>
        <td>${u.is_blocked ? '<span class="badge badge-danger">заблокирован</span>' : '<span class="badge badge-accent">активен</span>'}</td>
        <td>${u.role==='admin' ? '—' : `<button class="btn btn-ghost btn-sm admin-block" data-id="${u.id}">${u.is_blocked?'Разблокировать':'Блокировать'}</button>`}</td>
      </tr>`).join('');

    const txRoot = document.getElementById('admin-tx-body');
    txRoot.innerHTML = txs.map(t => `
      <tr>
        <td>${fmtTime(t.created_at)}</td>
        <td>${escapeHtml(t.user ? t.user.company_name : t.user_id)}</td>
        <td style="color:${t.amount>=0?'#46d39a':'#ff8f9a'}">${t.amount>=0?'+':''}${fmtMoney(t.amount)}</td>
        <td>${escapeHtml(t.type)}</td>
        <td>${escapeHtml(t.description)}</td>
      </tr>`).join('');

    document.getElementById('admin-contracts-list').innerHTML = contracts.map(c => `
      <div class="admin-list-item"><span><strong>${escapeHtml(c.title)}</strong></span><span>${fmtMoney(c.reward)} · ${c.required_points}pts · ${c.deadline_sec}s</span></div>
    `).join('');
    document.getElementById('admin-employees-list').innerHTML = employees.map(e => `
      <div class="admin-list-item"><span><strong>${escapeHtml(e.name)}</strong> (${escapeHtml(e.specialty)})</span><span>${escapeHtml(e.rarity)} · speed ${e.dev_speed} · ${fmtMoney(e.base_salary)}</span></div>
    `).join('');
  }
}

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

    const profileForm = document.getElementById('profile-form');
    if (profileForm) {
      profileForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          const updated = await this.api.updateProfileSettings(this.studio.id, {
            founder_name: document.getElementById('pf-founder').value,
            company_name: document.getElementById('pf-company').value,
            theme: document.getElementById('pf-theme').value,
            mode: document.getElementById('pf-mode').value,
            motto: document.getElementById('pf-motto').value,
          });
          this.studio.profile = updated;
          this.ui.applyTheme(updated.theme || 'green');
          this.ui.applyMode(updated.mode || 'light');
          this.ui.toast('Профиль сохранён.', 'success');
          await this.refreshTopbar();
          this.ui.renderProfile(updated);
        } catch (ex) { this.ui.toast(ex.message, 'error'); }
      });
    }
  }

  async enterGame(profile) {
    this.studio = new PlayerStudio(profile);
    this._lastDiff = getDifficulty(profile, this.db).level;
    this.ui.applyTheme(profile.theme || 'green');
    this.ui.applyMode(profile.mode || 'light');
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
    const diff = getDifficulty(profile, this.db);
    this.ui.applyTheme(profile.theme || 'green');
    this.ui.applyMode(profile.mode || 'light');
    this.ui.updateTopbar(profile, staff.length, diff.level);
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
    const diff = getDifficulty(profile, this.db);
    this.ui.updateTopbar(profile, staff.length, diff.level);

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
      case 'profile': {
        this.ui.renderProfile(profile);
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
    if (result && result.difficulty) {
      if (this._lastDiff && result.difficulty > this._lastDiff) {
        this.ui.toast(`Сложность выросла до ${result.difficulty}! Баги/стресс/расходы выше.`, 'warn');
      }
      this._lastDiff = result.difficulty;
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
