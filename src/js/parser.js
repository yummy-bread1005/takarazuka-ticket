// parser.js - 告知文から日時・公演情報を正規表現で抽出

// 組名の一覧
const GROUPS = ['花組', '月組', '雪組', '星組', '宙組'];

// 劇場名の一覧
const THEATERS = [
  '宝塚大劇場', '東京宝塚劇場',
  'バウホール', '宝塚バウホール',
  'シアター・ドラマシティ', 'THEATER DRAMA CITY',
  '日本青年館', '梅田芸術劇場', 'オリックス劇場',
  '博多座', '中日劇場', '御園座',
];

/**
 * テキストから公演情報（名前・組・劇場・公演期間）を抽出して返す
 * @param {string} text - 告知文
 * @returns {Object} - { title, group, theater, periodStart, periodEnd }
 */
export function parsePerformanceInfo(text) {
  const result = {
    title: null,
    group: null,
    theater: null,
    periodStart: null,
    periodEnd: null,
  };

  const currentYear = new Date().getFullYear();

  // ---- 公演名 ----
  // パターン1: 『』または「」で囲まれた文字列
  const titlePatterns = [
    /[『](.*?)[』]/,
    /[「](.*?)[」]/,
  ];
  for (const p of titlePatterns) {
    const m = text.match(p);
    if (m && m[1].length >= 2) {
      result.title = m[1].trim();
      break;
    }
  }

  // ---- 組 ----
  for (const group of GROUPS) {
    if (text.includes(group)) {
      result.group = group;
      break;
    }
  }

  // ---- 劇場 ----
  for (const theater of THEATERS) {
    if (text.includes(theater)) {
      result.theater = theater;
      break;
    }
  }

  // ---- 公演期間 ----
  // 「○月○日〜○月○日」「○月○日－○月○日」「○月○日から○月○日」のパターン
  const periodPattern = /(\d{1,2})月\s*(\d{1,2})日[〜～\-−–—](\d{1,2})月\s*(\d{1,2})日/;
  const periodWithYearPattern = /(\d{4})年\s*(\d{1,2})月\s*(\d{1,2})日[〜～\-−–—](\d{4})年\s*(\d{1,2})月\s*(\d{1,2})日/;
  const periodSameMonthPattern = /(\d{1,2})月\s*(\d{1,2})日[〜～\-−–—](\d{1,2})日/;

  let pm;
  if ((pm = text.match(periodWithYearPattern))) {
    result.periodStart = toDateString(pm[1], pm[2], pm[3]);
    result.periodEnd   = toDateString(pm[4], pm[5], pm[6]);
  } else if ((pm = text.match(periodPattern))) {
    const year = guessYear(currentYear, pm[1]);
    result.periodStart = toDateString(year, pm[1], pm[2]);
    result.periodEnd   = toDateString(year, pm[3], pm[4]);
  } else if ((pm = text.match(periodSameMonthPattern))) {
    const year = guessYear(currentYear, pm[1]);
    result.periodStart = toDateString(year, pm[1], pm[2]);
    result.periodEnd   = toDateString(year, pm[1], pm[3]);
  }

  return result;
}

function toDateString(year, month, day) {
  const pad = n => String(parseInt(n)).padStart(2, '0');
  return `${year}-${pad(month)}-${pad(day)}`;
}

/**
 * テキストから日時情報を抽出して返す
 * @param {string} text - 告知文
 * @returns {Object} - 抽出された日時フィールド
 */
export function parseAnnouncement(text) {
  const result = {
    entryStart: null,       // 受付開始
    entryEnd: null,         // 申込締切
    resultDate: null,       // 当落発表
    paymentDeadline: null,  // 支払期限
    generalSaleDate: null,  // 一般発売
    performanceStart: null, // 公演開始
    performanceEnd: null,   // 公演終了
    raw: []                 // 抽出したすべての日時候補（確認用）
  };

  // 年月日と時刻を含む汎用パターン群
  const datePatterns = [
    // 2025年7月15日（火）10:00 / 2025年7月15日 10時00分
    /(\d{4})年\s*(\d{1,2})月\s*(\d{1,2})日[（(][^）)]*[）)]?\s*(\d{1,2})[：:時](\d{2})分?/g,
    // 2025年7月15日（火）
    /(\d{4})年\s*(\d{1,2})月\s*(\d{1,2})日[（(][^）)]*[）)]/g,
    // 2025年7月15日
    /(\d{4})年\s*(\d{1,2})月\s*(\d{1,2})日/g,
    // 7月15日（火）10:00
    /(\d{1,2})月\s*(\d{1,2})日[（(][^）)]*[）)]?\s*(\d{1,2})[：:時](\d{2})分?/g,
    // 7月15日
    /(\d{1,2})月\s*(\d{1,2})日/g,
    // 2025/7/15 10:00
    /(\d{4})\/(\d{1,2})\/(\d{1,2})\s+(\d{1,2}):(\d{2})/g,
    // 2025/7/15
    /(\d{4})\/(\d{1,2})\/(\d{1,2})/g,
  ];

  // キーワードと対応するフィールドのマッピング
  const keywordMap = [
    { keywords: ['受付開始', '申込開始', '申し込み開始', '先行受付開始', '販売開始'], field: 'entryStart' },
    { keywords: ['申込締切', '申し込み締切', '受付締切', '申込期限', '受付終了', '申込終了'], field: 'entryEnd' },
    { keywords: ['当落発表', '結果発表', '当選発表', '落選発表', '抽選結果'], field: 'resultDate' },
    { keywords: ['支払期限', '支払い期限', '入金期限', '入金締切', '決済期限', '支払締切'], field: 'paymentDeadline' },
    { keywords: ['一般発売', '一般販売', '一般前売'], field: 'generalSaleDate' },
    { keywords: ['公演開始', '初日', '公演期間'], field: 'performanceStart' },
    { keywords: ['千秋楽', '公演最終日'], field: 'performanceEnd' },
  ];

  const currentYear = new Date().getFullYear();

  // テキストを行単位で処理
  const lines = text.split(/[\n。]/);
  for (const line of lines) {
    // この行に含まれる日時を抽出
    const datesInLine = extractDates(line, currentYear);
    if (datesInLine.length === 0) continue;

    // raw に追加（確認用）
    for (const d of datesInLine) {
      result.raw.push({ line: line.trim(), date: d });
    }

    // キーワードを探してフィールドに対応付け
    for (const mapping of keywordMap) {
      if (mapping.keywords.some(kw => line.includes(kw))) {
        // まだセットされていなければ最初の日付を採用
        if (!result[mapping.field] && datesInLine.length > 0) {
          result[mapping.field] = datesInLine[0];
        }
        // 公演期間は開始と終了の両方を取る
        if (mapping.field === 'performanceStart' && datesInLine.length >= 2) {
          result.performanceEnd = datesInLine[1];
        }
      }
    }
  }

  // rawのみで対応付けできなかった場合、文全体から再試行
  if (Object.values(result).filter((v, i) => i < 7 && v !== null).length === 0) {
    const allDates = extractDates(text, currentYear);
    result.raw = allDates.map(d => ({ line: '', date: d }));
  }

  return result;
}

