#!/usr/bin/env node
/* ============================================================
   scripts/fetch-papers.mjs — 從大考中心網站整理學測試卷清單

   產出 papers.json，題目分頁直接讀這份清單；PDF 本身不放進
   repo，看的時候經由 /api/paper 從大考中心轉送。

   收錄：
   - 學科能力測驗 歷年試題（一般試題，108 學年度起，全部科目）
   - 學測參考試卷（各課綱版本）
   - 109、110 年試辦考試

   用法：node scripts/fetch-papers.mjs
   大考中心新增年度後重跑一次、提交 papers.json 即可。
   ============================================================ */
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const BASE = 'https://www.ceec.edu.tw';
const MIN_YEAR = 108;   // 只收 108 學年度以後（含）的試卷
const GENERAL = '/xmfile?xsmsid=0J052424829869345634';   // 學測 一般試題

// 參考試卷與試辦考試的內容頁（標題、課綱說明由這裡指定，較好讀）
const DETAIL_PAGES = [
  { kind: 'ref', year: 115, label: '115 起適用英文參考試卷', path: '/xmdoc/cont?xsmsid=0J018586101460336585&sid=0O211573150658099894' },
  { kind: 'ref', year: 111, label: '111 起適用參考試卷（108 課綱）', path: '/xmdoc/cont?xsmsid=0J018586101460336585&sid=0J344403835063802563' },
  { kind: 'ref', year: 107, label: '107 起國文、英文參考試卷', path: '/xmdoc/cont?xsmsid=0J018586101460336585&sid=0J053428464490812079' },
  { kind: 'ref', year: 106, label: '99 課綱微調數學、自然參考試卷', path: '/xmdoc/cont?xsmsid=0J018586101460336585&sid=0J053425660077217595' },
  { kind: 'ref', year: 104, label: '101 課綱國文、社會參考試卷', path: '/xmdoc/cont?xsmsid=0J018586101460336585&sid=0J053422937366329983' },
  { kind: 'ref', year: 102, label: '99 課綱參考試卷', path: '/xmdoc/cont?xsmsid=0J018586101460336585&sid=0J053411395517160772' },
  { kind: 'ref', year: 98, label: '95 課綱參考試卷', path: '/xmdoc/cont?xsmsid=0J018586101460336585&sid=0J053405826304245605' },
  { kind: 'trial', year: 110, label: '110 年試辦考試', path: '/xmdoc/cont?xsmsid=0L088486436867305629&sid=0L251341666668286531' },
  { kind: 'trial', year: 109, label: '109 年試辦考試', path: '/xmdoc/cont?xsmsid=0K114493758141656207&sid=0K114537868342632904' }
];

const SUBJECT_NAMES = ['國綜', '國寫', '國文', '英文', '數學A', '數學B', '數學', '社會', '自然'];

const decode = (s) => s
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ');
const strip = (s) => decode(s.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
const abs = (href) => new URL(decode(href), BASE).href;
const fileName = (url) => { try { return decodeURIComponent(url.split('/').pop()); } catch { return url.split('/').pop(); } };

/* 科目名稱統一，方便前端篩選 */
function normSubject(s) {
  if (!s) return '';
  if (s.startsWith('國文')) return '國文';
  if (s.startsWith('國語文寫作') || s === '國寫') return '國寫';
  if (s.startsWith('國綜')) return '國綜';
  return s;
}

/* 依連結文字與檔名判斷是試題、答案還是答題卷 */
function fileType(text, name) {
  const t = `${text} ${name}`;
  if (/答題卷|答案卷樣張/.test(t)) return /A4/.test(t) ? '答題卷（A4）' : '答題卷';
  if (/解析/.test(t)) return '解析';
  if (/評分|參考答案|選擇.*答案|答案/.test(t)) return /非選擇|評分/.test(t) ? '非選評分' : '答案';
  if (/封面/.test(t)) return '封面';
  if (/說明/.test(t)) return '說明';
  return '試題';
}

const TYPE_ORDER = ['試題', '答案', '非選評分', '解析', '答題卷', '答題卷（A4）', '說明', '封面'];
const sortFiles = (files) => files.sort((a, b) => TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type));

async function get(p) {
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch(BASE + p, { headers: { 'User-Agent': 'Mozilla/5.0 (paper-index)' } });
      if (!r.ok) throw new Error(`${r.status} ${p}`);
      return await r.text();
    } catch (e) {
      if (i === 3) throw e;
      await new Promise((ok) => setTimeout(ok, 1500 * (i + 1)));
    }
  }
}

