// ui.js - 画面描画・イベント処理

import {
  getAllPerformances, getAllRoutes,
  addPerformance, updatePerformance, deletePerformance,
  addRoute, updateRoute, deleteRoute,
  getRoutesByPerformance, getPerformance
} from './db.js';
import { parseAnnouncement, parsePerformanceInfo, dateToInputValue, formatDate } from './parser.js';

// カテゴリ定義
export const CATEGORIES = ['友の会', 'チケットサイト', '企業協賛'];
export const STATUSES = {
  none:    { label: '未申込', next: 'applied',  color: '#999' },
  applied: { label: '申込済', next: 'won',      color: '#c8407a' },
  won:     { label: '当選',   next: 'paid',     color: '#2a7a2a' },
  lost:    { label: '落選',   next: null,       color: '#888' },
  paid:    { label: '支払済', next: null,       color: '#1a5fa8' },
};

// ページ管理
let currentPage = 'list';
let currentPerformanceId = null;

export function initUI() {
  // タブ
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  // 新規公演登録ボタン
  document.getElementById('btn-add-perf').addEventListener('click', () => openPerfModal());

  // 公演フォーム送信
  document.getElementById('perf-form').addEventListener('submit', onPerfFormSubmit);

  // 告知文貼り付けボタン（公演情報）
  document.getElementById('btn-perf-parse').addEventListener('click', onPerfParse);

  // 告知文貼り付けボタン（ルート日程）
  document.getElementById('btn-parse').addEventListener('click', onParse);

  // ルートフォーム送信
  document.getElementById('route-form').addEventListener('submit', onRouteFormSubmit);

  // モーダル閉じるボタン
  document.querySelectorAll('.modal-close').forEach(btn => {
    btn.addEventListener('click', closeAllModals);
  });

  // モーダル背景クリックで閉じる
  document.querySelectorAll('.modal-overlay').forEach(overlay => {
    overlay.addEventListener('click', e => { if (e.target === overlay) closeAllModals(); });
  });

  // 戻るボタン
  document.getElementById('btn-back').addEventListener('click', () => {
    // 直前のタブに戻る
    const activeTab = document.querySelector('.tab-btn.active');
    const tab = activeTab ? activeTab.dataset.tab : 'list';
    showPage(tab);
  });

  // URLパラメータで詳細ページ直接開く（通知タップ時）
  const params = new URLSearchParams(location.search);
  if (params.get('performanceId')) {
    currentPerformanceId = parseInt(params.get('performanceId'));
    showPage('detail');
  } else {
    showPage('list');
  }
}

// ---- ページ切替 ----

export function showPage(page, perfId) {
  currentPage = page;
  if (perfId !== undefined) currentPerformanceId = perfId;

  document.getElementById('page-list').classList.toggle('hidden', page !== 'list');
  document.getElementById('page-detail').classList.toggle('hidden', page !== 'detail');
  document.getElementById('page-calendar').classList.toggle('hidden', page !== 'calendar');
  document.getElementById('page-performances').classList.toggle('hidden', page !== 'performances');

  // 詳細ページのときは戻るボタンを表示
  document.getElementById('btn-back').classList.toggle('hidden', page !== 'detail');

  if (page === 'list') renderList();
  if (page === 'detail') renderDetail(currentPerformanceId);
  if (page === 'calendar') renderCalendar();
  if (page === 'performances') renderPerformances();
}

function switchTab(tab) {
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  if (tab === 'list') showPage('list');
  if (tab === 'performances') showPage('performances');
  if (tab === 'calendar') showPage('calendar');
}

// ---- 予定リスト ----