/**
 * 文字列から日時を抽出してDateの配列を返す
 */
function extractDates(text, currentYear) {
  const dates = [];

  // パターン1: 年月日＋時刻
  const p1 = /(\d{4})年\s*(\d{1,2})月\s*(\d{1,2})日[^）)]*?(\d{1,2})[：:時](\d{2})分?/g;
  let m;
  while ((m = p1.exec(text)) !== null) {
    dates.push(toDate(m[1], m[2], m[3], m[4], m[5]));
  }

  // パターン2: 年月日（時刻なし）
  const p2 = /(\d{4})年\s*(\d{1,2})月\s*(\d{1,2})日/g;
  while ((m = p2.exec(text)) !== null) {
    if (!alreadyCovered(dates, m[1], m[2], m[3])) {
      dates.push(toDate(m[1], m[2], m[3], 0, 0));
    }
  }

  // パターン3: 月日＋時刻（年なし）
  const p3 = /(\d{1,2})月\s*(\d{1,2})日[^）)]*?(\d{1,2})[：:時](\d{2})分?/g;
  while ((m = p3.exec(text)) !== null) {
    const year = guessYear(currentYear, m[1]);
    if (!alreadyCovered(dates, year, m[1], m[2])) {
      dates.push(toDate(year, m[1], m[2], m[3], m[4]));
    }
  }

  // パターン4: 月日（時刻なし）
  const p4 = /(\d{1,2})月\s*(\d{1,2})日/g;
  while ((m = p4.exec(text)) !== null) {
    const year = guessYear(currentYear, m[1]);
    if (!alreadyCovered(dates, year, m[1], m[2])) {
      dates.push(toDate(year, m[1], m[2], 0, 0));
    }
  }

  // パターン5: YYYY/MM/DD HH:MM
  const p5 = /(\d{4})\/(\d{1,2})\/(\d{1,2})\s+(\d{1,2}):(\d{2})/g;
  while ((m = p5.exec(text)) !== null) {
    if (!alreadyCovered(dates, m[1], m[2], m[3])) {
      dates.push(toDate(m[1], m[2], m[3], m[4], m[5]));
    }
  }

  // パターン6: YYYY/MM/DD
  const p6 = /(\d{4})\/(\d{1,2})\/(\d{1,2})/g;
  while ((m = p6.exec(text)) !== null) {
    if (!alreadyCovered(dates, m[1], m[2], m[3])) {
      dates.push(toDate(m[1], m[2], m[3], 0, 0));
    }
  }

  // 重複排除して時系列順にソート
  const unique = [...new Map(dates.map(d => [d.getTime(), d])).values()];
  unique.sort((a, b) => a - b);
  return unique;
}

function toDate(year, month, day, hour, minute) {
  return new Date(
    parseInt(year),
    parseInt(month) - 1,
    parseInt(day),
    parseInt(hour),
    parseInt(minute)
  );
}

// 同じ年月日がすでに配列にあるか確認
function alreadyCovered(dates, year, month, day) {
  return dates.some(d =>
    d.getFullYear() === parseInt(year) &&
    d.getMonth() + 1 === parseInt(month) &&
    d.getDate() === parseInt(day)
  );
}

// 年が省略されているとき、過去すぎる場合は翌年と判断
function guessYear(currentYear, month) {
  const m = parseInt(month);
  const now = new Date();
  const candidate = new Date(currentYear, m - 1, 1);
  // 3ヶ月以上過去なら翌年
  const threeMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 3, 1);
  return candidate < threeMonthsAgo ? currentYear + 1 : currentYear;
}

/**
 * Dateをinput[type=datetime-local]用の文字列に変換
 */
export function dateToInputValue(date) {
  if (!date) return '';
  const pad = n => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * Dateを表示用文字列に変換
 */
export function formatDate(dateStr) {
  if (!dateStr) return '―';
  const d = new Date(dateStr);
  if (isNaN(d)) return '―';
  const weekdays = ['日', '月', '火', '水', '木', '金', '土'];
  const pad = n => String(n).padStart(2, '0');
  const base = `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())}（${weekdays[d.getDay()]}）`;
  if (d.getHours() === 0 && d.getMinutes() === 0) return base;
  return `${base} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
