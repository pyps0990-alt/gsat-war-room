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
    if (token?.access_token && window.google?.accounts?.oauth2) {
      try { window.google.accounts.oauth2.revoke(token.access_token); } catch { /* ignore */ }
    }
    token = null;
    try { localStorage.removeItem(TOKEN_KEY); sessionStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ }
  }

  const ensureToken = async () => {
    if (!isSignedIn()) await refresh();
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
  function authorizeDrive() {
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
  async function listPdfs({ query = '', pageToken = '' } = {}) {
    if (!isSignedIn()) { const e = new Error('需要授權'); e.needAuth = true; throw e; }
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
    if (res.status === 401 || res.status === 403) {
      if (res.status === 401) token = null;
      const e = new Error(`Drive ${res.status}`);
      e.needAuth = true;
      throw e;
    }
    if (!res.ok) throw new Error(`Drive ${res.status}`);
    return res.json();
  }

  async function downloadDriveFile(id) {
    const get = (at) => fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media&supportsAllDrives=true`,
      { headers: { Authorization: `Bearer ${at}` } });
    if (!isSignedIn()) { const e = new Error('需要授權'); e.status = 401; e.needAuth = true; throw e; }
    const res = await get(token.access_token);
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
  }

  const setHint = (email) => { hint = email || ''; };

  window.googleAuth = { isSignedIn, adoptToken, setHint, signOut, sendMail, authorizeDrive, listPdfs, downloadDriveFile, configured: !!CLIENT_ID };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
})();
