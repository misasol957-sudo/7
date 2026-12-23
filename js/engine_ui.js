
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
      admin: ['Панель администратора', 'Игроки, транзакции, справочники и сезон']
    };
    const t = titles[name] || ['IT-Империя', ''];
    document.getElementById('page-title').textContent = t[0];
    document.getElementById('page-subtitle').textContent = t[1];
  }

  updateTopbar(profile, staffCount) {
    document.getElementById('sidebar-company-name').textContent = profile.company_name;
    document.getElementById('stat-balance').textContent = fmtMoney(profile.balance);
    document.getElementById('stat-reputation').textContent = String(profile.reputation);
    document.getElementById('stat-staff').textContent = String(staffCount);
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
    ctx.clearRect(0,0,w,h);
    // grid
    ctx.strokeStyle = 'rgba(120,150,190,0.08)';
    ctx.lineWidth = 1;
    for (let x=0;x<w;x+=40){ ctx.beginPath(); ctx.moveTo(x,0); ctx.lineTo(x,h); ctx.stroke(); }
    for (let y=0;y<h;y+=40){ ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(w,y); ctx.stroke(); }

    // decorative code lines
    ctx.font = '12px JetBrains Mono, monospace';
    ctx.fillStyle = 'rgba(120, 220, 170, 0.18)';
    const lines = ['> build module...', '> compiling services...', '> deploy pipeline: running', '> warning: unstable branch'];
    lines.forEach((l,i)=>ctx.fillText(l, 18, 24+i*18));

    for (const b of bugs) {
      const pulse = 1 + Math.sin((Date.now()-b.born)/180) * 0.08;
      const r = b.r * pulse;
      // glow
      const g = ctx.createRadialGradient(b.x,b.y,2,b.x,b.y,r*1.8);
      g.addColorStop(0,'rgba(255,107,122,0.9)');
      g.addColorStop(1,'rgba(255,107,122,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(b.x,b.y,r*1.8,0,Math.PI*2); ctx.fill();
      // bug body
      ctx.fillStyle = '#ff6b7a';
      ctx.beginPath(); ctx.arc(b.x,b.y,r,0,Math.PI*2); ctx.fill();
      ctx.strokeStyle = '#ffd0d6';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(b.x-r*0.55,b.y-r*0.55); ctx.lineTo(b.x+r*0.55,b.y+r*0.55);
      ctx.moveTo(b.x+r*0.55,b.y-r*0.55); ctx.lineTo(b.x-r*0.55,b.y+r*0.55);
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 11px Manrope, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('BUG', b.x, b.y);
    }

    if (bugs.length === 0) {
      ctx.fillStyle = 'rgba(120, 220, 170, 0.65)';
      ctx.font = '600 16px Manrope, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('Критических багов нет. Система стабильна.', w/2, h/2 + 20);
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
    ctx.clearRect(0,0,w,h);
    // background
    ctx.fillStyle = '#0f1722';
    ctx.fillRect(0,0,w,h);

    const items = [...transactions].reverse().slice(-12);
    const pad = {l:50,r:20,t:20,b:36};
    const iw = w - pad.l - pad.r;
    const ih = h - pad.t - pad.b;

    // axes/grid
    ctx.strokeStyle = 'rgba(148,170,196,0.12)';
    ctx.lineWidth = 1;
    for (let i=0;i<=4;i++){ const y=pad.t + (ih*i/4); ctx.beginPath(); ctx.moveTo(pad.l,y); ctx.lineTo(w-pad.r,y); ctx.stroke(); }

    if (!items.length) {
      ctx.fillStyle = '#7f93aa'; ctx.font = '14px Manrope'; ctx.textAlign='center';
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
    ctx.strokeStyle = 'rgba(148,170,196,0.25)';
    ctx.beginPath(); ctx.moveTo(pad.l,y0); ctx.lineTo(w-pad.r,y0); ctx.stroke();

    // area
    ctx.beginPath();
    points.forEach((p,i)=>{ const x=xFor(i), y=yFor(p.y); i?ctx.lineTo(x,y):ctx.moveTo(x,y); });
    ctx.lineTo(xFor(points.length-1), y0);
    ctx.lineTo(xFor(0), y0);
    ctx.closePath();
    const grad = ctx.createLinearGradient(0,pad.t,0,pad.t+ih);
    grad.addColorStop(0,'rgba(70,211,154,0.28)');
    grad.addColorStop(1,'rgba(70,211,154,0.0)');
    ctx.fillStyle = grad; ctx.fill();

    // line
    ctx.strokeStyle = '#46d39a'; ctx.lineWidth = 2.5; ctx.beginPath();
    points.forEach((p,i)=>{ const x=xFor(i), y=yFor(p.y); i?ctx.lineTo(x,y):ctx.moveTo(x,y); });
    ctx.stroke();

    // points + labels
    ctx.fillStyle = '#93a6bc'; ctx.font = '11px Manrope'; ctx.textAlign='center';
    points.forEach((p,i)=>{
      const x=xFor(i), y=yFor(p.y);
      ctx.fillStyle = '#7cf7c5'; ctx.beginPath(); ctx.arc(x,y,3,0,Math.PI*2); ctx.fill();
      ctx.fillStyle = '#93a6bc';
      if (i % Math.ceil(points.length/6) === 0 || i===points.length-1) ctx.fillText(p.label, x, h-10);
    });

    // y labels
    ctx.textAlign='right'; ctx.textBaseline='middle'; ctx.fillStyle='#7f93aa';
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
