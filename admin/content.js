/* Hiểu cấu trúc các trang portfolio: có những loại nội dung nào, mỗi mục gồm những ô gì,
   thêm / xóa / di chuyển ra sao. Làm việc trên bản HTML gốc, không đụng tới màn hình. */
(function () {
  'use strict';

  const EL = 1, TXT = 3;
  const kids = el => Array.from(el.children);
  const pad = n => String(n).padStart(2, '0');
  const clean = s => s.replace(/\s+/g, ' ').trim();
  const PLACE = /\[Điền[^\]]*\]/;
  const place = label => '[Điền: ' + label + ']';
  const EMPTY_IMG = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"><rect width="640" height="480" fill="#d5d5de"/><path d="M270 240h100M320 190v100" stroke="#8a8a99" stroke-width="10" stroke-linecap="round"/></svg>');

  /* ---------- Các loại nội dung ----------
     list: khung chứa, item: từng mục bên trong. Loại không có list chỉ sửa được chữ và ảnh. */
  const TYPES = [
    { id: 'job', name: 'Nơi làm việc', list: '.timeline', item: '.tl-item', addFirst: true, tpl: ':has(.hl--high)', home: 'Kinh nghiệm làm việc' },
    { id: 'duty', name: 'Đầu việc', list: '.duties', item: 'li' },
    { id: 'hl', name: 'Điểm nhấn', list: '.highlights', item: '.hl', tpl: 'article.hl--mid' },
    { id: 'case', name: 'Dự án', list: '.cases', item: '.case', home: 'Dự án' },
    { id: 'art', name: 'Ảnh thiết kế', list: '.gx-track', item: 'li', home: 'Thiết kế khác' },
    { id: 'tool', name: 'Công cụ', list: '.tools', item: 'li', home: 'Công cụ' },
    { id: 'box', name: 'Nhóm kỹ năng', list: '.skills__grid', item: '.skill-box:not(.skill-box--tools)', home: 'Kỹ năng' },
    { id: 'cert', name: 'Chứng chỉ', list: '.edu__grid:has(.cert-card)', item: '.cert-card', home: 'Chứng chỉ' },
    { id: 'edu', name: 'Học vấn, đào tạo', list: '.edu__grid:not(:has(.cert-card))', item: '.edu-card', home: 'Học vấn và đào tạo' },
    { id: 'social', name: 'Mạng xã hội', list: '.socials', item: 'li' },
    { id: 'chip', name: 'Thẻ công cụ', list: '.chips', item: 'li' },
    { id: 'tag', name: 'Thẻ', list: '.tags', item: 'li' },
    { id: 'para', name: 'Đoạn giới thiệu', list: '.about__text > [lang]', item: 'p' },
    { id: 'meta', name: 'Thông tin nhanh', list: '.pj-meta', item: '.pj-meta__item', tpl: ':has(> p > [lang])' },
    { id: 'step', name: 'Bước', list: '.pj-steps', item: 'li' },
    { id: 'feat', name: 'Tính năng', list: '.pj-feats', item: 'li' },
    { id: 'phone', name: 'Màn hình', list: '.pj-phones, .pj-screens__row', item: '.pj-phone' },
    { id: 'gal', name: 'Ảnh', list: '.pj-gallery__grid', item: 'figure' },
    { id: 'block', name: 'Phần nội dung', list: 'main.pj', item: '.pj-block', tpl: ':has(.pj-block__text > p[lang])' },
    // Khối đơn
    { id: 'name', name: 'Tên và chức danh', item: '.hero__left' },
    { id: 'photo', name: 'Ảnh chân dung', item: '.hero__photo' },
    { id: 'intro', name: 'Lời giới thiệu và CV', item: '.hero__right' },
    { id: 'stats', name: 'Số liệu', item: '.stats' },
    { id: 'aside', name: 'Thông tin ngắn', item: '.about__side' },
    { id: 'aboutText', name: 'Phần giới thiệu', item: '.about__text' },
    { id: 'band', name: 'Dòng chữ chạy', item: '.skill-marquee, .hero__marquee' },
    { id: 'contact', name: 'Nút liên hệ', item: '.contact .btn-row' },
    { id: 'head', name: 'Tiêu đề phần', item: '.eyebrow, .section-title, .section-note, .sub-title, .contact__title, .pj-screens > .pj-h2, .pj-screens > .pj-label, .pj-gallery > .pj-label' },
    { id: 'foot', name: 'Dòng cuối trang', item: '.footer p' },
    { id: 'pjHero', name: 'Phần đầu trang dự án', item: '.pj-hero' },
    { id: 'pjCover', name: 'Ảnh lớn', item: '.pj-cover', removable: true },
    { id: 'pjTake', name: 'Bài học', item: '.pj-take', removable: true },
    { id: 'pjGallery', name: 'Nhóm ảnh', item: '.pj-gallery', removable: true },
    { id: 'pjScreens', name: 'Nhóm màn hình', item: '.pj-screens', removable: true }
  ];
  const LISTS = TYPES.filter(t => t.list);
  const byId = id => TYPES.find(t => t.id === id);

  /* Dải ảnh "Thiết kế khác" lặp lại nhiều bản để chạy vòng; chỉ bản đầu là ảnh thật. */
  const artHost = track => track.querySelector('.gx-set > ul');
  function itemsOf(list, type) {
    if (type.id === 'art') return kids(artHost(list)).filter(li => !li.querySelector('[tabindex="-1"]'));
    return kids(list).filter(e => e.matches(type.item));
  }
  const listType = el => LISTS.find(t => el.matches(t.list));
  function typeOf(el) {
    if (el.nodeType !== EL) return null;
    const art = el.matches('li') && el.closest('.gx-track');
    if (art) return el.querySelector(':scope > .gx-item') ? byId('art') : null;
    return TYPES.find(t => el.matches(t.item) && (!t.list || (el.parentElement && el.parentElement.matches(t.list)))) || null;
  }
  const listOf = (item, type) => type.id === 'art' ? item.closest('.gx-track') : item.parentElement;

  /* Bản tiếng Anh và tiếng Việt nằm cạnh nhau: tìm phần tử cặp đôi. */
  function twin(el) {
    const l = el.getAttribute && el.getAttribute('lang');
    if (!l || !el.parentElement) return null;
    const same = kids(el.parentElement).filter(e => e.tagName === el.tagName);
    const mine = same.filter(e => e.lang === l), other = same.filter(e => e.lang && e.lang !== l);
    return other[mine.indexOf(el)] || null;
  }
  function twinItem(item, type) {
    const list = listOf(item, type), t = list && list.lang ? twin(list) : null;
    if (!t) return null;
    const a = itemsOf(list, type), b = itemsOf(t, type);
    return a.length === b.length ? b[a.indexOf(item)] : null;
  }

  /* ---------- Đọc các ô nội dung của một mục ---------- */
  const SKIP = 'svg, script, .btn__arrow, .eyebrow__num, .pj-back, .now-badge, .footer__top, .status__dot, .tl-item__dot, .logo__dot, .pj-steps > li > .mono, i';
  const isWord = s => /[0-9A-Za-zÀ-ỹ]/.test(s);
  function textNodes(el, out) {
    out = out || [];
    if (el.nodeType === TXT) { if (isWord(el.nodeValue)) out.push(el); return out; }
    if (el.nodeType !== EL || el.matches(SKIP)) return out;
    if (!el.childNodes.length && /^(P|H[1-6]|SPAN|SMALL|LI|FIGCAPTION|BLOCKQUOTE)$/.test(el.tagName)) { // ô đang để trống
      const t = el.ownerDocument.createTextNode(''); el.appendChild(t); out.push(t); return out;
    }
    if (el.childNodes.length === 1 && el.firstChild.nodeType === TXT && !clean(el.firstChild.nodeValue)) { out.push(el.firstChild); return out; }
    el.childNodes.forEach(c => textNodes(c, out));
    return out;
  }
  const LABELS = [
    ['.job__title h3', 'Tên công ty'], ['.job__title .mono', 'Chức danh'],
    ['.duties h4', 'Tên đầu việc'], ['.duties p', 'Mô tả'],
    ['.hl__tag', 'Nhãn nhỏ'], ['.hl__big', 'Con số'], ['.hl h4', 'Tiêu đề'], ['.hl--link', 'Chữ trên nút'], ['.hl p', 'Mô tả'],
    ['.case__num', 'Phân loại'], ['.case__title', 'Tên dự án'], ['.case__text p', 'Mô tả ngắn'],
    ['.tool__name small', 'Chú thích nhỏ (có thể để trống)', 1], ['.tool__name', 'Tên công cụ'],
    ['.cert-card__id', 'Mã chứng chỉ (có thể để trống)', 1], ['.cert-card .edu-card__year', 'Nơi cấp và thời gian'], ['.cert-card h3', 'Tên chứng chỉ'],
    ['.edu-card__year', 'Thời gian'], ['.edu-card__major', 'Chuyên ngành (có thể để trống)', 1], ['.edu-card h3', 'Tên trường hoặc khóa học'], ['.edu-card p', 'Mô tả'],
    ['.logo-badge__mono', 'Chữ thay logo'],
    ['.stat__num', 'Con số'], ['.stat__label', 'Ý nghĩa con số'],
    ['.hero__name', 'Tên'], ['.hero__role', 'Chức danh'], ['.status', 'Trạng thái'], ['.hero__intro', 'Câu giới thiệu'],
    ['.pj-num', 'Phân loại'], ['.pj-title', 'Tên dự án'], ['.pj-lead', 'Giới thiệu dự án'],
    ['.pj-meta__item > .mono', 'Tên mục'], ['.pj-meta__item', 'Nội dung'], ['.pj-label', 'Nhãn nhỏ'], ['.pj-h2', 'Tiêu đề'], ['.pj-take .mono', 'Nhãn nhỏ'], ['blockquote', 'Câu nói'],
    ['figcaption', 'Chú thích ảnh (có thể để trống)', 1],
    ['.skill-box .label', 'Tên nhóm'], ['.label', 'Nhãn'], ['.btn', 'Chữ trên nút'], ['.socials a', 'Tên hiển thị'],
    ['h1, h2, h3, h4', 'Tiêu đề'], ['.skill-marquee, .hero__marquee', 'Dòng chữ (ngăn cách bằng dấu ·)']
  ];
  function labelOf(node) {
    const el = node.parentElement;
    for (const [sel, name, optional] of LABELS) { const hit = el.closest(sel); if (hit) return { label: name, optional: !!optional }; }
    return { label: 'Nội dung', optional: false };
  }

  function fields(item) {
    const type = typeOf(item), out = [];
    if (type && type.id === 'band') {
      const spans = Array.from(item.querySelectorAll('.marquee__track > span'));
      return [Object.assign({ kind: 'text', nodes: { any: spans[0].firstChild } }, labelOf(spans[0].firstChild))];
    }
    const pushTexts = (en, vi) => {
      const a = en ? textNodes(en) : [], b = vi ? textNodes(vi) : [];
      for (let i = 0; i < Math.max(a.length, b.length); i++) {
        const nodes = {}; if (a[i]) nodes.en = a[i]; if (b[i]) nodes.vi = b[i];
        out.push(Object.assign({ kind: 'text', nodes }, labelOf(a[i] || b[i])));
      }
    };
    const pdf = a => { if (a.hasAttribute('download')) out.push({ kind: 'pdf', el: a, label: 'File CV ' + (a.lang === 'vi' ? 'tiếng Việt' : 'tiếng Anh') }); };

    const walk = (node, root) => {
      if (node.nodeType === TXT) { if (isWord(node.nodeValue)) out.push(Object.assign({ kind: 'text', nodes: { any: node } }, labelOf(node))); return; }
      if (node.nodeType !== EL) return;
      if (node.matches('.duty__icon') || (node.matches('svg') && node.closest('.socials'))) { out.push({ kind: 'icon', el: node.matches('svg') ? node : node.querySelector('svg') }); return; }
      if (node.matches('.tl-item__year')) { out.push({ kind: 'year', el: node.querySelector('.year-pill') }); return; }
      if (node.matches('.logo-badge')) { if (!node.matches('.logo-badge--icon')) out.push({ kind: 'logo', el: node }); return; }
      if (node.matches(SKIP)) return;
      if (!root) {
        const lt = listType(node);
        if (lt) { if (!(node.lang === 'vi' && twin(node))) out.push({ kind: 'list', el: node, type: lt }); return; }
      }
      if (node.matches('img')) { out.push({ kind: 'image', el: node, label: 'Ảnh' }); return; }
      const lang = node.getAttribute('lang');
      if (lang && !root) {
        const t = twin(node);
        if (lang === 'vi' && t) return;
        if (!node.querySelector('p, li')) {
          if (node.matches('a')) { pdf(node); if (t) pdf(t); }
          pushTexts(lang === 'en' ? node : null, lang === 'vi' ? node : t);
          return;
        }
      }
      const before = out.length;
      if (!node.childNodes.length) textNodes(node).forEach(n => out.push(Object.assign({ kind: 'text', nodes: { any: n } }, labelOf(n))));
      else if (node.childNodes.length === 1 && node.firstChild.nodeType === TXT && !clean(node.nodeValue || node.textContent) && !node.matches('[aria-hidden]')) out.push(Object.assign({ kind: 'text', nodes: { any: node.firstChild } }, labelOf(node.firstChild)));
      else Array.from(node.childNodes).forEach(c => walk(c, false));
      if (node.matches('a[href]')) {
        const href = node.getAttribute('href');
        if (node.hasAttribute('download')) pdf(node);
        else if (/^https?:/.test(href)) out.push({ kind: 'link', el: node });
        else if (node.matches('.hl--link')) out.push({ kind: 'pagelink', el: node });
      }
      return before;
    };

    const pair = type && type.list ? twinItem(item, type) : null;
    if (pair) pushTexts(item.parentElement.lang === 'vi' ? pair : item, item.parentElement.lang === 'vi' ? item : pair);
    else walk(item, true);
    return out;
  }

  /* Tên ngắn của một mục để hiện trong danh sách */
  function titleOf(item) {
    const type = typeOf(item);
    if (type && type.id === 'art') return item.querySelector('img').alt || 'Ảnh';
    if (type && type.id === 'band') return clean(item.querySelector('span').textContent).slice(0, 60);
    const src = ['h1, h2', '.case__title', '.skill-box > h3', '.pj-meta__item > .mono', 'h3', ':scope > div > h4, :scope > h4', '.tool__name', 'figcaption', ':scope > div > p', '.socials a > span'].reduce((hit, q) => hit || item.querySelector(q), null) || item;
    const c = src.cloneNode(true);
    c.querySelectorAll('br').forEach(b => b.replaceWith(' '));
    c.querySelectorAll('small, svg, .btn__arrow').forEach(e => e.remove());
    const vi = c.querySelector('[lang="vi"]'); if (vi) c.querySelectorAll('[lang="en"]').forEach(e => e.remove());
    let t = clean(c.textContent);
    if (item === src && type && type.list) { const p = twinItem(item, type); if (p) t = clean((item.parentElement.lang === 'vi' ? item : p).textContent); }
    if (type && type.id === 'hl' && item.matches('.hl--num')) t = clean(item.textContent.split('\n').map(clean).filter(Boolean).slice(0, 1).join(' '));
    return PLACE.test(t) || !t ? (type ? type.name : 'Mục') + ' mới' : t.length > 70 ? t.slice(0, 68) + '…' : t;
  }

  /* ---------- Ghi chữ, giữ nguyên khoảng trắng đầu và cuối ---------- */
  const readText = node => clean(node.nodeValue);
  function writeText(node, value) {
    const old = node.nodeValue, blank = !clean(old);
    const pre = blank ? '' : old.match(/^\s*/)[0], post = blank ? '' : old.match(/\s*$/)[0];
    node.nodeValue = pre + value.replace(/\s+/g, ' ').trim() + post;
    const el = node.parentElement; if (!el) return;
    if (el.matches('.count')) { const n = parseInt(value, 10); if (!isNaN(n)) el.dataset.to = n; }
    const a = el.closest('a[href^="mailto:"], a[href^="tel:"]');
    if (a) {
      const v = clean(value);
      if (a.getAttribute('href').startsWith('mailto:')) a.setAttribute('href', 'mailto:' + v.replace(/\s/g, ''));
      else { let d = v.replace(/[^\d+]/g, ''); if (d[0] === '0') d = '+84' + d.slice(1); a.setAttribute('href', 'tel:' + d); }
    }
  }

  /* ---------- Năm làm việc ---------- */
  function readYear(pill) {
    const now = !!pill.querySelector('[lang]');
    const [from, to] = clean(now ? pill.firstChild.nodeValue : pill.textContent).split('—').map(s => clean(s || ''));
    return { from, to: now ? '' : to, now };
  }
  function yearError(y) {
    const ok = v => /^((0[1-9]|1[0-2])\/)?(19|20)\d\d$/.test(v), num = v => { const p = v.split('/'); return +p[p.length - 1] * 12 + (p[1] ? +p[0] : 0); };
    if (!ok(y.from) || (!y.now && !ok(y.to))) return 'Thời gian cần ghi dạng 2025 hoặc 03/2025';
    if (!y.now && (y.from.includes('/') === y.to.includes('/') ? num(y.to) < num(y.from) : +y.to.slice(-4) < +y.from.slice(-4))) return 'Năm kết thúc đang sớm hơn năm bắt đầu';
    return '';
  }
  function writeYear(pill, y) {
    const d = pill.ownerDocument, item = pill.closest('.tl-item');
    pill.textContent = y.from + ' — ' + (y.now ? '' : y.to);
    let badge = item.querySelector('.now-badge');
    if (y.now) {
      [['en', 'Present'], ['vi', 'Hiện tại']].forEach(([l, t]) => { const s = d.createElement('span'); s.lang = l; s.textContent = t; pill.appendChild(s); });
      if (!badge) {
        badge = d.createElement('span'); badge.className = 'now-badge mono';
        const dot = d.createElement('span'); dot.className = 'status__dot'; dot.setAttribute('aria-hidden', 'true'); badge.appendChild(dot);
        [['en', 'Current'], ['vi', 'Đang làm']].forEach(([l, t]) => { const s = d.createElement('span'); s.lang = l; s.textContent = t; badge.appendChild(s); });
        item.querySelector('.job__head').appendChild(badge);
      }
    } else if (badge) badge.remove();
  }

  /* ---------- Thêm, xóa, di chuyển ---------- */
  function template(list, type, docs) {
    const pools = [list].concat(...docs.map(d => Array.from(d.querySelectorAll(type.list)).filter(l => l.lang === list.lang)));
    for (const strict of type.tpl ? [true, false] : [false]) for (const l of pools) {
      const c = itemsOf(l, type).filter(i => !strict || i.matches(type.tpl));
      if (c.length) return c.map(i => [fields(i).length, i]).sort((a, b) => b[0] - a[0])[0][1];
    }
    return null;
  }
  function blank(item, keepLabels) {
    // rút gọn danh sách con còn 1 mục
    fieldsDeep(item, f => {
      if (f.kind !== 'list') return;
      [f.el, f.el.lang ? twin(f.el) : null].forEach(l => { if (l) itemsOf(l, f.type).slice(1).forEach(e => e.remove()); });
    });
    fieldsDeep(item, f => {
      if (f.kind === 'text') {
        const n = f.nodes.any || f.nodes.en || f.nodes.vi;
        if (keepLabels && n.parentElement.closest('.pj-meta__item > .mono, .pj-label, .pj-take .mono, .footer')) return;
        Object.values(f.nodes).forEach(t => { t.nodeValue = f.optional ? '' : place(f.label); });
      } else if (f.kind === 'image') emptyImage(f.el);
      else if (f.kind === 'logo') { removeLogo(f.el); f.el.querySelector('.logo-badge__mono').textContent = ''; }
      else if (f.kind === 'link') f.el.setAttribute('href', 'https://');
      else if (f.kind === 'year') writeYear(f.el, { from: String(new Date().getFullYear()), to: '', now: true });
    });
    item.querySelectorAll('.zoom, .case__media a').forEach(b => { if (b.hasAttribute('aria-label')) b.setAttribute('aria-label', 'View image'); });
    return item;
  }
  function fieldsDeep(item, fn) {
    fields(item).forEach(f => {
      if (f.kind === 'list') { const its = itemsOf(f.el, f.type); fn(f); its.filter(i => i.isConnected || i.parentNode).forEach(i => { if (f.el.contains(i)) fieldsDeep(i, fn); }); }
      else fn(f);
    });
  }
  function emptyImage(img) {
    img.setAttribute('src', EMPTY_IMG); img.removeAttribute('srcset');
    if (!img.closest('[aria-hidden="true"]')) img.setAttribute('alt', '');
    const b = img.closest('[data-full]'); if (b) b.dataset.full = '';
  }

  function insert(list, type, item, after) {
    const host = type.id === 'art' ? artHost(list) : list, d = host.ownerDocument;
    const its = itemsOf(list, type);
    if (type.id === 'art') { const b = item.querySelector('button'); b.removeAttribute('tabindex'); }
    if (after) after.after(d.createTextNode('\n'), item);
    else if (!its.length) host.append(item);
    else if (type.addFirst) its[0].before(item, d.createTextNode('\n'));
    else its[its.length - 1].after(d.createTextNode('\n'), item);
  }
  function each(list, fn) { fn(list); const t = list.lang ? twin(list) : null; if (t) fn(t); }

  function add(list, type, docs) {
    const doc = list.ownerDocument; let made = null;
    each(list, l => {
      const tpl = template(l, type, docs); if (!tpl) return;
      const item = doc.importNode(tpl, true);
      insert(l, type, item);
      if (type.id === 'art') { const b = item.querySelector('button'); if (b) b.removeAttribute('tabindex'); }
      if (l === list) made = item;
    });
    if (!made) return null;
    blank(made);                    // với danh sách đôi EN/VI, hàm này điền cả hai bản
    return made;
  }
  function duplicate(item) {
    const type = typeOf(item), list = listOf(item, type), i = itemsOf(list, type).indexOf(item); let made = null;
    each(list, l => { const src = itemsOf(l, type)[i], c = src.cloneNode(true); insert(l, type, c, src); if (l === list) made = c; });
    return made;
  }
  function remove(item) {
    const type = typeOf(item);
    if (!type.list) { item.remove(); return; }
    const list = listOf(item, type), i = itemsOf(list, type).indexOf(item);
    each(list, l => { const e = itemsOf(l, type)[i]; if (e) e.remove(); });
  }
  function move(item, step) {
    const type = typeOf(item), list = listOf(item, type), its = itemsOf(list, type), i = its.indexOf(item);
    if (!its[i + step]) return false;
    each(list, l => { const a = itemsOf(l, type), x = a[i], y = a[i + step], mark = x.ownerDocument.createComment(''); x.replaceWith(mark); y.replaceWith(x); mark.replaceWith(y); });
    return true;
  }

  /* ---------- Ảnh ---------- */
  function imageKind(img) {
    if (img.closest('.tools, .logo-badge')) return 'icon';
    if (img.closest('[data-full]') || img.hasAttribute('srcset') || img.closest('.hero__photo')) return 'full';
    if (img.closest('.case') && !img.closest('[aria-hidden="true"]')) return 'single';
    return 'single';
  }
  /* files: { sm: {path,w,h}, full: {path,w,h} } — icon và single chỉ dùng sm */
  function setImage(img, files) {
    const kind = imageKind(img), sm = files.sm, full = files.full;
    if (img.closest('.hero__photo')) img.setAttribute('src', './' + full.path); else img.setAttribute('src', './' + sm.path);
    if (kind === 'full' && full) {
      const btn = img.closest('[data-full]'); if (btn) btn.dataset.full = './' + full.path;
      if (img.hasAttribute('sizes') || img.closest('.hero__photo')) img.setAttribute('srcset', './' + sm.path + ' ' + sm.w + 'w, ./' + full.path + ' ' + full.w + 'w');
    } else img.removeAttribute('srcset');
    if (kind !== 'icon') { img.setAttribute('width', sm.w); img.setAttribute('height', sm.h); }
  }
  function setLogo(badge, file) {
    let img = badge.querySelector('img');
    const size = badge.matches('.logo-badge--lg') ? 72 : 56;
    if (!img) { img = badge.ownerDocument.createElement('img'); badge.prepend(img); img.setAttribute('width', size); img.setAttribute('height', size); img.setAttribute('onerror', "this.parentNode.classList.add('no-img');this.remove()"); }
    img.setAttribute('src', './' + file.path);
    const h = (badge.closest('article') || badge).querySelector('h3');
    img.setAttribute('alt', (h ? clean(h.textContent) : 'Company') + ' logo');
    badge.classList.remove('no-img');
    if (!badge.matches('.logo-badge--lg')) badge.classList.toggle('logo-badge--wide', file.w / file.h > 2);
  }
  function removeLogo(badge) { const i = badge.querySelector('img'); if (i) i.remove(); badge.classList.add('no-img'); badge.classList.remove('logo-badge--wide'); }

  /* ---------- Giữ các phần phụ thuộc luôn khớp nhau ----------
     Trên trang chưa sửa gì, hàm này không được làm đổi chữ nào. */
  function setIf(node, value) { if (node && node.nodeValue !== value) node.nodeValue = value; }
  function setAttr(el, k, v) { if (el.getAttribute(k) !== v) el.setAttribute(k, v); }
  const firstText = el => el && textNodes(el)[0];
  function sync(doc) {
    const alt = (sel, a, b) => doc.querySelectorAll(sel).forEach(list => kids(list).filter(e => e.matches('.tl-item, .case')).forEach((e, i) => { const [on, off] = i % 2 ? [b, a] : [a, b]; if (!e.classList.contains(on)) { e.classList.remove(off); e.classList.add(on); } }));
    alt('.timeline', 'tl-item--violet', 'tl-item--coral');
    alt('.cases', 'case--violet', 'case--coral');
    doc.querySelectorAll('.case').forEach((c, i) => { const t = firstText(c.querySelector('.case__num')); if (t && /^\s*\d+ ·/.test(t.nodeValue)) setIf(t, t.nodeValue.replace(/\d+/, pad(i + 1))); else if (t) setIf(t, pad(i + 1) + ' · ' + clean(t.nodeValue)); });
    doc.querySelectorAll('.pj-steps').forEach(l => kids(l).forEach((li, i) => setIf(li.querySelector('.mono').firstChild, pad(i + 1))));
    doc.querySelectorAll('main.pj > .pj-block').forEach((b, i) => { if (b.classList.contains('pj-block--rev') !== !!(i % 2)) b.classList.toggle('pj-block--rev', !!(i % 2)); });
    doc.querySelectorAll('.marquee__track').forEach(t => { const s = kids(t); if (s[1]) setIf(s[1].firstChild, s[0].firstChild.nodeValue); });
    doc.querySelectorAll('.logo-badge.no-img').forEach(b => {
      const m = b.querySelector('.logo-badge__mono'), h = b.closest('article').querySelector('h3');
      if (m && h && !clean(m.textContent) && !PLACE.test(h.textContent)) m.textContent = clean(h.textContent).split(' ').map(w => w[0]).join('').slice(0, 3).toUpperCase();
    });
    doc.querySelectorAll('.gx-track').forEach(syncArt);
  }
  function syncArt(track) {
    const sets = kids(track), uniq = itemsOf(track, byId('art')); if (!uniq.length) return;
    const want = [], times = Math.max(1, Math.ceil(12 / uniq.length));
    const copy = li => { const c = li.cloneNode(true); c.querySelector('button').setAttribute('tabindex', '-1'); return c; };
    for (let r = 0; r < times; r++) uniq.forEach(li => want.push(r ? copy(li) : li));
    const same = (ul, arr) => { const k = kids(ul); return k.length === arr.length && k.every((e, i) => e.outerHTML === arr[i].outerHTML); };
    const a = artHost(track), b = sets[1] && sets[1].querySelector('ul');
    if (!same(a, want)) a.replaceChildren(...want);
    const second = want.map(copy);
    if (b && !same(b, second)) b.replaceChildren(...second);
  }

  /* Số thứ tự và nút "Dự án tiếp theo" giữa các trang dự án */
  const pageOf = c => { const a = c.querySelector('a[href*="project-"]'); return a ? a.getAttribute('href').replace(/^\.\//, '') : null; };
  function caseTitle(c, l) {
    const h = c.querySelector('.case__title'), s = h.querySelector('[lang="' + l + '"]'); return clean((s || h).textContent);
  }
  function syncProjects(pages) {
    const home = pages.get('index.html'); if (!home) return;
    const cases = Array.from(home.querySelectorAll('.cases > .case'));
    cases.forEach((c, i) => {
      const doc = pages.get(pageOf(c)); if (!doc) return;
      const n = firstText(doc.querySelector('.pj-num'));
      if (n) setIf(n, /^\s*\d+ ·/.test(n.nodeValue) ? n.nodeValue.replace(/\d+/, pad(i + 1)) : pad(i + 1) + ' · ' + clean(n.nodeValue));
      const j = (i + 1) % cases.length, next = cases[j], a = doc.querySelector('.pj-next__link'); if (!a) return;
      const href = './' + pageOf(next);
      if (a.getAttribute('href') !== href || /^data:/.test(a.querySelector('img').getAttribute('src'))) {
        a.setAttribute('href', href);
        const src = next.querySelector('.case__media img').getAttribute('src'); setAttr(a.querySelector('img'), 'src', src);
      }
      const num = a.querySelector('.mono').lastChild; if (num && num.nodeType === TXT) setIf(num, num.nodeValue.replace(/\d+/, pad(j + 1)));
      ['en', 'vi'].forEach(l => { const s = a.querySelector('.pj-next__title [lang="' + l + '"]'); if (s && s.textContent !== caseTitle(next, l)) s.textContent = caseTitle(next, l); });
    });
  }

  /* ---------- Tạo trang chi tiết cho dự án mới ---------- */
  function slug(s) { return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40); }
  function setMeta(doc, sel, v) { const m = doc.querySelector(sel); if (m) m.setAttribute(m.tagName === 'LINK' ? 'href' : 'content', v); }
  function setPageTitle(doc, en, vi) {
    const OWN = ' — Cao Hoàng Thiện';
    doc.title = en + OWN; setMeta(doc, 'meta[property="og:title"]', en + OWN);
    doc.body.dataset.titleEn = en + OWN; doc.body.dataset.titleVi = vi + OWN;
  }
  function setPageDesc(doc, text) {
    setMeta(doc, 'meta[name="description"]', text); setMeta(doc, 'meta[property="og:description"]', text);
    if (doc.body.dataset.descEn !== undefined) doc.body.dataset.descEn = text;
  }
  function newProjectPage(source, path, name, siteUrl) {
    const doc = source.cloneNode(true), main = doc.querySelector('main.pj');
    const blocks = Array.from(main.querySelectorAll('.pj-block')), keep = blocks.find(b => b.matches(byId('block').tpl)) || blocks[0];
    blocks.forEach(b => { if (b !== keep) b.remove(); });
    main.querySelectorAll('.pj-screens').forEach(e => e.remove());
    ['.pj-hero', '.pj-cover', '.pj-block', '.pj-gallery', '.pj-take'].forEach(s => { const e = main.querySelector(s); if (e) blank(e, true); });
    doc.querySelectorAll('.pj-title [lang]').forEach(e => { e.textContent = name; });
    setPageTitle(doc, name, name);
    setMeta(doc, 'meta[property="og:url"]', siteUrl + path); setMeta(doc, 'link[rel="canonical"]', siteUrl + path);
    setPageDesc(doc, '');
    return doc;
  }

  /* ---------- Kiểm tra trước khi đăng ---------- */
  function problems(path, doc, exists) {
    const out = [], add = (el, msg) => out.push({ path, el, msg });
    const w = doc.createTreeWalker(doc.body, 4);
    while (w.nextNode()) if (PLACE.test(w.currentNode.nodeValue)) add(w.currentNode.parentElement, 'Chưa điền: ' + labelOf(w.currentNode).label.replace(/ \(.*/, '').toLowerCase());
    // tên và tiêu đề không được để trống
    doc.querySelectorAll('main h1, main h2, main h3, main h4, main .hero__role, main .chips li, main .tags li, main .tool__name').forEach(e => {
      if (e.closest('[aria-hidden="true"]')) return;
      const parts = Array.from(e.querySelectorAll(':scope > [lang]')), c = e.cloneNode(true); c.querySelectorAll('small').forEach(x => x.remove());
      if (!clean(c.textContent)) add(e, 'Đang để trống: ' + labelOf(e.firstChild && e.firstChild.nodeType === TXT ? e.firstChild : { parentElement: e }).label.toLowerCase());
      else parts.filter(x => x.tagName === 'SPAN' && !clean(x.textContent)).forEach(x => add(e, 'Thiếu bản ' + (x.lang === 'vi' ? 'tiếng Việt' : 'tiếng Anh') + ': ' + labelOf({ parentElement: x }).label.toLowerCase()));
    });
    doc.querySelectorAll('.year-pill').forEach(e => { const m = yearError(readYear(e)); if (m) add(e, m); });
    doc.querySelectorAll('main img').forEach(i => { if (/^data:/.test(i.getAttribute('src')) && !i.closest('.gx-item[tabindex="-1"]')) add(i, 'Chưa chọn ảnh'); });
    doc.querySelectorAll('main a[href]').forEach(a => {
      const h = a.getAttribute('href');
      if (!safeUrl(h)) add(a, 'Liên kết chưa đúng');
      else if (/^\.\//.test(h) && !exists(h.replace(/^\.\//, '').replace(/[?#].*/, ''))) add(a, 'Liên kết tới trang không còn tồn tại');
    });
    return out;
  }
  function safeUrl(h) {
    if (/^(#[\w-]*|\.\/[^\s]*|mailto:[^\s@]+@[^\s@]+\.[^\s@]+|tel:\+?\d{6,})$/.test(h)) return true;
    if (!/^https?:\/\//.test(h)) return false;
    try { return new URL(h).hostname.includes('.'); } catch (e) { return false; }
  }

  window.CHTContent = { TYPES, byId, typeOf, listType, listOf, itemsOf, fields, titleOf, readText, writeText, readYear, yearError, writeYear, add, duplicate, remove, move, template, imageKind, setImage, setLogo, removeLogo, sync, syncProjects, pageOf, caseTitle, slug, setPageTitle, setPageDesc, newProjectPage, problems, safeUrl, PLACE, clean, twinItem };
})();