/* ---------- 歷年試題 ---------- */
async function fetchGeneral() {
  const first = await get(GENERAL);
  const last = Math.max(1, ...[...first.matchAll(/[?&]page=(\d+)/g)].map((m) => Number(m[1])));
  const pages = [first];
  for (let p = 2; p <= last; p++) pages.push(await get(`${GENERAL}&page=${p}`));

  const out = [];
  for (const html of pages) {
    for (const row of html.match(/<tr>[\s\S]*?<\/tr>/g) || []) {
      const t = row.match(/<td class="title">([\s\S]*?)<\/td>/);
      if (!t) continue;
      const title = strip(t[1]);
      const m = title.match(/^(\d+)學年度學科能力測驗[－-](.+)$/);
      if (!m) continue;
      const files = [];
      for (const a of row.matchAll(/<a href="([^"]+)" class="file_ext (file_\w+)"[^>]*>([\s\S]*?)<\/a>/g)) {
        if (a[2] !== 'file_pdf') continue;                // 只收 PDF，Word 檔略過
        const url = abs(a[1]);
        const text = strip(a[3]);
        files.push({ type: text === '試題內容' ? '試題' : fileType(text, fileName(url)), url });
      }
      if (!files.length) continue;
      const year = Number(m[1]);
      out.push({
        id: `gsat-${year}-${m[2]}`,
        kind: 'gsat',
        year,
        subject: normSubject(m[2]),
        title: `${year} 學測 ${m[2]}`,
        files: sortFiles(files)
      });
    }
  }
  return out;
}

/* ---------- 參考試卷 / 試辦考試 ---------- */
async function fetchDetail(page) {
  const html = await get(page.path);
  // 只看內文區，避開頁尾的「商標」「常見問題」等全站連結
  const start = html.search(/<div class="(?:page_content|editable_content|cont)/);
  const body = start >= 0 ? html.slice(start) : html;
  const groups = new Map();
  let current = '';
  for (const a of body.matchAll(/<a [^>]*href="([^"]*file_pool[^"]*)"[^>]*>([\s\S]*?)<\/a>/g)) {
    const url = abs(a[1]);
    const name = fileName(url);
    if (!/\.pdf$/i.test(name)) continue;
    if (/商標|常見問題|資通安全/.test(name)) continue;
    const text = strip(a[2]);
    const startsSubject = SUBJECT_NAMES.some((s) => text.startsWith(s)) || text.startsWith('國語文寫作');
    const hit = SUBJECT_NAMES.find((s) => text.startsWith(s)) ||
      SUBJECT_NAMES.find((s) => name.includes(s)) ||
      (/國語文寫作/.test(text + name) ? '國寫' : '');
    if (startsSubject || !current) current = normSubject(hit || '綜合');
    const subject = current;
    // 國綜卷一、卷二是兩份不同試卷，分開列
    const part = text.match(/卷[一二]/)?.[0] || '';
    const key = subject + part;
    if (!groups.has(key)) groups.set(key, { subject, part, files: [] });
    groups.get(key).files.push({ type: fileType(text, name), url });
  }
  // 只有說明、沒有試卷本身的群組（例如國綜總說明）併進同科第一份試卷
  const list = [...groups.values()];
  for (const g of list.filter((x) => !x.files.some((f) => f.type === '試題'))) {
    const host = list.find((x) => x !== g && x.subject === g.subject && x.files.some((f) => f.type === '試題'));
    if (host) { host.files.push(...g.files); g.files = []; }
  }
  return list.filter((g) => g.files.length).map((g) => ({
    id: `${page.kind}-${page.year}-${g.subject}${g.part}`,
    kind: page.kind,
    year: page.year,
    subject: g.subject,
    title: `${page.label}｜${g.subject}${g.part ? `（${g.part}）` : ''}`,
    files: sortFiles(g.files)
  }));
}

const general = await fetchGeneral();
const extra = [];
for (const p of DETAIL_PAGES.filter((x) => x.year >= MIN_YEAR)) extra.push(...await fetchDetail(p));

// 同一份清單出現兩次（大考中心偶爾重貼）時去重
const seen = new Set();
const papers = [...general, ...extra]
  .filter((p) => p.year >= MIN_YEAR)
  .filter((p) => (seen.has(p.id) ? false : seen.add(p.id)));

const outFile = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'papers.json');
await writeFile(outFile, JSON.stringify({
  source: '大學入學考試中心 www.ceec.edu.tw',
  fetchedAt: new Date().toISOString().slice(0, 10),
  papers
}, null, 1) + '\n');

console.log(`${MIN_YEAR} 學年度以後共 ${papers.length} 份 → papers.json`);