export async function renderList() {
  const performances = await getAllPerformances();
  const routes = await getAllRoutes();
  const perfMap = Object.fromEntries(performances.map(p => [p.id, p]));

  const now = new Date();
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const dayAfter = new Date(tomorrow.getTime() + 86400000);

  // 締切情報を収集
  const items = [];
  for (const r of routes) {
    if (['paid', 'lost'].includes(r.status)) continue;
    const perf = perfMap[r.performanceId];
    if (!perf) continue;

    const fields = [
      { label: '受付開始', date: r.entryStart },
      { label: '申込締切', date: r.entryEnd },
      { label: '当落発表', date: r.resultDate },
      { label: '支払期限', date: r.paymentDeadline },
      { label: '一般発売', date: r.generalSaleDate },
    ];

    for (const f of fields) {
      if (!f.date) continue;
      const d = new Date(f.date);
      if (d < now) continue;
      items.push({
        route: r, perf, label: f.label, date: d,
        urgency: d < dayAfter ? 'today' : d < new Date(dayAfter.getTime() + 86400000 * 6) ? 'week' : 'later'
      });
    }
  }

  items.sort((a, b) => a.date - b.date);

  // カテゴリ別に分類
  const grouped = { '友の会': [], 'チケットサイト': [], '企業協賛': [] };
  for (const item of items) {
    const cat = item.route.category;
    if (grouped[cat]) grouped[cat].push(item);
  }

  const container = document.getElementById('list-container');
  container.innerHTML = '';

  let hasAny = false;
  for (const cat of CATEGORIES) {
    const catItems = grouped[cat];
    if (catItems.length === 0) continue;
    hasAny = true;

    const section = document.createElement('section');
    section.className = 'list-section';
    section.innerHTML = `<h2 class="list-section-title">${cat}</h2>`;

    for (const item of catItems) {
      section.appendChild(createListCard(item));
    }
    container.appendChild(section);
  }

  if (!hasAny) {
    container.innerHTML = '<p class="empty-msg">予定はありません。<br>右下の＋から公演を登録してください。</p>';
  }
}

function createListCard(item) {
  const { route, perf, label, date, urgency } = item;
  const dDay = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const todayDay = new Date();
  todayDay.setHours(0, 0, 0, 0);
  const diffDays = Math.round((dDay - todayDay) / 86400000);

  let urgencyLabel = '';
  if (diffDays === 0) urgencyLabel = '<span class="badge badge-today">本日</span>';
  else if (diffDays === 1) urgencyLabel = '<span class="badge badge-tomorrow">明日</span>';
  else if (diffDays <= 7) urgencyLabel = `<span class="badge badge-week">あと${diffDays}日</span>`;

  const card = document.createElement('div');
  card.className = `list-card urgency-${urgency}`;
  card.innerHTML = `
    <div class="card-header">
      ${urgencyLabel}
      <span class="card-status" style="color:${STATUSES[route.status || 'none'].color}">${STATUSES[route.status || 'none'].label}</span>
    </div>
    <div class="card-title">${perf.title}　<span class="card-group">${perf.group || ''}</span></div>
    <div class="card-label">${label}</div>
    <div class="card-date">${formatDate(date.toISOString())}</div>
    ${route.url ? `<a class="card-link" href="${route.url}" target="_blank" rel="noopener">申込ページへ →</a>` : ''}
  `;
  card.addEventListener('click', e => {
    if (e.target.tagName === 'A') return;
    showPage('detail', perf.id);
  });
  return card;
}

// ---- 公演詳細 ----

export async function renderDetail(perfId) {
  const perf = await getPerformance(perfId);
  if (!perf) return;
  const routes = await getRoutesByPerformance(perfId);

  document.getElementById('detail-title').textContent = perf.title;
  document.getElementById('detail-meta').textContent =
    [perf.group, perf.theater, perf.periodStart ? `${formatDate(perf.periodStart)}〜${formatDate(perf.periodEnd)}` : ''].filter(Boolean).join('　');

  // 編集・削除ボタン
  const btnEdit = document.getElementById('btn-edit-perf');
  const btnDel = document.getElementById('btn-delete-perf');
  btnEdit.onclick = () => openPerfModal(perf);
  btnDel.onclick = () => confirmDeletePerformance(perf);

  // ルート追加ボタン
  document.getElementById('btn-add-route').onclick = () => openRouteModal(perfId);

  // ルートテーブル
  const container = document.getElementById('routes-container');
  container.innerHTML = '';

  if (routes.length === 0) {
    container.innerHTML = '<p class="empty-msg">申込ルートがありません。「ルートを追加」から登録してください。</p>';
    return;
  }

  for (const route of routes) {
    container.appendChild(createRouteCard(route, perf));
  }
}

