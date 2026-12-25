/* Giao diện trang chỉnh sửa portfolio. JavaScript thuần, không thư viện. */
(function () {
  'use strict';
  const { StoreError, draft } = CHT, vault = window.CHT_DEMO ? window.CHT_DEMO.account : CHT.vault, C = CHTContent;
  const app = document.getElementById('app');
  const IDLE_LOCK = 30 * 60 * 1000;

  /* ---------- Tiện ích ---------- */
  function h(tag, props, ...children) {
    const e = document.createElement(tag);
    for (const k in props || {}) {
      const v = props[k];
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k === 'class') e.className = v;
      else if (k in e && k !== 'list' && k !== 'form') e[k] = v;
      else e.setAttribute(k, v === true ? '' : v);
    }
    children.flat(9).forEach(c => { if (c !== null && c !== undefined && c !== false) e.append(c.nodeType ? c : String(c)); });
    return e;
  }
  function toast(msg, bad) {
    document.querySelectorAll('.toast').forEach(t => t.remove());
    const t = h('div', { class: 'toast' + (bad ? ' toast--bad' : ''), role: bad ? 'alert' : 'status' }, msg);
    document.body.append(t); setTimeout(() => t.remove(), bad ? 9000 : 4500);
  }
  function modal(title, body, buttons, onclose) {
    const d = h('dialog', { class: 'modal', 'aria-label': title }, h('h2', {}, title), body, h('div', { class: 'modal__row' }, buttons));
    d.addEventListener('close', () => { d.remove(); if (onclose) onclose(); });
    document.body.append(d); d.showModal(); return d;
  }
  function confirmBox(title, text, yes, danger) {
    return new Promise(ok => {
      let answer = false;
      const d = modal(title, h('p', {}, text), [
        h('button', { class: 'b', type: 'button', onclick: () => d.close() }, 'Hủy'),
        h('button', { class: 'b ' + (danger ? 'b--danger' : 'b--main'), type: 'button', onclick: () => { answer = true; d.close(); } }, yes)
      ], () => ok(answer));
    });
  }
  async function busy(btn, label, job) {
    const old = btn.textContent; btn.disabled = true; btn.textContent = label;
    try { return await job(); } finally { btn.disabled = false; btn.textContent = old; }
  }
  const errText = e => e instanceof StoreError ? e.message : 'Có lỗi: ' + e.message;

  /* ---------- Trạng thái ---------- */
  let store, base, who = '';
  const pages = new Map();     // đường dẫn → { doc, html (lần đăng gần nhất) }
  let files = new Map();       // file mới chờ đăng: đường dẫn → Blob hoặc { sha }
  const blobUrls = new Map();  // xem trước ảnh vừa chọn
  let log = [], undo = [], redo = [], current = 'index.html', lang = 'vi', sel = null, homeList = null, phoneView = false;
  let busyPublishing = false;

  const parse = html => new DOMParser().parseFromString(html, 'text/html');
  const print = doc => '<!DOCTYPE html>\n' + doc.documentElement.outerHTML.replace(/>\s*<head>/, '>\n<head>').replace(/\s*<\/body>\s*<\/html>\s*$/, '\n</body>\n</html>\n');
  const docs = () => Array.from(pages.values(), p => p.doc);
  const docMap = () => new Map(Array.from(pages, ([k, p]) => [k, p.doc]));
  const changedPages = () => Array.from(pages).filter(([, p]) => print(p.doc) !== p.html).map(([k]) => k);
  const removedPages = () => Array.from(base.files.keys()).filter(f => isPage(f) && !pages.has(f));
  const isPage = f => /^[\w-]+\.html$/.test(f);
  const hasChanges = () => log.length > 0 && (files.size > 0 || changedPages().length > 0 || removedPages().length > 0);
  const pageExists = p => pages.has(p) || (!isPage(p) && (base.files.has(p) || files.has(p)));

  function snapshot() { return { html: new Map(Array.from(pages, ([k, p]) => [k, { html: print(p.doc), saved: p.html }])), files: new Map(files), log: log.slice(), current }; }
  function restore(s) {
    pages.clear();
    s.html.forEach((v, k) => pages.set(k, { doc: parse(v.html), html: v.saved }));
    files = new Map(s.files); log = s.log.slice(); if (pages.has(s.current)) current = s.current; else current = 'index.html';
    files.forEach((b, p) => { if (b instanceof Blob && !blobUrls.has(p)) blobUrls.set(p, URL.createObjectURL(b)); });
    sel = null; homeList = null;
  }
  /* Gọi TRƯỚC khi đổi gì đó, để nút Hoàn tác quay lại được. */
  function remember() { undo.push(snapshot()); if (undo.length > 40) undo.shift(); redo = []; }
  function note(msg) { if (!log.includes(msg)) log.push(msg); saveDraftSoon(); drawBar(); }

  let draftTimer;
  function saveDraftSoon() {
    clearTimeout(draftTimer);
    draftTimer = setTimeout(saveDraft, 800);
  }
  async function saveDraft() {
      if (!base || busyPublishing) return;
      if (!hasChanges()) { await draft.clear(); return; }
      await draft.save({ commit: base.commit, shas: Array.from(base.files).filter(([f]) => isPage(f)), pages: Array.from(pages, ([k, p]) => [k, print(p.doc), p.html]), files: Array.from(files), log })
        .catch(() => toast('Trình duyệt không lưu được bản nháp. Đừng đóng tab trước khi đăng.', true));
  }
  window.addEventListener('beforeunload', e => { if (base && hasChanges()) e.preventDefault(); });

  /* ---------- Đăng nhập ---------- */
  const TOKEN_URL = 'https://github.com/settings/personal-access-tokens/new?name=Chinh+sua+portfolio&description=Trang+chinh+sua+portfolio&target_name=' + CHT.OWNER + '&expires_in=365&contents=write';

  function gate(...body) { app.replaceChildren(h('main', { class: 'gate' }, h('div', { class: 'gate__card' }, h('p', { class: 'gate__logo' }, 'CHT'), ...body))); }
  function showLogin(message) {
    const us = h('input', { type: 'text', autocomplete: 'username', autocapitalize: 'none', spellcheck: false, required: true, id: 'us' });
    const pw = h('input', { type: 'password', autocomplete: 'current-password', required: true, id: 'pw' });
    const err = h('p', { class: 'err', role: 'alert' }, message || '');
    const btn = h('button', { class: 'b b--main b--wide' }, 'Đăng nhập');
    gate(h('h1', {}, 'Đăng nhập quản trị'), vault.hint && h('p', { class: 'hint' }, vault.hint),
      h('form', { onsubmit: e => { e.preventDefault(); err.textContent = ''; busy(btn, 'Đang đăng nhập…', async () => { try { const s = await vault.connect(us.value, pw.value); await enter(s); who = us.value.trim(); drawBar(); } catch (x) { err.textContent = errText(x); if (x.code === 'auth') err.append(' ', h('button', { type: 'button', class: 'link', onclick: () => showSetup() }, 'Nhập khóa mới')); } }); } },
        h('label', { htmlFor: 'us' }, 'Tài khoản'), us, h('label', { htmlFor: 'pw' }, 'Mật khẩu'), pw, err, btn),
      !vault.hint && h('button', { type: 'button', class: 'link', onclick: async () => { if (await confirmBox('Nhập khóa GitHub mới?', 'Khóa đang lưu trên trình duyệt này sẽ bị thay. Nội dung web không bị ảnh hưởng.', 'Nhập khóa mới')) showSetup(); } }, 'Quên mật khẩu hoặc cần đổi khóa GitHub'));
    us.focus();
  }
  function showSetup() {
    const token = h('input', { type: 'password', autocomplete: 'off', required: true, id: 'tk', placeholder: 'github_pat_…', spellcheck: false });
    const us = h('input', { type: 'text', autocomplete: 'username', autocapitalize: 'none', spellcheck: false, required: true, id: 'us', value: 'admin' });
    const p1 = h('input', { type: 'password', autocomplete: 'new-password', required: true, minLength: 10, id: 'p1' });
    const p2 = h('input', { type: 'password', autocomplete: 'new-password', required: true, id: 'p2' });
    const err = h('p', { class: 'err', role: 'alert' }), btn = h('button', { class: 'b b--main b--wide' }, 'Tạo tài khoản và vào chỉnh sửa');
    gate(h('h1', {}, 'Tạo tài khoản admin'), h('p', {}, 'Chỉ làm một lần trên mỗi trình duyệt. Những lần sau chỉ cần tài khoản và mật khẩu.'),
      h('ol', { class: 'steps' },
        h('li', {}, h('a', { href: TOKEN_URL, target: '_blank', rel: 'noopener noreferrer' }, 'Mở trang tạo khóa GitHub'), ' và đăng nhập. Tên, thời hạn và quyền đã điền sẵn.'),
        h('li', {}, 'Ở mục Repository access, chọn Only select repositories rồi chọn ', h('b', {}, CHT.REPO), '.'),
        h('li', {}, 'Bấm Generate token, sao chép khóa và dán vào ô bên dưới. Không gửi khóa này cho ai.')),
      h('form', { onsubmit: e => {
        e.preventDefault(); err.textContent = '';
        const t = token.value.trim();
        if (!/^github_pat_/.test(t)) { err.textContent = 'Khóa phải bắt đầu bằng github_pat_. Hãy tạo khóa bằng đường dẫn ở bước 1.'; return; }
        if (!us.value.trim()) { err.textContent = 'Hãy đặt tên tài khoản.'; return; }
        if (p1.value.length < 10) { err.textContent = 'Mật khẩu cần ít nhất 10 ký tự.'; return; }
        if (p1.value !== p2.value) { err.textContent = 'Hai ô mật khẩu chưa giống nhau.'; return; }
        busy(btn, 'Đang kiểm tra khóa…', async () => {
          try { const s = new CHT.GitHubStore(t); await s.verify(); await vault.save(t, us.value, p1.value); await enter(s); who = us.value.trim(); drawBar(); } catch (x) { err.textContent = errText(x); }
        });
      } },
        h('label', { htmlFor: 'tk' }, 'Khóa GitHub'), token,
        h('label', { htmlFor: 'us' }, 'Tên tài khoản'), us,
        h('label', { htmlFor: 'p1' }, 'Đặt mật khẩu (ít nhất 10 ký tự)'), p1,
        h('label', { htmlFor: 'p2' }, 'Nhập lại mật khẩu'), p2, err, btn),
      vault.exists() && h('button', { type: 'button', class: 'link', onclick: () => showLogin() }, 'Quay lại đăng nhập'));
  }

  /* Tự khóa sau 30 phút không dùng. Nội dung đang sửa vẫn giữ nguyên bên dưới. */
  let lastUse = Date.now(), locked = false;
  ['pointerdown', 'keydown'].forEach(t => document.addEventListener(t, () => { lastUse = Date.now(); }, true));
  setInterval(() => { if (store && !store.demo && !locked && !busyPublishing && Date.now() - lastUse > IDLE_LOCK) lock(); }, 20000);
  function lock() {
    locked = true; store.token = '';
    const pw = h('input', { type: 'password', autocomplete: 'current-password', id: 'pwl' }), err = h('p', { class: 'err', role: 'alert' }), btn = h('button', { class: 'b b--main b--wide' }, 'Mở khóa');
    const d = h('dialog', { class: 'modal modal--lock', oncancel: e => e.preventDefault() }, h('h2', {}, 'Trang đã tự khóa'), h('p', {}, 'Nội dung đang sửa vẫn còn. Nhập mật khẩu của tài khoản ' + who + ' để tiếp tục.'),
      h('form', { onsubmit: e => { e.preventDefault(); busy(btn, 'Đang mở…', async () => { try { store.token = (await vault.connect(who, pw.value)).token; locked = false; d.close(); d.remove(); } catch (x) { err.textContent = errText(x); } }); } }, h('label', { htmlFor: 'pwl' }, 'Mật khẩu'), pw, err, btn));
    document.body.append(d); d.showModal();
  }

  async function logout() {
    if (hasChanges() && !await confirmBox('Đăng xuất khi chưa đăng bài?', 'Phần đang sửa được giữ thành bản nháp trên trình duyệt này. Lần đăng nhập sau sẽ hỏi bạn có muốn sửa tiếp.', 'Đăng xuất')) return;
    clearTimeout(draftTimer); if (hasChanges()) await saveDraft();
    if (store) store.token = ''; base = null; store = null; if (view && !view.closed) view.close();
    showLogin();
  }

  /* Mở trang này ở 2 thẻ thì nháp của thẻ này đè nháp thẻ kia: báo ngay */
  const tabs = window.BroadcastChannel && new BroadcastChannel('cht-admin');
  const TWO = 'Trang chỉnh sửa đang mở ở một thẻ khác. Hãy chỉ sửa ở một thẻ để không mất bản nháp.';
  if (tabs) tabs.onmessage = e => { if (!base) return; if (e.data === 'hi') tabs.postMessage('here'); toast(TWO, true); };

  /* ---------- Tải nội dung ---------- */
  async function loadPages(snap) {
    const list = Array.from(snap.files).filter(([f]) => isPage(f)), out = new Map();
    await Promise.all(list.map(async ([f, sha]) => out.set(f, new TextDecoder().decode(await store.bytes(sha)))));
    return out;
  }
  function usePages(map) {
    pages.clear();
    Array.from(map.keys()).sort((a, b) => (b === 'index.html') - (a === 'index.html') || a.localeCompare(b)).forEach(k => { const doc = parse(map.get(k)); pages.set(k, { doc, html: print(doc) }); });
  }
  async function enter(s) {
    store = s;
    const snap = await s.snapshot(), map = await loadPages(snap);
    if (!map.has('index.html')) throw new Error('Không tìm thấy trang chủ trong kho.');
    base = snap; usePages(map); files = new Map(); log = []; undo = []; redo = []; sel = null; homeList = null; current = 'index.html';
    layout();
    if (tabs) tabs.postMessage('hi');
    const d = await draft.load();
    if (d && d.pages) offerDraft(d);
  }
  function offerDraft(d) {
    const now = new Map(Array.from(base.files).filter(([f]) => isPage(f))), same = d.shas.length === now.size && d.shas.every(([f, sha]) => now.get(f) === sha);
    const b = modal('Có bản nháp chưa đăng', h('div', {}, h('p', {}, same ? 'Lần trước bạn sửa dở và chưa đăng:' : 'Web đã được cập nhật sau khi bạn lưu nháp. Nếu dùng nháp này rồi đăng, phần cập nhật đó sẽ bị ghi đè. Trong nháp có:'), h('ul', {}, d.log.slice(0, 12).map(x => h('li', {}, x)))), [
      h('button', { class: 'b', type: 'button', onclick: () => { draft.clear(); b.close(); } }, 'Bỏ nháp'),
      h('button', { class: 'b b--main', type: 'button', onclick: () => {
        const cur = new Map(Array.from(pages, ([k, p]) => [k, p.html]));
        restore({ html: new Map(d.pages.map(([k, html, saved]) => [k, { html, saved: cur.has(k) ? cur.get(k) : saved }])), files: new Map(d.files), log: d.log, current: 'index.html' });
        redraw(); b.close();
      } }, 'Sửa tiếp')
    ]);
  }

  /* ---------- Khung màn hình ---------- */
  let ui = {};
  function layout() {
    ui = {
      page: h('select', { 'aria-label': 'Chọn trang', onchange: e => { current = e.target.value; sel = null; homeList = null; redraw(true); } }),
      lang: h('button', { class: 'b', type: 'button', title: 'Đổi ngôn ngữ xem trước', onclick: () => { lang = lang === 'vi' ? 'en' : 'vi'; drawBar(); if (frameDoc()) frameDoc().documentElement.lang = lang; } }),
      size: h('button', { class: 'b hide-m', type: 'button', onclick: () => { phoneView = !phoneView; drawBar(); } }),
      undo: h('button', { class: 'b', type: 'button', onclick: doUndo }, 'Hoàn tác'),
      redo: h('button', { class: 'b', type: 'button', onclick: doRedo }, 'Làm lại'),
      hist: h('button', { class: 'b', type: 'button', onclick: showHistory }, 'Bản cũ'),
      view: h('button', { class: 'b', type: 'button', onclick: showAsVisitor }, 'Xem thử'),
      out: h('button', { class: 'b', type: 'button', onclick: logout }, 'Đăng xuất'),
      pub: h('button', { class: 'b b--main', type: 'button', onclick: publish }),
      frame: h('iframe', { class: 'stage__frame', title: 'Xem trước trang' }),
      panel: h('aside', { class: 'panel', 'aria-label': 'Nội dung đang sửa' }),
      status: h('p', { class: 'bar__status', role: 'status' })
    };
    app.replaceChildren(h('div', { class: 'shell' },
      h('header', { class: 'bar' }, h('strong', { class: 'bar__logo' }, 'CHT'), ui.page, ui.lang, ui.size, ui.status, h('span', { class: 'bar__gap' }), ui.undo, ui.redo, ui.hist, ui.view, ui.pub, ui.out),
      store.demo && h('p', { class: 'demo-note' }, 'Đây là bản chạy thử. Mọi thay đổi chỉ nằm trong tab này, web thật không đổi.'),
      h('div', { class: 'work' }, h('div', { class: 'stage' }, ui.frame), ui.panel)));
    redraw(true);
  }
  function redraw(fresh) { drawBar(); if (fresh) openFrame(); else drawBody(); drawPanel(); }
  function pageName(p) { return p === 'index.html' ? 'Trang chủ' : 'Dự án: ' + (pages.get(p).doc.querySelector('.pj-title') ? C.titleOf(pages.get(p).doc.querySelector('.pj-hero')) : p); }
  function drawBar() {
    ui.page.replaceChildren(...Array.from(pages.keys(), p => h('option', { value: p, selected: p === current }, pageName(p))));
    ui.lang.textContent = lang === 'vi' ? 'Đang xem: Tiếng Việt' : 'Đang xem: English';
    ui.size.textContent = phoneView ? 'Khung: điện thoại' : 'Khung: máy tính';
    ui.frame.classList.toggle('is-phone', phoneView);
    ui.undo.disabled = !undo.length; ui.redo.disabled = !redo.length; ui.out.title = who ? 'Đang đăng nhập: ' + who : '';
    const n = log.length; ui.pub.textContent = n ? 'Đăng lên web (' + n + ')' : 'Đăng lên web'; ui.pub.disabled = !n || busyPublishing;
  }
  function step(from, to, msg) { const x = from.pop(); if (!x) return; to.push(snapshot()); const other = x.current !== current; restore(x); redraw(other); saveDraftSoon(); toast(msg); }
  const doUndo = () => step(undo, redo, 'Đã hoàn tác.'), doRedo = () => step(redo, undo, 'Đã làm lại.');
  /* Ctrl+Z, Ctrl+Y khi không đứng trong ô nhập */
  function keys(e) {
    if (!(e.ctrlKey || e.metaKey) || !base || locked || busyPublishing || document.querySelector('dialog[open]') || (e.target.closest && e.target.closest('input, textarea'))) return;
    const k = e.key.toLowerCase(); if (k === 'z' && !e.shiftKey) { e.preventDefault(); doUndo(); } else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); doRedo(); }
  }
  document.addEventListener('keydown', keys);

  /* ---------- Khung xem trước: bản sao của trang, bấm vào đâu sửa ở đó ---------- */
  let toModel = new Map(), toView = new Map();
  const frameDoc = () => ui.frame && ui.frame.contentDocument;
  const srcOf = p => blobUrls.get(p) || store.urlOf(p);
  function localUrl(u) { return /^\.\//.test(u) ? srcOf(u.slice(2)) : u; }
  const EDIT_CSS = `
    html { scroll-behavior: auto !important; }
    *, *::before, *::after { animation: none !important; }
    .topbar, .menu, .cursor, .blob, .lightbox, .skip-link { display: none !important; }
    .hero { min-height: 0 !important; } .hero__marquee { pointer-events: auto !important; }
    .hero__inner { pointer-events: none; } .hero__inner > * { pointer-events: auto; }
    .tl-item__year { position: static !important; }
    .gx-row { transform: none !important; margin: 0 !important; } .gx-track { width: auto !important; }
    .gx-set[aria-hidden="true"], .gx-set li:has([tabindex="-1"]) { display: none !important; }
    .gx-set > ul { flex-wrap: wrap; padding: 0 1rem !important; }
    .marquee__track > span + span { display: none; } .marquee__track { white-space: normal; } .skill-marquee { white-space: normal; }
    @media (max-width: 767px) { .hero__inner { grid-template-areas: "left" "right" "photo" !important; grid-template-columns: 1fr !important; } .hero__photo { width: min(86vw, 400px) !important; } .hero__name { font-size: 3rem !important; } }
    body, a, button { cursor: pointer !important; }
    .ed-hover { outline: 2px dashed #6D5BFF !important; outline-offset: 4px; }
    .ed-sel { outline: 3px solid #6D5BFF !important; outline-offset: 4px; }`;
  function openFrame() {
    const d = pages.get(current).doc, css = Array.from(d.querySelectorAll('link[rel="stylesheet"], link[rel="preconnect"]'), l => {
      const c = l.cloneNode(); c.setAttribute('href', localUrl(l.getAttribute('href'))); return c.outerHTML; }).join('');
    ui.frame.onload = () => { drawBody(); bindFrame(); };
    ui.frame.srcdoc = '<!DOCTYPE html><html lang="' + lang + '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">' + css + '<style>' + EDIT_CSS + '</style></head><body></body></html>';
  }
  function drawBody() {
    const f = frameDoc(); if (!f || !f.body) return;
    const src = pages.get(current).doc.body, body = f.importNode(src, true);
    toModel = new Map(); toView = new Map();
    (function pair(a, b) { toModel.set(b, a); toView.set(a, b); for (let x = a.firstChild, y = b.firstChild; x; x = x.nextSibling, y = y.nextSibling) pair(x, y); })(src, body);
    body.querySelectorAll('script').forEach(s => s.remove());
    body.querySelectorAll('[onerror]').forEach(e => e.removeAttribute('onerror'));
    body.querySelectorAll('img').forEach(i => {
      const p = (i.getAttribute('src') || '').replace(/^\.\//, '');
      i.removeAttribute('srcset'); i.removeAttribute('loading'); i.setAttribute('src', localUrl(i.getAttribute('src') || ''));
      // ảnh vừa đăng, GitHub Pages chưa cập nhật kịp: lấy thẳng từ kho
      i.addEventListener('error', async () => { if (!base.files.has(p) || blobUrls.has(p)) return; try { const u = URL.createObjectURL(new Blob([await store.bytes(base.files.get(p))], { type: CHT.mimeOf(p) })); blobUrls.set(p, u); i.src = u; } catch (e) {} }, { once: true });
    });
    body.querySelectorAll('.tl-item').forEach(e => e.classList.add('is-active'));
    refreshView();
    const y = f.defaultView.scrollY; f.documentElement.replaceChild(body, f.body); f.defaultView.scrollTo(0, y);
    markSel();
    if (f.documentElement.scrollWidth > f.documentElement.clientWidth + 4) toast('Có chữ quá dài đang làm trang bị tràn ngang. Hãy rút ngắn hoặc thêm dấu cách.', true);
  }
  function markSel(scroll) {
    const f = frameDoc(); if (!f) return;
    f.querySelectorAll('.ed-sel').forEach(e => e.classList.remove('ed-sel'));
    const v = sel && toView.get(sel); if (!v) return;
    v.classList.add('ed-sel');
    if (scroll) { const r = v.getBoundingClientRect(), vh = f.defaultView.innerHeight; if (r.top < 40 || r.top > vh * .7) f.defaultView.scrollTo({ top: f.defaultView.scrollY + r.top - 90 }); }
  }
  function hit(target) {
    let m = toModel.get(target); while (!m && target.parentNode) { target = target.parentNode; m = toModel.get(target); }
    for (let e = m; e && e.nodeType === 1; e = e.parentElement) if (C.typeOf(e)) return { block: e, at: m };
    return null;
  }
  function bindFrame() {
    const f = frameDoc(); f.addEventListener('keydown', keys);
    f.addEventListener('click', e => {
      e.preventDefault(); lastUse = Date.now();
      const r = hit(e.target); if (!r) return;
      sel = r.block; homeList = null; markSel(); drawPanel(r.at);
    }, true);
    let last;
    f.addEventListener('mouseover', e => { const r = hit(e.target), v = r && toView.get(r.block); if (v === last) return; if (last) last.classList.remove('ed-hover'); if (v) v.classList.add('ed-hover'); last = v; });
  }

  /* ---------- Bảng sửa bên phải ---------- */
  function drawPanel(focusAt) {
    const p = ui.panel; p.scrollTop = 0;
    if (sel && !pages.get(current).doc.contains(sel)) sel = null;
    if (sel) p.replaceChildren(...itemView(focusAt)); else if (homeList) p.replaceChildren(...listView()); else p.replaceChildren(...homeView());
    if (focusAt) { const t = p.querySelector('[data-hit]'); if (t) { t.focus({ preventScroll: true }); t.scrollIntoView({ block: 'center' }); } }
  }
  function pick(item) { sel = item; markSel(true); drawPanel(); }

  function homeView() {
    const doc = pages.get(current).doc, out = [h('h2', {}, 'Bạn muốn sửa gì?'), h('p', { class: 'hint' }, 'Bấm thẳng vào nội dung trên trang, hoặc chọn ở đây.')], menu = h('div', { class: 'menu' });
    const row = (name, sub, fn) => menu.append(h('button', { type: 'button', class: 'row', onclick: fn }, h('span', { class: 'row__name' }, name), h('span', { class: 'row__sub' }, sub)));
    if (current === 'index.html') {
      const single = (id, name) => { const e = doc.querySelector(C.byId(id).item); if (e) row(name, '', () => pick(e)); };
      single('name', 'Tên và chức danh'); single('photo', 'Ảnh chân dung'); single('intro', 'Lời giới thiệu và file CV'); single('stats', 'Số liệu'); single('aboutText', 'Phần giới thiệu bản thân');
      C.TYPES.filter(t => t.home).forEach(t => { const ls = Array.from(doc.querySelectorAll(t.list)); if (ls.length) row(t.home, ls.reduce((n, l) => n + C.itemsOf(l, t).length, 0) + ' mục', () => { homeList = { type: t, lists: ls }; drawPanel(); }); });
      single('contact', 'Email, số điện thoại');
      const so = doc.querySelector('.socials'); if (so) row('Mạng xã hội', C.itemsOf(so, C.byId('social')).length + ' mục', () => { homeList = { type: C.byId('social'), lists: [so] }; drawPanel(); });
    } else {
      Array.from(doc.querySelectorAll('main > *')).forEach(e => { const t = C.typeOf(e); if (t) row(t.name, t.id === 'pjHero' || t.id === 'pjCover' ? '' : C.titleOf(e), () => pick(e)); });
      const main = doc.querySelector('main.pj'); if (main) out.push(menu, addButton(main, C.byId('block')));
    }
    if (!menu.isConnected && !out.includes(menu)) out.push(menu);
    out.push(h('button', { type: 'button', class: 'row', onclick: seoBox }, h('span', { class: 'row__name' }, 'Tiêu đề và mô tả trên Google'), h('span', { class: 'row__sub' }, '')));
    return out;
  }
  function listView() {
    const { type, lists } = homeList;
    return [h('button', { type: 'button', class: 'link', onclick: () => { homeList = null; drawPanel(); } }, '← Tất cả'), h('h2', {}, type.home || type.name),
      lists.map((l, i) => [lists.length > 1 && h('h3', {}, 'Hàng ' + (i + 1)), listBox(l, type)])].flat(3).filter(Boolean);
  }
  function listBox(list, type) {
    const its = C.itemsOf(list, type);
    return h('div', { class: 'list' }, its.map((it, i) => {
      const name = C.titleOf(it), img = type.id === 'art' || type.id === 'tool' || type.id === 'cert' ? it.querySelector('img') : null;
      return h('div', { class: 'item' },
        h('button', { type: 'button', class: 'item__open', onclick: () => pick(it) }, img && h('img', { src: localUrl(img.getAttribute('src')), alt: '' }), h('span', {}, name)),
        its.length > 1 && [h('button', { type: 'button', class: 'ic', disabled: !i, 'aria-label': 'Đưa lên: ' + name, title: 'Đưa lên', onclick: () => doMove(it, -1) }, '↑'), h('button', { type: 'button', class: 'ic', disabled: i === its.length - 1, 'aria-label': 'Đưa xuống: ' + name, title: 'Đưa xuống', onclick: () => doMove(it, 1) }, '↓')],
        h('button', { type: 'button', class: 'ic ic--del', 'aria-label': 'Xóa: ' + name, title: 'Xóa', onclick: () => doRemove(it) }, '×'));
    }), addButton(list, type));
  }
  const addButton = (list, type) => h('button', { type: 'button', class: 'b b--add', onclick: () => doAdd(list, type) }, '+ Thêm ' + type.name.toLowerCase());

  function itemView(at) {
    const type = C.typeOf(sel), out = [], ups = [];
    for (let e = sel.parentElement; e; e = e.parentElement) if (C.typeOf(e)) ups.push(e);
    out.push(h('nav', { class: 'crumbs', 'aria-label': 'Đang ở' }, h('button', { type: 'button', class: 'link', onclick: () => { sel = null; homeList = null; markSel(); drawPanel(); } }, 'Tất cả'),
      ups.reverse().map(u => ['›', h('button', { type: 'button', class: 'link', onclick: () => pick(u) }, C.typeOf(u).name)])));
    out.push(h('h2', {}, type.name));
    if (type.id === 'case') { const p = C.pageOf(sel); out.push(pages.has(p) && h('button', { type: 'button', class: 'b b--wide', onclick: () => { current = p; sel = null; redraw(true); } }, 'Sửa trang chi tiết của dự án này →')); }
    C.fields(sel).forEach(f => out.push(fieldView(f, at)));
    if (type.list) {
      const its = C.itemsOf(C.listOf(sel, type), type), i = its.indexOf(sel);
      out.push(h('div', { class: 'acts' },
        its.length > 1 && [h('button', { type: 'button', class: 'b', disabled: !i, onclick: () => doMove(sel, -1) }, '↑ Đưa lên'), h('button', { type: 'button', class: 'b', disabled: i === its.length - 1, onclick: () => doMove(sel, 1) }, '↓ Đưa xuống')],
        type.id !== 'case' && h('button', { type: 'button', class: 'b', onclick: () => { const m = sel; change('Nhân bản ' + type.name.toLowerCase() + ': ' + C.titleOf(m), () => { sel = C.duplicate(m); }); } }, 'Nhân bản'),
        h('button', { type: 'button', class: 'b b--danger', onclick: () => doRemove(sel) }, 'Xóa')));
      if (type.id !== 'case') out.push(addButton(C.listOf(sel, type), type));
    } else if (type.removable) out.push(h('div', { class: 'acts' }, h('button', { type: 'button', class: 'b b--danger', onclick: () => doRemove(sel) }, 'Xóa phần này')));
    return out.filter(Boolean);
  }

  /* Một thay đổi có cấu trúc: nhớ bản cũ, làm, đồng bộ, vẽ lại */
  function change(msg, fn) {
    remember();
    try { if (fn() === false) { undo.pop(); return; } } catch (e) { restore(undo.pop()); redraw(); toast('Không làm được: ' + e.message, true); return; }
    settle(); note(msg); drawBody(); drawPanel(); markSel(true);
  }
  function settle() { pages.forEach(p => C.sync(p.doc)); C.syncProjects(docMap()); }

  const tname = item => C.typeOf(item).name + ': ' + C.titleOf(item);
  function doMove(item, step) { change('Đổi thứ tự ' + tname(item), () => C.move(item, step)); }
  async function doRemove(item) {
    const type = C.typeOf(item), name = tname(item), page = type.id === 'case' ? C.pageOf(item) : null;
    if (type.list) {
      const list = C.listOf(item, type), own = C.itemsOf(list, type);
      const spare = docs().some(d => Array.from(d.querySelectorAll(type.list)).some(l => l !== list && l.lang === list.lang && C.itemsOf(l, type).length));
      if (own.length === 1 && (type.id === 'case' || type.id === 'art' || !spare)) { toast('Cần giữ lại ít nhất 1 mục. Hãy thêm mục mới trước rồi xóa mục này.', true); return; }
    }
    const text = page && pages.has(page) ? 'Trang chi tiết của dự án cũng bị xóa. Sau khi đăng vẫn lấy lại được ở nút Bản cũ.' : 'Lỡ tay thì bấm Hoàn tác.';
    if (!await confirmBox('Xóa ' + name + '?', text, 'Xóa', true)) return;
    change('Xóa ' + name, () => {
      const up = item.parentElement.closest('*'); C.remove(item);
      if (page) pages.delete(page);
      if (sel === item) { sel = null; for (let e = up; e; e = e.parentElement) if (C.typeOf(e)) { sel = e; break; } }
    });
    if (page) toast('Nhớ xem lại câu giới thiệu phần Dự án nếu có nhắc số lượng dự án.');
  }
  function doAdd(list, type) {
    if (type.id === 'case') { newProject(list, type); return; }
    change('Thêm ' + type.name.toLowerCase(), () => { const m = C.add(list, type, docs()); if (!m) { toast('Không tìm thấy mẫu để thêm.', true); return false; } sel = m; homeList = null; });
    const first = ui.panel.querySelector('textarea, input'); if (first) first.focus();
  }
  function newProject(list, type) {
    const name = h('input', { id: 'np', required: true, maxLength: 60 }), err = h('p', { class: 'err', role: 'alert' });
    const go = () => {
      const n = C.clean(name.value), s = C.slug(n);
      if (!s) { err.textContent = 'Hãy nhập tên dự án.'; return; }
      let path = 'project-' + s + '.html'; for (let i = 2; pages.has(path) || base.files.has(path); i++) path = 'project-' + s + '-' + i + '.html';
      d.close();
      change('Thêm dự án: ' + n, () => {
        const home = pages.get('index.html').doc, src = Array.from(pages.values()).map(p => p.doc).find(x => x.querySelector('.pj-gallery')) || Array.from(pages).find(([k]) => k !== 'index.html')[1].doc;
        const page = C.newProjectPage(src, path, n, 'https://' + CHT.REPO + '/');
        const c = C.add(list, type, [home]);
        c.querySelectorAll('a[href]').forEach(a => a.setAttribute('href', './' + path));
        const main = c.querySelector('.case__media a[aria-label]'); if (main) main.setAttribute('aria-label', 'Open case study: ' + n);
        const t = c.querySelector('.case__title'); (t.querySelector('[lang]') ? Array.from(t.querySelectorAll('[lang]')) : [t]).forEach(e => { e.textContent = n; });
        pages.set(path, { doc: page, html: null }); sel = c; homeList = null;
      });
      toast('Đã tạo dự án và trang chi tiết. Điền xong thẻ này thì bấm "Sửa trang chi tiết".');
    };
    const d = modal('Thêm dự án mới', h('form', { onsubmit: e => { e.preventDefault(); go(); } }, h('label', { htmlFor: 'np' }, 'Tên dự án'), name, h('p', { class: 'hint' }, 'Mỗi dự án có 3 ảnh trên trang chủ và một trang chi tiết riêng.'), err), [
      h('button', { class: 'b', type: 'button', onclick: () => d.close() }, 'Hủy'), h('button', { class: 'b b--main', type: 'button', onclick: go }, 'Tạo dự án')]);
    name.focus();
  }

  /* ---------- Từng ô nhập ---------- */
  let uid = 0;
  function fieldView(f, at) {
    if (f.kind === 'text') return textField(f, at);
    if (f.kind === 'list') return h('section', { class: 'group' }, h('h3', {}, f.type.name + ' (' + C.itemsOf(f.el, f.type).length + ')'), listBox(f.el, f.type));
    if (f.kind === 'image') return imageField(f);
    if (f.kind === 'logo') return logoField(f);
    if (f.kind === 'year') return yearField(f);
    if (f.kind === 'icon') return iconField(f);
    if (f.kind === 'pdf') return pdfField(f);
    if (f.kind === 'link') return linkField(f);
    if (f.kind === 'pagelink') return pageLinkField(f);
    return null;
  }
  function textField(f, at) {
    const NAMES = { any: '', en: 'Tiếng Anh', vi: 'Tiếng Việt' };
    const box = h('fieldset', { class: 'field' }, h('legend', {}, f.label));
    Object.keys(f.nodes).forEach(k => {
      const node = f.nodes[k], id = 'f' + (++uid), raw = C.readText(node), empty = C.PLACE.test(raw), item = sel, short = raw.length < 60 && !/^(P|BLOCKQUOTE)$/.test(node.parentElement.tagName) && !node.parentElement.closest('p[lang], blockquote');
      let first = true;
      const inp = h(short && !empty ? 'input' : 'textarea', {
        id, value: empty ? '' : raw, placeholder: f.optional ? '' : 'Nhập ' + f.label.toLowerCase(), lang: k === 'any' ? undefined : k, 'aria-label': f.label + (NAMES[k] ? ', ' + NAMES[k].toLowerCase() : ''),
        'data-hit': at && (at === node || (at.nodeType === 1 && at.contains(node))) && !box.querySelector('[data-hit]'),
        oninput: () => {
          if (first) { remember(); first = false; }
          C.writeText(node, inp.value || (empty && !f.optional ? '[Điền: ' + f.label + ']' : ''));
          const v = toView.get(node); if (v) v.nodeValue = node.nodeValue;
          fit(inp); note('Sửa ' + tnameSafe(item));
        },
        onchange: () => { first = true; titleHooks(node); settle(); drawBody(); drawBar(); saveDraftSoon(); }
      });
      box.append(NAMES[k] ? h('label', { htmlFor: id }, NAMES[k]) : '', inp);
      requestAnimationFrame(() => fit(inp));
    });
    if (f.nodes.en && f.nodes.vi) box.classList.add('field--pair');
    return box;
  }
  const tnameSafe = i => { const t = C.typeOf(i); return t.list ? t.name + ': ' + C.titleOf(i) : t.name; };
  function fit(t) { if (t.tagName === 'TEXTAREA') { t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; } }
  /* Đổi tên thì tiêu đề tab, nhãn cho trình đọc màn hình cũng đổi theo */
  function titleHooks(node) {
    const el = node.parentElement; if (!el) return;
    const card = el.closest('.case__title') && el.closest('.case');
    if (card) { const a = card.querySelector('.case__media a[aria-label]'); if (a) a.setAttribute('aria-label', 'Open case study: ' + C.caseTitle(card, 'en')); }
    const cert = el.closest('.cert-card h3'); if (cert) { const b = cert.closest('.cert-card').querySelector('button[aria-label]'); if (b) b.setAttribute('aria-label', 'View ' + C.clean(cert.textContent) + ' certificate'); }
    const t = el.closest('.pj-title'); if (t) { const g = l => C.clean((t.querySelector('[lang="' + l + '"]') || t).textContent); C.setPageTitle(t.ownerDocument, g('en'), g('vi')); }
    const lead = el.closest('.pj-lead'); if (lead) { const m = lead.ownerDocument.querySelector('meta[name="description"]'), en = lead.querySelector('[lang="en"]'); if (m && !m.content && en && !C.PLACE.test(en.textContent)) { const s = C.clean(en.textContent); C.setPageDesc(lead.ownerDocument, s.length > 155 ? s.slice(0, 154).replace(/\s\S*$/, '') + '…' : s); } }
  }

  function yearField(f) {
    const y = C.readYear(f.el), item = sel;
    const from = h('input', { value: y.from, inputMode: 'numeric', 'aria-label': 'Bắt đầu' }), to = h('input', { value: y.to, inputMode: 'numeric', 'aria-label': 'Kết thúc', disabled: y.now }), now = h('input', { type: 'checkbox', checked: y.now });
    const err = h('p', { class: 'err', role: 'alert' });
    const save = () => { const v = { from: C.clean(from.value), to: C.clean(to.value), now: now.checked }; err.textContent = C.yearError(v); if (!err.textContent) change('Sửa ' + tname(item), () => C.writeYear(f.el, v)); };
    [from, to].forEach(i => i.addEventListener('change', save));
    now.addEventListener('change', () => { if (!now.checked && !to.value) to.value = String(new Date().getFullYear()); save(); });
    return h('fieldset', { class: 'field' }, h('legend', {}, 'Thời gian làm'), h('div', { class: 'years' }, from, '—', to), h('label', { class: 'check' }, now, 'Đang làm ở đây'), err);
  }
  function iconField(f) {
    const socials = !!f.el.closest('.socials'), item = sel, seen = new Map();
    docs().forEach(d => d.querySelectorAll(socials ? '.socials svg' : '.duty__icon svg').forEach(s => seen.set(s.innerHTML, s)));
    (socials ? EXTRA_SOCIAL : EXTRA_DUTY).forEach(d => { const s = f.el.cloneNode(true), p = f.el.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'path'); if (socials) p.setAttribute('fill', 'currentColor'); else Object.entries({ fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }).forEach(([k, v]) => p.setAttribute(k, v)); p.setAttribute('d', d); s.replaceChildren(p); seen.set(s.innerHTML, s); });
    return h('fieldset', { class: 'field' }, h('legend', {}, 'Biểu tượng'), h('div', { class: 'icons' }, Array.from(seen.values(), (s, i) => h('button', { type: 'button', 'aria-label': 'Biểu tượng ' + (i + 1), 'aria-pressed': s.innerHTML === f.el.innerHTML ? 'true' : 'false', onclick: () => change('Đổi biểu tượng ' + tname(item), () => { f.el.replaceChildren(...Array.from(s.cloneNode(true).childNodes)); }) }, document.importNode(s, true)))));
  }
  const EXTRA_DUTY = ['M13 2L3 14h9l-1 8 10-12h-9z', 'M12 2l8 4v6c0 5-3.5 8.5-8 10-4.500-1.500-8-5-8-10V6z', 'M16 18l6-6-6-6M8 6l-6 6 6 6', 'M4 20V10M12 20V4M20 20v-7'];
  const EXTRA_SOCIAL = [
    'M12 2a10 10 0 0 0-3.160 19.490c.5.090.680-.220.680-.480v-1.700c-2.780.600-3.370-1.340-3.370-1.340-.450-1.160-1.110-1.470-1.110-1.470-.910-.620.070-.610.070-.610 1 .070 1.530 1.030 1.530 1.030.900 1.530 2.340 1.090 2.910.830.090-.650.350-1.090.640-1.340-2.220-.250-4.560-1.110-4.560-4.940 0-1.090.390-1.980 1.030-2.680-.100-.250-.450-1.270.100-2.650 0 0 .840-.270 2.750 1.020a9.560 9.560 0 0 1 5 0c1.910-1.290 2.750-1.020 2.750-1.020.550 1.380.200 2.400.100 2.650.640.700 1.030 1.590 1.030 2.680 0 3.840-2.340 4.690-4.570 4.940.360.310.680.920.680 1.850v2.750c0 .270.180.580.690.480A10 10 0 0 0 12 2z',
    'M10.600 13.400a1 1 0 0 1 0-1.400l3.500-3.500a1 1 0 1 1 1.400 1.400L12 13.400a1 1 0 0 1-1.400 0zM7.100 19.900a5 5 0 0 1-3.500-8.500l2.800-2.800a1 1 0 0 1 1.400 1.400L5 12.800a3 3 0 0 0 4.200 4.200l2.800-2.800a1 1 0 0 1 1.400 1.400l-2.800 2.800a5 5 0 0 1-3.500 1.500zm9.900-4.500a1 1 0 0 1-.700-1.700L19 11a3 3 0 0 0-4.200-4.200L12 9.600a1 1 0 0 1-1.400-1.400l2.800-2.800a5 5 0 0 1 7.100 7.100l-2.800 2.800a1 1 0 0 1-.700.100z'
  ];
  function linkField(f) {
    const id = 'f' + (++uid), item = sel, err = h('p', { class: 'err', role: 'alert' });
    const inp = h('input', { id, type: 'url', value: f.el.getAttribute('href') === 'https://' ? '' : f.el.getAttribute('href'), placeholder: 'https://…', onchange: () => {
      let v = inp.value.trim(); if (v && !/^[a-z]+:/i.test(v)) v = 'https://' + v;
      if (!/^https?:/.test(v) || !C.safeUrl(v)) { err.textContent = 'Địa chỉ chưa đúng. Ví dụ: https://www.linkedin.com/in/ten'; return; }
      change('Sửa ' + tname(item), () => { f.el.setAttribute('href', v); const n = f.el.querySelector('span:not(.btn__arrow)'); if (f.el.hasAttribute('aria-label') && n && !C.PLACE.test(n.textContent)) f.el.setAttribute('aria-label', C.clean(n.textContent)); });
    } });
    return h('div', { class: 'field' }, h('label', { htmlFor: id, class: 'legend' }, 'Địa chỉ liên kết'), inp, err);
  }
  function pageLinkField(f) {
    const id = 'f' + (++uid), item = sel, cur = f.el.getAttribute('href');
    return h('div', { class: 'field' }, h('label', { htmlFor: id, class: 'legend' }, 'Mở tới trang'), h('select', { id, onchange: e => change('Sửa ' + tname(item), () => f.el.setAttribute('href', e.target.value)) },
      !pages.has(cur.slice(2)) && h('option', { value: cur, selected: true }, 'Trang đã xóa, chọn trang khác'),
      Array.from(pages.keys()).filter(p => p !== 'index.html').map(p => h('option', { value: './' + p, selected: './' + p === cur }, pageName(p)))));
  }

  /* ---------- Chọn file: ảnh tự thu nhỏ, nén WebP, bỏ thông tin GPS và máy chụp ---------- */
  function chooser(label, accept, run) {
    const inp = h('input', { type: 'file', accept, class: 'file', 'aria-label': label });
    const btn = h('span', { class: 'b b--file', 'aria-hidden': 'true' }, label);
    inp.addEventListener('change', async () => { const f = inp.files[0]; if (!f) return; btn.textContent = 'Đang xử lý…'; try { await run(f); } catch (e) { toast(e.message, true); } btn.textContent = label; inp.value = ''; });
    return h('label', { class: 'filewrap' }, inp, btn);
  }
  async function decode(file) {
    if (/svg/.test(file.type) || !/^image\//.test(file.type)) throw new Error('Hãy chọn ảnh JPG, PNG hoặc WebP.');
    if (file.size > 30 * 1048576) throw new Error('Ảnh lớn hơn 30 MB. Hãy chọn ảnh nhỏ hơn.');
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) { throw new Error('Trình duyệt không đọc được ảnh này. Hãy lưu lại thành JPG hoặc PNG.'); }
  }
  async function encode(bmp, maxW, maxH, q) {
    const k = Math.min(1, maxW / bmp.width, maxH / bmp.height), w = Math.max(1, Math.round(bmp.width * k)), hh = Math.max(1, Math.round(bmp.height * k));
    const c = h('canvas', { width: w, height: hh }), x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(bmp, 0, 0, w, hh);
    const out = t => new Promise(ok => c.toBlob(ok, t, q));
    let b = await out('image/webp'), ext = 'webp';
    if (!b || b.type !== 'image/webp') { // Safari không nén được WebP
      const px = x.getImageData(0, 0, w, hh).data; let clear = false; for (let i = 3; i < px.length; i += 4) if (px[i] < 250) { clear = true; break; }
      b = await out(clear ? 'image/png' : 'image/jpeg'); ext = clear ? 'png' : 'jpg';
    }
    if (!b) throw new Error('Không xử lý được ảnh này.');
    return { blob: b, w, h: hh, ext };
  }
  function stash(name, img) { const path = 'assets/img/uploads/' + name + '.' + img.ext; files.set(path, img.blob); blobUrls.set(path, URL.createObjectURL(img.blob)); return { path, w: img.w, h: img.h }; }
  const fileName = file => (C.slug(file.name.replace(/\.[^.]+$/, '')) || 'anh') + '-' + Date.now().toString(36);

  function imageField(f) {
    const img = f.el, item = sel, kind = C.imageKind(img), hero = !!img.closest('.hero__photo'), hidden = !!img.closest('[aria-hidden="true"]');
    const pickFile = chooser('Chọn ảnh khác', 'image/png,image/jpeg,image/webp', async file => {
      const bmp = await decode(file), name = fileName(file), out = {};
      const sm = await encode(bmp, kind === 'icon' ? 240 : hero ? 900 : 760, kind === 'icon' ? 240 : 2400, .8), full = kind === 'full' ? await encode(bmp, 1400, 4200, .84) : null;
      if (!pages.get(current).doc.contains(img)) throw new Error('Mục này đã thay đổi. Hãy chọn lại ảnh.');
      change('Đổi ảnh ' + tname(item), () => { out.sm = stash(name + '-sm', sm); if (full) out.full = stash(name, full); C.setImage(img, out); });
      if (hero && bmp.height < bmp.width) toast('Ảnh chân dung nên là ảnh dọc, đã tách nền thì đẹp nhất.');
    });
    const box = h('fieldset', { class: 'field' }, h('legend', {}, f.label), h('div', { class: 'pic' }, h('img', { src: localUrl(img.getAttribute('src')), alt: '' }), pickFile));
    if (hero) box.append(h('p', { class: 'hint' }, 'Nên dùng ảnh dọc, đã tách nền (PNG).'));
    if (!hidden && kind !== 'icon' && !img.closest('.pj-next')) {
      const id = 'f' + (++uid); let first = true;
      const alt = h('input', { id, value: img.alt, oninput: () => { if (first) { remember(); first = false; } img.setAttribute('alt', alt.value.trim()); note('Sửa ' + tname(item)); }, onchange: () => { first = true; settle(); saveDraftSoon(); } });
      box.append(h('label', { htmlFor: id }, 'Mô tả ảnh (cho Google và người khiếm thị)'), alt);
    }
    return box;
  }
  function logoField(f) {
    const item = sel, img = f.el.querySelector('img');
    const pickFile = chooser(img ? 'Chọn logo khác' : 'Chọn logo', 'image/png,image/jpeg,image/webp', async file => { const e = await encode(await decode(file), 320, 240, .9), n = fileName(file); change('Đổi logo ' + tname(item), () => C.setLogo(f.el, stash(n, e))); });
    const box = h('fieldset', { class: 'field' }, h('legend', {}, 'Logo'), h('div', { class: 'pic pic--logo' }, img ? h('img', { src: localUrl(img.getAttribute('src')), alt: '' }) : h('span', { class: 'mono' }, f.el.textContent.trim() || 'Chưa có'), pickFile, img && h('button', { type: 'button', class: 'b', onclick: () => change('Bỏ logo ' + tname(item), () => C.removeLogo(f.el)) }, 'Bỏ logo')));
    if (!img) {
      const m = f.el.querySelector('.logo-badge__mono');
      const i = h('input', { value: m.textContent, maxLength: 3, 'aria-label': 'Chữ thay logo', onchange: () => change('Sửa ' + tname(item), () => { m.textContent = i.value.trim().toUpperCase(); }) });
      box.append(h('p', { class: 'hint' }, 'Chưa có logo thì web hiện các chữ này:'), i);
    }
    return box;
  }
  function pdfField(f) {
    const path = f.el.getAttribute('href').replace(/^\.\//, ''), item = sel;
    const see = h('button', { type: 'button', class: 'link', onclick: () => window.open(srcOf(path), '_blank', 'noopener') }, files.has(path) ? 'Xem CV mới chọn' : 'Xem CV đang dùng');
    return h('fieldset', { class: 'field' }, h('legend', {}, f.label), h('div', { class: 'pic' }, see, chooser('Chọn file PDF mới', 'application/pdf', async file => {
      if (file.size > 10 * 1048576) throw new Error('File CV lớn hơn 10 MB.');
      const head = new TextDecoder('latin1').decode(await file.slice(0, 5).arrayBuffer()); if (head !== '%PDF-') throw new Error('File này không phải PDF.');
      change('Thay ' + f.label, () => { const b = new Blob([file], { type: 'application/pdf' }); files.set(path, b); blobUrls.set(path, URL.createObjectURL(b)); sel = item; });
      toast('Đã nhận CV mới. Đăng lên web để dùng.');
    })));
  }
  function seoBox() {
    const doc = pages.get(current).doc, meta = doc.querySelector('meta[name="description"]'), home = current === 'index.html';
    const t = h('input', { id: 's1', value: doc.title }), en = h('textarea', { id: 's2', rows: 3, value: meta.content }), vi = h('textarea', { id: 's3', rows: 3, value: meta.dataset.vi || '' });
    const d = modal('Tiêu đề và mô tả trên Google', h('form', { onsubmit: e => e.preventDefault() },
      home && [h('label', { htmlFor: 's1' }, 'Tiêu đề trang'), t], h('label', { htmlFor: 's2' }, 'Mô tả tiếng Anh (khoảng 150 ký tự)'), en, home && [h('label', { htmlFor: 's3' }, 'Mô tả tiếng Việt (để trống thì giữ câu đang dùng)'), vi]), [
      h('button', { class: 'b', type: 'button', onclick: () => d.close() }, 'Hủy'),
      h('button', { class: 'b b--main', type: 'button', onclick: () => { change('Sửa tiêu đề, mô tả: ' + pageName(current), () => {
        if (home && C.clean(t.value)) { doc.title = C.clean(t.value); doc.querySelector('title').dataset.own = ''; doc.querySelector('meta[property="og:title"]').content = C.clean(t.value); }
        C.setPageDesc(doc, C.clean(en.value)); if (home && C.clean(vi.value)) meta.dataset.vi = C.clean(vi.value);
        if (home) meta.dataset.en = C.clean(en.value);
      }); d.close(); } }, 'Xong')]);
  }

  /* ---------- Xem thử: mở thẻ mới, hiện đúng trang mà người xem sẽ thấy ----------
     Chạy đủ CSS, JS và hiệu ứng của web thật, bấm được sang các trang dự án. Sửa bên này thì thẻ xem thử tự cập nhật. */
  let view = null, viewPage = 'index.html', viewPhone = false, viewTimer;
  function visitorHtml(path) {
    const doc = pages.get(path).doc.cloneNode(true);
    doc.querySelectorAll('head script').forEach(s => s.remove());
    doc.documentElement.className = 'js ' + (viewPhone || view.innerWidth <= 768 ? 'lite' : 'full'); doc.documentElement.lang = lang;
    doc.querySelectorAll('link[href^="./"]').forEach(l => l.setAttribute('href', localUrl(l.getAttribute('href'))));
    doc.querySelectorAll('script[src^="./"]').forEach(s => s.setAttribute('src', localUrl(s.getAttribute('src'))));
    doc.querySelectorAll('img').forEach(i => {
      i.setAttribute('src', localUrl(i.getAttribute('src')));
      if (i.hasAttribute('srcset')) i.setAttribute('srcset', i.getAttribute('srcset').split(',').map(x => { const [u, w] = x.trim().split(/\s+/); return localUrl(u) + ' ' + w; }).join(', '));
    });
    doc.querySelectorAll('[data-full]').forEach(b => { b.dataset.full = localUrl(b.dataset.full); });
    doc.querySelectorAll('a[download]').forEach(a => a.setAttribute('href', localUrl(a.getAttribute('href'))));
    return print(doc);
  }
  function drawView(hash, keepScroll) {
    if (!view || view.closed) return;
    if (!pages.has(viewPage)) viewPage = 'index.html';
    const d = view.document, old = d.querySelector('iframe'), y = keepScroll && old && old.contentWindow ? old.contentWindow.scrollY : 0, f = d.createElement('iframe');
    f.title = 'Trang như người xem thấy'; f.className = viewPhone ? 'phone' : '';
    f.addEventListener('load', () => {
      const w = f.contentWindow, x = f.contentDocument;
      x.addEventListener('click', e => {
        const a = e.target.closest && e.target.closest('a[href^="./"]'); if (!a) return;
        const [p, h1] = a.getAttribute('href').slice(2).split('#'); if (!pages.has(p)) return;
        e.preventDefault(); viewPage = p; drawView(h1);
      });
      const t = hash && x.getElementById(hash);
      if (t) t.scrollIntoView({ behavior: 'instant' }); else if (y) w.scrollTo({ top: y, behavior: 'instant' });
    });
    f.srcdoc = visitorHtml(viewPage);
    const box = d.querySelector('main'); box.replaceChildren(f); d.title = 'Xem thử: ' + pages.get(viewPage).doc.title;
    d.querySelectorAll('[data-size]').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.size === 'phone') === viewPhone)));
  }
  function refreshView() { clearTimeout(viewTimer); if (view && !view.closed) viewTimer = setTimeout(() => drawView(null, true), 500); }
  const VIEW_CSS = `html,body{height:100%;margin:0}body{display:flex;flex-direction:column;background:#d5d5dd;font:400 14px/1.4 "Be Vietnam Pro",system-ui,"Segoe UI",Arial,sans-serif;color:#fff}
    header{display:flex;align-items:center;gap:.5rem;padding:.3rem .8rem;background:#141418}header p{margin:0;flex:1;min-width:0}
    button{min-height:34px;padding:.2rem .8rem;border:1px solid #55555f;border-radius:8px;background:none;color:#fff;font:600 13px/1.3 inherit;font-family:inherit;cursor:pointer}button:hover{border-color:#fff}button:focus-visible{outline:2px solid #fff;outline-offset:2px}button[aria-pressed=true]{background:#fff;color:#141418}
    main{flex:1;min-height:0;display:flex;justify-content:center;align-items:center}iframe{width:100%;height:100%;border:0;background:#E8E8EC}iframe.phone{width:390px;max-width:100%;height:min(844px,100%)}
    @media(max-width:600px){[data-size]{display:none}}`;
  function showAsVisitor() {
    settle();
    if (view && !view.closed) view.close();
    view = window.open('about:blank', '_blank');
    if (!view) { modal('Trình duyệt đang chặn thẻ mới', h('p', {}, 'Bấm biểu tượng chặn cửa sổ ở cuối thanh địa chỉ, chọn luôn cho phép trang này, rồi bấm Xem thử lại.'), [h('button', { class: 'b b--main', type: 'button', onclick: e => e.target.closest('dialog').close() }, 'Đã hiểu')]); return; }
    viewPage = current; viewPhone = phoneView;
    const d = view.document, el = (t, text, on) => { const e = d.createElement(t); if (text) e.textContent = text; if (on) e.addEventListener('click', on); return e; };
    d.documentElement.lang = 'vi';
    const css = el('style', VIEW_CSS), font = document.querySelector('link[href*="fonts.googleapis"][rel="stylesheet"]').cloneNode(), vp = el('meta'); vp.name = 'viewport'; vp.content = 'width=device-width, initial-scale=1';
    const size = (n, id) => { const b = el('button', n, () => { viewPhone = id === 'phone'; drawView(null, true); }); b.dataset.size = id; return b; };
    const head = el('header'); head.append(el('p', 'Bản xem thử, chưa đăng'), size('Máy tính', 'pc'), size('Điện thoại', 'phone'), el('button', 'Đóng', () => view.close()));
    d.head.append(vp, d.importNode(font), css); d.body.append(head, el('main')); drawView();
  }

  /* ---------- Đăng lên web ---------- */
  function usedFiles() { // bỏ ảnh đã chọn rồi lại thay
    const all = Array.from(pages.values(), p => print(p.doc)).join('\n'), out = new Map();
    files.forEach((v, k) => { if (!/^assets\/img\/uploads\//.test(k) || all.includes(k)) out.set(k, v); }); return out;
  }
  function publish() {
    settle();
    const bad = []; pages.forEach((p, k) => C.problems(k, p.doc, pageExists).forEach(x => bad.push(x)));
    if (bad.length) {
      const d = modal('Còn ' + bad.length + ' chỗ cần xem lại', h('div', {}, h('p', {}, 'Bấm vào từng dòng để tới đúng chỗ.'), h('div', { class: 'menu' }, bad.slice(0, 40).map(x => h('button', { type: 'button', class: 'row', onclick: () => {
        d.close(); const other = current !== x.path; current = x.path; sel = null; homeList = null;
        for (let e = x.el; e; e = e.parentElement) if (C.typeOf(e)) { sel = e; break; }
        if (other) { redraw(true); ui.frame.addEventListener('load', () => markSel(true), { once: true }); } else { drawBar(); drawPanel(x.el); markSel(true); }
      } }, h('span', { class: 'row__name' }, x.msg), h('span', { class: 'row__sub' }, pageName(x.path)))))), [h('button', { class: 'b b--main', type: 'button', onclick: () => d.close() }, 'Để mình sửa')]);
      return;
    }
    if (!hasChanges()) { log = []; draft.clear(); drawBar(); toast('Nội dung giống hệt bản trên web, không có gì để đăng.'); return; }
    const go = h('button', { class: 'b b--main', type: 'button', onclick: () => { d.close(); send(); } }, 'Đăng');
    const d = modal('Đăng lên web?', h('div', {}, h('p', {}, 'Mọi người sẽ thấy các thay đổi này:'), h('ul', { class: 'log' }, log.map(x => h('li', {}, x)))), [h('button', { class: 'b', type: 'button', onclick: () => d.close() }, 'Chưa đăng'), go]);
  }
  async function send() {
    busyPublishing = true; clearTimeout(draftTimer); drawBar(); ui.status.textContent = 'Đang đăng…'; ui.panel.inert = ui.frame.inert = true; ui.undo.disabled = ui.redo.disabled = ui.hist.disabled = true;
    const changed = changedPages(), gone = removedPages(), sent = new Map(), changes = usedFiles();
    changed.forEach(p => { const html = print(pages.get(p).doc); sent.set(p, html); changes.set(p, new Blob([html], { type: 'text/html' })); });
    gone.forEach(p => changes.set(p, null));
    try {
      let now = base;
      const head = await store.head();
      if (head !== base.commit) {
        now = await store.snapshot(head);
        const clash = Array.from(changes.keys()).concat(Array.from(pages.keys())).filter(p => now.files.get(p) !== base.files.get(p));
        if (clash.length) throw new StoreError('conflict', 'Web vừa được cập nhật ở nơi khác');
      }
      await store.commit(now, changes, 'Cập nhật từ trang chỉnh sửa: ' + (log.length === 1 ? log[0] : log.length + ' thay đổi') + '\n\n' + log.map(x => '- ' + x).join('\n'));
      base = await store.snapshot();
      changed.forEach(p => { pages.get(p).html = sent.get(p); });
      files = new Map(); log = []; undo = []; redo = []; await draft.clear();
      toast(store.demo ? 'Đăng thử thành công. Web thật không đổi.' : 'Đã lưu. Web sẽ cập nhật sau khoảng 1 đến 2 phút.');
      if (!store.demo) watchLive(changed[0] || gone[0], changed[0] ? sent.get(changed[0]) : null); else ui.status.textContent = '';
    } catch (e) {
      ui.status.textContent = '';
      if (e.code === 'conflict') {
        const d = modal('Web vừa được cập nhật ở nơi khác', h('p', {}, 'Mình chưa đăng để khỏi ghi đè bản mới. Bản nháp của bạn vẫn được giữ. Tải lại trang này để xem bản mới nhất rồi chọn dùng nháp hay bỏ.'), [h('button', { class: 'b b--main', type: 'button', onclick: () => d.close() }, 'Đã hiểu')]);
      } else toast('Chưa đăng được. ' + errText(e), true);
    } finally {
      busyPublishing = false; ui.panel.inert = ui.frame.inert = false; ui.hist.disabled = false; drawBar(); drawPanel(); if (log.length) saveDraftSoon();
    }
  }
  async function watchLive(path, html) {
    ui.status.textContent = 'Đang chờ web cập nhật…';
    for (let i = 0; i < 30; i++) {
      await new Promise(r => setTimeout(r, 8000)); if (busyPublishing) return;
      if (await store.isLive(path, html)) { ui.status.textContent = ''; toast('Web đã cập nhật xong. Mở web và bấm Ctrl + F5 để xem.'); return; }
    }
    ui.status.textContent = ''; toast('Đã lưu nhưng web cập nhật chậm hơn thường lệ. Đợi thêm vài phút rồi mở web xem.');
  }

  /* ---------- Bản cũ ---------- */
  async function showHistory() {
    const body = h('div', {}, h('p', {}, 'Đang tải…')), d = modal('Các bản cũ', body, [h('button', { class: 'b', type: 'button', onclick: () => d.close() }, 'Đóng')]);
    try {
      const list = await store.history();
      body.replaceChildren(h('p', {}, 'Chọn một bản để mở vào trang chỉnh sửa. Web chỉ đổi khi bạn bấm Đăng lên web.'), h('div', { class: 'menu' }, list.map((c, i) => h('button', { type: 'button', class: 'row', disabled: !i, onclick: e => openOld(c, d, e.currentTarget) },
        h('span', { class: 'row__name' }, c.message), h('span', { class: 'row__sub' }, new Date(c.date).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' }) + (i ? '' : ' (đang dùng)'))))));
    } catch (e) { body.replaceChildren(h('p', { class: 'err' }, errText(e))); }
  }
  async function openOld(c, d, btn) {
    btn.disabled = true;
    try {
      const snap = await store.snapshot(c.sha), map = await loadPages(snap); d.close(); remember();
      const saved = new Map(Array.from(pages, ([k, p]) => [k, p.html])); pages.clear();
      map.forEach((html, k) => pages.set(k, { doc: parse(html), html: saved.has(k) ? saved.get(k) : null })); files = new Map();
      snap.files.forEach((sha, f) => { if (/^assets\/(cv|img)\//.test(f) && (/\.pdf$/.test(f) ? base.files.get(f) !== sha : !base.files.has(f))) files.set(f, { sha }); });
      const day = new Date(c.date).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' });
      current = 'index.html'; sel = null; homeList = null; log = ['Quay về bản ' + day]; redraw(true); saveDraftSoon(); toast('Đã mở bản cũ. Xem lại rồi bấm Đăng lên web nếu muốn dùng.');
    } catch (e) { btn.disabled = false; toast(errText(e), true); }
  }

  /* ---------- Bắt đầu ---------- */
  if (window.CHT_DEMO) { draft.clear(); showLogin();
  } else if (!window.isSecureContext || !crypto.subtle) gate(h('h1', {}, 'Không mở được'), h('p', {}, 'Trang chỉnh sửa cần mở bằng địa chỉ https.'));
  else if (window.top !== window) gate(h('p', {}, 'Hãy mở trang này trực tiếp trong một tab riêng.'));
  else if (vault.exists()) showLogin(); else showSetup();
})();
