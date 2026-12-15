/* ============================================================
   google.js — Google API 存取權杖

   登入本身由 firebase.js 處理（Firebase Auth 的 Google 登入會一併
   要到 drive.file 權限），這裡只負責：
   - 保管那組存取權杖，過期時用 GIS 靜默換發
   - 用 Gmail API 把兌換證書寄給使用者自己
   - 題目分頁：列出雲端硬碟裡的 PDF 讓使用者挑選、下載內容

   不用 Google Picker：Picker 是嵌在頁面裡的 Google 網頁，需要第三方
   Cookie，iPhone 的 Safari／主畫面 App 會擋掉而顯示「無法存取你的
   Google 帳戶」。改用 drive.readonly 自己列檔案，全部是一般 API 呼叫。

   資料備份已改由 Firestore 負責，不再需要 Drive 備份檔。
   ============================================================ */
(() => {
  'use strict';

  const CLIENT_ID = '175245453159-2ttjmdu5ehf9ss34r00ddbk7q8j09b8f.apps.googleusercontent.com';

  const SCOPES = [
    'https://www.googleapis.com/auth/gmail.send',
    'https://www.googleapis.com/auth/drive.file',
    'https://www.googleapis.com/auth/drive.readonly'   // 題目分頁：讀取雲端硬碟裡的題本
  ].join(' ');
  const DRIVE_READ = 'https://www.googleapis.com/auth/drive.readonly';

  const TOKEN_KEY = 'gsat-google-token';
  const GRANT_KEY = 'gsat-google-grant';   // 伺服器加密過的長期授權，只有本站伺服器解得開
  const API = '/api/google-token';

  let token = null;         // { access_token, expires_at }
  let tokenClient = null;
  let onTokenError = () => {};
  let hint = '';             // 目前登入的 Google 帳號，重新授權時直接帶入

  /* ---------- 小工具 ---------- */
  const b64 = (str) => {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    bytes.forEach((b) => { bin += String.fromCharCode(b); });
    return btoa(bin);
  };
  const b64url = (str) => b64(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

  const loadToken = () => {
    try {
      const t = JSON.parse(localStorage.getItem(TOKEN_KEY) || 'null');
      if (t && t.expires_at > Date.now() + 60000) return t;
    } catch { /* ignore */ }
    return null;
  };

  const saveToken = (t) => {
    token = t;
    try { localStorage.setItem(TOKEN_KEY, JSON.stringify(t)); } catch { /* ignore */ }
  };

  const isSignedIn = () => !!(token && token.expires_at > Date.now() + 60000);

  /* Firebase 登入時已取得帶 Drive 權限的權杖，直接沿用，
     使用者就不必為了圖片與寄信再登入第二次 */
  function adoptToken(accessToken, expiresInSec = 3600) {
    saveToken({ access_token: accessToken, expires_at: Date.now() + (expiresInSec - 60) * 1000 });
  }

  /* ---------- 權杖換發 ---------- */
  function initClient() {
    if (tokenClient || !window.google?.accounts?.oauth2) return;
    tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: CLIENT_ID,
      scope: SCOPES,
      callback: () => {},
      // 使用者關掉授權視窗等錯誤；由當下的呼叫者指定處理方式
      error_callback: (err) => onTokenError(err)
    });
  }

  /* 權杖過期時換一組。使用者已經授權過，所以通常不會再跳視窗。 */
  function refresh() {
    return new Promise((resolve, reject) => {
      initClient();
      if (!tokenClient) { reject(new Error('Google 登入元件尚未載入')); return; }
      tokenClient.callback = (res) => {
        if (res.error) { reject(new Error(res.error)); return; }
        adoptToken(res.access_token, res.expires_in);
        resolve(token);
      };
      tokenClient.requestAccessToken({ prompt: '', login_hint: hint || undefined });
    });
  }

  function signOut() {
    const grant = getGrant();
    if (grant) {
      idToken().then((id) => id && callServer({ action: 'revoke', grant, idToken: id })).catch(() => {});
      setGrant('');
    }
    if (token?.access_token && window.google?.accounts?.oauth2) {
      try { window.google.accounts.oauth2.revoke(token.access_token); } catch { /* ignore */ }
    }
    token = null;
    try { localStorage.removeItem(TOKEN_KEY); sessionStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ }
  }

  /* ---------- 長期授權（伺服器代換權杖，不會每小時過期） ---------- */
  const getGrant = () => { try { return localStorage.getItem(GRANT_KEY) || ''; } catch { return ''; } };
  const setGrant = (g) => {
    try { if (g) localStorage.setItem(GRANT_KEY, g); else localStorage.removeItem(GRANT_KEY); } catch { /* ignore */ }
  };
  const hasGrant = () => !!getGrant();

  let serverReadyP = null;
  const serverReady = () => {
    if (!serverReadyP) {
      serverReadyP = fetch(API).then((r) => (r.ok ? r.json() : {})).then((j) => !!j.ready).catch(() => false);
    }
    return serverReadyP;
  };

  const idToken = async () => {
    try { return (await window.appCloudSync?.idToken?.()) || null; } catch { return null; }
  };

  async function callServer(body) {
    const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(j.error || `HTTP ${r.status}`); e.revoked = !!j.revoked; throw e; }
    return j;
  }

  /* 有長期授權就靜默換一組新權杖，不跳任何視窗；成功回傳 true */
  let silentP = null;
  function silentRefresh() {
    const grant = getGrant();
    if (!grant) return Promise.resolve(false);
    if (silentP) return silentP;
    silentP = (async () => {
      const id = await idToken();
      if (!id) return false;
      try {
        const j = await callServer({ action: 'refresh', grant, idToken: id });
        adoptToken(j.access_token, j.expires_in);
        return true;
      } catch (e) {
        if (e.revoked) setGrant('');   // 使用者撤銷了授權，之後要重新連線
        console.warn('Google 授權換發失敗', e.message);
        return false;
      }
    })().finally(() => { silentP = null; });
    return silentP;
  }

  /* 用授權碼流程連線：只要按一次，之後由伺服器自動續期 */
  function connectLongTerm() {
    return new Promise((resolve, reject) => {
      const codeClient = window.google.accounts.oauth2.initCodeClient({
        client_id: CLIENT_ID,
        scope: SCOPES,
        ux_mode: 'popup',
        include_granted_scopes: true,
        login_hint: hint || undefined,
        callback: async (res) => {
          if (res.error) { reject(new Error(res.error)); return; }
          if (!window.google.accounts.oauth2.hasGrantedAnyScope(res, DRIVE_READ)) {
            reject(new Error('沒有勾選「查看雲端硬碟檔案」的權限'));
            return;
          }
          try {
            // 視窗已經關了，這時候才去拿 Firebase ID token（它也只有 1 小時，不能先存著）
            const id = await idToken();
            if (!id) throw new Error('請先在設定裡登入 Google 帳號');
            const j = await callServer({ action: 'exchange', code: res.code, idToken: id });
            adoptToken(j.access_token, j.expires_in);
            if (j.grant) setGrant(j.grant);
            resolve({ token, longTerm: !!j.grant });
          } catch (e) { reject(e); }
        },
        error_callback: (err) => reject(new Error(err?.type || 'popup_closed'))
      });
      codeClient.requestCode();
    });
  }

  /* 有權杖就用；過期了先靜默換發，最後才退回會跳視窗的舊做法 */
  async function freshToken() {
    if (isSignedIn()) return true;
    return silentRefresh();
  }

  const ensureToken = async () => {
    if (!(await freshToken())) await refresh();
    return token.access_token;
  };

  /* ---------- Gmail：寄兌換證書 ---------- */
  async function sendMail(to, subject, html) {
    const at = await ensureToken();
    const message = [
      `To: ${to}`,
      `Subject: =?UTF-8?B?${b64(subject)}?=`,
      'MIME-Version: 1.0',
      'Content-Type: text/html; charset="UTF-8"',
      'Content-Transfer-Encoding: base64',
      '',
      b64(html)
    ].join('\r\n');

    const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
      method: 'POST',
      headers: { Authorization: `Bearer ${at}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ raw: b64url(message) })
    });
    if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
    return true;
  }

  /* ---------- Drive：列出題本、下載題本 ---------- */

  /* 要求雲端硬碟讀取權限。會跳出 Google 授權視窗，所以只能在點擊當下呼叫。 */
  async function authorizeDrive() {
    if (!window.google?.accounts?.oauth2) throw new Error('Google 登入元件尚未載入，稍後再試');
    // 註：要在點擊當下打開視窗，所以只用已經拿到的結果，不在這裡等網路
    if (serverReadyCached === true && window.appCloudSync?.isSignedIn?.()) return connectLongTerm();
    return authorizeShortTerm();
  }

  /* 預先準備好伺服器狀態與 ID token，按下按鈕時才不必等網路（iPhone 會擋延遲開的視窗） */
  let serverReadyCached = null;
  async function prepare() {
    serverReadyCached = await serverReady();
    return { server: serverReadyCached, longTerm: hasGrant() };
  }

  function authorizeShortTerm() {
    return new Promise((resolve, reject) => {
      initClient();
      if (!tokenClient) { reject(new Error('Google 登入元件尚未載入，稍後再試')); return; }
      tokenClient.callback = (res) => {
        if (res.error) { reject(new Error(res.error)); return; }
        if (!window.google.accounts.oauth2.hasGrantedAnyScope(res, DRIVE_READ)) {
          reject(new Error('沒有勾選「查看雲端硬碟檔案」的權限'));
          return;
        }
        adoptToken(res.access_token, res.expires_in);
        resolve(token);
      };
      onTokenError = (err) => reject(new Error(err?.type || 'popup_closed'));
      tokenClient.requestAccessToken({ prompt: '', include_granted_scopes: true, login_hint: hint || undefined });
    });
  }

  /* 列出 PDF。沒有權杖或權限不足時丟出 needAuth，畫面改顯示授權按鈕。 */
  async function listPdfs(opts = {}, retried = false) {
    const { query = '', pageToken = '' } = opts;
    if (!(await freshToken())) { const e = new Error('需要授權'); e.needAuth = true; throw e; }
    const q = ["mimeType='application/pdf'", 'trashed=false'];
    const term = query.trim().replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    if (term) q.push(`name contains '${term}'`);
    const params = new URLSearchParams({
      q: q.join(' and '),
      orderBy: 'modifiedTime desc',
      pageSize: '40',
      fields: 'nextPageToken,files(id,name,modifiedTime,size)',
      supportsAllDrives: 'true',
      includeItemsFromAllDrives: 'true'
    });
    if (pageToken) params.set('pageToken', pageToken);
    const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params}`,
      { headers: { Authorization: `Bearer ${token.access_token}` } });
    if (res.status === 401 && !retried) {
      token = null;
      if (await silentRefresh()) return listPdfs(opts, true);
    }
    if (res.status === 401 || res.status === 403) {
      if (res.status === 401) token = null;
      const e = new Error(`Drive ${res.status}`);
      e.needAuth = true;
      throw e;
    }
    if (!res.ok) throw new Error(`Drive ${res.status}`);
    return res.json();
  }

  async function downloadDriveFile(id, retried = false) {
    const get = (at) => fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media&supportsAllDrives=true`,
      { headers: { Authorization: `Bearer ${at}` } });
    if (!(await freshToken())) { const e = new Error('需要授權'); e.status = 401; e.needAuth = true; throw e; }
    const res = await get(token.access_token);
    if (res.status === 401 && !retried) {
      token = null;
      if (await silentRefresh()) return downloadDriveFile(id, true);
    }
    if (!res.ok) {
      const err = new Error(`Drive ${res.status}`);
      err.status = res.status;
      err.needAuth = res.status === 401;
      if (err.needAuth) token = null;
      throw err;
    }
    return res.blob();
  }

  function mount() {
    if (!CLIENT_ID) return;
    // 載入 GIS，供權杖過期時靜默換發
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.defer = true;
    s.onload = initClient;
    document.head.appendChild(s);

    token = loadToken();
    prepare().catch(() => {});
  }

  const setHint = (email) => { hint = email || ''; };

  window.googleAuth = { isSignedIn, adoptToken, setHint, signOut, prepare, hasGrant, sendMail, authorizeDrive, listPdfs, downloadDriveFile, configured: !!CLIENT_ID };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
})();