function createRouteCard(route, perf) {
  const status = STATUSES[route.status || 'none'];
  const nextStatus = status.next;

  const rows = [
    ['受付開始', route.entryStart],
    ['申込締切', route.entryEnd],
    ['当落発表', route.resultDate],
    ['支払期限', route.paymentDeadline],
    ['一般発売', route.generalSaleDate],
  ].filter(([, v]) => v);

  const tableRows = rows.map(([label, val]) =>
    `<tr><th>${label}</th><td>${formatDate(val)}</td></tr>`
  ).join('');

  const card = document.createElement('div');
  card.className = 'route-card';
  card.innerHTML = `
    <div class="route-header">
      <span class="route-category">${route.category}</span>
      <div class="route-actions">
        <button class="btn-icon btn-edit-route" title="編集">✏️</button>
        <button class="btn-icon btn-delete-route" title="削除">🗑️</button>
      </div>
    </div>
    <table class="route-table">${tableRows}</table>
    ${route.url ? `<a class="card-link" href="${route.url}" target="_blank" rel="noopener">申込ページへ →</a>` : ''}
    <div class="status-row">
      <span class="status-label" style="color:${status.color}">▶ ${status.label}</span>
      ${nextStatus ? `<button class="btn-status-next" data-next="${nextStatus}">→ ${STATUSES[nextStatus].label}</button>` : ''}
      ${route.status === 'applied' ? `<button class="btn-status-lost">→ 落選</button>` : ''}
    </div>
  `;

  // 状態進める
  card.querySelector('.btn-status-next')?.addEventListener('click', async () => {
    route.status = nextStatus;
    await updateRoute(route);
    renderDetail(route.performanceId);
  });
  card.querySelector('.btn-status-lost')?.addEventListener('click', async () => {
    route.status = 'lost';
    await updateRoute(route);
    renderDetail(route.performanceId);
  });

  card.querySelector('.btn-edit-route').addEventListener('click', () => openRouteModal(route.performanceId, route));
  card.querySelector('.btn-delete-route').addEventListener('click', () => confirmDeleteRoute(route));

  return card;
}

// ---- 公演一覧 ----

export async function renderPerformances() {
  const performances = await getAllPerformances();
  const routes = await getAllRoutes();

  // 公演IDをキーにルートをまとめる
  const routesByPerf = {};
  for (const r of routes) {
    if (!routesByPerf[r.performanceId]) routesByPerf[r.performanceId] = [];
    routesByPerf[r.performanceId].push(r);
  }

  // 公演開始日の早い順に並べる（未設定は末尾）
  const sorted = [...performances].sort((a, b) => {
    if (!a.periodStart && !b.periodStart) return 0;
    if (!a.periodStart) return 1;
    if (!b.periodStart) return -1;
    return new Date(a.periodStart) - new Date(b.periodStart);
  });

  const container = document.getElementById('performances-container');
  container.innerHTML = '';

  if (sorted.length === 0) {
    container.innerHTML = '<p class="empty-msg">公演が登録されていません。<br>右上の＋から登録してください。</p>';
    return;
  }

  for (const perf of sorted) {
    const perfRoutes = routesByPerf[perf.id] || [];
    container.appendChild(createPerformanceCard(perf, perfRoutes));
  }
}

