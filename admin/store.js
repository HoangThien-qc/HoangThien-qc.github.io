/* Nơi đọc và ghi dữ liệu: kho GitHub của Thien.
   File này công khai. KHÔNG bao giờ viết khóa hay mật khẩu vào đây. */
(function () {
  'use strict';

  const OWNER = 'hoangthien-qc', REPO = 'hoangthien-qc.github.io', BRANCH = 'main';
  const API = 'https://api.github.com/repos/' + OWNER + '/' + REPO;
  const KEY_SLOT = 'cht-admin-key';
  const ITERATIONS = 600000;

  /* ---------- Chuyển đổi dữ liệu ---------- */
  function toB64(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768));
    return btoa(s);
  }
  function fromB64(b64) {
    const s = atob(b64.replace(/\s/g, '')), out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }
  const utf8 = s => new TextEncoder().encode(s);
  const MIME = { webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', svg: 'image/svg+xml', pdf: 'application/pdf', css: 'text/css', js: 'text/javascript', html: 'text/html' };
  const mimeOf = path => MIME[path.split('.').pop().toLowerCase()] || 'application/octet-stream';

  class StoreError extends Error {
    constructor(code, message) { super(message); this.code = code; }
  }

  /* ---------- Két khóa: khóa GitHub được mã hóa bằng tài khoản + mật khẩu admin, chỉ nằm trong trình duyệt này ---------- */
  async function deriveKey(user, password, salt) {
    const base = await crypto.subtle.importKey('raw', utf8(user.trim().toLowerCase().normalize('NFC') + '\n' + password.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITERATIONS }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  const vault = {
    exists() { return !!localStorage.getItem(KEY_SLOT); },
    async save(token, user, password) {
      const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
      const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await deriveKey(user, password, salt), utf8(token)));
      localStorage.setItem(KEY_SLOT, JSON.stringify({ v: 1, salt: toB64(salt), iv: toB64(iv), data: toB64(data) }));
    },
    async open(user, password) {
      const box = JSON.parse(localStorage.getItem(KEY_SLOT));
      const key = await deriveKey(user, password, fromB64(box.salt));
      try {
        return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(box.iv) }, key, fromB64(box.data)));
      } catch (e) { throw new StoreError('password', 'Tài khoản hoặc mật khẩu chưa đúng.'); }
    },
    async connect(user, password) { return new GitHubStore(await vault.open(user, password)); }
  };

  /* ---------- GitHub ---------- */
  class GitHubStore {
    constructor(token) {
      this.token = token;
      this.demo = false;
      this.site = new URL('../', location.href).href;
    }
    async api(method, path, body) {
      let res;
      try {
        res = await fetch(API + path, {
          method, cache: 'no-store', credentials: 'omit',
          headers: Object.assign({ Authorization: 'Bearer ' + this.token }, body ? { 'Content-Type': 'application/json' } : {}),
          body: body ? JSON.stringify(body) : undefined
        });
      } catch (e) { throw new StoreError('network', 'Không kết nối được GitHub. Kiểm tra mạng rồi thử lại.'); }
      if (res.ok) return res.json();
      if (res.status === 401) throw new StoreError('auth', 'Khóa GitHub sai hoặc đã hết hạn. Cần tạo khóa mới.');
      if (res.status === 403 || res.status === 429) {
        if (res.headers.get('x-ratelimit-remaining') === '0') throw new StoreError('limit', 'GitHub đang giới hạn số lần gọi. Đợi vài phút rồi thử lại.');
        throw new StoreError('auth', 'Khóa GitHub không có quyền ghi vào kho. Khi tạo khóa cần chọn Contents: Read and write.');
      }
      if (res.status === 404) throw new StoreError('auth', 'Khóa GitHub không mở được kho ' + REPO + '. Khi tạo khóa cần chọn đúng kho này.');
      if (method === 'PATCH' && (res.status === 409 || res.status === 422)) throw new StoreError('conflict', 'Web vừa được cập nhật ở nơi khác.');
      throw new StoreError('api', 'GitHub báo lỗi ' + res.status + '. Thử lại sau ít phút.');
    }
    /* Thử quyền ghi bằng cách tạo một mẩu dữ liệu rời, không làm đổi web. */
    async verify() { await this.api('POST', '/git/blobs', { content: 'ok', encoding: 'utf-8' }); }

    async head() { return (await this.api('GET', '/git/ref/heads/' + BRANCH)).object.sha; }
    async snapshot(commit) {
      const sha = commit || await this.head();
      const treeSha = (await this.api('GET', '/git/commits/' + sha)).tree.sha;
      const tree = await this.api('GET', '/git/trees/' + treeSha + '?recursive=1');
      const files = new Map();
      tree.tree.forEach(t => { if (t.type === 'blob') files.set(t.path, t.sha); });
      return { commit: sha, tree: treeSha, files };
    }
    async bytes(sha) { return fromB64((await this.api('GET', '/git/blobs/' + sha)).content); }

    /* changes: Map đường dẫn → Blob (nội dung mới) | { sha } (nội dung đã có trên kho) | null (xóa) */
    async commit(base, changes, message) {
      const tree = [];
      for (const [path, val] of changes) {
        let sha = null;
        if (val instanceof Blob) sha = (await this.api('POST', '/git/blobs', { content: toB64(new Uint8Array(await val.arrayBuffer())), encoding: 'base64' })).sha;
        else if (val) sha = val.sha;
        tree.push({ path, mode: '100644', type: 'blob', sha });
      }
      const t = await this.api('POST', '/git/trees', { base_tree: base.tree, tree });
      const c = await this.api('POST', '/git/commits', { message, tree: t.sha, parents: [base.commit] });
      await this.api('PATCH', '/git/refs/heads/' + BRANCH, { sha: c.sha, force: false });
      return c.sha;
    }
    async history() {
      return (await this.api('GET', '/commits?sha=' + BRANCH + '&per_page=30')).map(c => ({ sha: c.sha, message: c.commit.message.split('\n')[0], date: c.commit.committer.date }));
    }
    urlOf(path) { return new URL(path, this.site).href; }

    /* Đợi GitHub Pages cập nhật: trang thật đã giống bản vừa đăng chưa? */
    async isLive(path, html) {
      try {
        const r = await fetch(this.urlOf(path) + '?t=' + Date.now(), { cache: 'no-store' });
        return html === null ? r.status === 404 : r.ok && (await r.text()) === html;
      } catch (e) { return false; }
    }
  }

  /* ---------- Bản nháp: giữ trong trình duyệt để lỡ đóng tab vẫn còn ---------- */
  function idb(mode, run) {
    return new Promise((ok, fail) => {
      const open = indexedDB.open('cht-admin', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('kv');
      open.onerror = () => fail(open.error);
      open.onsuccess = () => {
        const tx = open.result.transaction('kv', mode), req = run(tx.objectStore('kv'));
        tx.oncomplete = () => { open.result.close(); ok(req.result); };
        tx.onerror = tx.onabort = () => { open.result.close(); fail(tx.error); };
      };
    });
  }
  const draft = {
    load: () => idb('readonly', s => s.get('draft')).catch(() => null),
    save: d => idb('readwrite', s => s.put(d, 'draft')),
    clear: () => idb('readwrite', s => s.delete('draft')).catch(() => null)
  };

  window.CHT = { GitHubStore, StoreError, vault, draft, toB64, fromB64, mimeOf, OWNER, REPO };
})();
