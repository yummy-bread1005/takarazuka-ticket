(function () {
  'use strict';

  var STORAGE_KEY = 'personal-tasks-v2';
  var ONBOARD_KEY = 'personal-tasks-onboarded';

  var CATEGORIES = [
    { key: 'work',    label: '仕事',       bg: '#F3E4D8', dot: '#B5651D' },
    { key: 'private', label: 'プライベート', bg: '#E9F0E1', dot: '#6B8E4E' },
    { key: 'home',    label: '家のこと',    bg: '#F3E8F3', dot: '#9B6B9E' },
    { key: 'health',  label: '健康・美容',  bg: '#ECEAF7', dot: '#7B7FC4' },
    { key: 'other',   label: 'その他',      bg: '#F1EEE7', dot: '#A08D74' },
  ];
  var PRIORITY_LABEL = { high: '高', medium: '中', low: '低' };
  var PRIORITY_DOT = { high: '#9C4B33', medium: '#C89A3C', low: '#C2AF97' };
  var REPEAT_LABEL = { none: 'なし', daily: '毎日', weekly: '毎週', monthly: '毎月' };

  var state = {
    tasks: [],
    screen: 'onboarding',
    activeCategory: null,
    editingTaskId: null, // null = 新規作成モード
    draft: null,
  };

  function uid() { return Date.now() + '-' + Math.random().toString(36).slice(2, 8); }
  function escapeHtml(str) {
    var div = document.createElement('div');
    div.textContent = str == null ? '' : str;
    return div.innerHTML;
  }
  function catInfo(key) {
    return CATEGORIES.find(function (c) { return c.key === key; }) || CATEGORIES[CATEGORIES.length - 1];
  }
  function todayStr() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function loadTasks() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      state.tasks = raw ? JSON.parse(raw) : [];
    } catch (e) { state.tasks = []; }
  }
  function saveTasks() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state.tasks)); }
    catch (e) { console.error('保存に失敗しました', e); }
  }

  function newDraft() {
    return {
      id: null, title: '', category: 'work', priority: 'medium',
      due: '', time: '', repeat: 'none', reminder: false, memo: '', done: false, createdAt: 0,
    };
  }

  function checkIconSvg() {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M4 12l5 5L20 7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  }

  // ---------- 画面切り替え ----------
  function showScreen(name) {
    state.screen = name;
    document.querySelectorAll('.screen').forEach(function (el) { el.classList.remove('active'); });
    document.getElementById('screen-' + name).classList.add('active');
    var showNav = name === 'home' || name === 'category';
    document.getElementById('bottom-nav').style.display = showNav ? 'flex' : 'none';
    document.getElementById('fab-add').style.display = showNav ? 'flex' : 'none';
    document.getElementById('nav-home').classList.toggle('active', name === 'home');
    document.getElementById('nav-category').classList.toggle('active', name === 'category' || name === 'category-detail');
    window.scrollTo(0, 0);
  }

  // ---------- 集計 ----------
  function breadCount() {
    return state.tasks.filter(function (t) { return t.done; }).length;
  }
  function tasksForToday() {
    var today = todayStr();
    return state.tasks.filter(function (t) { return t.due === today; });
  }

  // ---------- ホーム描画 ----------
  function renderHome() {
    var hour = new Date().getHours();
    var greet = hour < 11 ? 'おはようございます' : hour < 17 ? 'こんにちは' : 'こんばんは';
    document.getElementById('home-greeting').textContent = greet;

    var d = new Date();
    document.getElementById('today-date').textContent =
      (d.getMonth() + 1) + '月' + d.getDate() + '日（' + ['日','月','火','水','木','金','土'][d.getDay()] + '）';

    var count = breadCount();
    document.getElementById('bread-count').textContent = count;
    document.getElementById('bread-count-cat').textContent = count;

    var todays = tasksForToday();
    var todayDone = todays.filter(function (t) { return t.done; }).length;
    var pct = todays.length ? Math.round((todayDone / todays.length) * 100) : 0;
    document.getElementById('today-bar-fill').style.width = pct + '%';
    document.getElementById('today-fraction').textContent = todayDone + '/' + todays.length;

    var sorted = state.tasks.slice().sort(function (a, b) {
      if (a.done !== b.done) return a.done ? 1 : -1;
      if (a.due && b.due && a.due !== b.due) return a.due < b.due ? -1 : 1;
      if (a.due && !b.due) return -1;
      if (!a.due && b.due) return 1;
      return b.createdAt - a.createdAt;
    });
    renderTaskList(document.getElementById('home-task-list'), sorted);
  }

  function renderTaskRow(task) {
    var cat = catInfo(task.category);
    var timeLabel = task.due ? task.due.slice(5).replace('-', '/') + (task.time ? ' ' + task.time : '') : '';
    return (
      '<div class="task-card">' +
        '<button class="task-check ' + (task.done ? 'checked' : '') + '" data-role="toggle" data-id="' + task.id + '" type="button" aria-label="完了にする">' +
          (task.done ? checkIconSvg() : '') +
        '</button>' +
        '<div class="task-main" data-role="open" data-id="' + task.id + '">' +
          '<p class="t-title ' + (task.done ? 'done' : '') + '">' + escapeHtml(task.title) + '</p>' +
          '<div class="task-meta">' +
            '<span class="priority-dot" style="background:' + PRIORITY_DOT[task.priority] + '"></span>' +
            (timeLabel ? '<span>' + escapeHtml(timeLabel) + '</span>' : '') +
            '<span class="cat-chip" style="background:' + cat.bg + '; color:' + cat.dot + '">' + escapeHtml(cat.label) + '</span>' +
          '</div>' +
        '</div>' +
      '</div>'
    );
  }

  function renderTaskList(container, tasks) {
    container.innerHTML = tasks.length
      ? tasks.map(renderTaskRow).join('')
      : '<div class="empty-msg">まだタスクがありません。右下の＋から追加してください。</div>';
  }

  // ---------- カテゴリ一覧描画 ----------
  function renderCategoryList() {
    document.getElementById('bread-count-cat').textContent = breadCount();
    var html = CATEGORIES.map(function (c) {
      var list = state.tasks.filter(function (t) { return t.category === c.key; });
      var done = list.filter(function (t) { return t.done; }).length;
      var pct = list.length ? Math.round((done / list.length) * 100) : 0;
      return (
        '<div class="cat-card" style="background:' + c.bg + '" data-role="open-cat" data-key="' + c.key + '">' +
          '<div class="cat-icon" style="background:rgba(255,255,255,0.6);"><img src="bread-deco.png" alt="" /></div>' +
          '<div class="cat-body">' +
            '<p class="c-name">' + escapeHtml(c.label) + '</p>' +
            '<p class="c-frac">' + done + ' / ' + list.length + ' タスク</p>' +
            '<div class="cat-bar"><div class="cat-bar-fill" style="width:' + pct + '%; background:' + c.dot + '"></div></div>' +
          '</div>' +
          '<span class="cat-chevron"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M9 6l6 6-6 6" stroke-linecap="round" stroke-linejoin="round"/></svg></span>' +
        '</div>'
      );
    }).join('');
    document.getElementById('category-list').innerHTML = html;
  }

  function renderCategoryDetail(key) {
    var cat = catInfo(key);
    document.getElementById('cat-detail-title').textContent = cat.label;
    var list = state.tasks.filter(function (t) { return t.category === key; })
      .sort(function (a, b) { return (a.done ? 1 : 0) - (b.done ? 1 : 0); });
    renderTaskList(document.getElementById('cat-task-list'), list);
  }

  // ---------- タスク詳細/追加画面 ----------
  function fillCategorySelect() {
    var sel = document.getElementById('task-category-input');
    sel.innerHTML = CATEGORIES.map(function (c) { return '<option value="' + c.key + '">' + c.label + '</option>'; }).join('');
  }

  function openTaskScreen(task) {
    var isNew = !task;
    state.editingTaskId = isNew ? null : task.id;
    state.draft = isNew ? newDraft() : Object.assign({}, task);

    document.getElementById('task-screen-title').textContent = isNew ? 'タスクを追加' : 'タスクの詳細';
    document.getElementById('task-title-input').value = state.draft.title;
    document.getElementById('task-due-input').value = state.draft.due;
    document.getElementById('task-time-input').value = state.draft.time;
    document.getElementById('task-repeat-input').value = state.draft.repeat;
    document.getElementById('task-category-input').value = state.draft.category;
    document.getElementById('task-priority-input').value = state.draft.priority;
    document.getElementById('task-memo-input').value = state.draft.memo;

    var check = document.getElementById('task-check-btn');
    check.className = 'task-check' + (state.draft.done ? ' checked' : '');
    check.innerHTML = state.draft.done ? checkIconSvg() : '';
    check.style.visibility = isNew ? 'hidden' : 'visible';

    var reminderBtn = document.getElementById('task-reminder-toggle');
    reminderBtn.classList.toggle('on', !!state.draft.reminder);

    var saveBtn = document.getElementById('task-save-btn');
    saveBtn.textContent = isNew ? '追加する' : (state.draft.done ? 'タスクを未完了に戻す' : 'タスクを完了する');
    saveBtn.classList.toggle('done-state', !isNew && state.draft.done);

    document.getElementById('task-delete-btn').style.display = isNew ? 'none' : 'flex';

    showScreen('task');
    if (isNew) document.getElementById('task-title-input').focus();
  }

  function readDraftFromForm() {
    state.draft.title = document.getElementById('task-title-input').value.trim();
    state.draft.due = document.getElementById('task-due-input').value;
    state.draft.time = document.getElementById('task-time-input').value;
    state.draft.repeat = document.getElementById('task-repeat-input').value;
    state.draft.category = document.getElementById('task-category-input').value;
    state.draft.priority = document.getElementById('task-priority-input').value;
    state.draft.memo = document.getElementById('task-memo-input').value;
  }

  function saveTaskFromScreen() {
    readDraftFromForm();
    if (!state.draft.title) {
      document.getElementById('task-title-input').focus();
      return;
    }
    if (state.editingTaskId) {
      var idx = state.tasks.findIndex(function (t) { return t.id === state.editingTaskId; });
      if (idx >= 0) state.tasks[idx] = state.draft;
    } else {
      state.draft.id = uid();
      state.draft.createdAt = Date.now();
      state.tasks.unshift(state.draft);
    }
    saveTasks();
    backFromTaskScreen();
  }

  function toggleDoneFromScreen() {
    readDraftFromForm();
    state.draft.done = !state.draft.done;
    if (!state.draft.title) { document.getElementById('task-title-input').focus(); return; }
    if (state.editingTaskId) {
      var idx = state.tasks.findIndex(function (t) { return t.id === state.editingTaskId; });
      if (idx >= 0) state.tasks[idx] = state.draft;
      saveTasks();
    }
    backFromTaskScreen();
  }

  function deleteTaskFromScreen() {
    if (state.editingTaskId) {
      state.tasks = state.tasks.filter(function (t) { return t.id !== state.editingTaskId; });
      saveTasks();
    }
    backFromTaskScreen();
  }

  var returnScreen = 'home';
  function backFromTaskScreen() {
    if (returnScreen === 'category-detail' && state.activeCategory) {
      renderCategoryDetail(state.activeCategory);
      showScreen('category-detail');
    } else if (returnScreen === 'category') {
      renderCategoryList();
      showScreen('category');
    } else {
      renderHome();
      showScreen('home');
    }
  }

  function toggleTaskDoneQuick(id) {
    var t = state.tasks.find(function (t) { return t.id === id; });
    if (t) t.done = !t.done;
    saveTasks();
    if (state.screen === 'home') renderHome();
    if (state.screen === 'category') renderCategoryList();
    if (state.screen === 'category-detail') renderCategoryDetail(state.activeCategory);
  }

  // ---------- イベント初期化 ----------
  function initOnboarding() {
    document.getElementById('ob-start-btn').addEventListener('click', function () {
      try { localStorage.setItem(ONBOARD_KEY, '1'); } catch (e) {}
      renderHome();
      showScreen('home');
    });
  }

  function initNav() {
    document.getElementById('nav-home').addEventListener('click', function () { renderHome(); showScreen('home'); });
    document.getElementById('nav-category').addEventListener('click', function () { renderCategoryList(); showScreen('category'); });
    document.getElementById('fab-add').addEventListener('click', function () {
      returnScreen = state.screen === 'category' ? 'category' : (state.screen === 'category-detail' ? 'category-detail' : 'home');
      openTaskScreen(null);
    });
  }

  function initHomeEvents() {
    document.getElementById('home-task-list').addEventListener('click', function (e) {
      var toggle = e.target.closest('[data-role="toggle"]');
      if (toggle) { toggleTaskDoneQuick(toggle.getAttribute('data-id')); return; }
      var open = e.target.closest('[data-role="open"]');
      if (open) {
        var t = state.tasks.find(function (t) { return t.id === open.getAttribute('data-id'); });
        if (t) { returnScreen = 'home'; openTaskScreen(t); }
      }
    });
  }

  function initCategoryEvents() {
    document.getElementById('category-list').addEventListener('click', function (e) {
      var card = e.target.closest('[data-role="open-cat"]');
      if (!card) return;
      state.activeCategory = card.getAttribute('data-key');
      renderCategoryDetail(state.activeCategory);
      showScreen('category-detail');
    });
    document.getElementById('cat-back-btn').addEventListener('click', function () {
      renderCategoryList();
      showScreen('category');
    });
    document.getElementById('cat-task-list').addEventListener('click', function (e) {
      var toggle = e.target.closest('[data-role="toggle"]');
      if (toggle) { toggleTaskDoneQuick(toggle.getAttribute('data-id')); return; }
      var open = e.target.closest('[data-role="open"]');
      if (open) {
        var t = state.tasks.find(function (t) { return t.id === open.getAttribute('data-id'); });
        if (t) { returnScreen = 'category-detail'; openTaskScreen(t); }
      }
    });
  }

  function initTaskScreenEvents() {
    document.getElementById('task-back-btn').addEventListener('click', backFromTaskScreen);
    document.getElementById('task-save-btn').addEventListener('click', function () {
      if (state.editingTaskId) { toggleDoneFromScreen(); } else { saveTaskFromScreen(); }
    });
    document.getElementById('task-delete-btn').addEventListener('click', deleteTaskFromScreen);
    document.getElementById('task-check-btn').addEventListener('click', function () {
      if (!state.editingTaskId) return;
      toggleDoneFromScreen();
    });
    document.getElementById('task-reminder-toggle').addEventListener('click', function (e) {
      e.currentTarget.classList.toggle('on');
      state.draft.reminder = e.currentTarget.classList.contains('on');
    });
  }

  function initServiceWorker() {
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('service-worker.js').catch(function (err) {
          console.error('Service worker registration failed', err);
        });
      });
    }
  }

  function init() {
    loadTasks();
    fillCategorySelect();
    initOnboarding();
    initNav();
    initHomeEvents();
    initCategoryEvents();
    initTaskScreenEvents();
    initServiceWorker();

    var onboarded = false;
    try { onboarded = localStorage.getItem(ONBOARD_KEY) === '1'; } catch (e) {}
    if (onboarded) {
      renderHome();
      showScreen('home');
    } else {
      showScreen('onboarding');
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