function createPerformanceCard(perf, routes) {
  const card = document.createElement('div');
  card.className = 'perf-card';

  // ルートごとの行を組み立てる
  const routeRows = routes.map(r => {
    const status = STATUSES[r.status || 'none'];
    // その公演で次に来る締切日を探す
    const now = new Date();
    const upcoming = [r.entryStart, r.entryEnd, r.resultDate, r.paymentDeadline, r.generalSaleDate]
      .filter(d => d && new Date(d) >= now)
      .sort((a, b) => new Date(a) - new Date(b));
    const nextDate = upcoming[0] || null;
    const nextLabels = {
      [r.entryStart]: '受付開始',
      [r.entryEnd]: '申込締切',
      [r.resultDate]: '当落発表',
      [r.paymentDeadline]: '支払期限',
      [r.generalSaleDate]: '一般発売',
    };
    const nextLabel = nextDate ? nextLabels[nextDate] : null;

    // 締切の緊急度
    let urgencyClass = '';
    if (nextDate) {
      const diff = Math.round((new Date(new Date(nextDate).toDateString()) - new Date(new Date().toDateString())) / 86400000);
      if (diff === 0) urgencyClass = 'route-row-today';
      else if (diff === 1) urgencyClass = 'route-row-tomorrow';
      else if (diff <= 7) urgencyClass = 'route-row-week';
    }

    return `
      <div class="perf-route-row ${urgencyClass}" data-routeid="${r.id}">
        <span class="route-row-cat">${r.category}</span>
        <span class="route-row-status" style="color:${status.color}">${status.label}</span>
        <span class="route-row-next">
          ${nextLabel && nextDate
            ? `${nextLabel}　<strong>${formatDate(nextDate)}</strong>`
            : '<span class="route-row-done">完了</span>'}
        </span>
        ${r.url ? `<a class="route-row-link" href="${r.url}" target="_blank" rel="noopener">申込→</a>` : ''}
      </div>
    `;
  }).join('');

  const noRoutes = routes.length === 0
    ? '<p class="perf-no-route">申込ルートなし</p>'
    : '';

  card.innerHTML = `
    <div class="perf-card-header">
      <div class="perf-card-title">${perf.title}</div>
      <div class="perf-card-meta">${[perf.group, perf.theater].filter(Boolean).join('　')}</div>
      ${perf.periodStart ? `<div class="perf-card-period">${formatDate(perf.periodStart)}〜${formatDate(perf.periodEnd)}</div>` : ''}
    </div>
    <div class="perf-routes">
      ${routeRows}
      ${noRoutes}
    </div>
    <button class="perf-card-detail-btn">詳細・編集 →</button>
  `;

  card.querySelector('.perf-card-detail-btn').addEventListener('click', () => {
    showPage('detail', perf.id);
  });

  return card;
}

// ---- カレンダー ----

export async function renderCalendar() {
  const performances = await getAllPerformances();
  const routes = await getAllRoutes();
  const perfMap = Object.fromEntries(performances.map(p => [p.id, p]));

  const calEl = document.getElementById('calendar-container');

  // 表示月管理
  if (!window._calYear) {
    const now = new Date();
    window._calYear = now.getFullYear();
    window._calMonth = now.getMonth();
  }

  const year = window._calYear;
  const month = window._calMonth;

  // イベントをdateキーで収集
  const events = {};
  for (const r of routes) {
    const perf = perfMap[r.performanceId];
    if (!perf) continue;
    const fields = [
      { label: '受付', date: r.entryStart },
      { label: '申込〆', date: r.entryEnd },
      { label: '発表', date: r.resultDate },
      { label: '支払〆', date: r.paymentDeadline },
      { label: '一般', date: r.generalSaleDate },
    ];
    for (const f of fields) {
      if (f.date) {
        const d = new Date(f.date);
        if (d.getFullYear() === year && d.getMonth() === month) {
          const key = d.getDate();
          if (!events[key]) events[key] = [];
          events[key].push({ label: f.label, perf, route: r });
        }
      }
    }
  }

  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const monthNames = ['1月','2月','3月','4月','5月','6月','7月','8月','9月','10月','11月','12月'];
  const today = new Date();

  let html = `
    <div class="cal-nav">
      <button id="cal-prev">‹</button>
      <span class="cal-title">${year}年 ${monthNames[month]}</span>
      <button id="cal-next">›</button>
    </div>
    <div class="cal-grid">
      <div class="cal-dow">日</div><div class="cal-dow">月</div><div class="cal-dow">火</div>
      <div class="cal-dow">水</div><div class="cal-dow">木</div><div class="cal-dow">金</div>
      <div class="cal-dow cal-dow-sat">土</div>
  `;

  // 空白セル
  for (let i = 0; i < firstDay; i++) html += '<div class="cal-cell cal-empty"></div>';

  for (let d = 1; d <= daysInMonth; d++) {
    const dow = (firstDay + d - 1) % 7;
    const isToday = today.getFullYear() === year && today.getMonth() === month && today.getDate() === d;
    const evs = events[d] || [];
    const dots = evs.length > 0 ? `<div class="cal-dots">${evs.map(e => `<span class="cal-dot cat-${e.route.category.replace(/[^a-z]/gi,'')}" title="${e.perf.title} ${e.label}"></span>`).join('')}</div>` : '';
    const cls = ['cal-cell', isToday ? 'cal-today' : '', dow === 0 ? 'cal-sun' : dow === 6 ? 'cal-sat' : ''].filter(Boolean).join(' ');
    html += `<div class="${cls}" data-day="${d}"><span class="cal-day-num">${d}</span>${dots}</div>`;
  }

  html += '</div>';

  // イベント詳細リスト（タップしたday用）
  html += '<div id="cal-event-detail" class="cal-event-detail hidden"></div>';

  calEl.innerHTML = html;

  // 月移動
  document.getElementById('cal-prev').addEventListener('click', () => {
    if (window._calMonth === 0) { window._calYear--; window._calMonth = 11; }
    else window._calMonth--;
    renderCalendar();
  });
  document.getElementById('cal-next').addEventListener('click', () => {
    if (window._calMonth === 11) { window._calYear++; window._calMonth = 0; }
    else window._calMonth++;
    renderCalendar();
  });

  // セルタップ
  calEl.querySelectorAll('.cal-cell[data-day]').forEach(cell => {
    cell.addEventListener('click', () => {
      const day = parseInt(cell.dataset.day);
      const evs = events[day] || [];
      const detail = document.getElementById('cal-event-detail');
      if (evs.length === 0) { detail.classList.add('hidden'); return; }
      detail.classList.remove('hidden');
      detail.innerHTML = `<div class="cal-detail-date">${month+1}月${day}日</div>` +
        evs.map(e => `<div class="cal-detail-item" data-perfid="${e.perf.id}">
          <span class="badge-cat">${e.route.category}</span>
          ${e.perf.title}　${e.label}
        </div>`).join('');
      detail.querySelectorAll('.cal-detail-item').forEach(el => {
        el.addEventListener('click', () => showPage('detail', parseInt(el.dataset.perfid)));
      });
    });
  });
}

