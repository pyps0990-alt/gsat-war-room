/* ============================================================
   /api/ai — AI 代理（Vercel Serverless Function）

   金鑰放在 Vercel 環境變數，永遠不會出現在前端：
   - GEMINI_API_KEY：Google Gemini（Flash／Pro）
   - ANTHROPIC_API_KEY：Anthropic Claude（選用，有設定才會出現在選單）
   前端只送出圖片或文字與要用的模型（engine），由這裡代為呼叫。
   GET /api/ai 回傳目前有哪些模型可用。

   模式：
   - extract：讀圖片，回傳題目簡述、科目、單元
   - reflect：看學生自己寫的「我錯在哪」，給一次回饋就停，不追加提示
   - solve：完整解題，並對照學生當時的作答找出錯在哪一步
   - practice：依錯題的觀念出一題新的學測風格選擇題（類題練習）
   ============================================================ */

/* 模型會退役（gemini-2.0-flash 就是這樣 404 的）。
   預設用 gemini-flash-latest 這個永遠指向現行 flash 的別名，
   另外準備後備清單，單一模型下架不會讓功能整個停擺。
   要指定特定模型就設環境變數 GEMINI_MODEL。 */
const GEMINI_MODELS = {
  flash: [process.env.GEMINI_MODEL, 'gemini-flash-latest', 'gemini-2.5-flash'].filter(Boolean),
  pro: [process.env.GEMINI_PRO_MODEL, 'gemini-pro-latest', 'gemini-2.5-pro'].filter(Boolean)
};
const CLAUDE_MODEL = process.env.CLAUDE_MODEL || 'claude-opus-5-5';

const ENGINES = {
  flash: { label: 'Gemini Flash', ready: () => !!process.env.GEMINI_API_KEY },
  pro: { label: 'Gemini Pro', ready: () => !!process.env.GEMINI_API_KEY },
  claude: { label: 'Claude', ready: () => !!process.env.ANTHROPIC_API_KEY }
};

const ENDPOINT = (model, key) =>
  `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`;

const SUBJECTS = ['國文', '英文', '數A', '物理', '化學', '生物', '地科'];
const REASONS = ['觀念混淆', '計算失誤', '審題粗心', '公式不熟', '題型新穎'];

/* 只接受來自自己網站的請求。擋不了刻意偽造，但能擋掉大部分濫用。 */
function allowedOrigin(req) {
  const origin = req.headers.origin || req.headers.referer || '';
  return !origin ||
    origin.includes('gsat-war-room') ||
    origin.includes('localhost') ||
    origin.includes('127.0.0.1');
}

const NO_LATEX = `數學式一律用一般文字與 Unicode 符號書寫（例如 x²、√3、π、≤、→、½、sin θ），
不要用 LaTeX、不要用 $ 符號、不要用 Markdown 粗體或標題。`;

const imagePart = (image, mimeType) =>
  image ? [{ inlineData: { mimeType: mimeType || 'image/jpeg', data: image } }] : [];

async function callGeminiRaw(key, parts, schema, temperature = 0.2, models = GEMINI_MODELS.flash) {
  const body = {
    contents: [{ parts }],
    generationConfig: {
      temperature,
      responseMimeType: 'application/json',
      responseSchema: schema
    }
  };

  let lastErr = '';
  for (const model of models) {
    const res = await fetch(ENDPOINT(model, key), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });

    if (res.ok) {
      const data = await res.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) throw new Error('Gemini 沒有回傳內容');
      return JSON.parse(text);
    }

    lastErr = `${res.status} ${(await res.text()).slice(0, 200)}`;
    // 模型不存在或已下架才換下一個；其他錯誤（金鑰無效、額度用盡）直接回報
    if (res.status !== 404) break;
    console.warn(`模型 ${model} 不可用，改試下一個：${lastErr}`);
  }
  throw new Error(`Gemini ${lastErr}`);
}

/* Gemini 的 responseSchema（OBJECT／STRING…）轉成 Claude 結構化輸出用的 JSON Schema */
function toJsonSchema(s) {
  const t = String(s.type).toLowerCase();
  const out = { type: t };
  if (s.enum) out.enum = s.enum;
  if (t === 'object') {
    out.properties = Object.fromEntries(Object.entries(s.properties).map(([k, v]) => [k, toJsonSchema(v)]));
    out.required = s.required || Object.keys(s.properties);
    out.additionalProperties = false;
  }
  if (t === 'array') out.items = toJsonSchema(s.items);
  return out;
}

