// db.js - IndexedDBによるデータ管理

const DB_NAME = 'TakarazukaTicketDB';
const DB_VERSION = 1;

let db = null;

export function openDB() {
  return new Promise((resolve, reject) => {
    if (db) return resolve(db);
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = e => {
      const d = e.target.result;

      // 公演テーブル
      if (!d.objectStoreNames.contains('performances')) {
        const perf = d.createObjectStore('performances', { keyPath: 'id', autoIncrement: true });
        perf.createIndex('title', 'title', { unique: false });
      }

      // 申込ルートテーブル
      if (!d.objectStoreNames.contains('routes')) {
        const route = d.createObjectStore('routes', { keyPath: 'id', autoIncrement: true });
        route.createIndex('performanceId', 'performanceId', { unique: false });
        route.createIndex('category', 'category', { unique: false });
      }
    };

    req.onsuccess = e => { db = e.target.result; resolve(db); };
    req.onerror = e => reject(e.target.error);
  });
}

// 汎用CRUD
function txStore(storeName, mode) {
  return db.transaction(storeName, mode).objectStore(storeName);
}

function promisify(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = e => resolve(e.target.result);
    req.onerror = e => reject(e.target.error);
  });
}

// 公演
export async function addPerformance(data) {
  await openDB();
  return promisify(txStore('performances', 'readwrite').add(data));
}

export async function updatePerformance(data) {
  await openDB();
  return promisify(txStore('performances', 'readwrite').put(data));
}

export async function deletePerformance(id) {
  await openDB();
  await promisify(txStore('performances', 'readwrite').delete(id));
  // 関連ルートも削除
  const routes = await getRoutesByPerformance(id);
  for (const r of routes) await deleteRoute(r.id);
}

export async function getAllPerformances() {
  await openDB();
  return promisify(txStore('performances', 'readonly').getAll());
}

export async function getPerformance(id) {
  await openDB();
  return promisify(txStore('performances', 'readonly').get(id));
}

// 申込ルート
export async function addRoute(data) {
  await openDB();
  return promisify(txStore('routes', 'readwrite').add(data));
}

export async function updateRoute(data) {
  await openDB();
  return promisify(txStore('routes', 'readwrite').put(data));
}

export async function deleteRoute(id) {
  await openDB();
  return promisify(txStore('routes', 'readwrite').delete(id));
}

export async function getAllRoutes() {
  await openDB();
  return promisify(txStore('routes', 'readonly').getAll());
}

export async function getRoutesByPerformance(performanceId) {
  await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('routes', 'readonly');
    const idx = tx.objectStore('routes').index('performanceId');
    const req = idx.getAll(performanceId);
    req.onsuccess = e => resolve(e.target.result);
    req.onerror = e => reject(e.target.error);
  });
}

// 次の締切日時を取得（通知スケジューリング用）
export async function getUpcomingDeadlines() {
  await openDB();
  const routes = await getAllRoutes();
  const now = new Date();
  const deadlines = [];

  for (const r of routes) {
    // 完了済みはスキップ
    if (['paid', 'lost'].includes(r.status)) continue;

    const fields = [
      { label: '受付開始', date: r.entryStart, field: 'entryStart' },
      { label: '申込締切', date: r.entryEnd, field: 'entryEnd' },
      { label: '支払期限', date: r.paymentDeadline, field: 'paymentDeadline' },
      { label: '一般発売', date: r.generalSaleDate, field: 'generalSaleDate' }
    ];

    for (const f of fields) {
      if (!f.date) continue;
      const d = new Date(f.date);
      if (d > now) {
        deadlines.push({ routeId: r.id, performanceId: r.performanceId, label: f.label, date: d, field: f.field });
      }
    }
  }

  deadlines.sort((a, b) => a.date - b.date);
  return deadlines;
}
