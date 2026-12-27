// notify.js - 通知スケジューリング

import { getAllRoutes, getAllPerformances } from './db.js';
import { formatDate } from './parser.js';

/**
 * 通知許可を要求する
 */
export async function requestNotificationPermission() {
  if (!('Notification' in window)) return false;
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'denied') return false;
  const permission = await Notification.requestPermission();
  return permission === 'granted';
}

/**
 * 今日・明日の締切をチェックして通知を発火する
 * アプリ起動時と日付変更時に呼ぶ
 */
export async function checkAndNotify() {
  if (Notification.permission !== 'granted') return;

  const performances = await getAllPerformances();
  const routes = await getAllRoutes();
  const perfMap = Object.fromEntries(performances.map(p => [p.id, p]));

  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const tomorrowStart = new Date(todayStart.getTime() + 86400000);
  const dayAfterStart = new Date(todayStart.getTime() + 86400000 * 2);

  // 通知済みキーを LocalStorage で管理（同日に重複通知しない）
  const notifiedKey = 'notified_' + todayStart.toISOString().slice(0, 10);
  const notified = new Set(JSON.parse(localStorage.getItem(notifiedKey) || '[]'));

  for (const route of routes) {
    // 完了済みはスキップ
    if (['paid', 'lost'].includes(route.status)) continue;

    const perf = perfMap[route.performanceId];
    if (!perf) continue;

    const checkFields = [
      { label: '申込締切', value: route.entryEnd },
      { label: '支払期限', value: route.paymentDeadline },
      { label: '一般発売', value: route.generalSaleDate },
    ];

    for (const f of checkFields) {
      if (!f.value) continue;
      const d = new Date(f.value);
      const dDay = new Date(d.getFullYear(), d.getMonth(), d.getDate());

      let timing = null;
      if (dDay.getTime() === todayStart.getTime()) timing = '本日';
      else if (dDay.getTime() === tomorrowStart.getTime()) timing = '明日';

      if (!timing) continue;

      const notifyId = `${route.id}_${f.label}_${timing}`;
      if (notified.has(notifyId)) continue;

      const title = `${timing}締切 - ${perf.title}`;
      const body = `【${route.category}】${f.label}：${formatDate(f.value)}`;

      // Service Worker経由で通知
      if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
        navigator.serviceWorker.controller.postMessage({
          type: 'SHOW_NOTIFICATION',
          title,
          body,
          url: `./?performanceId=${route.performanceId}`
        });
      } else {
        new Notification(title, { body, icon: './src/icons/icon-192.png' });
      }

      notified.add(notifyId);
    }
  }

  localStorage.setItem(notifiedKey, JSON.stringify([...notified]));

  // 古い通知済みキーを削除（7日以上前）
  const keys = Object.keys(localStorage).filter(k => k.startsWith('notified_'));
  for (const k of keys) {
    const dateStr = k.replace('notified_', '');
    if (new Date(dateStr) < new Date(todayStart.getTime() - 86400000 * 7)) {
      localStorage.removeItem(k);
    }
  }
}

/**
 * 日付が変わったら自動的に再チェック
 */
export function scheduleDailyCheck() {
  const now = new Date();
  const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 8, 0, 0);
  const msUntil = nextMidnight - now;
  setTimeout(() => {
    checkAndNotify();
    scheduleDailyCheck(); // 翌日もスケジュール
  }, msUntil);
}