let anthropicClient = null;
async function callClaude(parts, schema) {
  if (!anthropicClient) {
    const mod = require('@anthropic-ai/sdk');
    const Anthropic = mod.default || mod;
    anthropicClient = new Anthropic();          // 讀 ANTHROPIC_API_KEY
  }
  // Gemini 的 parts（文字＋inlineData 圖片）換成 Claude 的 content blocks，圖片放前面
  const images = parts.filter((p) => p.inlineData).map((p) => ({
    type: 'image',
    source: { type: 'base64', media_type: p.inlineData.mimeType || 'image/jpeg', data: p.inlineData.data }
  }));
  const texts = parts.filter((p) => p.text).map((p) => ({ type: 'text', text: p.text }));

  const response = await anthropicClient.beta.messages.create({
    model: CLAUDE_MODEL,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',                       // 被安全機制拒答時由伺服器自動改用其他模型
    output_config: {
      effort: 'medium',
      format: { type: 'json_schema', schema: toJsonSchema(schema) }
    },
    messages: [{ role: 'user', content: [...images, ...texts] }]
  });

  if (response.stop_reason === 'refusal') throw new Error('Claude 拒絕回答這題');
  if (response.stop_reason === 'max_tokens') throw new Error('Claude 的回答太長被截斷，請再試一次');
  const text = response.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  if (!text) throw new Error('Claude 沒有回傳內容');
  return JSON.parse(text);
}