// ---- 公演モーダル ----

function openPerfModal(perf = null) {
  const modal = document.getElementById('modal-perf');
  const form = document.getElementById('perf-form');
  form.reset();
  document.getElementById('perf-form-title').textContent = perf ? '公演を編集' : '公演を登録';
  document.getElementById('perf-id').value = perf?.id || '';
  if (perf) {
    document.getElementById('perf-title').value = perf.title || '';
    document.getElementById('perf-group').value = perf.group || '';
    document.getElementById('perf-theater').value = perf.theater || '';
    document.getElementById('perf-period-start').value = perf.periodStart ? perf.periodStart.slice(0, 10) : '';
    document.getElementById('perf-period-end').value = perf.periodEnd ? perf.periodEnd.slice(0, 10) : '';
  }
  modal.classList.remove('hidden');
}

async function onPerfFormSubmit(e) {
  e.preventDefault();
  const id = document.getElementById('perf-id').value;
  const data = {
    title: document.getElementById('perf-title').value.trim(),
    group: document.getElementById('perf-group').value.trim(),
    theater: document.getElementById('perf-theater').value.trim(),
    periodStart: document.getElementById('perf-period-start').value,
    periodEnd: document.getElementById('perf-period-end').value,
  };
  if (id) {
    data.id = parseInt(id);
    await updatePerformance(data);
  } else {
    await addPerformance(data);
  }
  closeAllModals();
  if (currentPage === 'detail') renderDetail(currentPerformanceId);
  else renderList();
}

async function confirmDeletePerformance(perf) {
  if (!confirm(`「${perf.title}」を削除しますか？\n関連する申込ルートもすべて削除されます。`)) return;
  await deletePerformance(perf.id);
  showPage('list');
}

// ---- ルートモーダル ----

function openRouteModal(perfId, route = null) {
  const modal = document.getElementById('modal-route');
  const form = document.getElementById('route-form');
  form.reset();
  document.getElementById('route-form-title').textContent = route ? 'ルートを編集' : 'ルートを追加';
  document.getElementById('route-id').value = route?.id || '';
  document.getElementById('route-perf-id').value = perfId;
  if (route) {
    document.getElementById('route-category').value = route.category || '友の会';
    document.getElementById('route-entry-start').value = route.entryStart ? dateToInputValue(new Date(route.entryStart)) : '';
    document.getElementById('route-entry-end').value = route.entryEnd ? dateToInputValue(new Date(route.entryEnd)) : '';
    document.getElementById('route-result-date').value = route.resultDate ? dateToInputValue(new Date(route.resultDate)) : '';
    document.getElementById('route-payment').value = route.paymentDeadline ? dateToInputValue(new Date(route.paymentDeadline)) : '';
    document.getElementById('route-general').value = route.generalSaleDate ? dateToInputValue(new Date(route.generalSaleDate)) : '';
    document.getElementById('route-url').value = route.url || '';
    document.getElementById('route-status').value = route.status || 'none';
  }
  modal.classList.remove('hidden');
}

