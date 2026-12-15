/* ============================================================
   /api/google-token — 讓 Google 授權不再每小時過期

   瀏覽器自己拿到的 Google 權杖只有 1 小時，而且換不了新的。
   要長期有效，得用「授權碼」換一組 refresh token，而換的時候需要
   OAuth 用戶端密鑰，密鑰不能放前端，所以由這裡代辦。

   環境變數（Vercel）：
   - GOOGLE_CLIENT_SECRET：OAuth 用戶端（下面 CLIENT_ID 那一個）的密鑰
   沒設定時 GET 回 { ready:false }，前端就沿用每小時重新連線的做法。

   refresh token 不存在伺服器：用密鑰衍生的金鑰加密後交給使用者
   的裝置保管（grant）。grant 綁定 Firebase 使用者，換權杖時要附上
   那位使用者的 Firebase ID token，別人拿到 grant 也用不了。

   POST { action:'exchange', code, idToken }  → { access_token, expires_in, scope, grant }
   POST { action:'refresh', grant, idToken }  → { access_token, expires_in, scope }
   POST { action:'revoke',  grant, idToken }  → { ok:true }
   ============================================================ */
const crypto = require('node:crypto');

const CLIENT_ID = '175245453159-2ttjmdu5ehf9ss34r00ddbk7q8j09b8f.apps.googleusercontent.com';
const FIREBASE_PROJECT = 'gsat-war-room-f88ab';
const JWKS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

function allowedOrigin(req) {
  const origin = req.headers.origin || req.headers.referer || '';
  return !origin ||
    origin.includes('gsat-war-room') ||
    origin.includes('localhost') ||
    origin.includes('127.0.0.1');
}

const fail = (res, status, error, extra = {}) => res.status(status).json({ error, ...extra });

/* ---------- Firebase ID token 驗證（不需 Admin SDK） ---------- */
let jwks = null, jwksAt = 0;
async function getKeys() {
  if (jwks && Date.now() - jwksAt < 3600e3) return jwks;
  const r = await fetch(JWKS_URL);
  if (!r.ok) throw new Error(`jwks ${r.status}`);
  jwks = (await r.json()).keys || [];
  jwksAt = Date.now();
  return jwks;
}

const b64urlJson = (s) => JSON.parse(Buffer.from(s, 'base64url').toString('utf8'));

async function verifyIdToken(idToken) {
  if (typeof idToken !== 'string') return null;
  const parts = idToken.split('.');
  if (parts.length !== 3) return null;
  let header, payload;
  try { header = b64urlJson(parts[0]); payload = b64urlJson(parts[1]); } catch { return null; }
  if (header.alg !== 'RS256') return null;
  let jwk = (await getKeys()).find((k) => k.kid === header.kid);
  if (!jwk) { jwks = null; jwk = (await getKeys()).find((k) => k.kid === header.kid); }
  if (!jwk) return null;
  const ok = crypto.verify('RSA-SHA256', Buffer.from(`${parts[0]}.${parts[1]}`),
    crypto.createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(parts[2], 'base64url'));
  if (!ok) return null;
  const now = Math.floor(Date.now() / 1000);
  if (payload.aud !== FIREBASE_PROJECT) return null;
  if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT}`) return null;
  if (!(payload.exp > now - 60) || !(payload.iat < now + 300)) return null;
  if (!payload.sub) return null;
  return payload.sub;   // Firebase uid
}

/* ---------- grant 加解密 ---------- */
const keyFor = (secret) =>
  Buffer.from(crypto.hkdfSync('sha256', secret, 'gsat-war-room', 'google-grant-v1', 32));

function seal(secret, obj) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', keyFor(secret), iv);
  const body = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]);
  return ['v1', iv.toString('base64url'), body.toString('base64url'), c.getAuthTag().toString('base64url')].join('.');
}

function open(secret, grant) {
  try {
    const [v, iv, body, tag] = String(grant).split('.');
    if (v !== 'v1') return null;
    const d = crypto.createDecipheriv('aes-256-gcm', keyFor(secret), Buffer.from(iv, 'base64url'));
    d.setAuthTag(Buffer.from(tag, 'base64url'));
    return JSON.parse(Buffer.concat([d.update(Buffer.from(body, 'base64url')), d.final()]).toString('utf8'));
  } catch { return null; }
}

/* ---------- Google token endpoint ---------- */
async function tokenCall(params) {
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params)
  });
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, body: j };
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const secret = process.env.GOOGLE_CLIENT_SECRET;

  if (req.method === 'GET') return res.status(200).json({ ready: !!secret });
  if (req.method !== 'POST') return fail(res, 405, 'method');
  if (!allowedOrigin(req)) return fail(res, 403, 'origin');
  if (!secret) return fail(res, 503, 'not_configured');

  const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  let uid;
  try { uid = await verifyIdToken(b.idToken); } catch (e) { return fail(res, 502, 'verify_failed'); }
  if (!uid) return fail(res, 401, 'bad_id_token');

  if (b.action === 'exchange') {
    if (typeof b.code !== 'string' || !b.code) return fail(res, 400, 'no_code');
    const t = await tokenCall({
      code: b.code, client_id: CLIENT_ID, client_secret: secret,
      redirect_uri: 'postmessage', grant_type: 'authorization_code'
    });
    if (!t.ok) return fail(res, 400, t.body.error || 'exchange_failed');
    const out = { access_token: t.body.access_token, expires_in: t.body.expires_in, scope: t.body.scope };
    if (t.body.refresh_token) out.grant = seal(secret, { rt: t.body.refresh_token, uid });
    return res.status(200).json(out);
  }

  if (b.action === 'refresh' || b.action === 'revoke') {
    const g = open(secret, b.grant);
    if (!g || g.uid !== uid) return fail(res, 401, 'bad_grant', { revoked: true });
    if (b.action === 'revoke') {
      await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(g.rt)}`, { method: 'POST' }).catch(() => {});
      return res.status(200).json({ ok: true });
    }
    const t = await tokenCall({
      refresh_token: g.rt, client_id: CLIENT_ID, client_secret: secret, grant_type: 'refresh_token'
    });
    if (!t.ok) {
      // invalid_grant：使用者撤銷了授權或密碼變更，要重新連線一次
      const revoked = t.body.error === 'invalid_grant';
      return fail(res, revoked ? 401 : 502, t.body.error || 'refresh_failed', { revoked });
    }
    return res.status(200).json({ access_token: t.body.access_token, expires_in: t.body.expires_in, scope: t.body.scope });
  }

  return fail(res, 400, 'bad_action');
};
