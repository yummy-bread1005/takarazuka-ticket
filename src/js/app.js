// app.js - エントリーポイント

import { openDB } from './db.js';
import { initUI } from './ui.js';
import { requestNotificationPermission, checkAndNotify, scheduleDailyCheck } from './notify.js';

async function main() {
  // DB初期化
  await openDB();

  // UI初期化
  initUI();

  // Service Worker登録
  if ('serviceWorker' in navigator) {
    try {
      await navigator.serviceWorker.register('./sw.js');
    } catch (err) {
      console.warn('Service Worker登録失敗:', err);
    }
  }

  // 通知許可を要求（初回のみダイアログ表示）
  const granted = await requestNotificationPermission();
  if (granted) {
    await checkAndNotify();
    scheduleDailyCheck();
  }
}

main().catch(err => console.error('起動エラー:', err));
