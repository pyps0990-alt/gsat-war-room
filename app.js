/* ============================================================
   學測戰情室 — app.js
   資料存在瀏覽器：結構化資料走 localStorage，圖片走 IndexedDB。
   ============================================================ */
(() => {
  'use strict';

  const KEY = 'gsat-war-room-v1';
  const POINT_VALUE = 2;            // 1 點 = 2 元
  const PT_PER_TASK = 10;           // 每項 10 點，全部達成再加 10
  const MIN_TASKS = 2, MAX_TASKS = 6;

  // 舊版沒有 taskIds 快照的日子，一律用這三項計分（保留、不重算）
  const LEGACY_TASK_IDS = ['study', 'fix', 'todo'];

  const DEFAULT_TASKS = () => [
    { id: 'study', name: '讀書時數達標', note: '今天讀滿 {goal} 小時', auto: 'hours' },
    { id: 'fix', name: '訂正錯題達標', note: '至少 1 題並收錄進錯題本', auto: 'mistake' },
    { id: 'todo', name: '完成今日待辦', note: '複習觀念 ＋ 寫題本 ＋ 訂正' }
  ];

  const taskIds = () => store.data.tasks.map((t) => t.id);
  const autoTaskId = (kind) => (store.data.tasks.find((t) => t.auto === kind) || {}).id;
  const REVIEW_STEPS = [1, 3, 7, 30]; // 天
  const SUBJECTS = ['國文', '英文', '數A', '物理', '化學', '生物', '地科'];
  const STUDY_SUBJECTS = [...SUBJECTS, '其他'];

  const REASONS = ['觀念混淆', '計算失誤', '審題粗心', '公式不熟', '題型新穎'];
  const MILESTONES = [7, 14, 30, 50, 100];

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  /* ---------- 每日金句 ----------
     古語出自公共領域典籍；未標出處者為本站自撰。 */
  const QUOTES = [
    ['不積跬步，無以至千里；不積小流，無以成江海。', '荀子・勸學',
     '跬步是抬一次腳的距離。不累積這種小到不起眼的步伐，就走不到千里之外。荀子講的是「積」——成果從來不是一次到位，是小量反覆疊出來的。'],
    ['鍥而不捨，金石可鏤。', '荀子・勸學',
     '鍥是刻、鏤是雕穿。一直刻下去，連金屬和石頭都能雕透。前一句是「鍥而舍之，朽木不折」：中途放棄，連爛木頭都斷不了。差別不在材料，在有沒有停。'],
    ['學而不思則罔，思而不學則殆。', '論語・為政',
     '罔是迷惘，殆是危險。只接收不思考，學再多也是一團模糊；只空想不學習，想法沒有根據就很危險。這兩件事要一起做。'],
    ['知之者不如好之者，好之者不如樂之者。', '論語・雍也',
     '懂一件事，不如喜歡它；喜歡它，不如樂在其中。孔子講的是動力的三個層次——靠意志力撐最累，樂在其中才走得遠。'],
    ['譬如為山，未成一簣，止，吾止也。', '論語・子罕',
     '簣是裝土的竹筐。堆一座山只差最後一筐土卻停手，山就是沒堆成——而且是自己選擇停的。孔子強調責任在自己，不在條件。'],
    ['天行健，君子以自強不息。', '易經・乾卦',
     '天體運行剛健不休，君子效法它，不斷自我砥礪、不停歇。重點是「不息」——靠的是恆常的節奏，不是偶爾的爆發。'],
    ['千里之行，始於足下。', '老子・道德經',
     '再遠的路也是從腳下這一步開始。老子的原意帶點提醒：與其被整段路的長度嚇住，不如專注在能踏出的這一步。'],
    ['合抱之木，生於毫末；九層之臺，起於累土。', '老子・道德經',
     '要兩手才抱得住的大樹，是從細芽長起來的；九層高臺是一畚箕土堆起來的。跟上一句同一個道理，但更強調起點的微不足道。'],
    ['業精於勤，荒於嬉；行成於思，毀於隨。', '韓愈・進學解',
     '學業因勤奮而精進，因玩樂而荒廢；德行因思考而成就，因隨便而毀壞。隨是「隨波逐流」——不是做壞事，是沒有主見地跟著走。'],
    ['讀書之法，在循序而漸進，熟讀而精思。', '朱熹',
     '照順序來、不要跳；讀熟之後還要深入想。朱熹反對囫圇吞棗式的求快，主張慢讀但讀透。'],
    ['寶劍鋒從磨礪出，梅花香自苦寒來。', '警世賢文',
     '劍要磨才鋒利，梅花要熬過嚴冬才香。兩個比喻講同一件事：好東西都要經過難受的過程，不舒服本身就是過程的一部分。'],
    ['書山有路勤為徑，學海無涯苦作舟。', '古訓',
     '知識像山，勤奮是上山的路；學問像海，肯吃苦是渡海的船。「無涯」是老實話——學問學不完，所以重點不是學完，是持續前進。'],
    ['少壯不努力，老大徒傷悲。', '樂府詩集・長歌行',
     '年輕時不努力，老了只能白白難過。「徒」是白白地——強調那時候的懊悔完全沒有用，因為時間已經換不回來。'],
    ['盛年不重來，一日難再晨。', '陶淵明',
     '最好的年紀不會重來，一天也不會有第二個早晨。下兩句是「及時當勉勵，歲月不待人」，意思是把握當下。'],
    ['駑馬十駕，功在不舍。', '荀子・勸學',
     '駑馬是跑不快的馬。牠拉車走十天，也能到達好馬一天的距離——關鍵在不停下來。荀子刻意用最不佔優勢的馬舉例。'],
    ['博學之，審問之，慎思之，明辨之，篤行之。', '中庸',
     '廣泛地學、仔細地問、謹慎地想、清楚地分辨、確實地做。五個步驟是有順序的，缺了最後的「行」，前面四步都只停在腦袋裡。'],
    ['士不可以不弘毅，任重而道遠。', '論語・泰伯',
     '弘是氣度寬廣，毅是意志堅定。責任重、路途遠，所以這兩樣都不能少——只有毅力會撐得很苦，只有氣度會走不遠。'],
    ['行百里者半九十。', '戰國策',
     '走一百里路，走到九十里才算走了一半。愈接近終點愈難撐，所以最後那段要當成還有一半的路來準備。'],
    ['問渠那得清如許，為有源頭活水來。', '朱熹・觀書有感',
     '問那池水為什麼這麼清澈？因為源頭有活水不斷流進來。朱熹用池塘比喻讀書——腦袋要保持清明，就得持續有新的東西進來。'],
    ['紙上得來終覺淺，絕知此事要躬行。', '陸游・冬夜讀書示子聿',
     '從書上讀來的終究是淺的，要真正弄懂就得親自去做。放到考試上就是：看懂詳解不等於會，動手寫過才算。'],
    ['今天不必是完美的一天，只要是有推進的一天。', '', ''],
    ['進度落後不是失敗，停下來才是。', '', ''],
    ['你不需要每天都想讀書，只需要每天都去讀。', '', ''],
    ['錯題訂正一題，勝過新題亂寫十題。', '', ''],
    ['焦慮是正常的。把它拆成今天的一格進度條。', '', ''],
    ['最難的部分不是讀懂，是坐下來開始。', '', ''],
    ['狀態差的日子讀三十分鐘，也比零強。', '', ''],
    ['你現在覺得慢，是因為你正在走真正有用的路。', '', ''],
    ['考卷不會問你今天心情好不好，只問你會不會。', '', ''],
    ['三個月後的你，會感謝今天沒有放棄的自己。', '', '']
  ];

  const quoteOfDay = (offset = 0) => {
    const t = today();
    const seed = Number(t.replace(/-/g, ''));
    return QUOTES[(seed + offset) % QUOTES.length];
  };

  /* ---------- 日期工具（一律用本地時區的 YYYY-MM-DD） ---------- */
  const iso = (d) => {
    const x = new Date(d);
    x.setHours(12, 0, 0, 0);
    return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  };
  const today = () => iso(new Date());
  const addDays = (isoStr, n) => {
    const [y, m, d] = isoStr.split('-').map(Number);
    const x = new Date(y, m - 1, d, 12);
    x.setDate(x.getDate() + n);
    return iso(x);
  };
  const daysBetween = (a, b) => {
    const p = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12).getTime(); };
    return Math.round((p(b) - p(a)) / 86400000);
  };
  const fmtDate = (isoStr) => {
    const [y, m, d] = isoStr.split('-').map(Number);
    return `${m} 月 ${d} 日`;
  };
  const round1 = (n) => Math.round(n * 10) / 10;

  /* ---------- Store ---------- */
  const defaults = () => ({
    examDate: '2027-01-22',
    goalHours: 3,
    tasks: DEFAULT_TASKS(),
    days: {},
    mistakes: [],
    rewards: [],
    theme: null,
    email: '',
    quoteOffset: 0,
    zoom: 1,
    subject: '國文',          // 目前正在讀的科目
    myPapers: [],             // 從雲端硬碟／裝置加入的題本
    paperDone: {},            // 已寫完的試卷：{ 試卷 id: 完成日期 }
    exams: [],                // 模擬考成績
    events: [],               // 重要日程
    examPlan: [],             // 學測考程表
    aiEngine: 'flash',        // AI 模型：flash／pro／claude
    updatedAt: new Date().toISOString()
  });

  const store = {
    data: defaults(),
    load() {
      try {
        const raw = localStorage.getItem(KEY);
        if (raw) this.data = Object.assign(defaults(), JSON.parse(raw));
      } catch (e) {
        console.warn('讀取本機資料失敗，改用預設值', e);
      }
      // 番茄鐘與專注音樂已移除，舊資料的欄位一併清掉
      delete this.data.music;
      delete this.data.pomo;
      if (!Array.isArray(this.data.myPapers)) this.data.myPapers = [];
      if (!this.data.paperDone || typeof this.data.paperDone !== 'object') this.data.paperDone = {};

      // 舊版考程表是一節一筆的平面陣列，新版改為每場考試含多天多節。
      // 沒有 days 的舊資料留著會讓渲染爆掉，直接丟棄讓使用者重新帶入。
      const plan = Array.isArray(this.data.examPlan) ? this.data.examPlan : [];
      const migrated = plan.filter((x) => Array.isArray(x?.days));
      if (migrated.length !== plan.length) {
        this.data.examPlan = migrated;
        this.save();          // 一併清掉本機的舊資料，避免每次載入都重跑
      } else {
        this.data.examPlan = migrated;
      }
      if (!Array.isArray(this.data.events)) this.data.events = [];

      // 之前帶入的學測只有日期（等大考中心公告），換成正式節次
      const gi = this.data.examPlan.findIndex((x) => x.name === GSAT_EXAM.name &&
        x.days.some((d) => d.slots.some((sl) => sl.subject === '各節時間依大考中心公告')));
      if (gi >= 0) {
        this.data.examPlan[gi] = JSON.parse(JSON.stringify(GSAT_EXAM));
        this.save();
      }

      return this.data;
    },
    save() {
      this.data.updatedAt = new Date().toISOString();
      try {
        localStorage.setItem(KEY, JSON.stringify(this.data));
      } catch (e) {
        toast('儲存失敗，瀏覽器空間可能已滿。請先匯出備份。');
        console.error(e);
      }
      window.appCloudSync?.schedulePush();   // 已登入才會真的送出
    },
    day(dateStr) {
      const days = this.data.days;
      if (!days[dateStr]) days[dateStr] = { hours: 0, taskIds: taskIds() };
      // 今天永遠跟著目前的項目設定；過去的日子保留當時的快照，不重算
      if (dateStr === today()) days[dateStr].taskIds = taskIds();
      return days[dateStr];
    }
  };

  /* ---------- IndexedDB（圖片） ---------- */
  const idb = {
    db: null,
    open() {
      if (this.db) return Promise.resolve(this.db);
      return new Promise((resolve, reject) => {
        const req = indexedDB.open('gsat-images', 1);
        req.onupgradeneeded = () => {
          if (!req.result.objectStoreNames.contains('images')) req.result.createObjectStore('images');
        };
        req.onsuccess = () => { this.db = req.result; resolve(this.db); };
        req.onerror = () => reject(req.error);
      });
    },
    async run(mode, fn) {
      const db = await this.open();
      return new Promise((resolve, reject) => {
        const tx = db.transaction('images', mode);
        const req = fn(tx.objectStore('images'));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    },
    put(id, blob) { return this.run('readwrite', (s) => s.put(blob, id)); },
    get(id) { return this.run('readonly', (s) => s.get(id)); },
    del(id) { return this.run('readwrite', (s) => s.delete(id)); },
    keys() { return this.run('readonly', (s) => s.getAllKeys()); }
  };

  /* 壓縮圖片：長邊上限 1280px，JPEG q=0.8 */
  function compress(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const max = 1280;
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const cv = document.createElement('canvas');
        cv.width = Math.round(img.width * scale);
        cv.height = Math.round(img.height * scale);
        const ctx = cv.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, cv.width, cv.height);
        ctx.drawImage(img, 0, 0, cv.width, cv.height);
        URL.revokeObjectURL(url);
        cv.toBlob((b) => b ? resolve(b) : reject(new Error('壓縮失敗')), 'image/jpeg', 0.8);
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('無法讀取圖片')); };
      img.src = url;
    });
  }

  /* ---------- Toast ---------- */
  let toastTimer;
  function toast(msg, ms = 2800) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), ms);
  }

  /* ---------- 計分 ----------
     每天用自己的 taskIds 快照計分；沒有快照的舊紀錄沿用原本三項。 */
  const idsOf = (d) => (d && d.taskIds && d.taskIds.length ? d.taskIds : LEGACY_TASK_IDS);
  const doneCount = (d) => idsOf(d).filter((id) => d[id]).length;

  const dayPoints = (d) => {
    if (!d) return 0;
    const ids = idsOf(d);
    const n = doneCount(d);
    return n * PT_PER_TASK + (n === ids.length ? PT_PER_TASK : 0);
  };
  const isPerfect = (d) => !!d && idsOf(d).every((id) => d[id]);
  const maxDayPoints = () => (store.data.tasks.length + 1) * PT_PER_TASK;

  const totalEarned = () => Object.values(store.data.days).reduce((s, d) => s + dayPoints(d), 0);
  const totalSpent = () => store.data.rewards.filter((r) => r.redeemedAt).reduce((s, r) => s + Math.ceil(r.price / POINT_VALUE), 0);
  const balance = () => totalEarned() - totalSpent();

  function streakCount() {
    let n = 0;
    let cur = today();
    // 今天還沒全勤時，從昨天起算，避免白天尚未打卡就顯示歸零
    if (!isPerfect(store.data.days[cur])) cur = addDays(cur, -1);
    while (isPerfect(store.data.days[cur])) { n++; cur = addDays(cur, -1); }
    return n;
  }

  /* ---------- 動畫數字 ---------- */
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const animFrames = new WeakMap();   // 每個元素同時只跑一個動畫，避免多個 rAF 互相覆寫

  function countTo(el, to, decimals = 0) {
    const prev = animFrames.get(el);
    if (prev) cancelAnimationFrame(prev);

    const from = parseFloat(el.textContent.replace(/,/g, '')) || 0;
    // 頁面在背景時 rAF 不會觸發，動畫會讓數字停在舊值，所以直接寫入
    if (reduceMotion || document.hidden || from === to) {
      animFrames.delete(el);
      el.textContent = to.toFixed(decimals);
      return;
    }
    const start = performance.now();
    const dur = 520;
    const tick = (now) => {
      const p = Math.min(1, (now - start) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      el.textContent = (from + (to - from) * eased).toFixed(decimals);
      if (p < 1) animFrames.set(el, requestAnimationFrame(tick));
      else { animFrames.delete(el); el.textContent = to.toFixed(decimals); }
    };
    animFrames.set(el, requestAnimationFrame(tick));
  }

  /* ============================================================
     Render
     ============================================================ */

  function renderCountdown() {
    const t = today();
    const left = daysBetween(t, store.data.examDate);
    const numEl = $('#cdDays .num');
    const detail = $('#cdDetail');

    if (left > 0) {
      numEl.textContent = left;
      const [y, m, d] = store.data.examDate.split('-');
      detail.textContent = `考試日 ${y} 年 ${Number(m)} 月 ${Number(d)} 日 · 約 ${Math.floor(left / 7)} 週`;
      const span = 365;
      const pct = Math.max(0, Math.min(100, ((span - left) / span) * 100));
      $('#cdBar').style.width = pct + '%';
    } else if (left === 0) {
      numEl.textContent = '0';
      detail.textContent = '今天就是考試日。深呼吸，你準備了很久。';
      $('#cdBar').style.width = '100%';
    } else {
      numEl.textContent = '—';
      detail.textContent = '考試日已過。到「修改考試日期」設定新的目標。';
      $('#cdBar').style.width = '100%';
    }
  }

  /* 科目時數：bySubject 是明細，hours 是合計（舊資料只有 hours） */
  const subjectBreakdown = (d) => {
    const bs = d.bySubject || {};
    const parts = Object.entries(bs).filter(([, v]) => v > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([k, v]) => `${k} ${round1(v)}`);
    return parts.length ? `・${parts.join('、')}` : '';
  };

  const syncHours = (d) => {
    d.hours = round1(Object.values(d.bySubject || {}).reduce((s, v) => s + v, 0));
  };

  /* 加時數到指定科目（delta 可為負），回傳是否剛好達成全勤 */
  function addHours(delta, subject) {
    const d = store.day(today());
    const subj = subject || store.data.subject;
    d.bySubject = d.bySubject || {};
    // 舊紀錄只有 hours 沒有明細，先把它歸到「其他」才不會憑空消失
    if (d.hours > 0 && Object.keys(d.bySubject).length === 0) d.bySubject['其他'] = d.hours;
    d.bySubject[subj] = Math.max(0, round1((d.bySubject[subj] || 0) + delta));
    if (d.bySubject[subj] === 0) delete d.bySubject[subj];
    syncHours(d);

    const wasPerfect = isPerfect(d);
    const id = autoTaskId('hours');
    if (id) d[id] = d.hours >= store.data.goalHours;
    save();
    if (!wasPerfect && isPerfect(d)) celebrate();
  }

  /* 讀書時數：上方看總量與目標，點科目再按加時間 */
  function fmtHours(h) {
    const v = round1(h || 0);
    if (v === 0) return '0';
    const hh = Math.floor(v), mm = Math.round((v - hh) * 60);
    return mm ? (hh ? `${hh} 小時 ${mm} 分` : `${mm} 分`) : `${hh} 小時`;
  }

  function renderStudy(d) {
    const by = d.bySubject || {};
    const subj = store.data.subject;
    const total = round1(d.hours || 0);
    const goal = store.data.goalHours;
    $('#hoursRow').hidden = !autoTaskId('hours');
    $('#studyTotal').textContent = total;
    $('#studyGoal').textContent = goal;
    const pct = goal > 0 ? Math.min(100, (total / goal) * 100) : 0;
    $('#studyBar').style.width = pct + '%';
    $('#studyBar').classList.toggle('is-done', total >= goal);
    $('#studyLeft').textContent = total >= goal
      ? '今天的目標達成了 ✓'
      : `再 ${fmtHours(goal - total)} 就達標`;
    $('#studySubjects').innerHTML = STUDY_SUBJECTS.map((s) => {
      const h = round1(by[s] || 0);
      return `<button class="study-chip" type="button" role="radio" data-study-subj="${esc(s)}"
                aria-checked="${s === subj}">${esc(s)}${h ? `<b>${h}</b>` : ''}</button>`;
    }).join('');
    $('#studySubj').textContent = subj;
    const cur = round1(by[subj] || 0);
    $('#studyCur').textContent = cur ? `今天已讀 ${fmtHours(cur)}` : '今天還沒讀';
    $$('#hoursRow [data-step]').forEach((b) => {
      if (Number(b.dataset.step) < 0) b.disabled = cur <= 0;
    });
  }

  let taskSig = '';

  function buildTaskList() {
    $('#taskList').innerHTML = store.data.tasks.map((task) => {
      const note = (task.note || '').replace('{goal}', store.data.goalHours);
      return `
        <li>
          <label class="task">
            <input type="checkbox" data-task="${esc(task.id)}">
            <span class="box" aria-hidden="true"><svg viewBox="0 0 24 24"><polyline points="4,12.5 9.5,18 20,6.5"/></svg></span>
            <span class="task-text">
              <span class="task-name">${esc(task.name)}</span>
              ${note ? `<span class="task-note">${esc(note)}</span>` : ''}
            </span>
            <span class="task-pt">+${PT_PER_TASK}</span>
          </label>
        </li>`;
    }).join('');
  }

  function renderCheckin() {
    const t = today();
    const d = store.day(t);

    // 只有在項目清單真的變動時才重建 DOM，否則勾選動畫會被打斷
    const sig = JSON.stringify(store.data.tasks) + '|' + store.data.goalHours;
    if (sig !== taskSig) { taskSig = sig; buildTaskList(); }

    store.data.tasks.forEach((task) => {
      const el = $(`#taskList input[data-task="${task.id}"]`);
      if (el) el.checked = !!d[task.id];
    });

    renderStudy(d);

    const pts = dayPoints(d);
    countTo($('#todayPts'), pts);
    $('#perfectTag').hidden = !isPerfect(d);
    $('#checkinHint').textContent =
      `全部達成再加碼 ${PT_PER_TASK} 點，單日最高 ${maxDayPoints()} 點。`;

    const wd = ['日', '一', '二', '三', '四', '五', '六'][new Date().getDay()];
    $('#todayChip').textContent = `${fmtDate(t)}・週${wd}`;
  }

  function renderStreak() {
    const n = streakCount();
    countTo($('#streakNum'), n);
    const perfectToday = isPerfect(store.data.days[today()]);
    $('#streakNote').textContent = n === 0
      ? '還沒開始。今天三項全打勾，連續紀錄就從 1 起算。'
      : perfectToday
        ? `已經連續 ${n} 天全勤。維持住這個節奏。`
        : `連續 ${n} 天。今天補上全勤就能接續，中斷了要從頭再來。`;

    $('#milestones').innerHTML = MILESTONES
      .map((m) => `<li class="${n >= m ? 'done' : ''}">${n >= m ? '✓ ' : ''}${m} 天</li>`)
      .join('');
  }

  function renderPoints() {
    const bal = balance();
    countTo($('#balance'), bal);
    countTo($('#balanceCash'), bal * POINT_VALUE);
    countTo($('#earned'), totalEarned());
    countTo($('#spent'), totalSpent());
  }

  function renderHeat() {
    const cells = [];
    let done = 0;
    for (let i = 13; i >= 0; i--) {
      const dateStr = addDays(today(), -i);
      const d = store.data.days[dateStr];
      const n = d ? doneCount(d) : 0;
      const total = d ? idsOf(d).length : 0;
      if (n > 0) done++;
      // 項目數可變，改用完成比例對應四階色深
      const lvl = n === 0 ? 0 : Math.max(1, Math.ceil((n / total) * 3));
      cells.push(
        `<div class="heat-cell l${lvl}${i === 0 ? ' today' : ''}" title="${fmtDate(dateStr)}：完成 ${n}／${total || 0} 項"></div>`
      );
    }
    $('#heat').innerHTML = cells.join('');
    $('#weekSummary').textContent = `14 天內有 ${done} 天打卡`;
  }

  /* ---------- 統計圖表 ---------- */
  let chartRange = 7;

  function renderChart() {
    const days = [];
    for (let i = chartRange - 1; i >= 0; i--) {
      const dateStr = addDays(today(), -i);
      days.push({ date: dateStr, hours: (store.data.days[dateStr] || {}).hours || 0 });
    }

    // viewBox 跟著容器寬度走，手機上長條才不會被壓扁。
    // 分頁隱藏時量到 0，這時不畫；等 ResizeObserver 在變成可見時再叫一次。
    const wrapW = Math.round($('.chart-wrap')?.clientWidth || 0);
    if (!wrapW) return;
    const narrow = wrapW < 520;
    const W = Math.max(280, wrapW);
    const H = narrow ? 200 : 210;
    const padL = narrow ? 26 : 34, padR = 8, padT = 12, padB = 26;
    $('#chart').setAttribute('viewBox', `0 0 ${W} ${H}`);

    const iw = W - padL - padR, ih = H - padT - padB;
    const maxH = Math.max(store.data.goalHours, ...days.map((d) => d.hours), 1);
    const top = Math.ceil(maxH * 1.15);
    const gap = chartRange > 14 ? 2 : narrow ? 4 : 5;
    const bw = Math.max(2, (iw - gap * (days.length - 1)) / days.length);
    const css = getComputedStyle(document.documentElement);
    const cPrimary = css.getPropertyValue('--primary').trim();
    const cBorder = css.getPropertyValue('--border').trim();
    const cAccent = css.getPropertyValue('--accent').trim();
    const cMuted = css.getPropertyValue('--text-2').trim();

    let svg = '';
    // 水平格線
    for (let i = 0; i <= 2; i++) {
      const v = (top / 2) * i;
      const y = padT + ih - (v / top) * ih;
      svg += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="${cBorder}" stroke-width="1"/>`;
      svg += `<text x="${padL - 7}" y="${y + 4}" text-anchor="end" font-size="11" fill="${cMuted}">${round1(v)}</text>`;
    }
    // 目標線
    if (store.data.goalHours <= top) {
      const gy = padT + ih - (store.data.goalHours / top) * ih;
      svg += `<line x1="${padL}" y1="${gy}" x2="${W - padR}" y2="${gy}" stroke="${cAccent}" stroke-width="1.5" stroke-dasharray="5 4"/>`;
    }
    // 長條
    days.forEach((d, i) => {
      const x = padL + i * (bw + gap);
      const h = d.hours > 0 ? Math.max(2.5, (d.hours / top) * ih) : 0;
      const y = padT + ih - h;
      if (h > 0) {
        svg += `<rect class="chart-bar" x="${round1(x)}" y="${round1(y)}" width="${round1(bw)}" height="${round1(h)}" rx="${Math.min(3.5, bw / 2)}" fill="${cPrimary}"><title>${fmtDate(d.date)}：${round1(d.hours)} 小時</title></rect>`;
      } else {
        svg += `<rect x="${round1(x)}" y="${padT + ih - 2}" width="${round1(bw)}" height="2" rx="1" fill="${cBorder}"><title>${fmtDate(d.date)}：未記錄</title></rect>`;
      }
      // 標籤：7 天全標，30 天每 5 天標一次（窄螢幕再放寬間隔避免重疊）
      const step = chartRange > 14 ? (narrow ? 7 : 5) : 1;
      if (i % step === 0 || i === days.length - 1) {
        const [, m, dd] = d.date.split('-');
        svg += `<text x="${round1(x + bw / 2)}" y="${H - 8}" text-anchor="middle" font-size="10.5" fill="${cMuted}">${Number(m)}/${Number(dd)}</text>`;
      }
    });
    $('#chart').innerHTML = svg;

    // 無障礙：文字描述 + 隱藏表格
    const sum = days.reduce((s, d) => s + d.hours, 0);
    $('#chartDesc').textContent = `近 ${chartRange} 天每日讀書時數長條圖，總計 ${round1(sum)} 小時，日均 ${round1(sum / chartRange)} 小時。`;
    $('#chartTable').innerHTML = '<caption>每日讀書時數</caption><tr><th>日期</th><th>時數</th></tr>' +
      days.map((d) => `<tr><td>${fmtDate(d.date)}</td><td>${round1(d.hours)} 小時</td></tr>`).join('');

    // 本週 / 上週
    const sumRange = (from, to) => {
      let s = 0;
      for (let i = from; i < to; i++) s += (store.data.days[addDays(today(), -i)] || {}).hours || 0;
      return s;
    };
    const thisWeek = sumRange(0, 7);
    const lastWeek = sumRange(7, 14);
    $('#statWeek').textContent = round1(thisWeek) + ' 小時';
    $('#statAvg').textContent = round1(thisWeek / 7) + ' 小時';

    const trend = $('#statTrend');
    const diff = round1(thisWeek - lastWeek);
    trend.classList.remove('trend-up', 'trend-down');
    if (lastWeek === 0 && thisWeek === 0) {
      trend.textContent = '—';
    } else if (diff > 0) {
      trend.textContent = `+${diff} 小時`;
      trend.classList.add('trend-up');
    } else if (diff < 0) {
      trend.textContent = `${diff} 小時`;
      trend.classList.add('trend-down');
    } else {
      trend.textContent = '持平';
    }
  }

  /* ---------- 科目分配 ---------- */
  function renderSubjects() {
    const totals = {};
    for (let i = 0; i < chartRange; i++) {
      const d = store.data.days[addDays(today(), -i)];
      if (!d) continue;
      const bs = d.bySubject || (d.hours > 0 ? { 其他: d.hours } : {});
      for (const [k, v] of Object.entries(bs)) totals[k] = round1((totals[k] || 0) + v);
    }
    const rows = Object.entries(totals).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
    const sum = rows.reduce((s, [, v]) => s + v, 0);

    $('#subjectRange').textContent = `近 ${chartRange} 天`;
    $('#subjectEmpty').hidden = rows.length > 0;
    $('#subjectBars').innerHTML = rows.map(([name, v]) => `
      <li class="subject-row">
        <span class="subject-name">${esc(name)}</span>
        <span class="subject-bar"><i style="width:${(v / rows[0][1]) * 100}%"></i></span>
        <span class="subject-val">${round1(v)} 小時<small>${Math.round((v / sum) * 100)}%</small></span>
      </li>`).join('');
  }

  /* ---------- 模擬考成績 ---------- */
  const EXAM_SUBJECTS = ['國文', '英文', '數A', '社會', '自然'];
  const examTotal = (e) => EXAM_SUBJECTS.reduce((s, k) => s + (Number(e.scores[k]) || 0), 0);

  function renderExams() {
    const list = store.data.exams.slice().sort((a, b) => a.date.localeCompare(b.date));
    $('#examEmpty').hidden = list.length > 0;

    $('#examList').innerHTML = list.slice().reverse().map((e) => `
      <li class="exam-item">
        <div class="exam-body">
          <p class="exam-name">${esc(e.name)}</p>
          <p class="exam-meta">${fmtDate(e.date)}・總級分 <b>${examTotal(e)}</b></p>
          <div class="exam-tags">${EXAM_SUBJECTS.map((k) =>
            e.scores[k] != null && e.scores[k] !== '' ? `<span class="tag">${k} ${e.scores[k]}</span>` : '').join('')}</div>
        </div>
        <button class="mi-del" type="button" data-exam-del="${e.id}" aria-label="刪除「${esc(e.name)}」">✕</button>
      </li>`).join('');

    drawExamChart(list);
  }

  function drawExamChart(list) {
    const svg = $('#examChart');
    const wrapW = Math.round(svg.parentElement?.clientWidth || 0);
    if (!wrapW || list.length === 0) { svg.innerHTML = ''; $('#examDesc').textContent = ''; return; }

    const W = Math.max(280, wrapW), H = 160;
    const padL = 30, padR = 10, padT = 12, padB = 24;
    const iw = W - padL - padR, ih = H - padT - padB;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    const max = 75;   // 五科滿級分
    const css = getComputedStyle(document.documentElement);
    const cPrimary = css.getPropertyValue('--primary').trim();
    const cBorder = css.getPropertyValue('--border').trim();
    const cMuted = css.getPropertyValue('--text-2').trim();

    let out = '';
    [0, 0.5, 1].forEach((f) => {
      const y = padT + ih - f * ih;
      out += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="${cBorder}" stroke-width="1"/>`;
      out += `<text x="${padL - 6}" y="${y + 4}" text-anchor="end" font-size="10.5" fill="${cMuted}">${Math.round(max * f)}</text>`;
    });

    const x = (i) => padL + (list.length === 1 ? iw / 2 : (i / (list.length - 1)) * iw);
    const y = (v) => padT + ih - (v / max) * ih;
    const pts = list.map((e, i) => `${round1(x(i))},${round1(y(examTotal(e)))}`).join(' ');

    if (list.length > 1) out += `<polyline points="${pts}" fill="none" stroke="${cPrimary}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`;
    list.forEach((e, i) => {
      out += `<circle cx="${round1(x(i))}" cy="${round1(y(examTotal(e)))}" r="4.5" fill="${cPrimary}"><title>${esc(e.name)}：${examTotal(e)} 級分</title></circle>`;
      if (i === 0 || i === list.length - 1 || list.length <= 4) {
        const [, m, dd] = e.date.split('-');
        out += `<text x="${round1(x(i))}" y="${H - 7}" text-anchor="middle" font-size="10" fill="${cMuted}">${Number(m)}/${Number(dd)}</text>`;
      }
    });
    svg.innerHTML = out;

    const totals = list.map(examTotal);
    $('#examDesc').textContent = `模擬考總級分趨勢：${list.map((e, i) => `${e.name} ${totals[i]} 級分`).join('，')}。`;
  }

  /* ---------- 獎勵 ---------- */
  function renderRewards() {
    const list = $('#rewardList');
    const bal = balance();
    const rs = store.data.rewards;
    $('#rewardEmpty').hidden = rs.length > 0;

    list.innerHTML = rs.map((r) => {
      const cost = Math.ceil(r.price / POINT_VALUE);
      const ready = !r.redeemedAt && bal >= cost;
      const pct = r.redeemedAt ? 100 : Math.min(100, (bal / cost) * 100);
      return `
        <li class="reward-item ${r.redeemedAt ? 'is-redeemed' : ready ? 'is-ready' : ''}">
          <div class="rw-body">
            <p class="rw-name">${esc(r.name)}</p>
            <p class="rw-cost">${cost} 點 · NT$${r.price}${r.redeemedAt ? ` · 已於 ${fmtDate(r.redeemedAt)} 兌換` : ` · 還差 ${Math.max(0, cost - bal)} 點`}</p>
            <div class="rw-bar"><div class="rw-bar-fill" style="width:${pct}%"></div></div>
          </div>
          ${r.redeemedAt
            ? `<button class="btn btn-ghost btn-sm" data-rw-undo="${r.id}">取消兌換</button>`
            : `<button class="btn btn-primary btn-sm" data-rw-redeem="${r.id}" ${ready ? '' : 'disabled'}>兌換</button>`}
          <button class="mi-del" data-rw-del="${r.id}" aria-label="刪除獎勵 ${esc(r.name)}">✕</button>
        </li>`;
    }).join('');
  }

  /* ---------- 錯題本 ---------- */
  let subjectFilter = '全部';
  let reasonFilter = new Set();
  let statusFilter = '全部';          // 全部 / 待重寫 / 未掌握 / 已掌握
  let searchTerm = '';
  let dueOnly = false;
  let todoOnly = false;
  let quizMode = false;
  const revealed = new Set();
  const expandedNotes = new Set();   // 展開了完整筆記的錯題         // 自測模式下已翻開答案的題目
  const thumbCache = new Map();
  const STATUSES = ['全部', '待重寫', '未掌握', '已掌握'];

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const isDue = (m) => !m.mastered && m.nextReviewAt && m.nextReviewAt <= today();

  /* 搜尋 + 多重篩選 */
  function filteredMistakes() {
    const q = searchTerm.trim().toLowerCase();
    return store.data.mistakes.filter((m) => {
      if (subjectFilter !== '全部' && m.subject !== subjectFilter) return false;
      if (reasonFilter.size && !(m.reasons || []).some((r) => reasonFilter.has(r))) return false;
      if (statusFilter === '待重寫' && !isDue(m)) return false;
      if (statusFilter === '未掌握' && m.mastered) return false;
      if (statusFilter === '已掌握' && !m.mastered) return false;
      if (dueOnly && !isDue(m)) return false;
      if (todoOnly && !needsSolution(m)) return false;
      if (q) {
        const hay = [m.summary, m.unit, m.answer, m.myError, m.notes, m.subject,
          ...(m.reasons || [])].filter(Boolean).join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  const activeFilterCount = () =>
    (subjectFilter !== '全部' ? 1 : 0) + reasonFilter.size + (statusFilter !== '全部' ? 1 : 0);

  const needsSolution = (m) => !m.mastered && !(m.answer || m.myError || m.notes);

  function renderMistakes() {
    const all = store.data.mistakes;
    const dueList = all.filter(isDue);
    $('#dueBanner').hidden = dueList.length === 0;
    $('#dueCount').textContent = dueList.length;

    // 只收錄題目卻沒寫訂正的，累積起來會讓錯題本變成一堆空殼
    const todo = all.filter(needsSolution).length;
    $('#todoBanner').hidden = todo === 0;
    $('#todoCount').textContent = todo;

    let list = filteredMistakes();

    // 待重寫的排最前，已掌握的排最後
    list.sort((a, b) => {
      const rank = (m) => m.mastered ? 2 : isDue(m) ? 0 : 1;
      return rank(a) - rank(b) || (b.createdAt || '').localeCompare(a.createdAt || '');
    });

    if (quizMode) {
      const answerable = list.filter((m) => m.answer || m.myError || m.notes);
      const done = answerable.filter((m) => revealed.has(m.id)).length;
      $('#quizProgress').textContent = answerable.length
        ? `已翻開 ${done} / ${answerable.length} 題・答案與錯誤原因都先遮起來了`
        : `這 ${list.length} 題還沒填訂正內容，先用「補充訂正」補上才有得測`;
    }

    $('#mistakeEmpty').hidden = all.length > 0;
    $('#mistakeList').innerHTML = list.map((m) => {
      const due = isDue(m);
      const stage = m.stage || 0;
      let dueText;
      if (m.mastered) dueText = '已掌握 · 完成四輪重寫';
      else if (due) dueText = `該重寫了（第 ${stage + 1} 輪）`;
      else dueText = `下次重寫：${fmtDate(m.nextReviewAt)}（第 ${stage + 1} 輪）`;

      const hasSolution = !!(m.answer || m.myError || m.notes);
      const open = !quizMode || revealed.has(m.id);

      // 自測模式下先藏起「錯誤原因」，那本身就是提示
      const showReasons = !quizMode || open;

      // 訂正內容統一成「標籤在上、內容在下」；筆記太長先收起來
      const longNotes = (m.notes || '').length > 120 || (m.notes || '').split('\n').length > 4;
      const notesOpen = expandedNotes.has(m.id);
      const solution = !hasSolution ? '' : open ? `
        <dl class="mi-solution">
          ${m.answer ? `<div class="sol-row"><dt>正確答案</dt><dd class="sol-ans">${esc(m.answer)}</dd></div>` : ''}
          ${m.myError ? `<div class="sol-row"><dt>我錯在哪</dt><dd>${esc(m.myError)}</dd></div>` : ''}
          ${m.notes ? `<div class="sol-row"><dt>訂正筆記</dt><dd class="sol-notes${longNotes && !notesOpen ? ' is-clamped' : ''}">${esc(m.notes)}</dd>
            ${longNotes ? `<button class="sol-more" type="button" data-notes-toggle="${m.id}" aria-expanded="${notesOpen}">${notesOpen ? '收起' : '展開完整筆記'}</button>` : ''}</div>` : ''}
        </dl>` : `
        <button class="btn btn-ghost btn-sm mi-reveal" data-reveal="${m.id}">想好了，看答案</button>`;

      return `
        <li class="mistake-item ${due ? 'is-due' : ''} ${m.mastered ? 'is-mastered' : ''}" data-id="${m.id}">
          <div class="mi-top">
            <div class="mi-head">
              <p class="mi-title">${esc(m.summary)}</p>
              <div class="mi-meta">
                <span class="tag tag-subject">${esc(m.subject)}</span>
                ${m.unit ? `<span class="tag">${esc(m.unit)}</span>` : ''}
                ${showReasons ? (m.reasons || []).map((r) => `<span class="tag">${esc(r)}</span>`).join('') : ''}
                ${hasSolution || m.mastered ? '' : '<span class="tag tag-todo">待訂正</span>'}
              </div>
            </div>
            ${m.imageId ? `<img class="mi-thumb" data-img="${m.imageId}" alt="題目圖片縮圖，點擊放大">` : ''}
            <button class="mi-del" data-mk-del="${m.id}" aria-label="刪除錯題">✕</button>
          </div>
          <div class="mi-body">
            ${solution}
            <p class="mi-due ${due ? 'due-now' : ''}">${dueText}${m.practice?.n
              ? `<span class="mi-prac">類題 ${m.practice.ok}/${m.practice.n}</span>` : ''}</p>
            ${m.mastered ? '' : `
            <div class="mi-review${due ? ' is-due' : ''}">
              <span class="mi-review-q">${due ? '重寫了嗎？' : '提早重寫'}</span>
              <button class="btn ${due ? 'btn-primary' : 'btn-ghost'} btn-sm" data-review-ok="${m.id}">答對了</button>
              <button class="btn btn-ghost btn-sm" data-review-no="${m.id}">還是錯</button>
            </div>
            <div class="mi-tools">
              <button class="mi-tool is-ai" data-mk-solve="${m.id}">✦ ${m.ai ? '看 AI 解析' : 'AI 解析'}</button>
              <button class="mi-tool is-ai" data-mk-practice="${m.id}">✦ 練類題</button>
              <button class="mi-tool${hasSolution ? '' : ' is-todo'}" data-mk-edit="${m.id}">${hasSolution ? '補充訂正' : '✎ 寫下訂正'}</button>
              <button class="mi-tool" data-mk-reflect="${m.id}">反思</button>
            </div>`}
          </div>
        </li>`;
    }).join('');

    // 縮圖非同步載入
    $$('#mistakeList .mi-thumb').forEach(async (img) => {
      const id = img.dataset.img;
      if (thumbCache.has(id)) { img.src = thumbCache.get(id); return; }
      try {
        const blob = await idb.get(id);
        if (blob) { const url = URL.createObjectURL(blob); thumbCache.set(id, url); img.src = url; }
        else img.remove();
      } catch { img.remove(); }
    });
  }

  /* ---------- 重要日程 ---------- */
  const AGENDA_KINDS = ['考試', '報名', '成績', '其他'];

  /* 以下取自內湖高中 115 學年度第 1 學期行事曆與模擬考日程表。
     民國 115 年 8 月～12 月為西元 2026 年，隔年 1、2 月為 2027 年。 */
  const SCHOOL_EVENTS = [
    { name: '第一學期開學日', date: '2026-08-31', kind: '其他' },
    { name: '高三第一次學測模擬考', date: '2026-09-02', kind: '考試' },
    { name: '高三多元入學家長說明會', date: '2026-09-18', kind: '其他' },
    { name: '全校第一次期中考', date: '2026-10-13', kind: '考試' },
    { name: '高中英語聽力測驗（第一次）', date: '2026-10-17', kind: '考試' },
    { name: '學測暨術科校內報名繳費開始', date: '2026-10-27', kind: '報名' },
    { name: '高三第二次學測模擬考', date: '2026-10-28', kind: '考試' },
    { name: '英聽（第二次）校內報名繳費', date: '2026-11-03', kind: '報名' },
    { name: '全校第二次期中考', date: '2026-12-02', kind: '考試' },
    { name: '高三第三次學測模擬考', date: '2026-12-08', kind: '考試' },
    { name: '高三申請入學入班說明會', date: '2026-12-10', kind: '其他' },
    { name: '高中英語聽力測驗（第二次）', date: '2026-12-12', kind: '考試' },
    { name: '高三第八節課輔結束', date: '2026-12-24', kind: '其他' },
    { name: '高三期末考', date: '2026-12-28', kind: '考試' },
    { name: '休業式', date: '2027-01-20', kind: '其他' },
    { name: '大學學科能力測驗', date: '2027-01-22', kind: '考試' },
    { name: '大學術科考試（音樂組）', date: '2027-01-26', kind: '考試' },
    { name: '大學術科考試（美術組）', date: '2027-01-29', kind: '考試' }
  ];

  /* 三次模擬考的節次表，取自模擬考日程表；學測節次取自大考中心 116 學測考試時間表。 */
  const GSAT_EXAM = {
    name: '大學學科能力測驗',
    note: '每節開考前 5 分鐘預備鈴，持應試有效證件正本入場；開考 20 分鐘後截止入場，60 分鐘後才可離場。',
    days: [
      { date: '2027-01-22', slots: [
        { time: '09:20–11:00', subject: '數學A' },
        { time: '12:50–14:40', subject: '自然' }
      ] },
      { date: '2027-01-23', slots: [
        { time: '09:20–11:00', subject: '英文' },
        { time: '12:50–14:20', subject: '國文（一）國綜' },
        { time: '15:20–16:50', subject: '國文（二）國寫' }
      ] },
      { date: '2027-01-24', slots: [
        { time: '09:20–11:00', subject: '數學B' },
        { time: '12:50–14:40', subject: '社會' }
      ] }
    ]
  };
  const EXAM_PLAN_SEED = [
    {
      name: '第一次學測模擬考',
      days: [
        { date: '2026-09-02', slots: [
          { time: '08:10–09:50', subject: '英文' },
          { time: '10:10–12:00', subject: '自然' },
          { time: '13:10–14:40', subject: '國語文綜合能力測驗' },
          { time: '15:10–16:00', subject: '英聽（彈性加考）' }
        ] },
        { date: '2026-09-03', slots: [
          { time: '08:10–09:50', subject: '數學' },
          { time: '10:10–12:00', subject: '社會' },
          { time: '13:10–14:40', subject: '國語文寫作能力測驗' }
        ] }
      ]
    },
    {
      name: '第二次學測模擬考',
      days: [
        { date: '2026-10-28', slots: [
          { time: '08:10–09:50', subject: '英文' },
          { time: '10:10–12:00', subject: '自然' },
          { time: '13:10–14:40', subject: '國語文綜合能力測驗' },
          { time: '15:00–16:40', subject: '數學B' }
        ] },
        { date: '2026-10-29', slots: [
          { time: '08:10–09:50', subject: '數學A' },
          { time: '10:10–12:00', subject: '社會' },
          { time: '13:10–14:40', subject: '國語文寫作能力測驗' }
        ] }
      ]
    },
    {
      name: '第三次學測模擬考',
      days: [
        { date: '2026-12-08', slots: [
          { time: '08:10–09:50', subject: '英文' },
          { time: '10:10–12:00', subject: '自然' },
          { time: '13:10–14:40', subject: '國語文綜合能力測驗' },
          { time: '15:00–16:40', subject: '數學B' }
        ] },
        { date: '2026-12-09', slots: [
          { time: '08:10–09:50', subject: '數學A' },
          { time: '10:10–12:00', subject: '社會' },
          { time: '13:10–14:40', subject: '國語文寫作能力測驗' }
        ] }
      ]
    },
    GSAT_EXAM
  ];

  /* 各次模擬考的考試範圍 */
  const EXAM_SCOPES = {
    '第一次學測模擬考': [
      ['國文', '第一～三冊'], ['英文', '第一～三冊'],
      ['數學A／B', '第一～二冊（不分卷）'],
      ['自然', '物理・化學・生物・地科（全）'],
      ['社會', '歷史、地理 第一～二冊；公民 社會政治＋法律']
    ],
    '第二次學測模擬考': [
      ['國文', '第一～四冊'], ['英文', '第一～四冊'],
      ['數學A', '第一～二冊＋數A第三冊'], ['數學B', '第一～二冊＋數B第三冊'],
      ['自然', '各科（全）＋探究與實作'],
      ['社會', '歷史、地理、公民 第一～三冊']
    ],
    '第三次學測模擬考': [
      ['國文', '第一～五冊'], ['英文', '第一～五冊'],
      ['數學A', '第一～二冊＋數A第三～四冊'], ['數學B', '第一～二冊＋數B第三～四冊'],
      ['自然', '各科（全）＋探究與實作'],
      ['社會', '歷史、地理、公民 第一～三冊（學測範圍）']
    ]
  };

  let showPastAgenda = false;
  let showPastPlan = false;

  function renderAgenda() {
    const list = store.data.events.slice().sort((a, b) => a.date.localeCompare(b.date));
    const t = today();
    const upcoming = list.filter((e) => e.date >= t);
    // 過去的預設收起；展開時最近過去的排在前面
    const past = list.filter((e) => e.date < t).reverse();

    $('#agendaEmpty').hidden = upcoming.length > 0;
    $('#agendaEmpty').textContent = list.length
      ? '接下來沒有安排的日程。'
      : '還沒有日程。帶入校內行事曆，或自己新增。';
    $('#agendaNext').textContent = upcoming.length
      ? `下一個：${upcoming[0].name}　${daysBetween(t, upcoming[0].date) === 0 ? '今天' : `${daysBetween(t, upcoming[0].date)} 天後`}`
      : '';

    const pastBtn = $('#agendaPastToggle');
    pastBtn.hidden = past.length === 0;
    pastBtn.textContent = showPastAgenda ? '收起已過去的日程' : `顯示已過去的 ${past.length} 項`;
    pastBtn.setAttribute('aria-expanded', String(showPastAgenda));

    const shown = showPastAgenda ? [...upcoming, ...past] : upcoming;
    $('#agendaList').innerHTML = shown.map((e, i) => {
      const d = daysBetween(t, e.date);
      const past = d < 0;
      const label = past ? '已過' : d === 0 ? '就是今天' : `還有 ${d} 天`;
      const divider = past && i === upcoming.length ? '<li class="agenda-divider" aria-hidden="true">已過去</li>' : '';
      return `${divider}
        <li class="agenda-item ${past ? 'is-past' : ''} ${d === 0 ? 'is-today' : ''} ${i === 0 && !past ? 'is-next' : ''}">
          <span class="ag-kind ag-${esc(e.kind)}">${esc(e.kind)}</span>
          <span class="ag-body">
            <span class="ag-name">${esc(e.name)}</span>
            <span class="ag-date">${fmtDate(e.date)}</span>
          </span>
          <span class="ag-left">${label}</span>
          <button class="mi-del" type="button" data-ag-del="${e.id}" aria-label="刪除「${esc(e.name)}」">✕</button>
        </li>`;
    }).join('');
  }

  function renderPlan() {
    const plan = store.data.examPlan;
    if (!plan.length) {
      $('#planDays').innerHTML = '<p class="plan-empty">還沒有考程。按上方按鈕帶入。</p>';
      return;
    }
    const t = today();
    const firstDate = (ex) => ex.days[0]?.date || '';
    const lastDate = (ex) => ex.days[ex.days.length - 1]?.date || '';
    const isOver = (ex) => lastDate(ex) && lastDate(ex) < t;
    const upcoming = plan.filter((ex) => !isOver(ex)).sort((a, b) => firstDate(a).localeCompare(firstDate(b)));
    const over = plan.filter(isOver).sort((a, b) => firstDate(b).localeCompare(firstDate(a)));
    const shown = showPastPlan ? [...upcoming, ...over] : upcoming;
    const toggle = over.length
      ? `<button class="link-btn past-toggle" type="button" id="planPastToggle" aria-expanded="${showPastPlan}">${
          showPastPlan ? '收起已考完的考試' : `顯示已考完的 ${over.length} 場`}</button>`
      : '';
    const none = upcoming.length ? '' : '<p class="plan-empty">接下來沒有排定的考試。</p>';
    $('#planDays').innerHTML = none + shown.map((ex) => {
      const first = firstDate(ex);
      const left = first ? daysBetween(t, first) : null;
      const past = isOver(ex);
      const scope = EXAM_SCOPES[ex.name];

      return `
        <article class="plan-exam ${past ? 'is-past' : ''}">
          <header class="plan-exam-head">
            <h3>${esc(ex.name)}</h3>
            <span class="plan-left">${
              left === null ? '' : past ? '已考完' : left <= 0 ? '考試中' : `還有 ${left} 天`}</span>
          </header>
          <div class="plan-day-grid">
            ${ex.days.map((d) => `
              <div class="plan-day">
                <p class="plan-h">${fmtDate(d.date)}</p>
                <ul class="plan-rows">${d.slots.map((sl) => sl.subject || sl.time ? `
                  <li class="plan-row">
                    <span class="plan-time">${esc(sl.time) || '—'}</span>
                    <span class="plan-subject">${esc(sl.subject)}</span>
                  </li>` : '').join('')}</ul>
              </div>`).join('')}
          </div>
          ${ex.note ? `<p class="plan-rule">${esc(ex.note)}</p>` : ''}
          ${scope ? `
            <details class="plan-scope">
              <summary>考試範圍</summary>
              <ul class="scope-rows">${scope.map(([s, r]) =>
                `<li><span class="scope-subject">${esc(s)}</span><span class="scope-range">${esc(r)}</span></li>`).join('')}</ul>
            </details>` : ''}
        </article>`;
    }).join('') + toggle;
  }

  function bindAgenda() {
    $('#agKind').innerHTML = AGENDA_KINDS.map((k) => `<option>${k}</option>`).join('');

    $('#agendaForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const name = $('#agName').value.trim();
      const date = $('#agDate').value;
      if (!name || !date) return;
      store.data.events.push({ id: uid(), name, date, kind: $('#agKind').value });
      $('#agendaForm').reset();
      save();
      toast(`已加入「${name}」`);
    });

    $('#agendaPastToggle').addEventListener('click', () => {
      showPastAgenda = !showPastAgenda;
      renderAgenda();
    });
    $('#planDays').addEventListener('click', (e) => {
      if (!e.target.closest('#planPastToggle')) return;
      showPastPlan = !showPastPlan;
      renderPlan();
    });

    $('#agendaList').addEventListener('click', (e) => {
      const b = e.target.closest('[data-ag-del]');
      if (!b) return;
      const ev = store.data.events.find((x) => x.id === b.dataset.agDel);
      if (ev && confirm(`刪除「${ev.name}」？`)) {
        store.data.events = store.data.events.filter((x) => x.id !== ev.id);
        save();
      }
    });

    $('#planSeed').addEventListener('click', () => {
      if (store.data.examPlan.length &&
          !confirm('這會覆蓋目前的考程表，確定嗎？')) return;
      store.data.examPlan = JSON.parse(JSON.stringify(EXAM_PLAN_SEED));
      save();
      renderPlan();
      toast('已帶入三次模擬考與學測的考程。');
    });

    $('#agendaSeed').addEventListener('click', () => {
      // 已存在同名同日的就跳過，重複按不會長出一堆重複項目
      const has = (e) => store.data.events.some((x) => x.name === e.name && x.date === e.date);
      const added = SCHOOL_EVENTS.filter((e) => !has(e));
      if (!added.length) { toast('行事曆的日程都已經在清單裡了。'); return; }
      added.forEach((e) => store.data.events.push({ ...e, id: uid() }));
      save();
      toast(`已加入 ${added.length} 筆校內行事曆日程。`);
    });

    renderPlan();
  }

  /* ---------- 弱點分析 ---------- */
  function renderWeak() {
    const ms = store.data.mistakes;
    $('#weakEmpty').hidden = ms.length > 0;
    $('#weakCount').textContent = ms.length ? `共 ${ms.length} 題` : '';

    const tally = (getKeys) => {
      const t = {};
      ms.forEach((m) => getKeys(m).forEach((k) => { if (k) t[k] = (t[k] || 0) + 1; }));
      return Object.entries(t).sort((a, b) => b[1] - a[1]).slice(0, 6);
    };

    const bars = (rows, unit) => {
      if (!rows.length) return '';
      const top = rows[0][1];
      return rows.map(([name, n]) => `
        <li class="subject-row">
          <span class="subject-name">${esc(name)}</span>
          <span class="subject-bar"><i style="width:${(n / top) * 100}%"></i></span>
          <span class="subject-val">${n} ${unit}</span>
        </li>`).join('');
    };

    // 單元沒填的題目，退而用科目統計，才不會全部落在「未填單元」
    $('#weakUnits').innerHTML = bars(tally((m) => [m.unit || m.subject]), '題');
    $('#weakReasons').innerHTML = bars(tally((m) => m.reasons || []), '次');
    $$('.weak-block').forEach((b) => { b.hidden = ms.length === 0; });
  }

  function renderQuote() {
    const [text, source, explain] = quoteOfDay(store.data.quoteOffset || 0);
    $('#quoteText').textContent = `「${text}」`;
    $('#quoteSource').textContent = source ? `— ${source}` : '';
    // 文言文才有解釋；白話的句子不需要
    $('#quoteExplain').hidden = !explain;
    $('#quoteExplain').open = false;
    $('#quoteExplainText').textContent = explain || '';
  }

  function renderAll() {
    store.day(today());   // 先讓今天的項目快照對齊目前設定，其餘渲染才算得對
    renderQuote();
    renderCountdown();
    renderCheckin();
    renderStreak();
    renderPoints();
    renderHeat();
    renderChart();
    renderSubjects();
    renderExams();
    renderWeak();
    renderAgenda();
    renderRewards();
    renderMistakes();
    renderAIPanel();
    renderPapers();
    renderTabDot();
    renderGlance();
    renderViewHead();
  }

  /* 今日概況與頁首標題 */
  function renderGlance() {
    const d = store.data.days[today()] || {};
    const due = store.data.mistakes.filter(isDue).length;
    $('#glHours').textContent = `${round1(d.hours || 0)} 小時`;
    $('#glStreak').textContent = `${streakCount()} 天`;
    $('#glPoints').textContent = `${balance()} 點`;
    $('#glDue').textContent = `${due} 題`;
    $('#glDueBtn').classList.toggle('is-hot', due > 0);
    const left = daysBetween(today(), store.data.examDate);
    $('#navDays').textContent = left >= 0 ? left : '—';
  }

  const VIEW_META = {
    today: '今日', papers: '題目', stats: '進度', mistakes: '錯題本', rewards: '獎勵', settings: '設定'
  };
  function renderViewHead() {
    const v = document.body.dataset.view || 'today';
    const wd = ['日', '一', '二', '三', '四', '五', '六'][new Date().getDay()];
    const mk = store.data.mistakes;
    const due = mk.filter(isDue).length;
    const sub = {
      today: `${fmtDate(today())}・週${wd}`,
      papers: '大考中心歷屆試題與自己的題本',
      stats: '讀書時數、模擬考與弱點',
      mistakes: mk.length ? `共 ${mk.length} 題${due ? `・今天該重寫 ${due} 題` : ''}` : '收錄錯題，AI 幫你解析與出類題',
      rewards: `點數餘額 ${balance()} 點`,
      settings: '打卡項目、顯示、備份'
    }[v];
    $('#viewTitle').textContent = VIEW_META[v] || '';
    $('#viewSub').textContent = sub || '學測戰情室';
    document.title = v === 'today' ? '學測戰情室' : `${VIEW_META[v]}・學測戰情室`;
  }

  /* ============================================================
     Events
     ============================================================ */

  function save(rerenderAll = true) {
    store.save();
    if (rerenderAll) renderAll();
  }

  /* 打卡 */
  function celebrate() {
    const card = $('.card-checkin');
    card.classList.remove('celebrate');
    void card.offsetWidth;
    card.classList.add('celebrate');
    toast(`全勤達成！今天 +${maxDayPoints()} 點，連續 ${streakCount()} 天 🔥`);
  }

  function bindCheckin() {
    // 委派：項目清單是動態產生的
    $('#taskList').addEventListener('change', (e) => {
      const input = e.target.closest('input[data-task]');
      if (!input) return;
      const d = store.day(today());
      const wasPerfect = isPerfect(d);
      d[input.dataset.task] = input.checked;
      save();
      if (!wasPerfect && isPerfect(d)) celebrate();
    });

    // 選科目
    $('#studySubjects').addEventListener('click', (e) => {
      const b = e.target.closest('[data-study-subj]');
      if (!b) return;
      store.data.subject = b.dataset.studySubj;
      store.save();
      renderCheckin();
    });

    // 加／減時間，並告訴使用者加到哪一科、現在總共多少
    $$('#hoursRow [data-step]').forEach((b) => b.addEventListener('click', () => {
      const step = parseFloat(b.dataset.step);
      const subj = store.data.subject;
      addHours(step);
      const d = store.day(today());
      const mins = Math.round(Math.abs(step) * 60);
      const amount = mins >= 60 && mins % 60 === 0 ? `${mins / 60} 小時` : `${mins} 分`;
      toast(`${subj} ${step > 0 ? '+' : '−'}${amount}・今天共 ${fmtHours(d.hours)}`);
    }));
  }

  /* 圖表區間切換 */
  function bindChart() {
    $$('.chart-toggle .seg-btn').forEach((b) => b.addEventListener('click', () => {
      chartRange = Number(b.dataset.range);
      $$('.chart-toggle .seg-btn').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      renderChart();
      renderSubjects();
    }));

    // 轉向或改變視窗大小時重畫，讓 viewBox 跟上新的容器寬度。
    // （分頁切換造成的顯示／隱藏由 setView 直接處理。）
    let resizeTimer;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(renderChart, 180);
    });
  }

  /* ---------- 兌換儀式：證書 + 紙屑 + 寄信 ---------- */
  let lastCert = null;

  function confetti() {
    if (reduceMotion) return;
    const colors = ['#C86D51', '#3A5A40', '#E8C48A', '#A85238', '#8FB496'];
    const box = document.createElement('div');
    box.className = 'confetti';
    for (let i = 0; i < 70; i++) {
      const p = document.createElement('i');
      p.style.left = Math.random() * 100 + 'vw';
      p.style.background = colors[i % colors.length];
      p.style.animationDuration = (2.4 + Math.random() * 1.9) + 's';
      p.style.animationDelay = (Math.random() * .7) + 's';
      p.style.opacity = .55 + Math.random() * .45;
      box.appendChild(p);
    }
    document.body.appendChild(box);
    setTimeout(() => box.remove(), 5200);
  }

  function showCertificate(reward) {
    const cost = Math.ceil(reward.price / POINT_VALUE);
    const streak = streakCount();
    const [qt, qs] = quoteOfDay(store.data.quoteOffset || 0);

    lastCert = {
      name: reward.name, cost, price: reward.price, streak,
      date: today(), quote: qt, quoteSource: qs,
      earned: totalEarned(), balance: balance()
    };

    $('#certName').textContent = reward.name;
    $('#certSub').textContent = `${fmtDate(today())}・這是你用 ${cost} 點讀書換來的`;
    $('#certCost').textContent = `${cost} 點`;
    $('#certCash').textContent = `NT$${reward.price}`;
    $('#certStreak').textContent = `${streak} 天`;
    $('#certQuote').textContent = qs ? `${qt}（${qs}）` : qt;

    $('#certDialog').showModal();
    confetti();
  }

  /* 證書內容（純文字 + HTML 兩種版本） */
  function certText(c) {
    return [
      '兌換證書',
      '',
      `獎勵：${c.name}`,
      `日期：${fmtDate(c.date)}`,
      `花費點數：${c.cost} 點（等值 NT$${c.price}）`,
      `連續全勤：${c.streak} 天`,
      `累積獲得：${c.earned} 點・兌換後餘額：${c.balance} 點`,
      '',
      c.quoteSource ? `「${c.quote}」— ${c.quoteSource}` : `「${c.quote}」`,
      '',
      '這不是買來的，是讀來的。',
      '— 學測戰情室'
    ].join('\n');
  }

  function certHtml(c) {
    return `<div style="font-family:'Noto Serif TC',Georgia,serif;background:#F9F6F0;padding:32px">
  <div style="max-width:520px;margin:0 auto;background:#FFFDF9;border:1px solid #E8E2D8;border-radius:20px;padding:36px 30px;text-align:center;color:#2B2825">
    <p style="font-size:12px;letter-spacing:.28em;color:#736E67;margin:0 0 14px">兌 換 證 書</p>
    <p style="font-size:30px;font-weight:700;margin:0;line-height:1.35">${esc(c.name)}</p>
    <p style="font-size:14px;color:#736E67;margin:12px 0 0">${fmtDate(c.date)}・這是你用 ${c.cost} 點讀書換來的</p>
    <table style="width:100%;margin:24px 0;border-top:1px solid #E8E2D8;border-bottom:1px solid #E8E2D8"><tr>
      <td style="padding:16px 0;text-align:center"><div style="font-size:12px;color:#736E67">花費點數</div><div style="font-size:21px;font-weight:700">${c.cost} 點</div></td>
      <td style="padding:16px 0;text-align:center"><div style="font-size:12px;color:#736E67">等值</div><div style="font-size:21px;font-weight:700">NT$${c.price}</div></td>
      <td style="padding:16px 0;text-align:center"><div style="font-size:12px;color:#736E67">連續全勤</div><div style="font-size:21px;font-weight:700">${c.streak} 天</div></td>
    </tr></table>
    <p style="font-size:15px;line-height:1.8;color:#736E67;margin:0">${esc(c.quote)}${c.quoteSource ? `<br><span style="font-size:13px">— ${esc(c.quoteSource)}</span>` : ''}</p>
    <p style="margin:26px 0 0;font-size:15px;color:#A85238;font-weight:700">這不是買來的，是讀來的。</p>
    <p style="margin:6px 0 0;font-size:12px;color:#736E67">學測戰情室</p>
  </div>
</div>`;
  }

  /* 寄出：優先用已登入的 Gmail，否則退回 mailto 讓使用者按送出 */
  async function mailCertificate() {
    if (!lastCert) return;
    const to = (store.data.email || '').trim();
    if (!to) { $('#mailInput').value = ''; $('#mailDialog').showModal(); return; }

    const subject = `兌換證書：${lastCert.name}`;

    if (window.googleAuth?.isSignedIn?.() || window.googleAuth?.hasGrant?.()) {
      try {
        await window.googleAuth.sendMail(to, subject, certHtml(lastCert));
        toast(`證書已寄到 ${to}`);
        return;
      } catch (err) {
        console.error(err);
        toast('Gmail 寄送失敗，改用郵件軟體開啟。');
      }
    }
    // 沒接 Gmail 就開啟郵件軟體，內容已填好，按送出即可
    const href = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(certText(lastCert))}`;
    window.location.href = href;
    toast('已開啟郵件軟體，按「送出」就寄到你的信箱。');
  }

  function bindCertificate() {
    $('#certMail').addEventListener('click', mailCertificate);
    $('#mailSave').addEventListener('click', () => {
      const v = $('#mailInput').value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) { toast('信箱格式看起來不太對'); return; }
      store.data.email = v;
      store.save();
      $('#mailDialog').close();
      mailCertificate();
    });
    $('#quoteNext').addEventListener('click', () => {
      store.data.quoteOffset = ((store.data.quoteOffset || 0) + 1) % QUOTES.length;
      store.save();
      renderQuote();
    });
  }

  /* 模擬考 */
  function bindExams() {
    $('#examScores').innerHTML = EXAM_SUBJECTS.map((s) => `
      <label class="exam-score">
        <span>${s}</span>
        <input type="number" data-subject="${s}" min="0" max="15" step="1" inputmode="numeric" placeholder="－">
      </label>`).join('');

    $('#examForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const name = $('#examName').value.trim();
      if (!name) return;
      const scores = {};
      let any = false;
      $$('#examScores input').forEach((i) => {
        const v = i.value.trim();
        if (v !== '') { scores[i.dataset.subject] = Math.max(0, Math.min(15, parseInt(v, 10) || 0)); any = true; }
      });
      if (!any) { toast('至少填一科的級分'); return; }

      store.data.exams.push({ id: uid(), name, date: today(), scores });
      $('#examForm').reset();
      save();
      toast(`已記錄「${name}」，總級分 ${Object.values(scores).reduce((s, v) => s + v, 0)}`);
    });

    $('#examList').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-exam-del]');
      if (!btn) return;
      const ex = store.data.exams.find((x) => x.id === btn.dataset.examDel);
      if (ex && confirm(`刪除「${ex.name}」的成績紀錄？`)) {
        store.data.exams = store.data.exams.filter((x) => x.id !== ex.id);
        save();
      }
    });
  }

  /* 獎勵 */
  function bindRewards() {
    $('#rewardForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const name = $('#rewardName').value.trim();
      const price = parseInt($('#rewardPrice').value, 10);
      if (!name || !(price > 0)) return;
      store.data.rewards.push({ id: uid(), name, price, redeemedAt: null });
      $('#rewardForm').reset();
      save();
      toast(`已加入「${name}」，需要 ${Math.ceil(price / POINT_VALUE)} 點`);
    });

    $('#rewardList').addEventListener('click', (e) => {
      const redeem = e.target.closest('[data-rw-redeem]');
      const undo = e.target.closest('[data-rw-undo]');
      const del = e.target.closest('[data-rw-del]');
      if (redeem) {
        const r = store.data.rewards.find((x) => x.id === redeem.dataset.rwRedeem);
        if (!r) return;
        r.redeemedAt = today();
        save();
        showCertificate(r);
      } else if (undo) {
        const r = store.data.rewards.find((x) => x.id === undo.dataset.rwUndo);
        if (r) { r.redeemedAt = null; save(); }
      } else if (del) {
        const r = store.data.rewards.find((x) => x.id === del.dataset.rwDel);
        if (r && confirm(`確定要刪除「${r.name}」？`)) {
          store.data.rewards = store.data.rewards.filter((x) => x.id !== r.id);
          save();
        }
      }
    });
  }

  /* 錯題 */
  let pendingImage = null;   // { blob, url }

  function bindMistakes() {
    // 科目下拉 + 篩選
    $('#mkSubject').innerHTML = SUBJECTS.map((s) => `<option>${s}</option>`).join('');
    $('#subjectFilter').innerHTML = ['全部', ...SUBJECTS]
      .map((s) => `<button class="chip" type="button" data-subject="${s}" aria-pressed="${s === '全部'}">${s}</button>`).join('');
    $('#reasonChips').innerHTML = REASONS
      .map((r) => `<button class="chip" type="button" data-reason="${r}" aria-pressed="false">${r}</button>`).join('');

    $('#reasonFilter').innerHTML = REASONS
      .map((r) => `<button class="chip" type="button" data-rfilter="${r}" aria-pressed="false">${r}</button>`).join('');
    $('#statusFilter').innerHTML = STATUSES
      .map((s) => `<button class="chip" type="button" data-status="${s}" aria-pressed="${s === '全部'}">${s}</button>`).join('');

    const refreshFilterUI = () => {
      const n = activeFilterCount();
      $('#filterCount').hidden = n === 0;
      $('#filterCount').textContent = n;
      renderMistakes();
    };

    $('#subjectFilter').addEventListener('click', (e) => {
      const b = e.target.closest('[data-subject]');
      if (!b) return;
      subjectFilter = b.dataset.subject;
      $$('#subjectFilter .chip').forEach((c) => c.setAttribute('aria-pressed', String(c === b)));
      refreshFilterUI();
    });

    $('#reasonFilter').addEventListener('click', (e) => {
      const b = e.target.closest('[data-rfilter]');
      if (!b) return;
      const r = b.dataset.rfilter;
      if (reasonFilter.has(r)) reasonFilter.delete(r); else reasonFilter.add(r);
      b.setAttribute('aria-pressed', String(reasonFilter.has(r)));
      refreshFilterUI();
    });

    $('#statusFilter').addEventListener('click', (e) => {
      const b = e.target.closest('[data-status]');
      if (!b) return;
      statusFilter = b.dataset.status;
      $$('#statusFilter .chip').forEach((c) => c.setAttribute('aria-pressed', String(c === b)));
      refreshFilterUI();
    });

    $('#filterToggle').addEventListener('click', () => {
      const panel = $('#filterPanel');
      panel.hidden = !panel.hidden;
      $('#filterToggle').setAttribute('aria-expanded', String(!panel.hidden));
    });

    $('#filterClear').addEventListener('click', () => {
      subjectFilter = '全部';
      reasonFilter.clear();
      statusFilter = '全部';
      $$('#subjectFilter .chip').forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.subject === '全部')));
      $$('#reasonFilter .chip').forEach((c) => c.setAttribute('aria-pressed', 'false'));
      $$('#statusFilter .chip').forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.status === '全部')));
      refreshFilterUI();
    });

    let searchTimer;
    $('#mkSearch').addEventListener('input', (e) => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => { searchTerm = e.target.value; renderMistakes(); }, 180);
    });

    const setQuizMode = (on) => {
      quizMode = on;
      revealed.clear();
      $('#quizToggle').setAttribute('aria-pressed', String(on));
      $('#quizToggle').textContent = on ? '自測中' : '自測模式';
      $('.card-mistakes').classList.toggle('is-quiz', on);
      $('#quizBanner').hidden = !on;
      renderMistakes();
      toast(on ? '自測模式：先自己想過再看答案。' : '已離開自測模式。');
    };

    $('#quizToggle').addEventListener('click', () => setQuizMode(!quizMode));
    $('#quizExit').addEventListener('click', () => setQuizMode(false));

    $('#reasonChips').addEventListener('click', (e) => {
      const b = e.target.closest('[data-reason]');
      if (!b) return;
      b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') === 'true' ? 'false' : 'true');
    });

    // 圖片：選擇 / 拖曳 / 貼上
    const input = $('#imageInput');
    const drop = $('#imageDrop');
    $('#imagePick').addEventListener('click', () => input.click());
    input.addEventListener('change', () => input.files[0] && setImage(input.files[0]));
    $('#imageClear').addEventListener('click', clearImage);

    ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => {
      e.preventDefault(); drop.classList.add('is-over');
    }));
    ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => {
      e.preventDefault(); drop.classList.remove('is-over');
    }));
    drop.addEventListener('drop', (e) => {
      const f = e.dataTransfer.files[0];
      if (f && f.type.startsWith('image/')) setImage(f);
    });
    $('#mkAddOpen').addEventListener('click', () => {
      $('#mkAddDialog').showModal();
      if (window.matchMedia('(hover: hover)').matches) $('#mkSummary').focus();
    });
    document.addEventListener('paste', (e) => {
      const item = Array.from(e.clipboardData?.items || []).find((i) => i.type.startsWith('image/'));
      if (!item) return;
      const dlg = $('#mkAddDialog');
      if (!dlg.open) {
        if (document.body.dataset.view !== 'mistakes' || document.querySelector('dialog[open]')) return;
        dlg.showModal();
      }
      setImage(item.getAsFile()); toast('已貼上圖片');
    });

    // 收錄
    $('#mistakeForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const summary = $('#mkSummary').value.trim();
      if (!summary) return;

      let imageId = null;
      if (pendingImage) {
        imageId = uid();
        try {
          await idb.put(imageId, pendingImage.blob);
        } catch (err) {
          console.error(err);
          toast('圖片儲存失敗，這題先以文字收錄。');
          imageId = null;
        }
      }

      store.data.mistakes.push({
        id: uid(),
        summary,
        subject: $('#mkSubject').value,
        unit: $('#mkUnit').value.trim(),
        reasons: $$('#reasonChips .chip[aria-pressed="true"]').map((c) => c.dataset.reason),
        answer: $('#mkAnswer').value.trim(),
        myError: $('#mkMyError').value.trim(),
        notes: $('#mkNotes').value.trim(),
        createdAt: today(),
        imageId,
        stage: 0,
        nextReviewAt: addDays(today(), REVIEW_STEPS[0]),
        mastered: false
      });

      // 自動帶勾對應的打卡項目（若使用者沒刪掉的話）
      const d = store.day(today());
      const wasPerfect = isPerfect(d);
      const fixId = autoTaskId('mistake');
      if (fixId) d[fixId] = true;

      $('#mkAddDialog').close();
      $('#mistakeForm').reset();
      $$('#reasonChips .chip').forEach((c) => c.setAttribute('aria-pressed', 'false'));
      $('.mk-more').open = false;
      clearImage();
      save();
      toast(isPerfect(d) && !wasPerfect
        ? `收錄完成，順手達成全勤 +${maxDayPoints()} 點 🔥`
        : `已收錄，${REVIEW_STEPS[0]} 天後提醒你重寫。`);
    });

    // 重寫 / 刪除 / 放大
    $('#mistakeList').addEventListener('click', async (e) => {
      const ok = e.target.closest('[data-review-ok]');
      const no = e.target.closest('[data-review-no]');
      const del = e.target.closest('[data-mk-del]');
      const thumb = e.target.closest('.mi-thumb');
      const reveal = e.target.closest('[data-reveal]');
      const edit = e.target.closest('[data-mk-edit]');

      if (reveal) { revealed.add(reveal.dataset.reveal); renderMistakes(); return; }
      const more = e.target.closest('[data-notes-toggle]');
      if (more) {
        const id = more.dataset.notesToggle;
        if (expandedNotes.has(id)) expandedNotes.delete(id); else expandedNotes.add(id);
        renderMistakes();
        return;
      }
      if (edit) { openEditDialog(edit.dataset.mkEdit); return; }
      const reflect = e.target.closest('[data-mk-reflect]');
      if (reflect) { openReflect(reflect.dataset.mkReflect); return; }
      const solve = e.target.closest('[data-mk-solve]');
      if (solve) { openSolve(solve.dataset.mkSolve); return; }
      const prac = e.target.closest('[data-mk-practice]');
      if (prac) { startPractice(prac.dataset.mkPractice); return; }

      if (ok || no) {
        const id = (ok || no).dataset.reviewOk || (ok || no).dataset.reviewNo;
        const m = store.data.mistakes.find((x) => x.id === id);
        if (!m) return;
        if (ok) {
          m.stage = (m.stage || 0) + 1;
          if (m.stage >= REVIEW_STEPS.length) {
            m.mastered = true;
            m.nextReviewAt = null;
            toast('這題四輪都過了，標記為已掌握 ✓');
          } else {
            m.nextReviewAt = addDays(today(), REVIEW_STEPS[m.stage]);
            toast(`答對！${REVIEW_STEPS[m.stage]} 天後再確認一次。`);
          }
        } else {
          m.stage = Math.max(0, (m.stage || 0) - 1);
          m.nextReviewAt = addDays(today(), REVIEW_STEPS[m.stage]);
          toast(`沒關係，${REVIEW_STEPS[m.stage]} 天後再來一次。`);
        }
        save();
      } else if (del) {
        const m = store.data.mistakes.find((x) => x.id === del.dataset.mkDel);
        if (m && confirm('確定要刪除這題？')) {
          if (m.imageId) { idb.del(m.imageId).catch(() => {}); thumbCache.delete(m.imageId); }
          store.data.mistakes = store.data.mistakes.filter((x) => x.id !== m.id);
          save();
        }
      } else if (thumb) {
        $('#lightboxImg').src = thumb.src;
        $('#lightbox').showModal();
      }
    });

    $('#printBtn').addEventListener('click', buildPrintSheet);

    $('#todoJump').addEventListener('click', () => {
      todoOnly = !todoOnly;
      if (todoOnly) dueOnly = false;
      $('#todoJump').textContent = todoOnly ? '顯示全部' : '只看待訂正';
      $('#dueJump').textContent = '只看待重寫';
      renderMistakes();
    });

    $('#dueJump').addEventListener('click', () => {
      dueOnly = !dueOnly;
      if (dueOnly) todoOnly = false;
      $('#dueJump').textContent = dueOnly ? '顯示全部' : '只看待重寫';
      $('#todoJump').textContent = '只看待訂正';
      renderMistakes();
    });
  }

  /* ---------- AI（透過 /api/ai 代理，金鑰在伺服器端） ---------- */
  /* AI 模型：伺服器回報哪些有設定金鑰，沒設定的在選單裡停用 */
  const AI_ENGINES = [
    { id: 'flash', label: 'Gemini Flash', note: '快' },
    { id: 'pro', label: 'Gemini Pro', note: '解題較準・較慢' },
    { id: 'claude', label: 'Claude', note: '最強・需另設金鑰' }
  ];
  let aiReady = null;              // { flash: true, ... }；還沒問到前是 null

  const engineLabel = (id) => (AI_ENGINES.find((e) => e.id === id) || AI_ENGINES[0]).label;
  const currentEngine = () => {
    const want = store.data.aiEngine || 'flash';
    if (!aiReady || aiReady[want]) return want;
    return AI_ENGINES.find((e) => aiReady[e.id])?.id || want;
  };

  function renderEngine() {
    const sel = $('#aiEngine');
    if (!sel) return;
    const cur = currentEngine();
    sel.innerHTML = AI_ENGINES.map((e) => {
      const off = aiReady && !aiReady[e.id];
      return `<option value="${e.id}" ${e.id === cur ? 'selected' : ''} ${off ? 'disabled' : ''}>${e.label}（${off ? '未設定' : e.note}）</option>`;
    }).join('');
    $$('[data-engine-chip]').forEach((el) => { el.textContent = engineLabel(cur); });
  }

  async function loadEngines() {
    try {
      const res = await fetch('/api/ai', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      aiReady = Object.fromEntries(Object.entries(data.engines || {}).map(([k, v]) => [k, !!v.ready]));
    } catch { /* 離線時維持原選擇 */ }
    renderEngine();
  }

  async function callAI(payload) {
    const res = await fetch('/api/ai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, engine: currentEngine() })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `伺服器回應 ${res.status}`);
    return data;
  }

  const blobToBase64 = async (blob) => (await blobToDataURL(blob)).split(',')[1];

  /* 讀題自動填表 */
  async function aiExtract() {
    if (!pendingImage) { toast('請先選一張題目圖片。'); return; }
    const btn = $('#aiExtract');
    btn.disabled = true;
    const label = btn.textContent;
    btn.textContent = '辨識中…';
    try {
      const out = await callAI({
        mode: 'extract',
        image: await blobToBase64(pendingImage.blob),
        mimeType: 'image/jpeg'
      });
      if (out.summary) $('#mkSummary').value = out.summary;
      if (out.subject && SUBJECTS.includes(out.subject)) $('#mkSubject').value = out.subject;
      if (out.unit) $('#mkUnit').value = out.unit;

      // AI 只讀題目，答案與訂正要自己寫 —— 展開欄位提醒，不然會收錄一題空殼
      $('.mk-more').open = true;
      $('#mkAnswer').focus();
      toast('題目讀好了。答案和訂正自己寫，那才是有效的訂正。');
    } catch (e) {
      console.error(e);
      toast('AI 辨識失敗：' + e.message);
    } finally {
      btn.disabled = false;
      btn.textContent = label;
    }
  }

  /* 反思引導：先自己寫，AI 只評一次 */
  let reflectingId = null;

  function openReflect(id) {
    const m = store.data.mistakes.find((x) => x.id === id);
    if (!m) return;
    reflectingId = id;
    $('#reflectQ').textContent = m.summary;
    $('#reflectInput').value = m.myError || '';
    $('#reflectResult').hidden = true;
    $('#reflectSend').disabled = false;
    $('#reflectSend').textContent = '送出，看看我抓對了沒';
    $('#reflectDialog').showModal();
  }

  function bindReflect() {
    $('#aiExtract').addEventListener('click', aiExtract);

    $('#reflectSend').addEventListener('click', async () => {
      const m = store.data.mistakes.find((x) => x.id === reflectingId);
      const myError = $('#reflectInput').value.trim();
      if (!m || !myError) { toast('先寫下你覺得錯在哪。'); return; }

      const btn = $('#reflectSend');
      btn.disabled = true;
      btn.textContent = '思考中…';
      try {
        const out = await callAI({
          mode: 'reflect',
          question: m.summary,
          subject: m.subject,
          myError
        });

        $('#reflectVerdict').textContent = out.verdict || '';
        $('#reflectVerdict').className = 'reflect-verdict v-' +
          (out.verdict === '準確' ? 'ok' : out.verdict === '部分正確' ? 'mid' : 'no');
        $('#reflectFeedback').textContent = out.feedback || '';
        $('#reflectResult').hidden = false;
        btn.textContent = '已回饋';

        // 把自我診斷存進錯題，AI 判定的錯誤類型也一併補上
        m.myError = myError;
        if (Array.isArray(out.reasons) && out.reasons.length) {
          m.reasons = [...new Set([...(m.reasons || []), ...out.reasons])];
        }
        save();
      } catch (e) {
        console.error(e);
        toast('AI 回饋失敗：' + e.message);
        btn.disabled = false;
        btn.textContent = '再試一次';
      }
    });
  }

  /* ---------- AI 解題＋錯點分析 ----------
     先給「錯在哪」與關鍵觀念，完整解法要再按一下才展開，留一次自己重算的機會。
     結果存在錯題上（m.ai），之後打開不用再等、也不重複花額度。 */
  const findMistake = (id) => store.data.mistakes.find((x) => x.id === id);

  async function mistakeImage(m) {
    if (!m.imageId) return null;
    try {
      const blob = await idb.get(m.imageId);
      return blob ? await blobToBase64(blob) : null;
    } catch { return null; }
  }

  let solvingId = null;

  function showSolve(out) {
    $('#solveMistake').textContent = out.mistake || '';
    $('#solveConcept').textContent = out.concept || '';
    $('#solveSteps').innerHTML = (out.steps || []).map((x) => `<li>${esc(x)}</li>`).join('');
    $('#solveAns').textContent = out.answer || '';
    $('#solveTip').textContent = out.tip || '';
    $('#solveWarn').textContent = out.confidence === '低'
      ? 'AI 對這題沒什麼把握（可能是圖片不清楚或資訊不足），請和官方詳解對照。'
      : 'AI 也會算錯，和詳解對不上時以詳解為準。';
    $('#solveFull').hidden = true;
    $('#solveReveal').hidden = false;
    $('#solveOut').hidden = false;
    $('#solveGo').hidden = true;
    $('#solveRedo').hidden = false;
    $('#solveSave').hidden = false;
  }

  async function openSolve(id) {
    const m = findMistake(id);
    if (!m) return;
    solvingId = id;
    $('#solveQ').textContent = `${m.subject}${m.unit ? `・${m.unit}` : ''}　${m.summary}`;
    $('#solveMine').value = m.myAnswer || '';
    $('#solveOut').hidden = true;
    $('#solveGo').hidden = false;
    $('#solveGo').disabled = false;
    $('#solveGo').textContent = '請 AI 解題';
    $('#solveRedo').hidden = true;
    $('#solveSave').hidden = true;
    const img = $('#solveImg');
    img.hidden = true;
    img.removeAttribute('src');
    if (m.ai) showSolve(m.ai);
    $('#solveDialog').showModal();
    if (m.imageId) {
      let url = thumbCache.get(m.imageId);
      if (!url) {
        const blob = await idb.get(m.imageId).catch(() => null);
        if (blob) { url = URL.createObjectURL(blob); thumbCache.set(m.imageId, url); }
      }
      if (url && solvingId === id) { img.src = url; img.hidden = false; }
    }
  }

  async function runSolve() {
    const m = findMistake(solvingId);
    if (!m) return;
    const btns = ['#solveGo', '#solveRedo'].map((s) => $(s));
    btns.forEach((b) => { b.disabled = true; });
    const go = $('#solveGo');
    go.hidden = false;
    go.textContent = '解題中…（約 10～30 秒）';
    $('#solveOut').hidden = true;
    const id = m.id;
    try {
      const myAnswer = $('#solveMine').value.trim();
      const out = await callAI({
        mode: 'solve',
        question: m.summary, subject: m.subject, unit: m.unit,
        answer: m.answer, myError: m.myError, myAnswer,
        image: await mistakeImage(m), mimeType: 'image/jpeg'
      });
      m.myAnswer = myAnswer;
      m.ai = { ...out, at: new Date().toISOString() };
      save();
      if (solvingId === id && $('#solveDialog').open) showSolve(m.ai);
    } catch (e) {
      console.error(e);
      toast('AI 解題失敗：' + e.message);
      go.textContent = '再試一次';
      if (m.ai) showSolve(m.ai);
    } finally {
      btns.forEach((b) => { b.disabled = false; });
    }
  }

  // 把 AI 的解析寫進訂正欄位：已經自己寫的不覆蓋，筆記用附加的
  function saveSolve() {
    const m = findMistake(solvingId);
    if (!m?.ai) return;
    const a = m.ai;
    if (!m.answer && a.answer) m.answer = a.answer.slice(0, 120);
    if (!m.myError && a.mistake) m.myError = a.mistake.slice(0, 120);
    const block = ['【AI 解法】', ...(a.steps || []).map((x, i) => `${i + 1}. ${x}`),
      a.concept ? `觀念：${a.concept}` : '', a.tip ? `注意：${a.tip}` : ''].filter(Boolean).join('\n');
    if (!(m.notes || '').includes('【AI 解法】')) m.notes = [m.notes, block].filter(Boolean).join('\n\n').slice(0, 1500);
    if (Array.isArray(a.reasons) && a.reasons.length) {
      m.reasons = [...new Set([...(m.reasons || []), ...a.reasons])];
    }
    save();
    toast('已存進訂正。重寫時記得蓋住答案自己算一次。');
    $('#solveDialog').close();
  }

  /* AI 助手區塊：統計＋最該處理的下一題 */
  function nextToSolve() {
    const open = store.data.mistakes.filter((m) => !m.mastered && !m.ai);
    return open.sort((a, b) => (isDue(b) - isDue(a)) ||
      (b.createdAt || '').localeCompare(a.createdAt || ''))[0] || null;
  }

  function renderAIPanel() {
    const all = store.data.mistakes;
    const open = all.filter((m) => !m.mastered);
    const due = all.filter(isDue).length;
    const noAI = open.filter((m) => !m.ai).length;
    const p = all.reduce((acc, m) => ({ n: acc.n + (m.practice?.n || 0), ok: acc.ok + (m.practice?.ok || 0) }), { n: 0, ok: 0 });
    const parts = [];
    if (due) parts.push(`${due} 題該重寫`);
    if (noAI) parts.push(`${noAI} 題還沒 AI 解析`);
    if (p.n) parts.push(`類題答對率 ${Math.round(p.ok / p.n * 100)}%`);
    $('#aiPanelSub').textContent = !all.length
      ? '收錄錯題後，AI 會幫你解題、找錯點、出類題。'
      : !open.length ? '錯題都已掌握，太強了。' : parts.join('・') || `${open.length} 題練習中`;
    $('#practiceStart').disabled = !open.length;
    $('#aiSolveNext').disabled = !nextToSolve();
    renderEngine();
  }

  function bindSolve() {
    $('#aiEngine').addEventListener('change', (e) => {
      store.data.aiEngine = e.target.value;
      save(false);
      renderEngine();
      toast(`之後的 AI 解析與練習改用 ${engineLabel(e.target.value)}`);
    });
    $('#aiSolveNext').addEventListener('click', () => {
      const m = nextToSolve();
      if (m) openSolve(m.id);
    });
    loadEngines();
    $('#solveGo').addEventListener('click', runSolve);
    $('#solveRedo').addEventListener('click', runSolve);
    $('#solveSave').addEventListener('click', saveSolve);
    $('#solveReveal').addEventListener('click', () => {
      $('#solveFull').hidden = false;
      $('#solveReveal').hidden = true;
    });
  }

  /* ---------- 錯題練習 ----------
     從錯題挑出最該練的（該重寫的、類題答對率低的優先），
     每題請 AI 依同一個觀念出一題新的選擇題。下一題在作答時就先在背景出好。 */
  const PRACTICE_SIZE = 5;
  const prac = { token: 0, items: [], i: 0, ok: 0, results: [], history: new Map() };

  function practicePool() {
    const rate = (m) => (m.practice?.n ? m.practice.ok / m.practice.n : -1);
    let pool = filteredMistakes().filter((m) => !m.mastered);
    if (!pool.length) pool = store.data.mistakes.filter((m) => !m.mastered);
    return pool.sort((a, b) =>
      (isDue(b) - isDue(a)) ||
      (rate(a) - rate(b)) ||
      (a.practice?.last || '').localeCompare(b.practice?.last || ''))
      .slice(0, PRACTICE_SIZE);
  }

  async function genPractice(m, token) {
    const avoid = prac.history.get(m.id) || [];
    const out = await callAI({
      mode: 'practice',
      question: m.summary, subject: m.subject, unit: m.unit,
      answer: m.answer, notes: m.notes, myError: m.myError, avoid,
      image: await mistakeImage(m), mimeType: 'image/jpeg'
    });
    if (token === prac.token) prac.history.set(m.id, [...avoid, out.question]);
    return out;
  }

  // 依序產生；第 i 題出好之後才開始出第 i+1 題，同一題的「不要重複」清單才完整
  function ensureGen(i) {
    const it = prac.items[i];
    if (!it || it.p) return;
    const token = prac.token;
    const prev = i > 0 ? prac.items[i - 1].p.catch(() => {}) : Promise.resolve();
    it.p = prev.then(() => genPractice(it.m, token));
    it.p.catch(() => {});
  }

  function startPractice(singleId) {
    let ms;
    if (singleId) {
      const m = findMistake(singleId);
      if (!m) return;
      ms = [m, m, m];
    } else {
      ms = practicePool();
      if (!ms.length) { toast('還沒有未掌握的錯題可以練習。'); return; }
    }
    prac.token++;
    Object.assign(prac, { items: ms.map((m) => ({ m, p: null })), i: 0, ok: 0, results: [], done: false });
    prac.history = new Map();
    $('#pracTitle').textContent = singleId ? '練類題' : '錯題練習';
    $('#pracSummary').hidden = true;
    $('#practiceDialog').showModal();
    showPractice();
  }

  async function showPractice() {
    const token = prac.token;
    const it = prac.items[prac.i];
    $('#pracProgress').textContent = `第 ${prac.i + 1} / ${prac.items.length} 題`;
    $('#pracFrom').textContent = `來自錯題：${it.m.subject}・${it.m.summary}`;
    $('#pracBody').hidden = true;
    $('#pracExp').hidden = true;
    $('#pracNext').disabled = true;
    $('#pracNext').textContent = prac.i + 1 < prac.items.length ? '下一題' : '看結果';
    $('#pracSkip').disabled = true;
    const msg = $('#pracMsg');
    msg.hidden = false;
    msg.textContent = 'AI 正在出題…';
    ensureGen(prac.i);
    let q;
    try {
      q = await it.p;
    } catch (e) {
      if (token !== prac.token) return;
      console.error(e);
      msg.textContent = `出題失敗：${e.message}`;
      it.p = null;
      $('#pracSkip').disabled = false;
      $('#pracSkip').textContent = '重試';
      return;
    }
    if (token !== prac.token) return;
    it.q = q;
    msg.hidden = true;
    $('#pracSkip').disabled = false;
    $('#pracSkip').textContent = '換一題';
    $('#pracConcept').textContent = q.concept ? `練習觀念：${q.concept}` : '';
    $('#pracQ').textContent = q.question;
    $('#pracOpts').innerHTML = q.options.map((o, k) =>
      `<li><button class="prac-opt" type="button" data-opt="${k}"><b>(${'ABCDE'[k] || k + 1})</b><span>${esc(o)}</span></button></li>`).join('');
    $('#pracBody').hidden = false;
    $('#practiceDialog .ai-scroll').scrollTop = 0;
    ensureGen(prac.i + 1);
  }

  function answerPractice(k) {
    const it = prac.items[prac.i];
    if (!it?.q || it.picked != null) return;
    it.picked = k;
    const right = k === it.q.answer;
    $$('#pracOpts .prac-opt').forEach((b, j) => {
      b.disabled = true;
      b.classList.toggle('is-right', j === it.q.answer);
      b.classList.toggle('is-wrong', j === k && !right);
    });
    $('#pracVerdict').textContent = right ? '答對了 ✓' : `答錯了，正解是 (${'ABCDE'[it.q.answer]})`;
    $('#pracVerdict').className = 'prac-verdict ' + (right ? 'v-ok' : 'v-no');
    $('#pracExpText').textContent = it.q.explanation;
    $('#pracExp').hidden = false;
    $('#pracNext').disabled = false;
    $('#pracSkip').disabled = true;
    if (right) prac.ok++;
    prac.results.push({ m: it.m, right, concept: it.q.concept });
    const p = it.m.practice || { n: 0, ok: 0 };
    it.m.practice = { n: p.n + 1, ok: p.ok + (right ? 1 : 0), last: new Date().toISOString() };
    save();
    $('#pracExp').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  function practiceSummary() {
    prac.token++;
    const n = prac.results.length;
    const wrong = prac.results.filter((r) => !r.right);
    $('#pracProgress').textContent = '';
    $('#pracFrom').textContent = '';
    $('#pracMsg').hidden = true;
    $('#pracBody').hidden = true;
    const box = $('#pracSummary');
    box.innerHTML = `
      <p class="prac-score">${prac.ok} <small>/ ${n}</small></p>
      <p>${!n ? '這次沒有作答。' : wrong.length === 0 ? '全部答對，這些觀念有在進步。'
        : '下面這些還不穩，建議打開「AI 解析」再看一次觀念：'}</p>
      ${wrong.length ? `<ul class="prac-wrong">${[...new Map(wrong.map((r) => [r.m.id, r])).values()].map((r) =>
        `<li><span class="tag tag-subject">${esc(r.m.subject)}</span>${esc(r.m.summary)}${r.concept ? `<small>（${esc(r.concept)}）</small>` : ''}
          <button class="link-btn" type="button" data-prac-solve="${r.m.id}">AI 解析</button></li>`).join('')}</ul>` : ''}`;
    box.hidden = false;
    $('#pracSkip').disabled = false;
    $('#pracSkip').textContent = '再練一輪';
    $('#pracNext').disabled = false;
    $('#pracNext').textContent = '完成';
    prac.done = true;
  }

  function bindPractice() {
    $('#practiceStart').addEventListener('click', () => startPractice());
    $('#pracOpts').addEventListener('click', (e) => {
      const b = e.target.closest('[data-opt]');
      if (b) answerPractice(Number(b.dataset.opt));
    });
    $('#pracNext').addEventListener('click', () => {
      if (prac.done) { $('#practiceDialog').close(); return; }
      if (prac.i + 1 < prac.items.length) { prac.i++; showPractice(); }
      else practiceSummary();
    });
    $('#pracSkip').addEventListener('click', () => {
      if (prac.done) { prac.done = false; startPractice(); return; }
      // 換一題／重試：同一個錯題重出，後面已預先出的題目作廢重來
      prac.token++;
      prac.items.forEach((it, j) => { if (j >= prac.i) { it.p = null; it.q = null; it.picked = null; } });
      showPractice();
    });
    $('#pracSummary').addEventListener('click', (e) => {
      const b = e.target.closest('[data-prac-solve]');
      if (!b) return;
      $('#practiceDialog').close();
      openSolve(b.dataset.pracSolve);
    });
    $('#practiceDialog').addEventListener('close', () => { prac.token++; prac.done = false; });
  }

  /* 補充訂正內容 */
  let editingId = null;

  function openEditDialog(id) {
    const m = store.data.mistakes.find((x) => x.id === id);
    if (!m) return;
    editingId = id;
    $('#editTitle').textContent = m.summary;
    $('#edAnswer').value = m.answer || '';
    $('#edMyError').value = m.myError || '';
    $('#edNotes').value = m.notes || '';
    $('#editDialog').showModal();
  }

  function bindEditDialog() {
    $('#edSave').addEventListener('click', () => {
      const m = store.data.mistakes.find((x) => x.id === editingId);
      if (m) {
        m.answer = $('#edAnswer').value.trim();
        m.myError = $('#edMyError').value.trim();
        m.notes = $('#edNotes').value.trim();
        revealed.add(m.id);
        save();
        toast('訂正內容已更新');
      }
      $('#editDialog').close();
    });
  }

  /* 匯出複習卷：開一個獨立分頁排版後列印（可存成 PDF）

     為什麼不直接印目前這一頁：加到主畫面的 iOS app 是 standalone 模式，
     window.print() 在那裡通常沒有作用。開新分頁會跳回 Safari，
     在那邊列印／分享才正常。 */
  function printSheetHtml(list, imgs, scope) {
    const items = list.map((m) => `
      <li class="ps-item">
        <p class="ps-q">${esc(m.summary)}</p>
        <p class="ps-meta">${esc(m.subject)}${m.unit ? '・' + esc(m.unit) : ''}${
          (m.reasons || []).length ? '　易錯：' + m.reasons.map(esc).join('、') : ''}</p>
        ${m.imageId && imgs[m.imageId] ? `<img class="ps-img" src="${imgs[m.imageId]}" alt="">` : ''}
        <div class="ps-answer"><span>作答</span></div>
        ${m.answer || m.notes ? `<div class="ps-key"><b>參考</b>${esc([m.answer, m.notes].filter(Boolean).join('　'))}</div>` : ''}
      </li>`).join('');

    return `<!DOCTYPE html><html lang="zh-Hant"><head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>錯題複習卷・${esc(scope)}</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; padding: 24px; background: #fff; color: #000;
         font-family: "Noto Serif TC", Georgia, "Songti TC", serif; font-size: 15px; }
  .ps-bar { position: sticky; top: 0; background: #fff; padding-bottom: 12px;
            border-bottom: 1px solid #ddd; margin-bottom: 18px; display: flex; gap: 10px; flex-wrap: wrap; }
  .ps-bar button { font: inherit; font-size: 14px; padding: 10px 20px; border-radius: 10px;
                   border: 1px solid #3A5A40; background: #3A5A40; color: #fff; cursor: pointer; }
  .ps-bar .ghost { background: #fff; color: #3A5A40; }
  .ps-bar p { margin: 0; font-size: 13px; color: #666; flex-basis: 100%; }
  .ps-head { border-bottom: 2px solid #000; padding-bottom: 8px; margin-bottom: 18px; }
  .ps-head h1 { font-size: 21px; margin: 0 0 6px; }
  .ps-head .sub { font-size: 13px; color: #444; margin: 0; }
  .ps-list { padding-left: 22px; margin: 0; }
  .ps-item { margin-bottom: 22px; break-inside: avoid; page-break-inside: avoid; }
  .ps-q { font-size: 15px; line-height: 1.65; margin: 0 0 4px; }
  .ps-meta { font-size: 12px; color: #555; margin: 0 0 7px; }
  .ps-img { max-width: 100%; max-height: 62mm; display: block; margin: 7px 0; }
  .ps-answer { border: 1px dashed #999; border-radius: 4px; height: 24mm; margin-top: 7px; position: relative; }
  .ps-answer span { position: absolute; top: 3px; left: 6px; font-size: 11px; color: #999; }
  .ps-key { margin-top: 6px; padding: 6px 9px; border-left: 3px solid #bbb;
            font-size: 12.5px; color: #555; line-height: 1.55; }
  .ps-key b { margin-right: 8px; color: #333; }
  .ps-foot { margin-top: 20px; font-size: 12px; color: #777; text-align: center; }
  @media print { .ps-bar { display: none; } body { padding: 0; } @page { margin: 14mm; } }
</style></head><body>
<div class="ps-bar">
  <button onclick="window.print()">列印／存成 PDF</button>
  <button class="ghost" onclick="window.close()">關閉</button>
  <p>手機若沒跳出列印視窗，用瀏覽器的「分享 → 列印」也可以存成 PDF。</p>
</div>
<div class="ps-head">
  <h1>錯題複習卷・${esc(scope)}</h1>
  <p class="sub">${fmtDate(today())}　共 ${list.length} 題　　姓名 ____________　得分 ________</p>
</div>
<ol class="ps-list">${items}</ol>
<p class="ps-foot">學測戰情室・${esc(scope)}錯題複習卷</p>
</body></html>`;
  }

  function buildPrintSheet() {
    const list = filteredMistakes().filter((m) => !m.mastered);
    if (!list.length) { toast('目前的篩選條件下沒有題目可以匯出。'); return; }

    // window.open 必須同步呼叫，否則會被當成非使用者操作而擋掉
    const win = window.open('', '_blank');
    if (!win) { toast('瀏覽器擋下了新分頁，請允許彈出視窗後再試。'); return; }
    win.document.write('<!DOCTYPE html><meta charset="UTF-8"><title>準備中…</title>' +
      '<p style="font-family:sans-serif;padding:24px">正在準備複習卷…</p>');

    (async () => {
      // 圖片轉成 data URL，因為 blob: 網址在新分頁讀不到
      const imgs = {};
      for (const m of list) {
        if (!m.imageId) continue;
        try {
          const blob = await idb.get(m.imageId);
          if (blob) imgs[m.imageId] = await blobToDataURL(blob);
        } catch { /* 讀不到就只印文字 */ }
      }

      const scope = subjectFilter === '全部' ? '全科' : subjectFilter;
      win.document.open();
      win.document.write(printSheetHtml(list, imgs, scope));
      win.document.close();

      // 等圖片解碼完再叫列印，否則可能印出空白圖
      win.addEventListener('load', () => {
        Promise.all([...win.document.images].map((img) => img.decode().catch(() => {})))
          .then(() => { try { win.print(); } catch { /* 使用者可用頁面上的按鈕 */ } });
      }, { once: true });

      toast(`複習卷已開啟，共 ${list.length} 題。`);
    })();
  }

  async function setImage(file) {
    try {
      const blob = await compress(file);
      if (pendingImage) URL.revokeObjectURL(pendingImage.url);
      pendingImage = { blob, url: URL.createObjectURL(blob) };
      const prev = $('#imagePreview');
      prev.src = pendingImage.url;
      prev.hidden = false;
      $('#imageClear').hidden = false;
      $('#aiExtract').hidden = false;
      $('#imageDropText').textContent = `已選擇圖片（${Math.round(blob.size / 1024)} KB），收錄時一併存入。`;
    } catch (err) {
      console.error(err);
      toast('這張圖片讀不到，換一張試試。');
    }
  }

  function clearImage() {
    if (pendingImage) URL.revokeObjectURL(pendingImage.url);
    pendingImage = null;
    $('#imagePreview').hidden = true;
    $('#imagePreview').removeAttribute('src');
    $('#imageClear').hidden = true;
    $('#aiExtract').hidden = true;
    $('#imageInput').value = '';
    $('#imageDropText').textContent = '附上題目截圖：拖曳、貼上（Ctrl+V），或點右方按鈕選擇／拍照。';
  }

  /* 對話框 */
  function bindDialogs() {
    $('#editExamDate').addEventListener('click', () => {
      $('#examInput').value = store.data.examDate;
      $('#examDialog').showModal();
    });
    $('#examSave').addEventListener('click', () => {
      const v = $('#examInput').value;
      if (v) { store.data.examDate = v; save(); toast('考試日期已更新'); }
      $('#examDialog').close();
    });

    $('#settingsBtn').addEventListener('click', () => {
      $('#goalInput').value = store.data.goalHours;
      $('#goalDialog').showModal();
    });
    $('#goalSave').addEventListener('click', () => {
      const v = parseFloat($('#goalInput').value);
      if (v > 0) {
        store.data.goalHours = v;
        const d = store.day(today());
        d.study = (d.hours || 0) >= v;
        save();
        toast(`每日目標設為 ${v} 小時`);
      }
      $('#goalDialog').close();
    });

    $$('dialog [data-close]').forEach((b) => b.addEventListener('click', () => b.closest('dialog').close()));
    // 點背景關閉
    $$('dialog').forEach((dlg) => dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); }));
  }

  /* 備份：打包成單一 JSON（圖片轉 base64），本機下載與 Drive 備份共用 */
  async function exportPayload() {
    const images = {};
    for (const m of store.data.mistakes) {
      if (!m.imageId) continue;
      try {
        const blob = await idb.get(m.imageId);
        if (blob) images[m.imageId] = await blobToDataURL(blob);
      } catch { /* 略過讀不到的圖片 */ }
    }
    return { version: 1, exportedAt: new Date().toISOString(), data: store.data, images };
  }

  async function importPayload(payload) {
    if (!payload?.data) throw new Error('格式不符');
    for (const [id, dataUrl] of Object.entries(payload.images || {})) {
      await idb.put(id, await (await fetch(dataUrl)).blob());
    }
    store.data = Object.assign(defaults(), payload.data);
    thumbCache.clear();
    save();
    applyTheme(store.data.theme ?? 'light');
  }

  function bindBackup() {
    $('#exportBtn').addEventListener('click', async () => {
      toast('正在打包備份…');
      const payload = await exportPayload();
      const url = URL.createObjectURL(new Blob([JSON.stringify(payload)], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `學測戰情室備份-${today()}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      toast('備份已下載。放到雲端硬碟會更保險。');
    });

    $('#importBtn').addEventListener('click', () => $('#importInput').click());
    $('#importInput').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      if (!confirm('匯入會覆蓋目前這台裝置上的所有資料，確定要繼續嗎？')) { e.target.value = ''; return; }
      try {
        await importPayload(JSON.parse(await file.text()));
        toast('已還原備份資料');
      } catch (err) {
        console.error(err);
        toast('這個檔案讀不到，確認是本站匯出的備份檔。');
      }
      e.target.value = '';
    });

    $('#resetBtn').addEventListener('click', async () => {
      if (!confirm('這會刪掉所有打卡紀錄、錯題與獎勵，且無法復原。確定嗎？')) return;
      if (!confirm('真的確定？建議先按「匯出備份」留一份。')) return;
      try {
        for (const k of await idb.keys()) await idb.del(k);
      } catch { /* ignore */ }
      localStorage.removeItem(KEY);
      store.data = defaults();
      thumbCache.clear();
      save();
      toast('已清除全部資料');
    });
  }

  const blobToDataURL = (blob) => new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = rej;
    r.readAsDataURL(blob);
  });

  /* 主題 */
  function applyTheme(theme) {
    const dark = theme === 'dark';
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    const btn = $('#themeToggle');
    btn.setAttribute('aria-pressed', String(dark));
    btn.querySelector('.icon-sun').textContent = dark ? '☀' : '☾';
    btn.setAttribute('aria-label', dark ? '切換淺色模式' : '切換深色模式');
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#1C1A18' : '#F9F6F0');
  }

  function bindTheme() {
    const sysDark = window.matchMedia('(prefers-color-scheme: dark)');
    applyTheme(store.data.theme ?? (sysDark.matches ? 'dark' : 'light'));
    $('#themeToggle').addEventListener('click', () => {
      const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      store.data.theme = next;
      store.save();
      applyTheme(next);
      renderChart();  // 圖表用的是取值後的顏色，需重畫
    });
    sysDark.addEventListener('change', (e) => {
      if (store.data.theme == null) { applyTheme(e.matches ? 'dark' : 'light'); renderChart(); }
    });
  }

  /* ============================================================
     題目：大考中心歷屆試題、參考試卷、試辦考試，加上自己的題本
     （雲端硬碟挑選，或從裝置加入、存在 IndexedDB）。
     一律整份 PDF 檢視，可列印、下載。
     ============================================================ */
  const PAPER_KINDS = { gsat: '歷屆學測', ref: '參考試卷', trial: '試辦考試', mine: '我的題本' };
  const PAPER_SUBJECTS = [
    ['全部', null],
    ['國文', ['國文', '國綜', '國寫']],
    ['英文', ['英文']],
    ['數學', ['數學', '數學A', '數學B']],
    ['社會', ['社會']],
    ['自然', ['自然']]
  ];
  const MINE_SUBJECTS = ['國文', '英文', '數學A', '數學B', '社會', '自然', '其他'];

  // 沒有內建 PDF 檢視器的瀏覽器（手機）改用 PDF.js 逐頁畫出來
  const PDFJS_BASE = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/';
  const PDFLIB_URL = 'https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.esm.min.js';

  const papers = {
    catalog: null,          // papers.json 的 papers 陣列
    loading: null,
    kind: 'gsat',
    subject: '全部',
    query: '',
    blobs: new Map()        // 最近開過的 PDF：key → Blob（只留幾份，避免吃光記憶體）
  };

  function loadCatalog() {
    if (papers.loading) return papers.loading;
    papers.loading = fetch('./papers.json?v=25')
      .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then((j) => { papers.catalog = j.papers || []; renderPapers(); })
      .catch((e) => {
        console.error(e);
        papers.loading = null;
        papers.catalog = null;
        renderPapers('試卷清單載入失敗，確認網路後重新整理再試一次。');
      });
    return papers.loading;
  }

  const subjectMatch = (s) => {
    const group = PAPER_SUBJECTS.find(([name]) => name === papers.subject)?.[1];
    if (!group) return true;
    if (papers.subject === '數學') return group.includes(s) || s.startsWith('數學');
    return group.includes(s);
  };

  /* 從檔名猜科目，猜不到就歸「其他」，使用者可以自己改 */
  function guessSubject(name) {
    const n = name.replace(/\s/g, '');
    if (/數學?A|數A/i.test(n)) return '數學A';
    if (/數學?B|數B/i.test(n)) return '數學B';
    if (/數學/.test(n)) return '數學A';
    if (/國文|國綜|國寫|國語/.test(n)) return '國文';
    if (/英文|英語|English/i.test(n)) return '英文';
    if (/社會|歷史|地理|公民/.test(n)) return '社會';
    if (/自然|物理|化學|生物|地科|地球科學/.test(n)) return '自然';
    return '其他';
  }

  const fileLabel = (f) => f.type;

  const CHECK_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="5,12.5 10,17.5 19,7"/></svg>';
  function doneBtn(id, done, name) {
    return `<button class="pp-done" type="button" data-pdone="${esc(id)}" aria-pressed="${!!done}"
              aria-label="${done ? `「${esc(name)}」已寫完，按一下取消` : `標記「${esc(name)}」已寫完`}"
              title="${done ? `${fmtDate(done)} 寫完` : '寫完後按一下做記號'}">${CHECK_SVG}<span>${done ? '已寫' : '寫完'}</span></button>`;
  }

  function paperRow(p) {
    const done = store.data.paperDone[p.id];
    let main = p.files.findIndex((f) => f.type === '試題');
    if (main < 0) main = 0;
    const others = p.files.map((f, i) => i === main ? '' : `
      <button class="pp-file${f.type === '答案' ? ' is-ans' : ''}" type="button" data-popen="${esc(p.id)}" data-pfile="${i}">${esc(fileLabel(f))}</button>`).join('');
    return `
      <li class="pp-item${done ? ' is-done' : ''}">
        <button class="pp-open" type="button" data-popen="${esc(p.id)}" data-pfile="${main}">
          <span class="tag tag-subject">${esc(p.subject)}</span>
          <span class="pp-name">${esc(p.title)}</span>
        </button>
        <div class="pp-files">${others}</div>
        ${doneBtn(p.id, done, p.title)}
      </li>`;
  }

  /* 我的題本：同一份考卷的試題／答題卷／詳解合併成一列 */
  const MINE_PART = /[\s_\-－—·・.]*[（(【\[〔]?\s*(試題本|試題卷|試題|題本|試卷|題目卷|題目|答題卷|答案卷|作答卷|參考答案|答案|解答|詳解|解析|非選擇題評分原則|非選評分|評分原則|評分標準)\s*[）)】\]〕]?\s*$/;
  const MAIN_PART = /^(試題本|試題卷|試題|題本|試卷|題目卷|題目)$/;
  function minePart(name) {
    const base = name.replace(/\.pdf$/i, '').trim();
    const m = base.match(MINE_PART);
    if (!m || m.index === 0) return { stem: base, part: '' };
    return { stem: base.slice(0, m.index).trim(), part: m[1] };
  }
  function groupMine(list) {
    const groups = new Map();
    list.forEach((m) => {
      const { stem, part } = minePart(m.name);
      const key = `${m.source}|${stem}`;
      if (!groups.has(key)) groups.set(key, { stem, items: [] });
      groups.get(key).items.push({ m, part });
    });
    return [...groups.values()].map((g) => {
      // 試題排第一，其他保持加入順序
      g.items.sort((x, y) => (MAIN_PART.test(y.part) ? 1 : 0) - (MAIN_PART.test(x.part) ? 1 : 0));
      g.main = g.items[0].m;
      g.ids = g.items.map((x) => x.m.id).join(',');
      return g;
    });
  }

  function mineRow(g) {
    const multi = g.items.length > 1;
    const title = multi ? g.stem : g.main.name.replace(/\.pdf$/i, '');
    const done = g.items.map((x) => store.data.paperDone[x.m.id]).find(Boolean);
    const where = g.main.source === 'drive' ? '雲端硬碟' : '這台裝置';
    const opts = MINE_SUBJECTS.map((s) => `<option${s === g.main.subject ? ' selected' : ''}>${s}</option>`).join('');
    const chips = multi ? g.items.map((x) => `
      <button class="pp-chip${x.m === g.main ? ' is-main' : ''}" type="button" data-mopen="${esc(x.m.id)}">${esc(x.part || '檔案')}</button>`).join('') : '';
    return `
      <li class="pp-item is-mine${done ? ' is-done' : ''}">
        <div class="pp-mine-main">
          <button class="pp-open" type="button" data-mopen="${esc(g.main.id)}">
            <span class="pp-name">${esc(title)}</span>
          </button>
          ${chips ? `<div class="pp-chips">${chips}</div>` : ''}
          <div class="pp-meta">
            <select class="pp-subj" data-msubj="${esc(g.ids)}" aria-label="「${esc(title)}」的科目">${opts}</select>
            <span class="pp-where">${where}${multi ? `・${g.items.length} 個檔案` : ''}</span>
            <button class="pp-del-link" type="button" data-mdel="${esc(g.ids)}" aria-label="從清單移除「${esc(title)}」">移除</button>
          </div>
        </div>
        ${doneBtn(g.ids, done, title)}
      </li>`;
  }

  function renderPapers(errorMsg) {
    const list = $('#ppList');
    if (!list) return;
    const isMine = papers.kind === 'mine';
    $$('[data-pkind]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.pkind === papers.kind)));
    $$('#ppSubjects .chip').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.psubj === papers.subject)));
    $('#ppMineBar').hidden = !isMine;
    $('#ppSource').hidden = isMine;
    const q = papers.query.trim().toLowerCase();
    const empty = $('#ppEmpty');

    if (isMine) {
      const mine = store.data.myPapers.filter((m) =>
        subjectMatch(m.subject) &&
        (!q || m.name.toLowerCase().includes(q)));
      list.dataset.view = 'mine';
      list.innerHTML = mine.length ? `<ul class="pp-rows">${groupMine(mine).map(mineRow).join('')}</ul>` : '';
      empty.hidden = mine.length > 0;
      empty.textContent = store.data.myPapers.length
        ? '沒有符合篩選的題本。'
        : '還沒有加入題本。北模、全模、學校模擬考的 PDF 放在雲端硬碟的話，按上方「從雲端硬碟選取」。';
    } else if (!papers.catalog) {
      list.innerHTML = '';
      empty.hidden = false;
      empty.textContent = errorMsg || '試卷清單載入中…';
    } else {
      const rows = papers.catalog.filter((p) =>
        p.kind === papers.kind && subjectMatch(p.subject) &&
        (!q || `${p.title} ${p.year} ${p.subject}`.toLowerCase().includes(q)));
      // 依年度分組，最近三年預設展開；重畫時保留使用者自己開合的狀態
      const sameView = list.dataset.view === `${papers.kind}|${papers.subject}|${q}`;
      const openNow = new Set($$('#ppList .pp-year[open]').map((d) => d.dataset.y));
      list.dataset.view = `${papers.kind}|${papers.subject}|${q}`;
      const years = [...new Set(rows.map((p) => p.year))].sort((a, b) => b - a);
      list.innerHTML = years.map((y, i) => {
        const items = rows.filter((p) => p.year === y);
        const doneN = items.filter((p) => store.data.paperDone[p.id]).length;
        const head = papers.kind === 'gsat' ? `${y} 學年度` : (items[0].title.split('｜')[0]);
        return `
          <details class="pp-year" data-y="${y}"${(sameView ? openNow.has(String(y)) : i < 3 || q) ? ' open' : ''}>
            <summary><span class="pp-year-name">${esc(head)}</span>
              <span class="pp-year-count">${doneN ? `已寫 ${doneN}／` : ''}${items.length} 份</span></summary>
            <ul class="pp-rows">${items.map(paperRow).join('')}</ul>
          </details>`;
      }).join('');
      empty.hidden = rows.length > 0;
      empty.textContent = '沒有符合篩選的試卷。';
    }

    const all = papers.catalog || [];
    const doneAll = Object.keys(store.data.paperDone).length;
    $('#ppStat').textContent = all.length
      ? `大考中心 ${all.length} 份・已寫 ${doneAll} 份`
      : '';
  }

  /* ---------- 取得 PDF ---------- */
  const paperFileName = (url) => {
    let n = url.split('/').pop() || 'paper.pdf';
    try { n = decodeURIComponent(n); } catch { /* 保留原樣 */ }
    return n;
  };

  function rememberBlob(key, blob) {
    papers.blobs.set(key, blob);
    while (papers.blobs.size > 4) papers.blobs.delete(papers.blobs.keys().next().value);
  }

  async function fetchCeec(url) {
    if (papers.blobs.has(url)) return papers.blobs.get(url);
    const res = await fetch(`/api/paper?u=${encodeURIComponent(url)}`);
    if (!res.ok) {
      let msg = `${res.status}`;
      try { msg = (await res.json()).error || msg; } catch { /* 非 JSON */ }
      throw new Error(msg);
    }
    const blob = await res.blob();
    rememberBlob(url, blob);
    return blob;
  }

  async function fetchMine(m) {
    const key = `mine:${m.id}`;
    if (papers.blobs.has(key)) return papers.blobs.get(key);
    let blob;
    if (m.source === 'local') {
      blob = await idb.get(m.blobId);
      if (!blob) throw new Error('這份題本只存在當初加入的那台裝置上，這裡讀不到。');
    } else {
      if (!window.googleAuth?.downloadDriveFile) throw new Error('Google 元件尚未載入，稍後再試。');
      try {
        blob = await window.googleAuth.downloadDriveFile(m.driveId);
      } catch (e) {
        if (e.needAuth) {
          const err = new Error('需要重新連線 Google 雲端硬碟。');
          err.needAuth = true;
          throw err;
        }
        if (e.status === 404 || e.status === 403) {
          throw new Error('雲端硬碟拒絕存取。可能檔案已刪除，或換了 Google 帳號；移除後重新選取一次。');
        }
        throw new Error('無法從雲端硬碟下載，確認已登入 Google 後再試。');
      }
    }
    const pdf = blob.type === 'application/pdf' ? blob : new Blob([blob], { type: 'application/pdf' });
    rememberBlob(key, pdf);
    return pdf;
  }

  /* ---------- 檢視器 ---------- */
  const viewer = { token: 0, url: null, blob: null, name: '', tabUrl: null, srcUrl: null, mode: null, doc: null, zoom: 1, pageUrls: [], booklet: null, landscape: false };

  // 桌機瀏覽器有內建 PDF 檢視器，直接嵌入最清楚、列印也最完整；
  // 手機（尤其 Android）嵌入 PDF 只會變成下載，改用 PDF.js 自己畫
  const nativePdf = () => navigator.pdfViewerEnabled === true &&
    window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  let pdfjsLoad = null;
  const loadPdfjs = () => {
    if (!pdfjsLoad) {
      pdfjsLoad = import(PDFJS_BASE + 'build/pdf.min.mjs').then((m) => {
        m.GlobalWorkerOptions.workerSrc = PDFJS_BASE + 'build/pdf.worker.min.mjs';
        return m;
      }).catch((e) => { pdfjsLoad = null; throw e; });
    }
    return pdfjsLoad;
  };

  function resetViewer() {
    viewer.token++;
    if (viewer.url) URL.revokeObjectURL(viewer.url);
    viewer.doc?.destroy?.();
    viewer.pageUrls.forEach((u) => URL.revokeObjectURL(u));
    Object.assign(viewer, { url: null, blob: null, doc: null, mode: null, tabUrl: null, srcUrl: null, pageUrls: [], booklet: null, landscape: false });
    setZoom(1);
    $('#pvZoom').hidden = true;
    const frame = $('#pvFrame');
    frame.hidden = true;
    frame.removeAttribute('src');
    $('#pvPages').hidden = true;
    $('#pvPages').innerHTML = '';
    $('#printPaper').innerHTML = '';
    ['#pvPrint', '#pvDownload', '#pvTab', '#pvBooklet'].forEach((s) => { $(s).disabled = true; });
    $('#pvBooklet').hidden = true;
  }

  function viewerMsg(text, action) {
    const m = $('#pvMsg');
    m.hidden = !text;
    m.textContent = text || '';
    if (text && action) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn btn-primary btn-sm pv-msg-btn';
      b.textContent = action.label;
      b.addEventListener('click', action.run);
      m.append(document.createElement('br'), b);
    }
  }

  /* source: { title, files?: [{type,url}], index?, mine? } */
  async function openPaper(source) {
    const dlg = $('#paperViewer');
    resetViewer();
    const token = viewer.token;
    $('#pvTitle').textContent = source.title;

    // 同一份試卷的其他檔案（答案、評分原則…）放成切換鈕
    const filesEl = $('#pvFiles');
    if (source.files && source.files.length > 1) {
      filesEl.hidden = false;
      filesEl.innerHTML = source.files.map((f, i) =>
        `<button class="seg-btn" type="button" data-pvfile="${i}" aria-pressed="${i === source.index}">${esc(f.type)}</button>`).join('');
      filesEl.onclick = (e) => {
        const b = e.target.closest('[data-pvfile]');
        if (!b || Number(b.dataset.pvfile) === source.index) return;
        openPaper({ ...source, index: Number(b.dataset.pvfile) });
      };
    } else {
      filesEl.hidden = true;
      filesEl.innerHTML = '';
    }

    if (!dlg.open || dlg._closing) dlg.showModal();
    viewerMsg('載入中…');

    let blob;
    try {
      if (source.mine) {
        blob = await fetchMine(source.mine);
        viewer.name = /\.pdf$/i.test(source.mine.name) ? source.mine.name : `${source.mine.name}.pdf`;
      } else {
        const f = source.files[source.index];
        blob = await fetchCeec(f.url);
        viewer.name = paperFileName(f.url);
        viewer.tabUrl = `/api/paper?u=${encodeURIComponent(f.url)}`;
        viewer.srcUrl = f.url;
      }
    } catch (e) {
      if (token !== viewer.token) return;
      console.error(e);
      if (e.needAuth) {
        // 授權視窗必須在點擊當下打開，所以給一顆按鈕，按完直接重開這份題本
        viewerMsg(e.message, {
          label: '重新連線 Google，再開一次',
          run: async () => {
            try {
              const r = await window.googleAuth.authorizeDrive();
              if (r?.longTerm) toast('已連線 Google，之後會自動續期，不用再重新連線。');
              openPaper(source);
            } catch (err) {
              toast(/popup|closed/i.test(err.message) ? '授權視窗被關掉了，再按一次試試。' : `授權沒有完成：${err.message}`);
            }
          }
        });
        return;
      }
      viewerMsg(`開不起來：${e.message || e}`);
      return;
    }
    if (token !== viewer.token) return;

    viewer.blob = blob;
    viewer.url = URL.createObjectURL(blob);
    $('#pvDownload').disabled = false;
    $('#pvTab').disabled = false;
    prepBooklet(blob, token);

    if (nativePdf()) {
      viewer.mode = 'native';
      const frame = $('#pvFrame');
      frame.src = viewer.url;
      frame.hidden = false;
      viewerMsg('');
      $('#pvPrint').disabled = false;
      return;
    }

    viewer.mode = 'pdfjs';
    try {
      const pdfjs = await loadPdfjs();
      const doc = await pdfjs.getDocument({
        data: new Uint8Array(await blob.arrayBuffer()),
        cMapUrl: PDFJS_BASE + 'cmaps/',
        cMapPacked: true,
        standardFontDataUrl: PDFJS_BASE + 'standard_fonts/'
      }).promise;
      if (token !== viewer.token) { doc.destroy(); return; }
      viewer.doc = doc;
      viewerMsg('');
      // 主畫面 App 的列印走原檔，不用等；其他情況等列印頁準備好才開放
      if (isIOS() && isStandalone()) $('#pvPrint').disabled = false;
      await renderPages(doc, token);
      if (token === viewer.token) $('#pvPrint').disabled = false;
    } catch (e) {
      if (token !== viewer.token) return;
      console.error(e);
      viewerMsg('這台裝置無法直接顯示，可以按「下載」或「新分頁開啟」。');
    }
  }

  /* ---------- A3 小冊子 ----------
     把直式 A4 試卷兩頁併排到一張橫式 A3，頁序照騎馬釘排好：
     雙面列印（短邊翻頁）→ 整疊對折 → 中間釘起來，就是跟考場一樣的試題本。
     頁數不是 4 的倍數時在最後補空白頁。原本就是橫式大張的（答題卷）不需要排。 */
  let pdfLibLoad = null;
  const loadPdfLib = () => {
    if (!pdfLibLoad) pdfLibLoad = import(PDFLIB_URL).catch((e) => { pdfLibLoad = null; throw e; });
    return pdfLibLoad;
  };

  async function makeBooklet(bytes) {
    const { PDFDocument, degrees } = await loadPdfLib();
    const A3W = 1190.55, A3H = 841.89, SW = A3W / 2;
    const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
    const pages = src.getPages();
    const info = pages.map((p) => {
      const box = p.getCropBox();
      const rot = ((p.getRotation().angle % 360) + 360) % 360;
      const side = rot === 90 || rot === 270;
      return { box, rot, w: side ? box.height : box.width, h: side ? box.width : box.height };
    });
    if (pages.length < 3 || info[0].w > info[0].h) return null;
    const out = await PDFDocument.create();
    const emb = await out.embedPages(pages, info.map(({ box }) => ({
      left: box.x, bottom: box.y, right: box.x + box.width, top: box.y + box.height })));
    const n = Math.ceil(pages.length / 4) * 4;
    const draw = (sheet, idx, left) => {
      if (idx >= pages.length) return;                        // 補的空白頁
      const { rot, w, h, box } = info[idx];
      const s = Math.min(SW / w, A3H / h);
      const x = left + (SW - w * s) / 2, y = (A3H - h * s) / 2;
      const bw = box.width * s, bh = box.height * s;
      const o = { xScale: s, yScale: s, rotate: degrees(-rot) };
      if (rot === 0) Object.assign(o, { x, y });
      else if (rot === 90) Object.assign(o, { x, y: y + bw });
      else if (rot === 180) Object.assign(o, { x: x + bw, y: y + bh });
      else Object.assign(o, { x: x + bh, y });
      sheet.drawPage(emb[idx], o);
    };
    for (let i = 0; i < n / 4; i++) {
      const front = out.addPage([A3W, A3H]);
      draw(front, n - 1 - 2 * i, 0);
      draw(front, 2 * i, SW);
      const back = out.addPage([A3W, A3H]);
      draw(back, 2 * i + 1, 0);
      draw(back, n - 2 - 2 * i, SW);
    }
    return new Blob([await out.save()], { type: 'application/pdf' });
  }

  // 開檔後就在背景排好，按鈕按下去能立刻分享／下載（iPhone 分享要緊接在點擊之後）
  async function prepBooklet(blob, token) {
    const btn = $('#pvBooklet');
    btn.hidden = false;
    btn.disabled = true;
    try {
      const out = await makeBooklet(new Uint8Array(await blob.arrayBuffer()));
      if (token !== viewer.token) return;
      viewer.booklet = out;
      btn.hidden = !out;
      btn.disabled = !out;
    } catch (e) {
      console.warn('booklet', e);
      if (token === viewer.token) btn.hidden = true;
    }
  }

  const BOOKLET_TIP = '列印設定：A3 紙、雙面「短邊翻頁」、實際大小 → 整疊對折，中間釘起來';

  async function downloadBooklet() {
    const blob = viewer.booklet;
    if (!blob) return;
    const name = `${(viewer.name || 'paper.pdf').replace(/\.pdf$/i, '')}_A3小冊子.pdf`;
    if (isIOS() && await shareBlob(name, `選「列印」或「儲存到檔案」。${BOOKLET_TIP}`, blob)) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    toast(BOOKLET_TIP, 7000);
  }

  /* 逐頁畫成圖片，畫一頁顯示一頁，長試卷不用等全部畫完。
     解析度抓得比螢幕高，放大兩三倍還看得清楚；畫完轉成 JPEG 圖片並釋放畫布，
     iPhone 才不會因為畫布記憶體上限而整頁當掉。 */
  async function renderPages(doc, token) {
    const wrap = $('#pvPages');
    wrap.hidden = false;
    $('#pvZoom').hidden = false;
    const css = Math.max(320, $('#pvBody').clientWidth);
    const dpr = window.devicePixelRatio || 1;
    const target = Math.min(1800, Math.max(1200, css * dpr * 1.6));
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    for (let i = 1; i <= doc.numPages; i++) {
      if (token !== viewer.token) return;
      const page = await doc.getPage(i);
      const base = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: target / base.width });
      canvas.width = Math.floor(vp.width);
      canvas.height = Math.floor(vp.height);
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      page.cleanup();
      const blob = await new Promise((ok) => canvas.toBlob(ok, 'image/jpeg', 0.86));
      if (token !== viewer.token) return;
      const url = URL.createObjectURL(blob);
      viewer.pageUrls.push(url);
      const img = new Image();
      img.className = 'pv-page';
      img.alt = `第 ${i} 頁`;
      img.src = url;
      img.style.aspectRatio = `${canvas.width} / ${canvas.height}`;
      wrap.appendChild(img);
      // 同一張圖也放進列印區：按「列印」時不用再等，才能在點擊當下叫出列印
      //（iPhone 規定列印要緊接在點擊之後，拖幾秒就會被擋）
      if (i === 1) viewer.landscape = canvas.width > canvas.height;
      const sheet = document.createElement('div');
      sheet.className = 'print-sheet';
      const pimg = new Image();
      pimg.src = url;
      pimg.alt = '';
      sheet.appendChild(pimg);
      $('#printPaper').appendChild(sheet);
    }
    canvas.width = canvas.height = 0;
  }

  /* ---------- 縮放：按鈕、雙指、點兩下 ----------
     頁面寬度 = 可視寬度 × 倍率；縮放時維持畫面中心看的是同一個位置 */
  const ZOOM_MIN = 1, ZOOM_MAX = 3;
  function setZoom(z, cx, cy) {
    const body = $('#pvBody');
    const pages = $('#pvPages');
    z = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(z * 100) / 100));
    const old = viewer.zoom || 1;
    const rect = body.getBoundingClientRect();
    const px = cx ?? rect.width / 2, py = cy ?? rect.height / 2;
    const fx = (body.scrollLeft + px) / old, fy = (body.scrollTop + py) / old;
    viewer.zoom = z;
    pages.style.width = `${z * 100}%`;
    pages.classList.toggle('is-zoomed', z > 1.01);
    body.scrollLeft = fx * z - px;
    body.scrollTop = fy * z - py;
    const label = $('#pvZoomLabel');
    if (label) label.textContent = `${Math.round(z * 100)}%`;
  }

  function bindZoomGestures() {
    const body = $('#pvBody');
    $('#pvZoomIn').addEventListener('click', () => setZoom(viewer.zoom + 0.5));
    $('#pvZoomOut').addEventListener('click', () => setZoom(viewer.zoom - 0.5));
    $('#pvZoomLabel').addEventListener('click', () => setZoom(1));

    let pinch = null;
    const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    body.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 2 || viewer.mode !== 'pdfjs') return;
      const r = body.getBoundingClientRect();
      pinch = {
        d: dist(e.touches), z: viewer.zoom,
        x: (e.touches[0].clientX + e.touches[1].clientX) / 2 - r.left,
        y: (e.touches[0].clientY + e.touches[1].clientY) / 2 - r.top
      };
    }, { passive: true });
    body.addEventListener('touchmove', (e) => {
      if (!pinch || e.touches.length !== 2) return;
      e.preventDefault();          // 不讓整個頁面跟著縮放
      setZoom(pinch.z * dist(e.touches) / pinch.d, pinch.x, pinch.y);
    }, { passive: false });
    body.addEventListener('touchend', (e) => { if (e.touches.length < 2) pinch = null; });

    // 點兩下：放大到 2 倍／縮回整頁寬
    let lastTap = 0;
    body.addEventListener('touchend', (e) => {
      if (viewer.mode !== 'pdfjs' || e.changedTouches.length !== 1 || e.touches.length) return;
      const now = Date.now();
      if (now - lastTap < 300) {
        const r = body.getBoundingClientRect();
        const t = e.changedTouches[0];
        setZoom(viewer.zoom > 1.01 ? 1 : 2, t.clientX - r.left, t.clientY - r.top);
        lastTap = 0;
        e.preventDefault();
      } else {
        lastTap = now;
      }
    });
  }

  /* iPhone／iPad：網頁直接下載常常沒反應（加到主畫面後更是），
     改叫出系統分享面板，裡面有「儲存到檔案」 */
  const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  // 加到主畫面的 App：開本站網址會在 App 裡全螢幕顯示、沒有任何按鈕也回不去。
  // 開「外部」網址（大考中心原檔）時 iOS 會跳出內建 Safari 視窗，
  // 有「完成」可以回來、有分享鈕可以「儲存到檔案」
  const isStandalone = () => navigator.standalone === true ||
    window.matchMedia('(display-mode: standalone)').matches;

  /* 自己的題本：用分享面板存檔，不離開 App */
  async function shareBlob(name, hint = '在選單下方點「儲存到檔案」', blob = viewer.blob) {
    if (!navigator.canShare) return false;
    const file = new File([blob], name, { type: 'application/pdf' });
    if (!navigator.canShare({ files: [file] })) return false;
    toast(hint, hint.length > 30 ? 7000 : 2800);
    try {
      await navigator.share({ files: [file] });
    } catch (e) {
      if (e.name !== 'AbortError') { console.warn(e); return false; }
    }
    return true;
  }

  async function downloadCurrent() {
    if (!viewer.blob) return;
    const name = viewer.name || 'paper.pdf';
    if (isIOS()) {
      if (viewer.srcUrl && isStandalone()) {
        window.open(viewer.srcUrl, '_blank');
        toast('在跳出的視窗點分享鈕 →「儲存到檔案」，按「完成」回來');
        return;
      }
      // 一般 Safari：走正規下載，存進「檔案」App 的「下載項目」
      if (viewer.tabUrl) {
        window.open(`${viewer.tabUrl}&dl=1`, '_blank');
        toast('下載後到「檔案」App →「下載項目」就找得到');
        return;
      }
      if (await shareBlob(name)) return;
    }
    const a = document.createElement('a');
    a.href = viewer.url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  /* 手機列印：列印區已經放好每頁圖片，這裡只切換列印模式並同步叫出列印 */
  function printPrepared() {
    // 設定裡的「顯示大小」會放大整頁，列印時先拿掉，否則圖會超出紙張
    const zoom = document.documentElement.style.zoom;
    document.documentElement.style.zoom = '';
    document.body.classList.add('is-printing-paper');
    // 答題卷是橫式 A3：改用橫向紙張，否則會縮成一小張、轉九十度印在直式紙上
    const pageStyle = document.createElement('style');
    if (viewer.landscape) {
      pageStyle.textContent = '@media print { @page { size: A4 landscape; margin: 8mm; } ' +
        '.print-sheet img { max-width: 100% !important; max-height: 188mm !important; } }';
      document.head.appendChild(pageStyle);
    }
    const done = () => {
      document.documentElement.style.zoom = zoom;
      pageStyle.remove();
      document.body.classList.remove('is-printing-paper');
      window.removeEventListener('afterprint', done);
    };
    window.addEventListener('afterprint', done);
    window.print();
    // 有些行動瀏覽器不送 afterprint，保險起見延後還原
    setTimeout(() => { if (document.body.classList.contains('is-printing-paper')) done(); }, 60000);
  }

  function bindViewer() {
    const dlg = $('#paperViewer');
    dlg.addEventListener('close', resetViewer);

    $('#pvPrint').addEventListener('click', () => {
      try {
        if (isIOS() && isStandalone()) {
          // 主畫面 App 不支援網頁列印：開原檔，用分享鈕裡的「列印」
          if (viewer.srcUrl) {
            window.open(viewer.srcUrl, '_blank');
            toast('在跳出的視窗點分享鈕 →「列印」');
          } else {
            shareBlob(viewer.name || 'paper.pdf', '在選單下方點「列印」');
          }
          return;
        }
        if (viewer.mode === 'native') {
          const w = $('#pvFrame').contentWindow;
          w.focus();
          w.print();
        } else if ($('#printPaper').children.length) {
          printPrepared();
        }
      } catch (e) {
        console.error(e);
        toast('這個瀏覽器不讓網頁直接列印，改用「新分頁開啟」後再列印。');
      }
    });

    $('#pvDownload').addEventListener('click', downloadCurrent);
    $('#pvBooklet').addEventListener('click', downloadBooklet);
    bindZoomGestures();

    $('#pvTab').addEventListener('click', () => {
      // 大考中心的檔案走轉送網址，分頁裡的檔名比較好看；自己的題本用 blob
      if (isIOS() && isStandalone()) {
        // App 模式下開本站網址會被困住，只能開大考中心原檔；自己的題本改用分享面板
        if (viewer.srcUrl) window.open(viewer.srcUrl, '_blank');
        else shareBlob(viewer.name || 'paper.pdf');
        return;
      }
      const href = viewer.tabUrl || viewer.url;
      if (href) window.open(href, '_blank', 'noopener');
    });
  }

  /* ---------- 加入自己的題本 ---------- */
  /* 剛加入的題本不該被先前的篩選藏起來 */
  function showAllMine() {
    papers.subject = '全部';
    papers.query = '';
    $('#ppSearch').value = '';
  }

  /* ---------- 雲端硬碟選檔 ----------
     不用 Google Picker（iPhone 會因為第三方 Cookie 被擋），自己列出 PDF */
  const drive = { files: [], next: '', query: '', picked: new Map(), loading: false };

  function addFromDrive() {
    if (!window.googleAuth?.listPdfs) { toast('Google 元件還沒載入，稍後再試。'); return; }
    drive.picked.clear();
    drive.query = '';
    $('#ddQuery').value = '';
    renderDrivePick();
    $('#driveDialog').showModal();
    loadDriveFiles(true);
  }

  async function loadDriveFiles(reset) {
    if (drive.loading) return;
    drive.loading = true;
    if (reset) { drive.files = []; drive.next = ''; }
    const msg = $('#ddMsg');
    $('#ddAuth').hidden = true;
    msg.hidden = false;
    msg.textContent = '讀取雲端硬碟中…';
    try {
      const r = await window.googleAuth.listPdfs({ query: drive.query, pageToken: drive.next });
      drive.files.push(...(r.files || []));
      drive.next = r.nextPageToken || '';
      msg.hidden = drive.files.length > 0;
      msg.textContent = drive.query ? '找不到檔名符合的 PDF。' : '雲端硬碟裡沒有 PDF。';
    } catch (e) {
      if (e.needAuth) {
        msg.hidden = true;
        $('#ddAuth').hidden = false;
      } else {
        console.error(e);
        msg.textContent = '讀不到雲端硬碟，確認網路後再試一次。';
      }
    } finally {
      drive.loading = false;
      renderDrivePick();
    }
  }

  function renderDrivePick() {
    const have = new Set(store.data.myPapers.filter((m) => m.driveId).map((m) => m.driveId));
    $('#ddList').innerHTML = drive.files.map((f) => {
      const added = have.has(f.id);
      const when = f.modifiedTime ? fmtDate(iso(f.modifiedTime)) : '';
      const mb = f.size ? `${(Number(f.size) / 1048576).toFixed(1)} MB` : '';
      return `
        <li>
          <label class="dd-item${added ? ' is-added' : ''}">
            <input type="checkbox" data-dd="${esc(f.id)}" ${added ? 'disabled checked' : drive.picked.has(f.id) ? 'checked' : ''}>
            <span class="dd-name">${esc(f.name.replace(/\.pdf$/i, ''))}</span>
            <span class="dd-meta">${added ? '已加入' : [when, mb].filter(Boolean).join('・')}</span>
          </label>
        </li>`;
    }).join('');
    $('#ddMore').hidden = !drive.next;
    const n = drive.picked.size;
    $('#ddAdd').disabled = n === 0;
    $('#ddAdd').textContent = n ? `加入 ${n} 份` : '加入';
  }

  function bindDrivePick() {
    $('#ddSearch').addEventListener('submit', (e) => {
      e.preventDefault();
      drive.query = $('#ddQuery').value;
      loadDriveFiles(true);
    });
    $('#ddMore').addEventListener('click', () => loadDriveFiles(false));
    $('#ddList').addEventListener('change', (e) => {
      const cb = e.target.closest('[data-dd]');
      if (!cb) return;
      const f = drive.files.find((x) => x.id === cb.dataset.dd);
      if (!f) return;
      if (cb.checked) drive.picked.set(f.id, f);
      else drive.picked.delete(f.id);
      renderDrivePick();
    });
    // 授權會跳出 Google 視窗，必須在點擊當下呼叫
    $('#ddAuthBtn').addEventListener('click', async () => {
      try {
        const r = await window.googleAuth.authorizeDrive();
        if (r?.longTerm) toast('已連線 Google，之後會自動續期，不用再重新連線。');
        loadDriveFiles(true);
      } catch (e) {
        console.error(e);
        toast(/popup|closed/i.test(e.message) ? '授權視窗被關掉了，再按一次試試。' : `授權沒有完成：${e.message}`);
      }
    });
    $('#ddAdd').addEventListener('click', () => {
      const picked = [...drive.picked.values()];
      for (const f of picked) {
        store.data.myPapers.unshift({
          id: uid(), source: 'drive', driveId: f.id, name: f.name.replace(/\.pdf$/i, ''),
          subject: guessSubject(f.name), addedAt: today()
        });
      }
      $('#driveDialog').close();
      showAllMine();
      save();
      toast(`加入 ${picked.length} 份題本`);
    });
  }

  async function addFromDevice(files) {
    let added = 0;
    for (const file of files) {
      if (file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name)) continue;
      const id = uid();
      try {
        await idb.put(`pdf-${id}`, file);
      } catch (e) {
        console.error(e);
        toast('裝置空間不足，存不下這份 PDF。');
        break;
      }
      store.data.myPapers.unshift({
        id, source: 'local', blobId: `pdf-${id}`, name: file.name.replace(/\.pdf$/i, ''),
        subject: guessSubject(file.name), addedAt: today()
      });
      added++;
    }
    if (added) { showAllMine(); save(); toast(`加入 ${added} 份題本（只存在這台裝置）`); }
    else toast('只能加入 PDF 檔');
  }

  function bindPapers() {
    $('#ppSubjects').innerHTML = PAPER_SUBJECTS.map(([name]) =>
      `<button class="chip" type="button" data-psubj="${name}" aria-pressed="${name === '全部'}">${name}</button>`).join('');

    $$('[data-pkind]').forEach((b) => b.addEventListener('click', () => {
      papers.kind = b.dataset.pkind;
      renderPapers();
    }));
    $('#ppSubjects').addEventListener('click', (e) => {
      const b = e.target.closest('[data-psubj]');
      if (!b) return;
      papers.subject = b.dataset.psubj;
      renderPapers();
    });
    let searchTimer = null;
    $('#ppSearch').addEventListener('input', (e) => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => { papers.query = e.target.value; renderPapers(); }, 150);
    });

    $('#ppList').addEventListener('click', (e) => {
      const open = e.target.closest('[data-popen]');
      if (open) {
        const p = papers.catalog?.find((x) => x.id === open.dataset.popen);
        if (p) openPaper({ title: p.title, files: p.files, index: Number(open.dataset.pfile) });
        return;
      }
      const mopen = e.target.closest('[data-mopen]');
      if (mopen) {
        const m = store.data.myPapers.find((x) => x.id === mopen.dataset.mopen);
        if (m) openPaper({ title: m.name, mine: m });
        return;
      }
      const del = e.target.closest('[data-mdel]');
      if (del) {
        const ids = del.dataset.mdel.split(',');
        const ms = store.data.myPapers.filter((x) => ids.includes(x.id));
        if (!ms.length) return;
        const note = ms[0].source === 'drive' ? '（雲端硬碟裡的檔案不會被刪除）' : '';
        const what = ms.length > 1 ? `「${minePart(ms[0].name).stem}」的 ${ms.length} 個檔案` : `「${ms[0].name}」`;
        if (!confirm(`從清單移除${what}？${note}`)) return;
        ms.forEach((m) => {
          if (m.blobId) idb.del(m.blobId).catch(() => {});
          papers.blobs.delete(`mine:${m.id}`);
          delete store.data.paperDone[m.id];
        });
        store.data.myPapers = store.data.myPapers.filter((x) => !ms.includes(x));
        save();
        return;
      }
      const done = e.target.closest('[data-pdone]');
      if (done) {
        // 合併的題本會帶多個 id：有任一份標記過就全部取消，否則記在第一份（試題）上
        const ids = done.dataset.pdone.split(',');
        if (ids.some((i) => store.data.paperDone[i])) ids.forEach((i) => delete store.data.paperDone[i]);
        else store.data.paperDone[ids[0]] = today();
        save();
      }
    });
    $('#ppList').addEventListener('change', (e) => {
      const sel = e.target.closest('[data-msubj]');
      if (!sel) return;
      const ids = sel.dataset.msubj.split(',');
      store.data.myPapers.forEach((m) => { if (ids.includes(m.id)) m.subject = sel.value; });
      save();
    });

    $('#ppDrive').addEventListener('click', addFromDrive);
    $('#ppLocal').addEventListener('click', () => $('#ppLocalInput').click());
    $('#ppLocalInput').addEventListener('change', async (e) => {
      const files = [...e.target.files];
      e.target.value = '';
      if (files.length) await addFromDevice(files);
    });

    bindViewer();
    bindDrivePick();
    renderPapers();
    loadCatalog();
  }

  /* 打卡項目編輯 */
  function renderTaskEditor() {
    const tasks = store.data.tasks;
    $('#taskEditor').innerHTML = tasks.map((t, i) => `
      <li class="task-edit">
        <div class="task-edit-fields">
          <input type="text" class="te-name" data-i="${i}" value="${esc(t.name)}"
                 maxlength="20" placeholder="項目名稱" aria-label="第 ${i + 1} 項名稱">
          <input type="text" class="te-note" data-i="${i}"
                 value="${esc((t.note || '').replace('{goal}', store.data.goalHours))}"
                 maxlength="30" placeholder="說明（選填）" aria-label="第 ${i + 1} 項說明">
        </div>
        <button class="mi-del" type="button" data-task-del="${i}"
                aria-label="刪除「${esc(t.name)}」" ${tasks.length <= MIN_TASKS ? 'disabled' : ''}>✕</button>
      </li>`).join('');
    $('#taskAdd').disabled = tasks.length >= MAX_TASKS;
  }

  function bindTaskEditor() {
    renderTaskEditor();

    // 邊打字邊存，但不重繪編輯器本身，否則游標會跳掉
    $('#taskEditor').addEventListener('input', (e) => {
      const el = e.target;
      const i = Number(el.dataset.i);
      const task = store.data.tasks[i];
      if (!task) return;
      if (el.classList.contains('te-name')) task.name = el.value;
      else if (el.classList.contains('te-note')) task.note = el.value;
      store.save();
      renderCheckin();
    });

    $('#taskEditor').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-task-del]');
      if (!btn) return;
      const i = Number(btn.dataset.taskDel);
      const task = store.data.tasks[i];
      if (!task || store.data.tasks.length <= MIN_TASKS) return;
      if (!confirm(`刪除打卡項目「${task.name}」？\n過去的紀錄與點數不會改變。`)) return;
      store.data.tasks.splice(i, 1);
      save();
      renderTaskEditor();
      toast('已刪除項目');
    });

    $('#taskAdd').addEventListener('click', () => {
      if (store.data.tasks.length >= MAX_TASKS) return;
      store.data.tasks.push({ id: uid(), name: '新項目', note: '' });
      save();
      renderTaskEditor();
      $('#taskEditor .task-edit:last-child .te-name')?.focus();
    });
  }

  /* 顯示大小：加到主畫面後 iOS 停用雙指縮放，改由 app 自己提供 */
  function applyZoom(z) {
    document.documentElement.style.zoom = z === 1 ? '' : String(z);
    $$('.zoom-ctrl .seg-btn').forEach((b) =>
      b.setAttribute('aria-pressed', String(Number(b.dataset.zoom) === z)));
    moveTabIndicator(true);
  }

  /* ---------- 字體 ---------- */
  const FONT_FALLBACK = '-apple-system, BlinkMacSystemFont, "PingFang TC", "Microsoft JhengHei", sans-serif';
  const FONTS = {
    default: { label: '預設', note: '明體＋黑體' },
    sans:    { label: '黑體', note: '俐落好讀', family: '"Noto Sans TC"' },
    serif:   { label: '明體', note: '像課本', family: '"Noto Serif TC"', load: 'Noto+Serif+TC:wght@400;500;700' },
    kai:     { label: '文楷', note: '溫和手寫感', family: '"LXGW WenKai TC"', load: 'LXGW+WenKai+TC:wght@400;700' },
    round:   { label: '圓體', note: '可愛圓潤', family: '"Huninn"', load: 'Huninn' },
    hand:    { label: '芫荽', note: '手寫筆記', family: '"Iansui"', load: 'Iansui' },
    system:  { label: '系統', note: '最省流量', family: FONT_FALLBACK }
  };
  const FONT_SAMPLE = '學測戰情室';

  function loadFontCss(id, query) {
    if (document.getElementById(id)) return;
    const link = document.createElement('link');
    link.id = id;
    link.rel = 'stylesheet';
    link.href = `https://fonts.googleapis.com/css2?${query}&display=swap`;
    document.head.appendChild(link);
  }

  function applyFont(key) {
    const f = FONTS[key] ? FONTS[key] : FONTS.default;
    const root = document.documentElement;
    if (f.load) loadFontCss(`font-${key}`, `family=${f.load}`);
    if (f.family) {
      const stack = f.family === FONT_FALLBACK ? f.family : `${f.family}, ${FONT_FALLBACK}`;
      root.style.setProperty('--sans', stack);
      root.style.setProperty('--serif', stack);
    } else {
      root.style.removeProperty('--sans');
      root.style.removeProperty('--serif');
    }
    root.dataset.font = FONTS[key] ? key : 'default';
    $$('#fontGrid [data-font]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.font === root.dataset.font)));
    // 字寬改變會影響分頁指示條與圖表的位置
    if (document.fonts?.ready) document.fonts.ready.then(() => { moveTabIndicator(true); renderChart(); });
  }

  function renderFontGrid() {
    const grid = $('#fontGrid');
    if (!grid) return;
    grid.innerHTML = Object.entries(FONTS).map(([k, f]) => {
      const fam = f.family || 'var(--serif-default)';
      return `<button class="font-opt" type="button" role="radio" data-font="${k}" aria-checked="false">
        <span class="font-sample" style="font-family:${fam.replace(/"/g, '&quot;')}">${FONT_SAMPLE}</span>
        <span class="font-label">${f.label}</span><span class="font-note">${f.note}</span>
      </button>`;
    }).join('');
    grid.addEventListener('click', (e) => {
      const b = e.target.closest('[data-font]');
      if (!b) return;
      store.data.font = b.dataset.font;
      store.save();
      applyFont(store.data.font);
      toast(`字體換成「${FONTS[b.dataset.font].label}」`);
    });
  }

  // 只下載預覽那幾個字，打開設定頁才載入
  function loadFontPreviews() {
    const fams = ['Noto+Serif+TC', 'LXGW+WenKai+TC', 'Huninn', 'Iansui'].map((f) => `family=${f}`).join('&');
    loadFontCss('font-preview', `${fams}&text=${encodeURIComponent(FONT_SAMPLE)}`);
  }

  function bindZoom() {
    renderFontGrid();
    applyFont(store.data.font || 'default');
    applyZoom(store.data.zoom || 1);
    $$('.zoom-ctrl .seg-btn').forEach((b) => b.addEventListener('click', () => {
      const z = Number(b.dataset.zoom);
      store.data.zoom = z;
      store.save();
      applyZoom(z);
      renderChart();   // 容器寬度變了，圖表要重畫
    }));
  }

  /* 手機分頁切換 */
  /* ---------- 動畫：分頁進場、分頁指示條、對話框開關 ---------- */
  const EASE_OUT = 'cubic-bezier(.2, .8, .2, 1)';

  function visibleBlocks() {
    return $$('main > [data-group], main .bento > [data-group]')
      .filter((el) => getComputedStyle(el).display !== 'none');
  }

  // 依序淡入；只動 opacity／transform，交給合成層處理才順
  function animateIn(els, { y = 12, stagger = 45, max = 220, duration = 420 } = {}) {
    if (reduceMotion) return;
    els.forEach((el, i) => {
      el.getAnimations().forEach((a) => a.cancel());
      el.animate(
        [{ opacity: 0, transform: `translateY(${y}px)` }, { opacity: 1, transform: 'none' }],
        { duration, delay: Math.min(i * stagger, max), easing: EASE_OUT, fill: 'backwards' }
      );
    });
  }

  function moveTabIndicator(instant = false) {
    const nav = $('#tabbar');
    const ind = $('#tabInd');
    if (!nav || !ind) return;
    const tab = $('.tab[aria-selected="true"]');
    if (!tab || !tab.offsetWidth) { ind.style.opacity = '0'; return; }
    if (instant || reduceMotion) ind.classList.add('no-anim');
    ind.style.opacity = '1';
    ind.style.width = tab.offsetWidth + 'px';
    ind.style.height = tab.offsetHeight + 'px';
    ind.style.transform = `translate(${tab.offsetLeft}px, ${tab.offsetTop}px)`;
    if (instant || reduceMotion) { void ind.offsetWidth; ind.classList.remove('no-anim'); }
    nav.classList.add('has-ind');
  }

  // 對話框：開啟有進場動畫，關閉先播退場再真正關掉
  function bindDialogMotion() {
    if (reduceMotion || typeof HTMLDialogElement === 'undefined') return;
    const proto = HTMLDialogElement.prototype;
    const nativeClose = proto.close;
    const nativeShow = proto.showModal;
    proto.close = function (rv) {
      if (!this.open) return nativeClose.call(this, rv);
      if (this._closing) return;
      this._closing = true;
      this.classList.add('is-closing');
      this._closeTimer = setTimeout(() => {
        this._closing = false;
        this.classList.remove('is-closing');
        nativeClose.call(this, rv);
      }, 190);
    };
    proto.showModal = function () {
      // 還在播退場動畫時又被打開：取消這次關閉，它本來就還開著
      if (this._closing) {
        clearTimeout(this._closeTimer);
        this._closing = false;
        this.classList.remove('is-closing');
        return;
      }
      return nativeShow.call(this);
    };
  }

  function setView(name) {
    const changed = document.body.dataset.view !== name;
    document.body.dataset.view = name;
    $$('.tab').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.view === name)));
    renderViewHead();
    moveTabIndicator();
    if (name === 'settings') loadFontPreviews();
    window.scrollTo({ top: 0, behavior: 'auto' });
    if (changed) {
      animateIn([$('.view-titles')], { y: 6, duration: 320 });
      animateIn(visibleBlocks());
    }
    // 讀 offsetHeight 強制同步套用新版面，圖表才量得到容器寬度；
    // 仍隱藏時 renderChart 會自行略過。
    void document.body.offsetHeight;
    renderChart();
    renderExams();
  }

  function bindTabs() {
    document.body.dataset.view = 'today';
    $$('.tab').forEach((t) => t.addEventListener('click', () => setView(t.dataset.view)));
    // 設定移到標題列，分頁列才不會擠到六格
    $('#settingsOpen').addEventListener('click', () => setView('settings'));

    // 手機是底部分頁列、桌機是左側欄，兩者共用同一組分頁；寬度變了只需重畫圖表
    const mq = window.matchMedia('(max-width: 980px)');
    mq.addEventListener('change', () => renderChart());

    $('#glDueBtn').addEventListener('click', () => {
      setView('mistakes');
      if (store.data.mistakes.some(isDue) && $('#dueJump').textContent !== '顯示全部') $('#dueJump').click();
    });
  }

  /* 錯題分頁的待重寫提示點 */
  function renderTabDot() {
    const due = store.data.mistakes.filter(isDue).length;
    const dot = $('#tabDot');
    if (dot) dot.hidden = due === 0;
  }

  /* 游標微互動（僅桌機） */
  function bindCursor() {
    if (reduceMotion || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    const dot = $('#cursorDot');
    let x = 0, y = 0, cx = 0, cy = 0, on = false;
    window.addEventListener('mousemove', (e) => {
      x = e.clientX; y = e.clientY;
      if (!on) { on = true; cx = x; cy = y; dot.classList.add('is-on'); }
      const hot = e.target.closest('button, a, label.task, input, select, .mi-thumb, .heat-cell');
      dot.classList.toggle('is-hot', !!hot);
    });
    const loop = () => {
      cx += (x - cx) * 0.18;
      cy += (y - cy) * 0.18;
      dot.style.transform = `translate(${cx}px, ${cy}px)`;
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
    document.addEventListener('mouseleave', () => dot.classList.remove('is-on'));
  }

  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  /* ---------- 啟動 ---------- */
  async function init() {
    store.load();

    // 申請持久儲存，降低瀏覽器在空間不足時清掉資料的機率
    if (navigator.storage?.persist) {
      try {
        const already = await navigator.storage.persisted?.();
        if (!already) await navigator.storage.persist();
      } catch { /* 不支援就算了 */ }
    }

    bindTheme();
    bindCheckin();
    bindChart();
    bindRewards();
    bindExams();
    bindAgenda();
    bindMistakes();
    bindCertificate();
    bindEditDialog();
    bindReflect();
    bindSolve();
    bindPractice();
    bindDialogs();
    bindBackup();
    bindTaskEditor();
    bindPapers();
    bindZoom();
    bindTabs();
    bindCursor();
    renderAll();

    // 供 google.js / firebase.js 使用
    window.appToast = toast;
    window.appExportPayload = exportPayload;
    window.appImportPayload = importPayload;

    // 雲端同步只帶文字資料，圖片走 Drive
    window.appCloudSnapshot = () => JSON.parse(JSON.stringify(store.data));
    window.appApplyCloud = async (cloud) => {
      const { syncedAt, ...data } = cloud;
      store.data = Object.assign(defaults(), data);
      thumbCache.clear();
      taskSig = '';
      store.save();
      applyTheme(store.data.theme ?? 'light');
      applyZoom(store.data.zoom || 1);
      applyFont(store.data.font || 'default');
      renderTaskEditor();
      renderAll();
    };

    // 只讓眼前這一頁的區塊進場，隱藏分頁的卡片不必白跑動畫
    animateIn(visibleBlocks(), { stagger: 55, max: 280, duration: 520 });
    moveTabIndicator(true);
    window.addEventListener('resize', () => moveTabIndicator(true));
    if (document.fonts?.ready) document.fonts.ready.then(() => moveTabIndicator(true));

    // 跨過午夜時自動換到新的一天
    setInterval(() => {
      if ($('#todayChip').textContent.indexOf(fmtDate(today())) === -1) renderAll();
    }, 60000);
  }

  bindDialogMotion();

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
