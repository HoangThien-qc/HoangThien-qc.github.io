/* Portfolio — Cao Hoàng Thiện
   JavaScript thuần, không thư viện. Trang vẫn đọc được khi tắt JS.
   Chế độ "lite" (điện thoại / máy yếu) được chọn trong <head>, xem CLAUDE.md. */
(function () {
  'use strict';

  var root = document.documentElement;
  var LITE = root.classList.contains('lite');
  var REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };

  /* ---------- Ngôn ngữ EN / VI ---------- */
  var META = {
    en: { title: 'Cao Hoàng Thiện — Quality Control / Manual QC', desc: 'Manual QC with 4+ years testing web apps, ERP systems and mobile products. Open to work — onsite, hybrid or remote.', alt: 'Portrait of Cao Hoàng Thiện', skip: 'Skip to content' },
    vi: { title: 'Cao Hoàng Thiện — Quality Control / Manual QC', desc: 'Manual QC với hơn 4 năm kiểm thử web, hệ thống ERP và sản phẩm mobile. Sẵn sàng nhận việc — onsite, hybrid hoặc remote.', alt: 'Ảnh chân dung Cao Hoàng Thiện', skip: 'Đến nội dung chính' }
  };
  function setLang(l) {
    root.lang = l;
    try { localStorage.setItem('lang', l); } catch (e) {}
    var m = META[l], b = document.body;
    if (b.dataset.titleEn) {              // trang chi tiết dự án
      document.title = l === 'vi' ? b.dataset.titleVi : b.dataset.titleEn;
    } else {
      if (!$('title').hasAttribute('data-own')) document.title = m.title; // data-own, data-en, data-vi: do trang /admin/ ghi
      var md = $('meta[name="description"]'); md.setAttribute('content', md.dataset[l] || m.desc);
      var ph = $('.hero__photo img'); if (ph) ph.alt = m.alt;
    }
    $('.skip-link').textContent = m.skip;
  }
  $('.lang-toggle').addEventListener('click', function () { setLang(root.lang === 'vi' ? 'en' : 'vi'); });
  if (root.lang === 'vi') setLang('vi');


  /* ---------- Chống rớt dòng: dòng cuối mỗi đoạn văn có ít nhất 5 chữ ----------
     Nối 5 chữ cuối bằng khoảng trắng không ngắt dòng (NBSP). Nếu cụm chữ quá dài
     làm tràn khung (màn hình hẹp), giảm dần số chữ được nối. */
  var NBSP = '\u00A0';
  function textNodes(el) {
    var out = [], w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
    while (w.nextNode()) out.push(w.currentNode);
    return out;
  }
  function unglue(el) { textNodes(el).forEach(function (t) { var v = t.nodeValue; if (v.indexOf(NBSP) > -1 || v.indexOf('\u2011') > -1) t.nodeValue = v.replace(/\u00A0/g, ' ').replace(/\u2011/g, '-'); }); }
  // Nối n chữ cuối: thay khoảng trắng bằng NBSP và gạch nối bằng gạch nối không ngắt (U+2011)
  // để trình duyệt không bẻ dòng giữa cụm. Ký hiệu như "·", "—" không tính là một chữ.
  var NBH = '\u2011';
  function isWord(tok) { return /[0-9A-Za-zÀ-ỹ]/.test(tok); }
  function glue(el, n) {
    // nối n chữ cuối bằng NBSP; dấu gạch trong các chữ đó (kể cả chữ đầu nhóm) thành gạch không ngắt
    var nodes = textNodes(el), need = n - 1, after = '', done = false;
    for (var i = nodes.length - 1; i >= 0 && !done; i--) {
      var chars = nodes[i].nodeValue.split('');
      var end = chars.length;
      if (i === nodes.length - 1) while (end > 0 && /\s/.test(chars[end - 1])) end--;
      for (var k = end - 1; k >= 0; k--) {
        var c = chars[k];
        if (/\s/.test(c) && c !== NBSP) {
          if (need === 0) { done = true; break; }
          if (isWord(after)) need--;
          chars[k] = NBSP; after = '';
        } else {
          if (c === '-') chars[k] = NBH;
          after = c + after;
        }
      }
      nodes[i].nodeValue = chars.join('');
    }
  }
  function words(el) { return (el.textContent || '').trim().split(/\s+/).filter(isWord).length; }
  // có dòng nào (trừ dòng cuối) ngắn hơn 45% bề ngang đoạn văn không
  function shortLine(el) {
    var rg = document.createRange(); rg.selectNodeContents(el);
    var rows = [];
    Array.prototype.forEach.call(rg.getClientRects(), function (q) {
      if (q.width < 1) return;
      var row = rows.find(function (x) { return Math.abs(x.top - q.top) < q.height / 2; });
      if (row) { row.l = Math.min(row.l, q.left); row.r = Math.max(row.r, q.right); }
      else rows.push({ top: q.top, l: q.left, r: q.right });
    });
    if (rows.length < 2) return false;
    rows.sort(function (x, y) { return x.top - y.top; });
    var w = el.clientWidth || 1;
    return rows.slice(0, -1).some(function (x) { return (x.r - x.l) / w < .45; });
  }
  var GLUE_SEL = 'main p, main li, .menu p';
  function fixOrphans() {
    $$(GLUE_SEL).forEach(function (el) {
      if (el.closest('.chips, .tags, .mono, .menu__list') || el.classList.contains('mono')) return;
      if (!el.offsetParent) return;             // đang ẩn (ngôn ngữ khác): xử lý khi hiện ra
      if (el.querySelector('p, ul')) return;    // phần tử chứa đoạn văn con: xử lý ở đoạn con
      unglue(el);
      // đoạn chứa cả bản EN và VI: chỉ xử lý bản đang hiện
      var t = el.querySelector(':scope > [lang="' + root.lang + '"]') || el;
      var wc = words(t);
      if (wc < 3) return;                       // 1–2 chữ thì không cần xử lý
      el.style.textWrap = 'balance';
      // dồn 5 chữ cuối xuống cùng dòng; nếu làm dòng phía trên bị hụt (dưới 45% bề ngang) thì dồn ít chữ hơn
      var n = Math.min(5, wc);
      glue(t, n);
      while (n > 3 && shortLine(el)) { unglue(el); n--; glue(t, n); }
      var host = el.parentElement;
      while (host && getComputedStyle(host).display === 'contents') host = host.parentElement;
      var box = host.getBoundingClientRect(), r = el.getBoundingClientRect();
      if (el.scrollWidth > el.clientWidth + 1 || r.right > box.right + 1 || r.right > document.documentElement.clientWidth) {
        // màn hình quá hẹp, 5 chữ không vừa 1 dòng: chia đều các dòng để dòng cuối dài gần bằng các dòng trên
        unglue(el);
      }
      // chia đều độ dài các dòng để dòng áp chót không bị hụt sau khi dồn chữ xuống dòng cuối
      el.style.textWrap = 'balance';
    });
  }
  var fixTimer;
  function scheduleFix() { clearTimeout(fixTimer); fixTimer = setTimeout(fixOrphans, 150); }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fixOrphans); else fixOrphans();
  window.addEventListener('load', function () { fixOrphans(); setTimeout(fixOrphans, 800); });
  window.addEventListener('resize', scheduleFix, { passive: true });
  $('.lang-toggle').addEventListener('click', function () { setTimeout(fixOrphans, 0); });

  /* ---------- Menu ---------- */
  var menu = $('#menu'), menuBtn = $('.menu-toggle');
  function toggleMenu(open) {
    menu.classList.toggle('is-open', open);
    menuBtn.setAttribute('aria-expanded', String(open));
    document.body.classList.toggle('menu-open', open);
    document.body.style.overflow = open ? 'hidden' : '';
    if (open) { var first = $('a', menu); setTimeout(function () { first.focus(); }, 300); }
  }
  menuBtn.addEventListener('click', function () { toggleMenu(!menu.classList.contains('is-open')); });
  $$('a', menu).forEach(function (a) { a.addEventListener('click', function () { toggleMenu(false); }); });
  // Bấm nút "Let's talk" hay logo khi menu đang mở thì đóng menu rồi mới đi tới chỗ cần tới
  $$('.topbar a').forEach(function (a) { a.addEventListener('click', function () { if (menu.classList.contains('is-open')) toggleMenu(false); }); });
  // Giữ phím Tab trong menu khi menu mở
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Tab' || !menu.classList.contains('is-open')) return;
    var items = [menuBtn].concat($$('a', menu)), i = items.indexOf(document.activeElement);
    e.preventDefault();
    var next = e.shiftKey ? (i <= 0 ? items.length - 1 : i - 1) : (i + 1) % items.length;
    items[next].focus();
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && menu.classList.contains('is-open')) { toggleMenu(false); menuBtn.focus(); } });

  /* ---------- Hiện dần khi cuộn + số chạy ---------- */
  function countUp(el) {
    var to = +el.dataset.to, start = null, dur = LITE ? 900 : 1400;
    if (REDUCED) { el.textContent = to; return; }
    function step(t) {
      if (!start) start = t;
      var p = Math.min((t - start) / dur, 1), e = 1 - Math.pow(1 - p, 3);
      el.textContent = Math.round(to * e);
      if (p < 1) requestAnimationFrame(step);
    }
    el.textContent = '0';
    requestAnimationFrame(step);
  }
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        var el = en.target;
        el.classList.add('in');
        $$('.count', el).forEach(countUp);
        io.unobserve(el);
      });
    }, { rootMargin: '0px 0px -10% 0px', threshold: 0.12 });
    $$('.reveal').forEach(function (el, i) {
      // so le nhẹ cho các phần tử cạnh nhau
      el.style.transitionDelay = (LITE ? 0 : (i % 3) * 80) + 'ms';
      io.observe(el);
    });
  } else {
    $$('.reveal').forEach(function (el) { el.classList.add('in'); });
  }

  /* ---------- Tạm dừng các dải chữ chạy khi nằm ngoài màn hình ---------- */
  if ('IntersectionObserver' in window) {
    var mio = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        var tr = $('.marquee__track', en.target);
        if (tr) tr.style.animationPlayState = en.isIntersecting ? 'running' : 'paused';
      });
    });
    $$('.hero__marquee, .skill-marquee').forEach(function (m) { mio.observe(m); });
  }

  /* ---------- Thanh trên khi cuộn, timeline, tốc độ chữ chạy (gom trong 1 rAF) ---------- */
  var topbar = $('.topbar');
  var timeline = $('.timeline'), lineFill = $('.tl-line__fill'), tlItems = $$('.tl-item');
  var heroTrack = $('.hero__marquee .marquee__track');
  var heroAnim = heroTrack && heroTrack.getAnimations ? heroTrack.getAnimations()[0] : null;
  var lastY = window.scrollY, ticking = false, speed = 1;

  function onFrame() {
    ticking = false;
    var y = window.scrollY, vh = window.innerHeight;
    topbar.classList.toggle('is-scrolled', y > 20);

    // Timeline: đường kẻ vẽ dần theo cuộn, mục nào tới lượt thì sáng lên
    if (timeline) {
      var r = timeline.getBoundingClientRect();
      var p = Math.min(Math.max((vh * 0.65 - r.top) / r.height, 0), 1);
      if (LITE) p = p > 0 ? 1 : 0; // chế độ nhẹ: vẽ một lần
      lineFill.style.setProperty('--progress', p.toFixed(3));
      tlItems.forEach(function (it) { if (it.getBoundingClientRect().top < vh * 0.7) it.classList.add('is-active'); });
    }

    // Chữ khổng lồ chạy nhanh hơn khi cuộn (chỉ chế độ đầy đủ)
    if (!LITE && heroAnim && !REDUCED) {
      var v = Math.abs(y - lastY);
      speed += ((1 + Math.min(v / 6, 5)) - speed) * 0.15;
      heroAnim.playbackRate = speed;
    }
    lastY = y;
  }
  function requestTick() { if (!ticking) { ticking = true; requestAnimationFrame(onFrame); } }
  window.addEventListener('scroll', requestTick, { passive: true });
  window.addEventListener('resize', requestTick, { passive: true });
  onFrame();
  if (!LITE && heroAnim && !REDUCED) {
    // Giảm tốc dần về bình thường khi ngừng cuộn
    setInterval(function () { if (speed > 1.02) requestTick(); }, 120);
  }

  /* ---------- Nút lên đầu trang ---------- */
  $$('.footer__top').forEach(function (a) {
    a.addEventListener('click', function (e) {
      e.preventDefault();
      var still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({ top: 0, behavior: still ? 'auto' : 'smooth' });
      var logo = $('.topbar a'); if (logo) logo.focus({ preventScroll: true });
    });
  });

  /* ---------- Lightbox ---------- */
  var lb = $('.lightbox'), lbImg = $('img', lb), lbScroll = $('.lightbox__scroll', lb);
  function bindLightbox(b) {
    b.addEventListener('click', function () {
      var img = $('img', b);
      lb.classList.remove('is-pan');
      lb.classList.add('is-loading');
      lbImg.removeAttribute('src');                 // xoá ảnh cũ để không hiện nhầm khi mạng chậm
      lbImg.alt = img.alt;
      lbImg.onload = function () {
        lb.classList.remove('is-loading');
        // ảnh ngang (bảng test case) trên màn hình hẹp: mở to và cho vuốt ngang
        if (innerWidth < 900 && lbImg.naturalWidth > lbImg.naturalHeight * 1.15) { lb.classList.add('is-pan'); lbScroll.scrollLeft = 0; }
      };
      lbImg.src = b.dataset.full;
      if (lb.showModal) { lb.showModal(); root.classList.add('lb-open'); }
      else window.open(b.dataset.full, '_blank', 'noopener');
    });
  }
  $$('.gx-item, .zoom').forEach(bindLightbox);
  $('.lightbox__close').addEventListener('click', function () { lb.close(); });
  lb.addEventListener('close', function () { root.classList.remove('lb-open'); lb.classList.remove('is-loading', 'is-pan'); });
  lb.addEventListener('click', function (e) { if (e.target === lb || e.target === lbScroll) lb.close(); });

  /* ================= Chỉ chế độ đầy đủ (PC) ================= */
  if (LITE) return;

  /* ---------- Vệt màu loang mờ + con trỏ tuỳ chỉnh bám chuột ---------- */
  var orb = $('.blob'), hero = $('.hero');
  var fine0 = matchMedia('(hover: hover) and (pointer: fine)').matches;
  if (!orb || !hero) { orb = null; }
  var cursor = $('.cursor'), dot = $('.cursor__dot'), ringC = $('.cursor__ring');
  var fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  var mx = innerWidth * 0.7, my = innerHeight * 0.3, ox = mx, oy = my, cx = mx, cy = my, rx = mx, ry = my;
  var heroVisible = true, raf = 0, idle = 0;

  window.addEventListener('pointermove', function (e) {
    if (e.pointerType !== 'mouse') return;
    mx = e.clientX; my = e.clientY; idle = 0;
    if (fine) cursor.classList.add('is-on');
    if (!raf) raf = requestAnimationFrame(follow);
  }, { passive: true });
  document.addEventListener('mouseleave', function () { cursor.classList.remove('is-on'); });
  if (hero) new IntersectionObserver(function (en) { heroVisible = en[0].isIntersecting; }).observe(hero); else heroVisible = false;

  function follow() {
    raf = 0;
    if (orb && !REDUCED && heroVisible) {
      var hr = hero.getBoundingClientRect(), size = orb.offsetWidth;
      var tx = mx - size / 2, ty = my - hr.top - size / 2;
      ox += (tx - ox) * 0.08; oy += (ty - oy) * 0.08;
      orb.style.transform = 'translate3d(' + ox.toFixed(1) + 'px,' + oy.toFixed(1) + 'px,0)';
    }
    if (fine) {
      cx = mx; cy = my; rx += (mx - rx) * 0.2; ry += (my - ry) * 0.2;
      dot.style.transform = 'translate3d(' + cx + 'px,' + cy + 'px,0)';
      ringC.style.transform = 'translate3d(' + rx.toFixed(1) + 'px,' + ry.toFixed(1) + 'px,0)';
    }
    // tiếp tục cho tới khi mọi thứ bắt kịp chuột
    if (++idle < 90) raf = requestAnimationFrame(follow);
  }
  if (fine) {
    document.addEventListener('pointerover', function (e) {
      cursor.classList.toggle('is-hover', !!e.target.closest('a, button'));
    });
  }
  // Vị trí ban đầu của khối cầu
  ox = innerWidth * 0.56; oy = innerHeight * 0.08;
  if (orb) orb.style.transform = 'translate3d(' + ox + 'px,' + oy + 'px,0)';
})();