module.exports = async (req, res) => {
  if (req.method === 'GET') {
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({
      engines: Object.fromEntries(Object.entries(ENGINES).map(([k, v]) => [k, { label: v.label, ready: v.ready() }]))
    });
    return;
  }
  if (req.method !== 'POST') { res.status(405).json({ error: '只接受 GET 或 POST' }); return; }
  if (!allowedOrigin(req)) { res.status(403).json({ error: '來源不允許' }); return; }

  const engine = ENGINES[req.body?.engine] ? req.body.engine : 'flash';
  if (!ENGINES[engine].ready()) {
    res.status(500).json({ error: engine === 'claude'
      ? '伺服器尚未設定 ANTHROPIC_API_KEY，請先改用 Gemini'
      : '伺服器尚未設定 GEMINI_API_KEY' });
    return;
  }
  const key = process.env.GEMINI_API_KEY;
  // 同一個呼叫介面：依選擇的模型送到 Gemini 或 Claude
  const callGemini = (parts, schema, temperature) => engine === 'claude'
    ? callClaude(parts, schema)
    : callGeminiRaw(key, parts, schema, temperature, GEMINI_MODELS[engine]);

  try {
    const { mode, image, mimeType, question, myError, subject,
      unit, answer, notes, myAnswer, avoid } = req.body || {};

    /* ---------- 讀題自動填表 ---------- */
    if (mode === 'extract') {
      if (!image) { res.status(400).json({ error: '沒有收到圖片' }); return; }

      const parts = [
        {
          text: `你是台灣高中生的學習助手。這是一張考題的截圖或照片。

請完成：
1. summary：用一句話描述這題在考什麼（20 字以內，繁體中文）。不要抄整段題目，也不要寫出答案。
2. subject：從這些選一個最貼近的科目：${SUBJECTS.join('、')}
3. unit：這題所屬的高中課程單元名稱（10 字以內，例如「等速圓周運動」「動態平衡」）。判斷不出來就回空字串。

重要：不要提供答案或解題步驟，學生要自己想。`
        },
        { inlineData: { mimeType: mimeType || 'image/jpeg', data: image } }
      ];

      const schema = {
        type: 'OBJECT',
        properties: {
          summary: { type: 'STRING' },
          subject: { type: 'STRING', enum: SUBJECTS },
          unit: { type: 'STRING' }
        },
        required: ['summary', 'subject', 'unit']
      };

      res.status(200).json(await callGemini(parts, schema));
      return;
    }

    /* ---------- 反思回饋：評一次就停 ---------- */
    if (mode === 'reflect') {
      if (!myError) { res.status(400).json({ error: '沒有收到自我診斷' }); return; }

      const parts = [{
        text: `你是台灣高中生的學習教練。學生做錯了一題，現在他自己寫下了「我覺得我錯在哪」。

題目：${question || '（未提供）'}
科目：${subject || '（未提供）'}
學生的自我診斷：${myError}

請完成：
1. verdict：判斷他的自我診斷是否切中要害，只能是 "準確"、"部分正確" 或 "還沒抓到"
2. feedback：兩到三句話的回饋（繁體中文）。如果他抓對了就確認並補一句該注意什麼；
   如果沒抓對，指出他忽略的方向，但**不要直接給答案或完整解法**。
3. reasons：從這些選出最符合的錯誤類型，可多選也可空陣列：${REASONS.join('、')}

重要原則：這是他唯一一次回饋，之後不會再給提示。所以要精準，但要留空間讓他自己完成最後一步。
不要說「你可以再想想」這種空話，要具體指出方向。`
      }];

      const schema = {
        type: 'OBJECT',
        properties: {
          verdict: { type: 'STRING', enum: ['準確', '部分正確', '還沒抓到'] },
          feedback: { type: 'STRING' },
          reasons: { type: 'ARRAY', items: { type: 'STRING', enum: REASONS } }
        },
        required: ['verdict', 'feedback', 'reasons']
      };

      res.status(200).json(await callGemini(parts, schema));
      return;
    }

    /* ---------- AI 解題＋錯點分析 ---------- */
    if (mode === 'solve') {
      if (!image && !question) { res.status(400).json({ error: '沒有題目內容' }); return; }

      const parts = [{
        text: `你是台灣的學測家教，要幫一位高三學生訂正一題他做錯的題目。

題目簡述：${question || '（見圖片）'}
科目：${subject || '（未提供）'}　單元：${unit || '（未提供）'}
${answer ? `學生登記的正確答案：${answer}（以這個為準；若明顯不合理請在 answer 說明）` : ''}
學生當時的作答或想法：${myAnswer || myError || '（沒有提供）'}
${image ? '題目原圖附在後面，以圖片內容為準。' : ''}

請完成：
1. answer：正確答案（選擇題寫選項代號與內容，計算題寫最終數值與單位），一句話。
2. steps：完整解題步驟，3～8 步，每步一句到兩句，按順序，學生照著能自己重算一次。
3. concept：這題的關鍵觀念或公式，一到兩句。
4. mistake：錯點分析。若有學生的作答或想法，具體指出他錯在哪一步、為什麼會那樣想；
   若沒有，說明這題最常見的錯法。兩到三句，直接講重點。
5. tip：下次遇到同類題的檢查要點，一句話。
6. reasons：從這些選出最符合的錯誤類型（可多選）：${REASONS.join('、')}
7. confidence：你對這個解答的把握，"高"、"中" 或 "低"（圖片不清楚、題目資訊不足時要誠實填低）。

${NO_LATEX}
全部用繁體中文（英文科的題目內容可保留英文）。`
      }, ...imagePart(image, mimeType)];

      const schema = {
        type: 'OBJECT',
        properties: {
          answer: { type: 'STRING' },
          steps: { type: 'ARRAY', items: { type: 'STRING' } },
          concept: { type: 'STRING' },
          mistake: { type: 'STRING' },
          tip: { type: 'STRING' },
          reasons: { type: 'ARRAY', items: { type: 'STRING', enum: REASONS } },
          confidence: { type: 'STRING', enum: ['高', '中', '低'] }
        },
        required: ['answer', 'steps', 'concept', 'mistake', 'tip', 'reasons', 'confidence']
      };

      res.status(200).json(await callGemini(parts, schema, 0.2));
      return;
    }

    /* ---------- 錯題練習：出一題同觀念的新題 ---------- */
    if (mode === 'practice') {
      if (!image && !question) { res.status(400).json({ error: '沒有題目內容' }); return; }
      const avoidList = Array.isArray(avoid) ? avoid.slice(-6).map((q) => `- ${String(q).slice(0, 120)}`).join('\n') : '';

      const parts = [{
        text: `你是台灣的學測命題老師。學生之前做錯了下面這題，請出一題「考同一個觀念、但不是同一題」的新題目讓他練習。

原題簡述：${question || '（見圖片）'}
科目：${subject || '（未提供）'}　單元：${unit || '（未提供）'}
${answer ? `原題答案：${answer}` : ''}
${notes ? `學生的訂正筆記：${String(notes).slice(0, 500)}` : ''}
${myError ? `學生之前錯在：${myError}` : ''}
${image ? '原題圖片附在後面。' : ''}
${avoidList ? `這些題目已經出過，不要重複：\n${avoidList}` : ''}

要求：
- 學測難度、單選題、4 個選項（options 只寫選項內容，不要加 (A) 之類的代號）。
- 換數字、換情境或換問法，讓學生必須真的用到那個觀念；最好有一個選項正好是他之前那種錯法會選的。
- 題目要能只靠文字作答，不要依賴圖片；需要的數據都寫在題目裡。
- 答案必須唯一且正確，自己先驗算一次。
- answer：正確選項的索引（0～3）。
- explanation：詳解，三到五句，說明正解並點出誘答選項錯在哪。
- concept：這題在練的觀念，10 字以內。

${NO_LATEX}
全部用繁體中文（英文科題目用英文出題、詳解用中文）。`
      }, ...imagePart(image, mimeType)];

      const schema = {
        type: 'OBJECT',
        properties: {
          question: { type: 'STRING' },
          options: { type: 'ARRAY', items: { type: 'STRING' } },
          answer: { type: 'INTEGER' },
          explanation: { type: 'STRING' },
          concept: { type: 'STRING' }
        },
        required: ['question', 'options', 'answer', 'explanation', 'concept']
      };

      const out = await callGemini(parts, schema, 0.8);
      if (!Array.isArray(out.options) || out.options.length < 2 ||
          !(out.answer >= 0 && out.answer < out.options.length)) {
        throw new Error('AI 出的題目格式不完整，請再試一次');
      }
      res.status(200).json(out);
      return;
    }

    res.status(400).json({ error: '未知的模式' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: String(e.message || e) });
  }
};