async function onRouteFormSubmit(e) {
  e.preventDefault();
  const id = document.getElementById('route-id').value;
  const data = {
    performanceId: parseInt(document.getElementById('route-perf-id').value),
    category: document.getElementById('route-category').value,
    entryStart: document.getElementById('route-entry-start').value || null,
    entryEnd: document.getElementById('route-entry-end').value || null,
    resultDate: document.getElementById('route-result-date').value || null,
    paymentDeadline: document.getElementById('route-payment').value || null,
    generalSaleDate: document.getElementById('route-general').value || null,
    url: document.getElementById('route-url').value.trim() || null,
    status: document.getElementById('route-status').value || 'none',
  };
  if (id) {
    data.id = parseInt(id);
    await updateRoute(data);
  } else {
    await addRoute(data);
  }
  closeAllModals();
  renderDetail(data.performanceId);
}

async function confirmDeleteRoute(route) {
  if (!confirm('このルートを削除しますか？')) return;
  await deleteRoute(route.id);
  renderDetail(route.performanceId);
}

// ---- 告知文解析 ----

function onParse() {
  const text = document.getElementById('parse-input').value;
  if (!text.trim()) return;

  const result = parseAnnouncement(text);
  const fields = [
    ['route-entry-start', result.entryStart],
    ['route-entry-end', result.entryEnd],
    ['route-result-date', result.resultDate],
    ['route-payment', result.paymentDeadline],
    ['route-general', result.generalSaleDate],
  ];

  for (const [id, date] of fields) {
    if (date) document.getElementById(id).value = dateToInputValue(date);
  }

  // 抽出結果を表示
  const summary = document.getElementById('parse-summary');
  if (result.raw.length === 0) {
    summary.textContent = '日時を検出できませんでした。手動で入力してください。';
  } else {
    summary.innerHTML = '抽出結果（確認してください）：<br>' +
      result.raw.map(r => `<span class="parse-item">${formatDate(r.date.toISOString())}　${r.line.slice(0, 40)}</span>`).join('<br>');
  }
  summary.classList.remove('hidden');
}

// ---- 共通 ----

function closeAllModals() {
  document.querySelectorAll('.modal-overlay').forEach(m => m.classList.add('hidden'));
  document.getElementById('parse-input').value = '';
  document.getElementById('parse-summary').classList.add('hidden');
  document.getElementById('perf-parse-input').value = '';
  document.getElementById('perf-parse-summary').classList.add('hidden');
}

// ---- 公演告知文解析 ----

function onPerfParse() {
  const text = document.getElementById('perf-parse-input').value;
  if (!text.trim()) return;

  const info = parsePerformanceInfo(text);
  const summary = document.getElementById('perf-parse-summary');
  const extracted = [];

  if (info.title) {
    document.getElementById('perf-title').value = info.title;
    extracted.push(`公演名：${info.title}`);
  }
  if (info.group) {
    document.getElementById('perf-group').value = info.group;
    extracted.push(`組：${info.group}`);
  }
  if (info.theater) {
    document.getElementById('perf-theater').value = info.theater;
    extracted.push(`劇場：${info.theater}`);
  }
  if (info.periodStart) {
    document.getElementById('perf-period-start').value = info.periodStart;
    extracted.push(`公演開始：${info.periodStart}`);
  }
  if (info.periodEnd) {
    document.getElementById('perf-period-end').value = info.periodEnd;
    extracted.push(`公演終了：${info.periodEnd}`);
  }

  if (extracted.length === 0) {
    summary.textContent = '公演情報を検出できませんでした。手動で入力してください。';
  } else {
    summary.innerHTML = '抽出結果（確認してください）：<br>' +
      extracted.map(s => `<span class="parse-item">${s}</span>`).join('');
  }
  summary.classList.remove('hidden');
}
