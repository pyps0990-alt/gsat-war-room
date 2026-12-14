/* ============================================================
   /api/paper — 大考中心試卷 PDF 轉送（Vercel Serverless Function）

   大考中心的檔案不給跨網域讀取，直接嵌進頁面無法列印、
   下載也會被瀏覽器改成另開分頁。這裡改由同網域轉送：
   - 只接受 www.ceec.edu.tw/files/file_pool/ 底下的 PDF，不是開放代理
   - 串流轉送，檔案再大也不會撞到函式回應大小上限
   - ?dl=1 時加上下載用的檔名標頭
   - CDN 快取 30 天，同一份試卷不會一直回頭去抓大考中心
   ============================================================ */
const { Readable } = require('node:stream');

const ALLOWED = 'https://www.ceec.edu.tw/files/file_pool/';

module.exports = async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.status(405).json({ error: '只接受 GET' });
    return;
  }

  const raw = String(req.query.u || '');
  let url;
  try { url = new URL(raw); } catch { res.status(400).json({ error: '網址格式不對' }); return; }
  if (!url.href.startsWith(ALLOWED) || !/\.pdf$/i.test(url.pathname)) {
    res.status(400).json({ error: '只能轉送大考中心的試卷 PDF' });
    return;
  }

  let upstream;
  try {
    upstream = await fetch(url.href, { headers: { 'User-Agent': 'Mozilla/5.0 (gsat-war-room)' } });
  } catch (e) {
    res.status(502).json({ error: '連不上大考中心，稍後再試' });
    return;
  }
  if (!upstream.ok || !upstream.body) {
    res.status(upstream.status === 404 ? 404 : 502).json({ error: `大考中心回應 ${upstream.status}` });
    return;
  }

  let name = url.pathname.split('/').pop();
  try { name = decodeURIComponent(name); } catch { /* 保留原樣 */ }
  // 中文檔名用 RFC 5987 格式，另附 ASCII 備用名給舊瀏覽器
  const disposition = req.query.dl ? 'attachment' : 'inline';
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition',
    `${disposition}; filename="paper.pdf"; filename*=UTF-8''${encodeURIComponent(name)}`);
  const len = upstream.headers.get('content-length');
  if (len) res.setHeader('Content-Length', len);
  res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=2592000, immutable');
  res.status(200);

  if (req.method === 'HEAD') { res.end(); return; }
  Readable.fromWeb(upstream.body).pipe(res);
};
