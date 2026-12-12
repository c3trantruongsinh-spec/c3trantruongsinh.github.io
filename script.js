/* =========================================================
   TRƯỜNG THCS-THPT TRẦN TRƯỜNG SINH – PORTAL
   script.js — Firebase Compat + Auth + Load More + Filter
   ========================================================= */

(function () {
  'use strict';

  /* -------------------------------------------------------
     0. FIREBASE CONFIG & INIT
     ------------------------------------------------------- */
  var firebaseConfig = {
    apiKey: "AIzaSyAzzbXw6qYYx-qr0_i1tV3UcOSivU_4dq0",
    authDomain: "tttweb-7c14d.firebaseapp.com",
    projectId: "tttweb-7c14d",
    storageBucket: "tttweb-7c14d.firebasestorage.app",
    messagingSenderId: "762394712272",
    appId: "1:762394712272:web:f7a0e1ddc8d0aeb1c1a6d5"
  };

  var db = null;
  var auth = null;

  try {
    if (typeof firebase !== 'undefined' && firebase.apps) {
      if (!firebase.apps.length) {
        firebase.initializeApp(firebaseConfig);
      }
      db = firebase.firestore();
      if (firebase.auth) auth = firebase.auth();
    }
  } catch (e) {
    console.warn('Firebase chưa khởi tạo:', e);
  }

  var POSTS_COLLECTION = 'posts';
  var PAGE_SIZE = 12;

  /* -------------------------------------------------------
     1. TIỆN ÍCH CHUNG
     ------------------------------------------------------- */

  function pad2(n) { return String(n).padStart(2, '0'); }

  function formatDateVN(date) {
    if (!date) return '—';
    var d = (date instanceof Date) ? date : new Date(date);
    if (isNaN(d.getTime())) return '—';
    return pad2(d.getDate()) + '/' + pad2(d.getMonth() + 1) + '/' + d.getFullYear();
  }

  function formatDateFullVN(date) {
    if (!date) return '—';
    var d = (date instanceof Date) ? date : new Date(date);
    if (isNaN(d.getTime())) return '—';
    return pad2(d.getDate()) + '/' + pad2(d.getMonth() + 1) + '/' + d.getFullYear() +
      ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function escapeHTML(str) {
    if (str == null) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function showReadIssue(el) {
    if (!el) return;
    el.classList.remove('hidden');
    el.setAttribute('role', 'status');
    el.replaceChildren(document.createTextNode('Chưa tải được dữ liệu. '));
    var retry = document.createElement('button');
    retry.type = 'button'; retry.className = 'publish-secondary'; retry.textContent = 'Thử lại';
    retry.addEventListener('click', function () { window.location.reload(); });
    el.appendChild(retry);
  }

  function publicRead(el, action) {
    var timer;
    return Promise.race([
      Promise.resolve().then(function () {
        if (!db) throw new Error('Firestore chưa sẵn sàng');
        return action();
      }),
      new Promise(function (_, reject) {
        timer = setTimeout(function () { reject(new Error('Quá thời gian chờ')); }, 12000);
      })
    ]).finally(function () { clearTimeout(timer); });
  }

  function safeArticleUrl(value, localImages) {
    if (typeof value !== 'string' || !value.trim()) return '';
    if (localImages && /^images\/[\w.-]+\.(png|jpe?g|webp|gif)$/i.test(value)) return value;
    try {
      var url = new URL(value);
      return (url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password ? url.href : '';
    } catch (_) { return ''; }
  }

  function articleVideo(value) {
    try {
      var url = new URL(getVideoEmbedUrl(value || ''));
      if (url.protocol === 'https:' && !url.username && !url.password &&
          ((['www.youtube.com','www.youtube-nocookie.com'].includes(url.hostname) && /^\/embed\/[\w-]+$/.test(url.pathname)) ||
          (url.hostname === 'drive.google.com' && /^\/file\/d\/[\w-]+\/preview$/.test(url.pathname)))) return url.href;
    } catch (_) {}
    return '';
  }

  // Rebuild allowed article elements as fresh DOM nodes. Preserve text formatting
  // and published media without reusing editor-supplied active attributes.
  function sanitizeNews(html) {
    var source = document.createElement('template'); source.innerHTML = html || '';
    var result = document.createElement('div');
    var allowed = new Set('P DIV SPAN H1 H2 H3 H4 H5 H6 BR STRONG B EM I U S STRIKE SUB SUP OL UL LI BLOCKQUOTE PRE CODE A IMG IFRAME TABLE TBODY THEAD TR TD TH'.split(' '));
    var omit = new Set('SCRIPT STYLE TEMPLATE SVG MATH OBJECT EMBED INPUT BUTTON LINK META NOSCRIPT'.split(' '));
    function rebuild(node, dest) {
      if (node.nodeType === 3) { dest.appendChild(document.createTextNode(node.nodeValue)); return; }
      if (node.nodeType !== 1 || omit.has(node.tagName)) return;
      if (!allowed.has(node.tagName)) { Array.from(node.childNodes).forEach(function (x) { rebuild(x, dest); }); return; }
      var tag = node.tagName, fresh = document.createElement(tag.toLowerCase());
      if (tag === 'A') {
        var href = safeArticleUrl(node.getAttribute('href'));
        if (href) { fresh.href = href; fresh.rel = 'noopener noreferrer'; fresh.target = '_blank'; }
      }
      if (tag === 'IMG' || tag === 'IFRAME') {
        var media = tag === 'IMG' ? safeArticleUrl(node.getAttribute('src'), true) : articleVideo(node.getAttribute('src'));
        if (!media) return;
        fresh.src = media; fresh.loading = 'lazy'; fresh.referrerPolicy = 'no-referrer';
        if (tag === 'IMG') fresh.alt = node.getAttribute('alt') || '';
        else { fresh.title = 'Video trong bài viết'; fresh.allowFullscreen = true; }
      }
      var safeClass = Array.from(node.classList).filter(function (x) { return /^ql-(align-(center|right|justify)|indent-[1-8]|direction-rtl)$/.test(x); });
      if (safeClass.length) fresh.className = safeClass.join(' ');
      var listType = node.getAttribute('data-list');
      if (tag === 'LI' && listType === 'bullet') { fresh.style.listStyleType = 'disc'; fresh.setAttribute('data-list','bullet'); }
      if (tag === 'LI' && listType === 'ordered') { fresh.style.listStyleType = 'decimal'; fresh.setAttribute('data-list','ordered'); }
      Array.from(node.childNodes).forEach(function (x) { rebuild(x, fresh); });
      dest.appendChild(fresh);
    }
    Array.from(source.content.childNodes).forEach(function (x) { rebuild(x, result); });
    return result.innerHTML;
  }

  function drawNews(post, media, body) {
    media.replaceChildren();
    var video = articleVideo(post.videoLink);
    var image = safeArticleUrl(post.image, true);
    if (video) {
      var frame = document.createElement('iframe');
      frame.src = video; frame.title = 'Video bài viết'; frame.loading = 'lazy'; frame.allowFullscreen = true; frame.referrerPolicy = 'no-referrer';
      media.appendChild(frame);
    } else if (image) {
      var photo = document.createElement('img'); photo.src = image; photo.alt = '';
      photo.addEventListener('error', function () { photo.remove(); });
      media.appendChild(photo);
    }
    body.innerHTML = sanitizeNews(post.content) || (post.excerpt ? '<p>' + escapeHTML(post.excerpt) + '</p>' : '');
  }

  // Google Sheets supplements the Firestore publisher; the browser never copies
  // Sheet records to Firestore or grants permissions to linked Drive files.
  var sheetNewsRequest;
  var schoolDayFormatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit'
  });

  function schoolDay(value) {
    var date = new Date(value);
    if (!Number.isFinite(date.getTime())) return '';
    var obj = {};
    schoolDayFormatter.formatToParts(date).forEach(function (p) { obj[p.type] = p.value; });
    return obj.year + '-' + obj.month + '-' + obj.day;
  }

  function newsKey(value) {
    return String(window.schoolSync.normalize(String(value || ''))).replace(/\s+/g, ' ').trim();
  }

  function validNewsCode(raw) {
    var code = String(raw || '').trim();
    return /^[A-Za-z0-9_-]{1,80}$/.test(code) ? code.toLowerCase() : '';
  }

  function sheetCover(url) {
    if (!url) return '';
    var drive = new URL(url);
    var match = drive.pathname.match(/^\/file\/d\/([\w-]+)\/(?:view|preview)\/?$/);
    if (drive.hostname !== 'drive.google.com' || !match) return '';
    var thumb = new URL('https://drive.google.com/thumbnail');
    thumb.searchParams.set('id', match[1]);
    thumb.searchParams.set('sz', 'w1200');
    if (drive.searchParams.has('resourcekey')) thumb.searchParams.set('resourcekey', drive.searchParams.get('resourcekey'));
    return thumb.href;
  }

  function readSheetNews() {
    var sync = window.schoolSync;
    var url = sync && sync.config && sync.config.newsCsv;
    if (!url) return Promise.resolve({ records: [], status: 'disabled' });
    if (sheetNewsRequest) return sheetNewsRequest;
    var timer;
    sheetNewsRequest = Promise.race([
      Promise.resolve().then(function () { return sync.readCsv(url); }),
      new Promise(function (_, reject) { timer = setTimeout(reject, 5000); })
    ]).then(function (rows) {
      if (!Array.isArray(rows)) throw new Error('Nguồn Tin tức không hợp lệ');
      var columns = ['Mã bài', 'Loại mục', 'Tiêu đề', 'Ngày đăng', 'Tóm tắt', 'Nội dung', 'Ảnh bìa Drive', 'Tệp đính kèm Drive', 'Trạng thái', 'Ghim'];
      if (rows.length && !columns.every(function (k) { return Object.prototype.hasOwnProperty.call(rows[0], k); })) {
        throw new Error('Thiếu cột Tin_tuc_Thong_bao');
      }
      var today = schoolDay(Date.now());
      var used = new Set();
      var records = [];
      rows.forEach(function (r) {
        var code = validNewsCode(r['Mã bài']);
        var inputKind = newsKey(r['Loại mục']);
        var type = inputKind === 'tin tuc' ? 'news' : inputKind === 'thong bao' ? 'announcement' : '';
        var title = String(r['Tiêu đề'] || '').trim();
        var day = String(r['Ngày đăng'] || '').trim();
        var timestamp = /^\d{4}-\d{2}-\d{2}$/.test(day) ? Date.parse(day + 'T00:00:00+07:00') : NaN;
        if (!code || used.has(code) || !type || !title || schoolDay(timestamp) !== day || !day || day > today || newsKey(r['Trạng thái']) !== 'cong bo') return;
        used.add(code);
        var content = String(r['Nội dung'] || '');
        var cover = sync.driveUrl(r['Ảnh bìa Drive']);
        var attachments = Array.from(new Set(String(r['Tệp đính kèm Drive'] || '').split(/\r?\n/)
          .map(function (v) { return sync.driveUrl(v.trim()); }).filter(Boolean)));
        records.push({
          fromSheet: true, code: code, type: type, title: title, dateISO: day,
          createdAt: timestamp, excerpt: String(r['Tóm tắt'] || '').trim() || content.trim().slice(0, 160),
          content: content, image: sheetCover(cover), attachments: attachments,
          pinned: ['co', 'ghim', '1', 'true'].indexOf(newsKey(r['Ghim'])) >= 0
        });
      });
      return { records: records, status: 'ready' };
    }).catch(function () { return { records: [], status: 'failed' }; })
      .finally(function () { clearTimeout(timer); });
    return sheetNewsRequest;
  }

  function manualMatchesSheet(manual, sheet) {
    if (manual.type !== sheet.type) return false;
    var code = validNewsCode(manual.syncCode);
    return code ? code === sheet.code : newsKey(manual.title) === newsKey(sheet.title) && schoolDay(getTimestamp(manual)) === sheet.dateISO;
  }

  function readNewsCategory(type, loading) {
    return Promise.all([
      publicRead(loading, function () { return db.collection(POSTS_COLLECTION).where('type', '==', type).get(); })
        .then(function (snap) {
          var posts = [];
          snap.forEach(function (doc) { posts.push(Object.assign({}, doc.data(), { id: doc.id, fromSheet: false })); });
          return { records: posts, status: 'ready' };
        }).catch(function () { return { records: [], status: 'failed' }; }),
      readSheetNews()
    ]).then(function (sources) {
      var manual = sources[0], sheet = sources[1];
      if (manual.status === 'failed' && sheet.status !== 'ready') throw new Error('Không đọc được nguồn bài viết');
      var sheetPosts = sheet.records.filter(function (p) {
        return p.type === type && !manual.records.some(function (m) { return manualMatchesSheet(m, p); });
      });
      var posts = manual.records.concat(sheetPosts);
      posts.sort(function (a, b) {
        return Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || getTimestamp(b) - getTimestamp(a);
      });
      return { posts: posts, manualFailed: manual.status === 'failed', sheetFailed: sheet.status === 'failed' };
    });
  }

  function showSourceNote(loading, result) {
    if (!loading) return;
    loading.classList.add('hidden');
    if (!result.sheetFailed && !result.manualFailed) return;
    var note = document.createElement('p');
    note.className = 'text-sm text-brand-muted mb-3';
    note.setAttribute('role', 'status');
    note.textContent = result.sheetFailed ? 'Chưa tải được bài từ Google Sheets. Bài đăng trực tiếp vẫn hiển thị.' :
      'Chưa tải được bài đăng trực tiếp. Bài từ Google Sheets vẫn hiển thị.';
    loading.after(note);
  }

  function renderArticle(post, status) {
    var typeLabel = post.type === 'announcement' ? 'Thông báo' : 'Tin tức';
    var crumb = document.getElementById('articleSection');
    if (crumb && post.type === 'announcement') { crumb.href = 'thongbao.html'; crumb.textContent = typeLabel; }
    document.getElementById('articleTitle').textContent = post.title || typeLabel;
    document.title = (post.title || typeLabel) + ' | Trường THCS-THPT Trần Trường Sinh';
    var date = getTimestamp(post);
    document.getElementById('articleDate').textContent = post.fromSheet ? formatSheetDay(post.dateISO) : (date ? formatDateVN(date) : '');
    if (!post.fromSheet) {
      drawNews(post, document.getElementById('articleMedia'), document.getElementById('articleBody'));
    } else {
      var media = document.getElementById('articleMedia');
      var body = document.getElementById('articleBody');
      if (post.image) {
        var img = document.createElement('img');
        img.alt = '';
        img.referrerPolicy = 'no-referrer';
        img.addEventListener('error', function () { img.remove(); }, { once: true });
        img.src = post.image;
        media.replaceChildren(img);
      }
      var lines = String(post.content || post.excerpt || '').split(/\r?\n/);
      var paragraph = document.createElement('p');
      lines.forEach(function (line, i) { if (i) paragraph.appendChild(document.createElement('br')); paragraph.appendChild(document.createTextNode(line)); });
      body.replaceChildren(paragraph);
      if (post.attachments.length) {
        var label = document.createElement('h3'), links = document.createElement('ul');
        label.textContent = 'Tệp đính kèm';
        post.attachments.forEach(function (href, i) {
          var li = document.createElement('li'), link = document.createElement('a');
          link.href = href; link.target = '_blank'; link.rel = 'noopener noreferrer';
          link.textContent = 'Mở tệp ' + (i + 1) + ' trên Google Drive';
          li.appendChild(link); links.appendChild(li);
        });
        body.append(label, links);
      }
    }
    status.hidden = true;
    document.getElementById('articleContent').hidden = false;
  }

  function formatSheetDay(day) {
    return day.split('-').reverse().join('/');
  }

  function initSheetArticle(code, status) {
    if (!validNewsCode(code)) { status.textContent = 'Không tìm thấy bài viết.'; return; }
    readSheetNews().then(function (result) {
      if (result.status === 'failed') { showReadIssue(status); return; }
      var sheet = result.records.find(function (p) { return p.code === validNewsCode(code); });
      if (!sheet) { status.textContent = 'Không tìm thấy bài viết hoặc bài không còn công khai.'; return; }
      // A bookmarked Sheet detail still honours the direct publisher, if readable.
      publicRead(status, function () { return db.collection(POSTS_COLLECTION).where('type', '==', sheet.type).get(); })
        .then(function (snap) {
          var winner;
          snap.forEach(function (doc) {
            var item = Object.assign({}, doc.data(), { id: doc.id, fromSheet: false });
            if (manualMatchesSheet(item, sheet) && (!winner || getTimestamp(item) > getTimestamp(winner))) winner = item;
          });
          if (winner && winner.type === 'announcement') {
            winner = Object.assign({}, winner, { fromSheet: true, dateISO: schoolDay(getTimestamp(winner)), image: '',
              content: stripHTML(winner.content), attachments: [safeArticleUrl(winner.link)].filter(Boolean) });
          }
          renderArticle(winner || sheet, status);
        }).catch(function () { renderArticle(sheet, status); });
    });
  }

  function initArticlePage() {
    var el = document.getElementById('articleStatus');
    var params = new URLSearchParams(window.location.search);
    if (params.has('sheet')) { initSheetArticle(params.get('sheet'), el); return; }
    var id = params.get('id') || '';
    if (!/^[A-Za-z0-9_-]{1,160}$/.test(id)) { el.textContent = 'Không tìm thấy bài viết.'; return; }
    publicRead(el, function () { return db.collection(POSTS_COLLECTION).doc(id).get(); })
      .then(function (snapshot) {
        var post = snapshot.exists ? snapshot.data() : null;
        if (!post || post.type !== 'news') { el.textContent = 'Không tìm thấy bài viết hoặc bài không còn công khai.'; return; }
        renderArticle(post, el);
      })
      .catch(function () { showReadIssue(el); });
  }

  function getTimestamp(post) {
    if (!post) return 0;
    if (post.createdAt && typeof post.createdAt.toDate === 'function') {
      return post.createdAt.toDate().getTime();
    }
    if (post.createdAt && post.createdAt.seconds) {
      return post.createdAt.seconds * 1000;
    }
    if (post.createdAt) {
      var t = new Date(post.createdAt).getTime();
      return isNaN(t) ? 0 : t;
    }
    return 0;
  }

  function stripHTML(html) {
    if (!html) return '';
    var tmp = document.createElement('div');
    tmp.innerHTML = html;
    return (tmp.textContent || tmp.innerText || '').trim();
  }

  function toDrivePreview(url) {
    if (!url) return '';
    url = String(url).trim();
    if (url.indexOf('drive.google.com') === -1) return url;

    var m1 = url.match(/\/file\/d\/([^/]+)/);
    if (m1 && m1[1]) return 'https://drive.google.com/file/d/' + m1[1] + '/preview';

    var m2 = url.match(/[?&]id=([^&]+)/);
    if (m2 && m2[1]) return 'https://drive.google.com/file/d/' + m2[1] + '/preview';

    var m3 = url.match(/\/open\?id=([^&]+)/);
    if (m3 && m3[1]) return 'https://drive.google.com/file/d/' + m3[1] + '/preview';

    return url;
  }

  function toSheetsEmbed(url) {
    if (!url) return '';
    url = String(url).trim();
    if (url.indexOf('docs.google.com/spreadsheets') === -1) return url;
    if (url.indexOf('/pubhtml') !== -1 || url.indexOf('/htmlembed') !== -1) return url;
    var m = url.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
    if (m && m[1]) return 'https://docs.google.com/spreadsheets/d/' + m[1] + '/preview';
    return url;
  }
    /* -------------------------------------------------------
     Chuyển link YouTube / Google Drive → dạng nhúng (embed)
     ------------------------------------------------------- */
  function getVideoEmbedUrl(url) {
    if (!url) return '';
    url = String(url).trim();
    if (!url) return '';

    // ---------- YOUTUBE ----------
    var ytId = '';

    // Dạng: https://youtu.be/VIDEO_ID
    var m1 = url.match(/youtu\.be\/([a-zA-Z0-9_-]{6,})/);
    if (m1 && m1[1]) ytId = m1[1];

    // Dạng: https://www.youtube.com/watch?v=VIDEO_ID (hoặc có &)
    if (!ytId) {
      var m2 = url.match(/[?&]v=([a-zA-Z0-9_-]{6,})/);
      if (m2 && m2[1] && url.indexOf('youtube.com') !== -1) ytId = m2[1];
    }

    // Dạng: https://www.youtube.com/embed/VIDEO_ID
    if (!ytId) {
      var m3 = url.match(/youtube\.com\/embed\/([a-zA-Z0-9_-]{6,})/);
      if (m3 && m3[1]) ytId = m3[1];
    }

    // Dạng: https://www.youtube.com/shorts/VIDEO_ID
    if (!ytId) {
      var m4 = url.match(/youtube\.com\/shorts\/([a-zA-Z0-9_-]{6,})/);
      if (m4 && m4[1]) ytId = m4[1];
    }

    // Dạng: https://m.youtube.com/watch?v=...
    if (!ytId) {
      var m5 = url.match(/m\.youtube\.com\/watch\?v=([a-zA-Z0-9_-]{6,})/);
      if (m5 && m5[1]) ytId = m5[1];
    }

    if (ytId) {
      return 'https://www.youtube.com/embed/' + ytId;
    }

    // ---------- GOOGLE DRIVE ----------
    if (url.indexOf('drive.google.com') !== -1) {
      return toDrivePreview(url);
    }

    // ---------- KHÔNG KHỚP ----------
    return url;
  }
  /* -------------------------------------------------------
     2. NGÀY HIỆN TẠI + FOOTER YEAR
     ------------------------------------------------------- */
  function updateCurrentDate() {
    var el = document.getElementById('currentDate');
    if (!el) return;
    var now = new Date();
    var thu = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'];
    el.textContent = thu[now.getDay()] + ', ' + formatDateVN(now);
  }

  function updateFooterYear() {
    var el = document.getElementById('year');
    if (el) el.textContent = new Date().getFullYear();
  }

  /* -------------------------------------------------------
     3. STICKY HEADER
     ------------------------------------------------------- */
  function initStickyHeader() {
    var header = document.getElementById('siteHeader');
    if (!header) return;
    function onScroll() {
      if (window.scrollY > 10) header.classList.add('is-scrolled');
      else header.classList.remove('is-scrolled');
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  /* -------------------------------------------------------
     4. MOBILE MENU
     ------------------------------------------------------- */
  function initMobileMenu() {
    var toggle = document.getElementById('mobileToggle');
    var menu = document.getElementById('mobileMenu');
    var icon = document.getElementById('mobileToggleIcon');
    if (!toggle || !menu) return;

    function setOpen(open) {
      if (open) {
        menu.classList.remove('hidden');
        toggle.setAttribute('aria-expanded', 'true');
        toggle.setAttribute('aria-label', 'Đóng menu');
        if (icon) icon.className = 'fa-solid fa-xmark text-lg';
      } else {
        menu.classList.add('hidden');
        toggle.setAttribute('aria-expanded', 'false');
        toggle.setAttribute('aria-label', 'Mở menu');
        if (icon) icon.className = 'fa-solid fa-bars text-lg';
      }
    }

    toggle.addEventListener('click', function () {
      var isOpen = toggle.getAttribute('aria-expanded') === 'true';
      setOpen(!isOpen);
    });

    menu.querySelectorAll('a').forEach(function (a) {
      a.addEventListener('click', function () { setOpen(false); });
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') {
        setOpen(false);
        toggle.focus();
      }
    });
  }

  /* -------------------------------------------------------
     5. HERO CAROUSEL
     ------------------------------------------------------- */
  function initHeroCarousel() {
    var root = document.getElementById('heroCarousel');
    if (!root) return;

    var slides = root.querySelectorAll('.slide');
    var dots = root.querySelectorAll('[data-carousel-dot]');
    var btnPrev = root.querySelector('[data-carousel-prev]');
    var btnNext = root.querySelector('[data-carousel-next]');
    var current = 0;
    var total = slides.length;
    var timer = null;
    var AUTOPLAY_MS = 6000;

    if (total <= 1) return;

    function goTo(index) {
      if (index < 0) index = total - 1;
      if (index >= total) index = 0;
      current = index;
      slides.forEach(function (s, i) {
        s.classList.toggle('active', i === index);
        s.setAttribute('aria-hidden', i === index ? 'false' : 'true');
      });
      dots.forEach(function (d, i) {
        d.classList.toggle('active', i === index);
        d.setAttribute('aria-selected', i === index ? 'true' : 'false');
      });
    }
    function next() { goTo(current + 1); }
    function prev() { goTo(current - 1); }
    function start() { stop(); timer = setInterval(next, AUTOPLAY_MS); }
    function stop() { if (timer) { clearInterval(timer); timer = null; } }

    if (btnPrev) btnPrev.addEventListener('click', function () { prev(); start(); });
    if (btnNext) btnNext.addEventListener('click', function () { next(); start(); });
    dots.forEach(function (dot, i) {
      dot.addEventListener('click', function () { goTo(i); start(); });
    });

    root.addEventListener('mouseenter', stop);
    root.addEventListener('mouseleave', start);
    root.addEventListener('focusin', stop);
    root.addEventListener('focusout', start);

    root.setAttribute('tabindex', '0');
    root.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowLeft') { prev(); start(); }
      if (e.key === 'ArrowRight') { next(); start(); }
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) stop(); else start();
    });

    var touchStartX = 0;
    root.addEventListener('touchstart', function (e) {
      touchStartX = e.changedTouches[0].screenX;
    }, { passive: true });
    root.addEventListener('touchend', function (e) {
      var diff = touchStartX - e.changedTouches[0].screenX;
      if (Math.abs(diff) > 50) {
        if (diff > 0) next(); else prev();
        start();
      }
    }, { passive: true });

    goTo(0);
    start();
  }

  /* -------------------------------------------------------
     6. AUDIO PLAYER
     ------------------------------------------------------- */
  function initAudioPlayer() {
    var audio = document.getElementById('schoolSong');
    var btn = document.getElementById('btnToggleSong');
    if (!audio || !btn) return;

    function render(isPlaying) {
      if (isPlaying) btn.innerHTML = '<i class="fa-solid fa-pause mr-1.5"></i> Tạm dừng';
      else btn.innerHTML = '<i class="fa-solid fa-play mr-1.5"></i> Phát nhạc';
    }
    render(false);

    btn.addEventListener('click', function () {
      if (audio.paused) {
        var p = audio.play();
        if (p && typeof p.then === 'function') {
          p.catch(function () { console.warn('Không thể phát audio.'); });
        }
      } else audio.pause();
    });

    audio.addEventListener('play', function () { render(true); });
    audio.addEventListener('pause', function () { render(false); });
    audio.addEventListener('ended', function () { render(false); audio.currentTime = 0; });
  }

  /* -------------------------------------------------------
     7. BACK TO TOP
     ------------------------------------------------------- */
  function initBackToTop() {
    var btn = document.getElementById('backToTop');
    if (!btn) return;
    function toggle() {
      if (window.scrollY > 320) btn.classList.add('show');
      else btn.classList.remove('show');
    }
    window.addEventListener('scroll', toggle, { passive: true });
    toggle();
    btn.addEventListener('click', function () {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  /* -------------------------------------------------------
     8. SMOOTH ANCHOR
     ------------------------------------------------------- */
  function initSmoothAnchorScroll() {
    var anchors = document.querySelectorAll('a[href^="#"]');
    anchors.forEach(function (a) {
      a.addEventListener('click', function (e) {
        var href = a.getAttribute('href');
        if (!href || href === '#' || href.length < 2) return;
        var target = document.querySelector(href);
        if (!target) return;
        e.preventDefault();
        var top = target.getBoundingClientRect().top + window.pageYOffset - 90;
        window.scrollTo({ top: top, behavior: 'smooth' });
      });
    });
  }

  /* -------------------------------------------------------
     9. MODAL XEM VĂN BẢN
     ------------------------------------------------------- */
  function openViewModal(opts) {
    var modal = document.getElementById('viewModal');
    if (!modal) return;
    var titleEl = document.getElementById('viewModalTitle');
    var bodyEl = document.getElementById('viewModalBody');
    var openNew = document.getElementById('viewModalOpenNew');

    if (titleEl) titleEl.textContent = opts.title || 'Xem văn bản';
    if (openNew) openNew.href = opts.originalUrl || opts.url || '#';

    if (bodyEl) {
      bodyEl.innerHTML =
        '<iframe src="' + escapeHTML(opts.url) + '" ' +
        'title="' + escapeHTML(opts.title || 'Văn bản') + '" ' +
        'class="view-modal-iframe" ' +
        'loading="lazy" referrerpolicy="no-referrer" allowfullscreen></iframe>';
    }
    modal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    var closeBtn = modal.querySelector('[data-modal-close]');
    if (closeBtn) closeBtn.focus();
  }

  function closeViewModal() {
    var modal = document.getElementById('viewModal');
    if (!modal) return;
    var bodyEl = document.getElementById('viewModalBody');
    if (bodyEl) bodyEl.innerHTML = '';
    modal.classList.add('hidden');
    document.body.style.overflow = '';
  }

  function initModalEvents() {
    var modal = document.getElementById('viewModal');
    if (!modal) return;
    modal.addEventListener('click', function (e) {
      if (e.target && e.target.closest && e.target.closest('[data-modal-close]')) {
        closeViewModal();
      }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !modal.classList.contains('hidden')) closeViewModal();
    });
  }

  function initDocModalDelegate() {
    document.addEventListener('click', function (e) {
      var trigger = e.target.closest('[data-doc-action="open-modal"]');
      if (!trigger) return;
      e.preventDefault();
      var url = trigger.getAttribute('data-doc-url');
      var title = trigger.getAttribute('data-doc-title') || 'Xem văn bản';
      if (!url) return;
      openViewModal({ title: title, url: toDrivePreview(url), originalUrl: url });
    });
  }

   /* -------------------------------------------------------
     10. CARD TIN TỨC (dùng chung) — hỗ trợ Video
     ------------------------------------------------------- */
  function renderNewsCard(post) {
    var title = escapeHTML(post.title || '(Không có tiêu đề)');
    var image = post.image || 'images/banner-1.jpg';
    var videoLink = post.videoLink || '';
    var excerpt = post.excerpt || '';

    if (!excerpt && post.content) {
      excerpt = stripHTML(post.content).slice(0, 160);
    }
    excerpt = escapeHTML(excerpt);

    var dateStr = post.fromSheet ? formatSheetDay(post.dateISO) : formatDateVN(
      post.createdAt && post.createdAt.toDate ? post.createdAt.toDate() : post.createdAt
    );

    var href = post.fromSheet ? 'bai-viet.html?sheet=' + encodeURIComponent(post.code) :
      (post.type === 'news' && post.id ? 'bai-viet.html?id=' + encodeURIComponent(post.id) : '#');
    var extraAttrs = '';

    if (post.type === 'announcement' && post.link) {
      extraAttrs = ' data-doc-url="' + escapeHTML(post.link) +
                   '" data-doc-title="' + title +
                   '" data-doc-action="open-modal"';
    } else if ((post.type === 'timetable' || post.type === 'exam') && post.sheetLink) {
      href = post.type === 'timetable' ? 'thoikhoabieu.html' : 'ketquathi.html';
    }

    // ---- Media: ưu tiên Video, nếu không có thì dùng Ảnh ----
    var mediaHtml = '';

    if (videoLink) {
      var embedUrl = getVideoEmbedUrl(videoLink);
      mediaHtml =
        '<div class="news-card-img-wrap news-card-video-wrap">' +
          '<div class="news-card-video-inner">' +
            '<iframe ' +
              'src="' + escapeHTML(embedUrl) + '" ' +
              'title="' + title + '" ' +
              'class="news-card-video-iframe" ' +
              'loading="lazy" ' +
              'referrerpolicy="no-referrer" ' +
              'allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" ' +
              'allowfullscreen>' +
            '</iframe>' +
          '</div>' +
          '<span class="news-card-category">Tin tức</span>' +
        '</div>';
    } else {
      mediaHtml =
        '<a href="' + href + '" class="news-card-img-wrap" aria-label="Đọc tiếp: ' + title + '"' + extraAttrs + '>' +
          '<img src="' + escapeHTML(image) + '" alt="" class="news-card-img" loading="lazy" onerror="imgFallback(this)" />' +
          '<span class="news-card-category">Tin tức</span>' +
        '</a>';
    }

    return '' +
      '<article class="news-card">' +
        mediaHtml +
        '<div class="news-card-body">' +
          '<time class="news-card-date" datetime="">' +
            '<i class="fa-regular fa-calendar mr-1"></i>' + escapeHTML(dateStr) +
          '</time>' +
          '<h3 class="news-card-title"><a href="' + href + '"' + extraAttrs + '>' + title + '</a></h3>' +
          '<p class="news-card-excerpt">' + excerpt + '</p>' +
          (post.fromSheet && post.pinned ? '<span class="news-card-date">Được ghim</span>' : '') +
          '<a href="' + href + '" class="news-card-more"' + extraAttrs + '>Đọc tiếp <i class="fa-solid fa-arrow-right"></i></a>' +
        '</div>' +
      '</article>';
  }

  /* -------------------------------------------------------
     11. ITEM THÔNG BÁO
     ------------------------------------------------------- */
  function renderAnnouncementItem(post) {
    var title = escapeHTML(post.title || '(Không có tiêu đề)');
    var dateStr = post.fromSheet ? formatSheetDay(post.dateISO) : formatDateVN(
      post.createdAt && post.createdAt.toDate ? post.createdAt.toDate() : post.createdAt
    );
    var hasDoc = post.fromSheet ? post.attachments.length > 0 : Boolean(post.link);
    var href = post.fromSheet ? 'bai-viet.html?sheet=' + encodeURIComponent(post.code) : '#';
    var dataAttrs = hasDoc && !post.fromSheet
      ? ' data-doc-url="' + escapeHTML(post.link) + '" data-doc-title="' + title + '" data-doc-action="open-modal"'
      : '';

    return '' +
      '<li class="widget-item">' +
        '<a href="' + href + '" class="widget-item-link"' + dataAttrs + '>' +
          (post.fromSheet && post.image ? '<img src="' + escapeHTML(post.image) + '" alt="" width="36" height="36" class="widget-item-icon object-cover" loading="lazy" referrerpolicy="no-referrer" onerror="imgFallback(this)" />' :
            '<span class="widget-item-icon"><i class="fa-regular fa-file-pdf"></i></span>') +
          '<span class="widget-item-body">' +
            '<span class="widget-item-title">' + title + '</span>' +
            '<span class="widget-item-meta"><i class="fa-regular fa-clock mr-1"></i>' + escapeHTML(dateStr) + (post.fromSheet && post.pinned ? ' · Được ghim' : '') + '</span>' +
          '</span>' +
          (hasDoc ? '<span class="widget-item-cta"><i class="fa-solid fa-eye"></i></span>' : '') +
        '</a>' +
      '</li>';
  }

  /* -------------------------------------------------------
     12. TRANG CHỦ — TIN TỨC + THÔNG BÁO
     ------------------------------------------------------- */
  function loadHomeNews() {
    var grid = document.getElementById('newsGrid');
    if (!grid) return;
    var loading = document.getElementById('newsLoading');
    var empty = document.getElementById('newsEmpty');

    readNewsCategory('news', loading)
      .then(function (result) {
        var posts = result.posts.slice(0, 9);

        showSourceNote(loading, result);
        if (!posts.length) { if (empty) empty.classList.remove('hidden'); return; }
        var html = '';
        posts.forEach(function (p) { html += renderNewsCard(p); });
        grid.innerHTML = html;
      })
      .catch(function (err) {
        console.error('Lỗi tải tin tức:', err);
        showReadIssue(loading);
      });
  }

  function loadHomeAnnouncements() {
    var list = document.getElementById('announcementList');
    if (!list) return;
    var loading = document.getElementById('annLoading');
    var empty = document.getElementById('annEmpty');

    readNewsCategory('announcement', loading)
      .then(function (result) {
        var posts = result.posts.slice(0, 6);

        showSourceNote(loading, result);
        if (!posts.length) { if (empty) empty.classList.remove('hidden'); return; }
        var html = '';
        posts.forEach(function (p) { html += renderAnnouncementItem(p); });
        list.innerHTML = html;
      })
      .catch(function (err) {
        console.error('Lỗi tải thông báo:', err);
        showReadIssue(loading);
      });
  }

  /* -------------------------------------------------------
     13. TRANG TIN TỨC — LOAD MORE
     ------------------------------------------------------- */
  function initArchiveNewsPage() {
    var grid = document.getElementById('archiveNewsGrid');
    if (!grid) return;

    var loadingEl = document.getElementById('archiveNewsLoading');
    var emptyEl = document.getElementById('archiveNewsEmpty');
    var contentEl = document.getElementById('archiveNewsContent');
    var loadMoreWrap = document.getElementById('archiveNewsLoadMoreWrap');
    var loadMoreBtn = document.getElementById('archiveNewsLoadMore');
    var counterEl = document.getElementById('archiveNewsCounter');
    var endEl = document.getElementById('archiveNewsEnd');

    var allPosts = [];
    var shown = 0;

    function renderChunk() {
      var next = allPosts.slice(shown, shown + PAGE_SIZE);
      var html = '';
      next.forEach(function (p) { html += renderNewsCard(p); });
      grid.insertAdjacentHTML('beforeend', html);
      shown += next.length;

      if (counterEl) {
        counterEl.textContent = 'Đang hiển thị ' + shown + ' / ' + allPosts.length + ' tin tức';
      }
      if (shown >= allPosts.length) {
        if (loadMoreWrap) loadMoreWrap.classList.add('hidden');
        if (endEl) endEl.classList.remove('hidden');
      } else {
        if (loadMoreWrap) loadMoreWrap.classList.remove('hidden');
        if (endEl) endEl.classList.add('hidden');
      }
    }

    if (loadMoreBtn) {
      loadMoreBtn.addEventListener('click', function () {
        loadMoreBtn.disabled = true;
        loadMoreBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1.5"></i> Đang tải...';
        setTimeout(function () {
          renderChunk();
          loadMoreBtn.disabled = false;
          loadMoreBtn.innerHTML = '<i class="fa-solid fa-circle-plus mr-1.5"></i> Tải thêm tin tức';
        }, 150);
      });
    }

    readNewsCategory('news', loadingEl)
      .then(function (result) {
        allPosts = result.posts;

        showSourceNote(loadingEl, result);
        if (!allPosts.length) {
          if (emptyEl) emptyEl.classList.remove('hidden');
          return;
        }
        if (contentEl) contentEl.classList.remove('hidden');
        renderChunk();
      })
      .catch(function (err) {
        console.error('Lỗi tải tin tức:', err);
        showReadIssue(loadingEl);
      });
  }

  /* -------------------------------------------------------
     14. TRANG THÔNG BÁO — LOAD MORE
     ------------------------------------------------------- */
  function initArchiveAnnPage() {
    var list = document.getElementById('archiveAnnList');
    if (!list) return;

    var loadingEl = document.getElementById('archiveAnnLoading');
    var emptyEl = document.getElementById('archiveAnnEmpty');
    var contentEl = document.getElementById('archiveAnnContent');
    var loadMoreWrap = document.getElementById('archiveAnnLoadMoreWrap');
    var loadMoreBtn = document.getElementById('archiveAnnLoadMore');
    var counterEl = document.getElementById('archiveAnnCounter');
    var endEl = document.getElementById('archiveAnnEnd');

    var allPosts = [];
    var shown = 0;

    function renderChunk() {
      var next = allPosts.slice(shown, shown + PAGE_SIZE);
      var html = '';
      next.forEach(function (p) { html += renderAnnouncementItem(p); });
      list.insertAdjacentHTML('beforeend', html);
      shown += next.length;

      if (counterEl) {
        counterEl.textContent = 'Đang hiển thị ' + shown + ' / ' + allPosts.length + ' văn bản – thông báo';
      }
      if (shown >= allPosts.length) {
        if (loadMoreWrap) loadMoreWrap.classList.add('hidden');
        if (endEl) endEl.classList.remove('hidden');
      } else {
        if (loadMoreWrap) loadMoreWrap.classList.remove('hidden');
        if (endEl) endEl.classList.add('hidden');
      }
    }

    if (loadMoreBtn) {
      loadMoreBtn.addEventListener('click', function () {
        loadMoreBtn.disabled = true;
        loadMoreBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1.5"></i> Đang tải...';
        setTimeout(function () {
          renderChunk();
          loadMoreBtn.disabled = false;
          loadMoreBtn.innerHTML = '<i class="fa-solid fa-circle-plus mr-1.5"></i> Tải thêm văn bản – thông báo';
        }, 150);
      });
    }

    readNewsCategory('announcement', loadingEl)
      .then(function (result) {
        allPosts = result.posts;

        showSourceNote(loadingEl, result);
        if (!allPosts.length) {
          if (emptyEl) emptyEl.classList.remove('hidden');
          return;
        }
        if (contentEl) contentEl.classList.remove('hidden');
        renderChunk();
      })
      .catch(function (err) {
        console.error('Lỗi tải thông báo:', err);
        showReadIssue(loadingEl);
      });
  }
  /* -------------------------------------------------------
     15. ADMIN — AUTH + FORM + FILTER + SỬA/XÓA + VIDEO + QUILL
     ------------------------------------------------------- */
  function initAdminPage() {
    var loginView = document.getElementById('loginView');
    var adminView = document.getElementById('adminView');
    var adminUserBox = document.getElementById('adminUserBox');
    var adminUserEmail = document.getElementById('adminUserEmail');
    var logoutBtn = document.getElementById('logoutBtn');

    var loginForm = document.getElementById('loginForm');
    var loginEmail = document.getElementById('loginEmail');
    var loginPassword = document.getElementById('loginPassword');
    var loginBtn = document.getElementById('loginBtn');
    var loginAlert = document.getElementById('loginAlert');
    var togglePwBtn = document.getElementById('togglePwBtn');
    var togglePwIcon = document.getElementById('togglePwIcon');

    var form = document.getElementById('postForm');
    var postIdEl = document.getElementById('postId');
    var typeEl = document.getElementById('postType');
    var titleEl = document.getElementById('postTitle');
    var imageEl = document.getElementById('postImage');
    var videoEl = document.getElementById('postVideo');
    var linkEl = document.getElementById('postLink');
    var sheetEl = document.getElementById('postSheet');
    var syncCodeEl = document.getElementById('postSyncCode');
    var effectiveEl = document.getElementById('postEffectiveDate');

    var fieldImage = document.getElementById('fieldImage');
    var fieldVideo = document.getElementById('fieldVideo');
    var fieldLink = document.getElementById('fieldLink');
    var fieldSheet = document.getElementById('fieldSheet');
    var fieldContent = document.getElementById('fieldContent');

    var formTitle = document.getElementById('formTitle');
    var submitBtn = document.getElementById('submitBtn');
    var cancelEdit = document.getElementById('cancelEdit');
    var formAlert = document.getElementById('formAlert');

    var postList = document.getElementById('postList');
    var postListLoading = document.getElementById('postListLoading');
    var postListEmpty = document.getElementById('postListEmpty');
    var postListFilterEmpty = document.getElementById('postListFilterEmpty');
    var reloadBtn = document.getElementById('reloadPosts');

    /* --- Toolbar filter --- */
    var searchInput = document.getElementById('adminSearchInput');
    var searchClear = document.getElementById('adminSearchClear');
    var typeFilter = document.getElementById('adminTypeFilter');
    var resultInfo = document.getElementById('adminResultInfo');

    /* Cache */
    postList._allPosts = [];

    /* =====================================================
       QUILLJS — KHỞI TẠO TRÌNH SOẠN THẢO
       ===================================================== */
    var quill = null;
    var quillEditorEl = document.getElementById('postContent');
    var quillToolbarEl = document.getElementById('quillToolbar');
    var fallbackEl = document.getElementById('postContentFallback');

    if (typeof Quill !== 'undefined' && quillEditorEl && quillToolbarEl) {
      try {
        quill = new Quill('#postContent', {
          theme: 'snow',
          placeholder: 'Nhập nội dung bài viết tại đây... Bạn có thể dùng thanh công cụ bên trên để định dạng giống Microsoft Word.',
          modules: {
            toolbar: {
              container: '#quillToolbar',
              handlers: {
                // Có thể mở rộng nếu cần xử lý upload ảnh riêng
              }
            }
          }
        });
        console.log('[QuillJS] Đã khởi tạo thành công.');
      } catch (e) {
        console.error('[QuillJS] Lỗi khởi tạo:', e);
      }
    } else {
      console.warn('[QuillJS] Không tìm thấy thư viện hoặc container. Kiểm tra CDN và id="postContent".');
    }

    if (!quill && fallbackEl) {
      fallbackEl.hidden = false;
      if (quillEditorEl) quillEditorEl.hidden = true;
      if (quillToolbarEl) quillToolbarEl.hidden = true;
    }

    /* Helper: Lấy HTML từ Quill (có trim + kiểm tra rỗng) */
    function getQuillHTML() {
      if (!quill) return fallbackEl && fallbackEl.value.trim() ? '<p>' + escapeHTML(fallbackEl.value.trim()).replace(/\r?\n/g, '<br>') + '</p>' : '';
      var html = quill.root.innerHTML || '';
      // Quill trả về "<p><br></p>" khi rỗng
      if (html === '<p><br></p>' || html === '<p></p>' || html.trim() === '') {
        return '';
      }
      return html;
    }

    /* Helper: Đặt HTML vào Quill (dùng clipboard API để giữ định dạng) */
    function setQuillHTML(html) {
      var safe = sanitizeNews(html || '');
      if (!quill) { if (fallbackEl) fallbackEl.value = stripHTML(safe.replace(/<br\s*\/?\s*>/gi, '\n')); return; }
      if (!safe) {
        quill.setText('');
        return;
      }
      // Dùng dangerouslyPasteHTML để giữ định dạng khi load lại bài cũ
      try {
        quill.clipboard.dangerouslyPasteHTML(safe);
      } catch (e) {
        console.warn('[QuillJS] Lỗi paste HTML, fallback setText:', e);
        // Fallback: chuyển HTML thành text thuần
        var tmp = document.createElement('div');
        tmp.innerHTML = safe;
        quill.setText(tmp.textContent || '');
      }
    }

    /* =====================================================
       HIỂN THỊ / ẨN VIEW
       ===================================================== */
    function showLoginView() {
      if (loginView) loginView.classList.remove('hidden');
      if (adminView) adminView.classList.add('hidden');
      if (adminUserBox) {
        adminUserBox.classList.add('hidden');
        adminUserBox.classList.remove('flex');
      }
    }

    function showAdminView(user) {
      if (loginView) loginView.classList.add('hidden');
      if (adminView) adminView.classList.remove('hidden');
      if (adminUserBox) {
        adminUserBox.classList.remove('hidden');
        adminUserBox.classList.add('flex');
      }
      if (adminUserEmail && user) adminUserEmail.textContent = user.email || '—';
    }

    function showAlert(el, type, message) {
      if (!el) return;
      el.classList.remove(
        'hidden',
        'bg-red-50', 'text-red-700', 'border', 'border-red-200',
        'bg-green-50', 'text-green-700', 'border', 'border-green-200'
      );
      if (type === 'success') {
        el.classList.add('bg-green-50', 'text-green-700', 'border', 'border-green-200');
      } else {
        el.classList.add('bg-red-50', 'text-red-700', 'border', 'border-red-200');
      }
      el.textContent = message;

    }

    /* =====================================================
       LOGIN
       ===================================================== */
    if (togglePwBtn && loginPassword && togglePwIcon) {
      togglePwBtn.addEventListener('click', function () {
        var isPw = loginPassword.type === 'password';
        loginPassword.type = isPw ? 'text' : 'password';
        togglePwIcon.className = isPw ? 'fa-solid fa-eye-slash' : 'fa-solid fa-eye';
      });
    }

    if (loginForm) {
      loginForm.addEventListener('submit', function (e) {
        e.preventDefault();
        if (!auth) {
          showAlert(loginAlert, 'error', 'Firebase Auth chưa sẵn sàng.');
          return;
        }

        var email = (loginEmail.value || '').trim();
        var password = loginPassword.value || '';
        if (!email || !password) {
          showAlert(loginAlert, 'error', 'Vui lòng nhập đầy đủ email và mật khẩu.');
          return;
        }

        if (loginBtn) {
          loginBtn.disabled = true;
          loginBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1.5"></i> Đang đăng nhập...';
        }

        auth.signInWithEmailAndPassword(email, password)
          .then(function () {
            if (loginForm) loginForm.reset();
          })
          .catch(function (err) {
            console.error('Lỗi đăng nhập:', err);
            var msg = 'Đăng nhập thất bại.';
            var code = err && err.code ? err.code : '';
            if (code === 'auth/invalid-email') msg = 'Email không hợp lệ.';
            else if (code === 'auth/user-not-found') msg = 'Không tìm thấy tài khoản với email này.';
            else if (code === 'auth/wrong-password') msg = 'Mật khẩu không đúng.';
            else if (code === 'auth/invalid-credential') msg = 'Email hoặc mật khẩu không đúng.';
            else if (code === 'auth/too-many-requests') msg = 'Quá nhiều lần thử. Vui lòng thử lại sau.';
            else if (code === 'auth/network-request-failed') msg = 'Lỗi kết nối mạng. Vui lòng kiểm tra Internet.';
            else if (err && err.message) msg = err.message;
            showAlert(loginAlert, 'error', msg);
          })
          .finally(function () {
            if (loginBtn) {
              loginBtn.disabled = false;
              loginBtn.innerHTML = '<i class="fa-solid fa-right-to-bracket mr-1.5"></i> Đăng nhập';
            }
          });
      });
    }

    /* =====================================================
       LOGOUT
       ===================================================== */
    if (logoutBtn) {
      logoutBtn.addEventListener('click', function () {
        if (!auth) return;
        var ok = window.confirm('Bạn có chắc chắn muốn đăng xuất?');
        if (!ok) return;
        auth.signOut()
          .then(function () {
            window.scrollTo({ top: 0, behavior: 'smooth' });
          })
          .catch(function (err) {
            console.error('Lỗi đăng xuất:', err);
            window.alert('Không thể đăng xuất: ' + (err.message || 'Lỗi không xác định'));
          });
      });
    }

    if (!form) return;

    /* =====================================================
       ẨN/HIỆN CÁC TRƯỜNG THEO LOẠI BÀI
       ===================================================== */
    function updateFieldsVisibility() {
      var type = typeEl.value;
      var workflow = document.getElementById('newsWorkflow');
      if (workflow) workflow.hidden = type !== 'news';
      var syncField = document.getElementById('fieldSyncCode');
      var effectiveField = document.getElementById('fieldEffectiveDate');
      if (syncField) syncField.hidden = type === 'exam';
      if (effectiveField) effectiveField.hidden = type !== 'timetable';
      refreshDraftControls();
      if (type === 'announcement') {
        if (fieldImage) fieldImage.classList.add('hidden');
        if (fieldVideo) fieldVideo.classList.add('hidden');
        if (fieldLink) fieldLink.classList.remove('hidden');
        if (fieldSheet) fieldSheet.classList.add('hidden');
        if (fieldContent) fieldContent.classList.remove('hidden');

        if (linkEl) linkEl.setAttribute('required', 'required');
        if (sheetEl) sheetEl.removeAttribute('required');
        if (imageEl) imageEl.removeAttribute('required');
        if (videoEl) videoEl.removeAttribute('required');

      } else if (type === 'timetable' || type === 'exam') {
        if (fieldImage) fieldImage.classList.add('hidden');
        if (fieldVideo) fieldVideo.classList.add('hidden');
        if (fieldLink) fieldLink.classList.add('hidden');
        if (fieldSheet) fieldSheet.classList.remove('hidden');
        if (fieldContent) fieldContent.classList.add('hidden');

        if (sheetEl) sheetEl.setAttribute('required', 'required');
        if (linkEl) linkEl.removeAttribute('required');
        if (imageEl) imageEl.removeAttribute('required');
        if (videoEl) videoEl.removeAttribute('required');

      } else {
        if (fieldImage) fieldImage.classList.remove('hidden');
        if (fieldVideo) fieldVideo.classList.remove('hidden');
        if (fieldLink) fieldLink.classList.add('hidden');
        if (fieldSheet) fieldSheet.classList.add('hidden');
        if (fieldContent) fieldContent.classList.remove('hidden');

        if (linkEl) linkEl.removeAttribute('required');
        if (sheetEl) sheetEl.removeAttribute('required');
        if (imageEl) imageEl.removeAttribute('required');
        if (videoEl) videoEl.removeAttribute('required');
      }
    }

    function resetForm() {
      form.reset();
      if (postIdEl) postIdEl.value = '';
      if (syncCodeEl) delete syncCodeEl.dataset.original;
      if (effectiveEl) delete effectiveEl.dataset.original;
      if (formTitle) formTitle.innerHTML = '<i class="fa-solid fa-pen-to-square text-brand-gold"></i> Đăng bài mới';
      if (submitBtn) submitBtn.innerHTML = '<i class="fa-solid fa-paper-plane mr-1.5"></i> Đăng bài';
      if (cancelEdit) cancelEdit.classList.add('hidden');

      // Reset editor
      if (fallbackEl) fallbackEl.value = '';
      if (quill) {
        quill.setText('');
        if (quill.history) quill.history.clear();
      }

      updateFieldsVisibility();
    }

    // Drafts are intentionally not stored in the public Firestore posts collection.
    function newsDraftKey() {
      var uid = auth && auth.currentUser && auth.currentUser.uid;
      return uid ? 'WEBTTS.newsDraft.v1.' + uid : '';
    }
    function readDraft() {
      var key = newsDraftKey();
      if (!key) return null;
      try { return JSON.parse(localStorage.getItem(key)) || null; } catch (_) { return null; }
    }
    function sameDraft(draft, id) {
      return id ? draft.id === id : !draft.id && draft.title === titleEl.value.trim();
    }
    function refreshDraftControls() {
      var has = !!readDraft();
      ['restoreNewsDraft', 'removeNewsDraft'].forEach(function (id) {
        var el = document.getElementById(id);
        if (el) el.hidden = !has;
      });
    }
    function captureNews() {
      return { title: titleEl.value.trim(), id: postIdEl.value.trim(), syncCode: syncCodeEl ? syncCodeEl.value.trim() : '', syncCodeOriginal: syncCodeEl ? syncCodeEl.dataset.original || '' : '', content: sanitizeNews(getQuillHTML()), image: imageEl.value.trim(), videoLink: videoEl ? videoEl.value.trim() : '' };
    }
    function bindWorkflow(id, handler) {
      var btn = document.getElementById(id);
      if (btn) btn.addEventListener('click', handler);
    }
    bindWorkflow('previewNews', function () {
      var data = captureNews();
      var modal = document.getElementById('newsPreviewDialog');
      document.getElementById('newsPreviewTitle').textContent = data.title || 'Bài viết chưa đặt tiêu đề';
      drawNews(data, document.getElementById('newsPreviewMedia'), document.getElementById('newsPreviewBody'));
      modal.showModal();
    });
    bindWorkflow('saveNewsDraft', function () {
      var key = newsDraftKey();
      if (!key) { showAlert(formAlert, 'error', 'Cần đăng nhập để lưu nháp.'); return; }
      var data = captureNews();
      if (!(data.title || data.content || data.image || data.videoLink)) {
        showAlert(formAlert, 'error', 'Nhập nội dung trước khi lưu nháp.'); return;
      }
      var old = readDraft();
      if (old && !sameDraft(old, data.id) && !window.confirm('Thay bản nháp cũ trên trình duyệt này?')) return;
      try {
        localStorage.setItem(key, JSON.stringify(data));
        refreshDraftControls();
        showAlert(formAlert, 'success', 'Đã lưu nháp trên trình duyệt này. Bài chưa đăng.');
      } catch (_) { showAlert(formAlert, 'error', 'Trình duyệt không lưu được bản nháp. Nội dung vẫn còn trong ô soạn.'); }
    });
    bindWorkflow('restoreNewsDraft', function () {
      var data = readDraft();
      if (!data) return;
      if ((titleEl.value || getQuillHTML() || imageEl.value || (videoEl && videoEl.value)) && !window.confirm('Thay nội dung trong ô soạn bằng bản nháp?')) return;
      typeEl.value = 'news';
      postIdEl.value = data.id || '';
      titleEl.value = data.title || '';
      if (syncCodeEl) { syncCodeEl.value = data.syncCode || ''; syncCodeEl.dataset.original = data.syncCodeOriginal || ''; }
      imageEl.value = data.image || '';
      if (videoEl) videoEl.value = data.videoLink || '';
      setQuillHTML(data.content || '');
      if (formTitle) formTitle.textContent = data.id ? 'Chỉnh sửa bài từ bản nháp' : 'Soạn bài từ bản nháp';
      if (submitBtn) submitBtn.textContent = data.id ? 'Cập nhật bài' : 'Đăng bài';
      if (cancelEdit) cancelEdit.classList.remove('hidden');
      updateFieldsVisibility();
      titleEl.focus();
    });
    bindWorkflow('removeNewsDraft', function () {
      if (!readDraft() || !window.confirm('Xóa bản nháp đã lưu trên trình duyệt này?')) return;
      try { localStorage.removeItem(newsDraftKey()); refreshDraftControls(); } catch (_) {}
    });

    if (typeEl) typeEl.addEventListener('change', updateFieldsVisibility);
    updateFieldsVisibility();

    if (cancelEdit) cancelEdit.addEventListener('click', function () { resetForm(); });

    /* =====================================================
       SUBMIT FORM
       ===================================================== */
    form.addEventListener('submit', function (e) {
      e.preventDefault();

      if (!auth || !auth.currentUser) {
        showAlert(formAlert, 'error', 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
        return;
      }
      if (!db) {
        showAlert(formAlert, 'error', 'Firebase chưa sẵn sàng.');
        return;
      }

      if (submitBtn && submitBtn.disabled) return;
      var id = (postIdEl.value || '').trim();
      var type = typeEl.value;
      var title = (titleEl.value || '').trim();
      if (!title) {
        showAlert(formAlert, 'error', 'Vui lòng nhập tiêu đề.');
        titleEl.focus();
        return;
      }

      var data = {
        type: type,
        title: title,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      };
      if (syncCodeEl && type !== 'exam') {
        var syncCode = syncCodeEl.value.trim();
        if (syncCode && !/^[A-Za-z0-9_-]{1,80}$/.test(syncCode)) {
          showAlert(formAlert, 'error', 'Mã đối chiếu chỉ dùng chữ không dấu, số, gạch ngang hoặc gạch dưới.');
          syncCodeEl.focus();
          return;
        }
        if (syncCode || syncCodeEl.dataset.original) data.syncCode = syncCode;
      }
      if (effectiveEl && type === 'timetable' && (effectiveEl.value || effectiveEl.dataset.original)) {
        if (effectiveEl.validity.badInput || (effectiveEl.value && !/^\d{4}-\d{2}-\d{2}$/.test(effectiveEl.value))) {
          showAlert(formAlert, 'error', 'Ngày hiệu lực chưa hợp lệ.');
          effectiveEl.focus();
          return;
        }
        data.effectiveDate = effectiveEl.value;
      }


      if (type === 'announcement') {
        var link = (linkEl.value || '').trim();
        if (!link) {
          showAlert(formAlert, 'error', 'Vui lòng nhập link Google Drive văn bản.');
          linkEl.focus();
          return;
        }
        data.link = link;
        data.content = getQuillHTML();          // <-- Lấy HTML từ Quill
        data.image = '';
        data.sheetLink = '';
        data.excerpt = stripHTML(getQuillHTML()).slice(0, 200);
        data.videoLink = '';

      } else if (type === 'timetable' || type === 'exam') {
        var sheet = (sheetEl.value || '').trim();
        if (!sheet) {
          showAlert(formAlert, 'error', 'Vui lòng nhập link Google Sheets.');
          sheetEl.focus();
          return;
        }
        data.sheetLink = sheet;
        data.link = '';
        data.content = '';
        data.image = '';
        data.excerpt = '';
        data.videoLink = '';

      } else {
        // Tin tức
        var htmlContent = sanitizeNews(getQuillHTML());
        if (!stripHTML(htmlContent) && !/<(img|iframe)\b/.test(htmlContent)) {
          showAlert(formAlert, 'error', 'Vui lòng nhập nội dung bài viết.');
          return;
        }
        data.image = (imageEl.value || '').trim();
        data.videoLink = (videoEl ? (videoEl.value || '').trim() : '');
        data.content = htmlContent;
        data.excerpt = stripHTML(htmlContent).slice(0, 200);
        data.link = '';
        data.sheetLink = '';
      }

      var p;
      if (id) {
        p = db.collection(POSTS_COLLECTION).doc(id).update(data);
      } else {
        data.createdAt = firebase.firestore.FieldValue.serverTimestamp();
        p = db.collection(POSTS_COLLECTION).add(data);
      }

      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1.5"></i> Đang lưu...';
      }

      p.then(function (ref) {
        var savedId = id || (ref && ref.id);
        if (type === 'news') {
          var draft = readDraft();
          if (draft && sameDraft(draft, id)) { try { localStorage.removeItem(newsDraftKey()); } catch (_) {} }
        }
        resetForm();
        loadAdminPosts();
        if (type === 'news' && savedId) {
          showAlert(formAlert, 'success', 'Đã lưu bài. ');
          var articleLink = document.createElement('a');
          articleLink.href = 'bai-viet.html?id=' + encodeURIComponent(savedId);
          articleLink.target = '_blank';
          articleLink.rel = 'noopener';
          articleLink.textContent = 'Mở bài để kiểm tra';
          formAlert.appendChild(articleLink);
        } else showAlert(formAlert, 'success', id ? 'Cập nhật bài viết thành công!' : 'Đăng bài thành công!');
      }).catch(function (err) {
        console.error('Lỗi lưu bài:', err);
        var msg = 'Lỗi: ' + (err.message || 'Không thể lưu.');
        if (err && err.code === 'permission-denied') {
          msg = 'Tài khoản đăng nhập chưa được phép đăng bài trên cổng. Liên hệ quản trị viên kiểm tra quyền; nội dung chưa bị xóa.';
        } else if (err && (err.code === 'unavailable' || err.code === 'deadline-exceeded')) {
          msg = 'Kết nối chưa ổn định. Kiểm tra danh sách bài sau khi kết nối lại trước khi bấm đăng lần nữa.';
        }
        showAlert(formAlert, 'error', msg);
      }).finally(function () {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.innerHTML = id
            ? '<i class="fa-solid fa-paper-plane mr-1.5"></i> Cập nhật'
            : '<i class="fa-solid fa-paper-plane mr-1.5"></i> Đăng bài';
        }
      });
    });

    /* =====================================================
       HELPERS BADGE
       ===================================================== */
    function typeLabel(t) {
      if (t === 'announcement') return 'Thông báo';
      if (t === 'timetable') return 'Thời khóa biểu';
      if (t === 'exam') return 'Kết quả thi';
      return 'Tin tức';
    }

    function typeClass(t) {
      if (t === 'announcement') return 'badge-ann';
      if (t === 'timetable') return 'badge-tkb';
      if (t === 'exam') return 'badge-exam';
      return 'badge-news';
    }

    function renderAdminItem(post) {
      var id = post.id;
      var title = escapeHTML(post.title || '(Không có tiêu đề)');
      var dateStr = formatDateFullVN(
        post.createdAt && post.createdAt.toDate ? post.createdAt.toDate() : post.createdAt
      );
      var t = post.type || 'news';

      return '' +
        '<div class="admin-item" data-id="' + escapeHTML(id) + '">' +
          '<div class="admin-item-main">' +
            '<span class="admin-badge ' + typeClass(t) + '">' + escapeHTML(typeLabel(t)) + '</span>' +
            '<h4 class="admin-item-title">' + title + '</h4>' +
            '<p class="admin-item-meta"><i class="fa-regular fa-clock mr-1"></i>' + escapeHTML(dateStr) + '</p>' +
          '</div>' +
          '<div class="admin-item-actions">' +
            '<button type="button" class="admin-btn admin-btn-edit" data-action="edit" data-id="' + escapeHTML(id) + '" title="Sửa">' +
              '<i class="fa-solid fa-pen"></i><span class="hidden sm:inline ml-1">Sửa</span>' +
            '</button>' +
            '<button type="button" class="admin-btn admin-btn-del" data-action="delete" data-id="' + escapeHTML(id) + '" title="Xóa">' +
              '<i class="fa-solid fa-trash"></i><span class="hidden sm:inline ml-1">Xóa</span>' +
            '</button>' +
          '</div>' +
        '</div>';
    }

    /* =====================================================
       FILTER + RENDER DANH SÁCH
       ===================================================== */
    function applyFiltersAndRender() {
      var all = postList._allPosts || [];
      var keyword = (searchInput && searchInput.value ? searchInput.value : '').toLowerCase().trim();
      var typeVal = (typeFilter && typeFilter.value) ? typeFilter.value : 'all';

      var filtered = all.filter(function (p) {
        var matchType = (typeVal === 'all') || (p.type === typeVal);
        var matchKeyword = !keyword || ((p.title || '').toLowerCase().indexOf(keyword) !== -1);
        return matchType && matchKeyword;
      });

      if (postListLoading) postListLoading.classList.add('hidden');
      if (postListEmpty) postListEmpty.classList.add('hidden');
      if (postListFilterEmpty) postListFilterEmpty.classList.add('hidden');

      if (!all.length) {
        if (postListEmpty) postListEmpty.classList.remove('hidden');
        postList.innerHTML = '';
        if (resultInfo) resultInfo.classList.add('hidden');
        return;
      }

      if (!filtered.length) {
        if (postListFilterEmpty) postListFilterEmpty.classList.remove('hidden');
        postList.innerHTML = '';
        if (resultInfo) {
          resultInfo.classList.remove('hidden');
          resultInfo.textContent = 'Kết quả: 0 / ' + all.length + ' bài viết';
        }
        return;
      }

      var html = '';
      filtered.forEach(function (p) { html += renderAdminItem(p); });
      postList.innerHTML = html;

      if (resultInfo) {
        resultInfo.classList.remove('hidden');
        var isFiltered = (keyword || typeVal !== 'all');
        resultInfo.textContent = isFiltered
          ? 'Kết quả: ' + filtered.length + ' / ' + all.length + ' bài viết'
          : 'Tổng cộng: ' + all.length + ' bài viết';
      }
    }

    /* =====================================================
       LOAD DANH SÁCH BÀI VIẾT
       ===================================================== */
    window.loadAdminPosts = function () {
      if (!db) return;
      if (postListLoading) postListLoading.classList.remove('hidden');
      if (postListEmpty) postListEmpty.classList.add('hidden');
      if (postListFilterEmpty) postListFilterEmpty.classList.add('hidden');
      if (resultInfo) resultInfo.classList.add('hidden');
      postList.innerHTML = '';

      db.collection(POSTS_COLLECTION).get()
        .then(function (snap) {
          var posts = [];
          snap.forEach(function (doc) {
            var d = doc.data();
            d.id = doc.id;
            posts.push(d);
          });
          posts.sort(function (a, b) { return getTimestamp(b) - getTimestamp(a); });
          postList._allPosts = posts;

          if (postListLoading) postListLoading.classList.add('hidden');

          if (!posts.length) {
            if (postListEmpty) postListEmpty.classList.remove('hidden');
            if (resultInfo) resultInfo.classList.add('hidden');
            return;
          }
          applyFiltersAndRender();
        })
        .catch(function (err) {
          console.error('Lỗi tải danh sách:', err);
          if (postListLoading) postListLoading.classList.add('hidden');
          if (postListEmpty) postListEmpty.classList.remove('hidden');
          showAlert(formAlert, 'error', 'Không thể tải danh sách: ' + (err.message || 'Lỗi không xác định'));
        });
    };

    if (reloadBtn) {
      reloadBtn.addEventListener('click', function () {
        if (searchInput) searchInput.value = '';
        if (searchClear) searchClear.classList.add('hidden');
        if (typeFilter) typeFilter.value = 'all';
        window.loadAdminPosts();
      });
    }

    /* =====================================================
       TOOLBAR FILTER EVENTS
       ===================================================== */
    if (searchInput) {
      searchInput.addEventListener('input', function () {
        if (searchClear) {
          if (searchInput.value.trim()) searchClear.classList.remove('hidden');
          else searchClear.classList.add('hidden');
        }
        applyFiltersAndRender();
      });
    }
    if (searchClear) {
      searchClear.addEventListener('click', function () {
        if (searchInput) {
          searchInput.value = '';
          searchInput.focus();
        }
        searchClear.classList.add('hidden');
        applyFiltersAndRender();
      });
    }
    if (typeFilter) {
      typeFilter.addEventListener('change', function () {
        applyFiltersAndRender();
      });
    }

    /* =====================================================
       DELEGATE: SỬA / XÓA
       ===================================================== */
    if (postList) {
      postList.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-action]');
        if (!btn) return;
        var action = btn.getAttribute('data-action');
        var id = btn.getAttribute('data-id');
        if (!id) return;

        var posts = postList._allPosts || [];
        var post = null;
        for (var i = 0; i < posts.length; i++) {
          if (posts[i].id === id) { post = posts[i]; break; }
        }
        if (!post) return;

        if (action === 'edit') {
          if (postIdEl) postIdEl.value = id;
          typeEl.value = post.type || 'news';
          titleEl.value = post.title || '';
          imageEl.value = post.image || '';
          if (videoEl) videoEl.value = post.videoLink || '';
          linkEl.value = post.link || '';
          sheetEl.value = post.sheetLink || '';
          if (syncCodeEl) { syncCodeEl.value = post.syncCode || ''; syncCodeEl.dataset.original = syncCodeEl.value; }
          if (effectiveEl) { effectiveEl.value = post.effectiveDate || ''; effectiveEl.dataset.original = effectiveEl.value; }

          // Load nội dung HTML vào QuillJS
          setQuillHTML(post.content || '');

          updateFieldsVisibility();

          if (formTitle) formTitle.innerHTML = '<i class="fa-solid fa-pen-to-square text-brand-gold"></i> Cập nhật bài viết';
          if (submitBtn) submitBtn.innerHTML = '<i class="fa-solid fa-floppy-disk mr-1.5"></i> Cập nhật';
          if (cancelEdit) cancelEdit.classList.remove('hidden');

          window.scrollTo({ top: 0, behavior: 'smooth' });

        } else if (action === 'delete') {
          var ok = window.confirm('Bạn có chắc chắn muốn xóa bài viết "' + (post.title || '(không tiêu đề)') + '"?\nHành động này không thể hoàn tác.');
          if (!ok) return;

          db.collection(POSTS_COLLECTION).doc(id).delete()
            .then(function () {
              showAlert(formAlert, 'success', 'Đã xóa bài viết.');
              if (postIdEl && postIdEl.value === id) resetForm();
              window.loadAdminPosts();
            })
            .catch(function (err) {
              console.error('Lỗi xóa:', err);
              var msg = 'Lỗi xóa: ' + (err.message || 'Không thể xóa.');
              if (err && err.code === 'permission-denied') {
                msg = 'Không có quyền xóa. Vui lòng kiểm tra đăng nhập.';
              }
              showAlert(formAlert, 'error', msg);
            });
        }
      });
    }

    /* =====================================================
       AUTH STATE LISTENER
       ===================================================== */
    if (!auth) {
      showLoginView();
      showAlert(loginAlert, 'error', 'Firebase Authentication chưa sẵn sàng. Vui lòng tải lại trang.');
      return;
    }

    auth.onAuthStateChanged(function (user) {
      if (user) {
        showAdminView(user);
        refreshDraftControls();
        window.loadAdminPosts();
        if (typeof window.refreshSheetSources === 'function') window.refreshSheetSources();
      } else {
        showLoginView();
        postList.innerHTML = '';
        postList._allPosts = [];
        if (postListEmpty) postListEmpty.classList.add('hidden');
        if (postListFilterEmpty) postListFilterEmpty.classList.add('hidden');
        if (postListLoading) postListLoading.classList.add('hidden');
        if (resultInfo) resultInfo.classList.add('hidden');
        if (searchInput) searchInput.value = '';
        if (searchClear) searchClear.classList.add('hidden');
        if (typeFilter) typeFilter.value = 'all';
        resetForm();
      }
    });
  }
  /* -------------------------------------------------------
     16. TRANG TKB / KẾT QUẢ THI — LỊCH SỬ
     ------------------------------------------------------- */
  function initSheetHistoryPage(opts) {
    var container = document.getElementById(opts.contentId);
    if (!container) return;

    var loadingEl = document.getElementById(opts.loadingId);
    var emptyEl = document.getElementById(opts.emptyId);
    var selectEl = document.getElementById(opts.selectId);
    var iframeEl = document.getElementById(opts.iframeId);
    var titleEl = document.getElementById(opts.titleId);
    var dateEl = document.getElementById(opts.dateId);
    var openNewEl = document.getElementById(opts.openNewId);

    var posts = [];

    function renderCurrent(index) {
      var post = posts[index];
      if (!post) return;
      var url = post.sheetLink || '';
      if (iframeEl) iframeEl.src = toSheetsEmbed(url);
      if (titleEl) titleEl.textContent = post.title || '—';
      if (dateEl) {
        dateEl.textContent = formatDateVN(
          post.createdAt && post.createdAt.toDate ? post.createdAt.toDate() : post.createdAt
        );
      }
      if (openNewEl) openNewEl.href = url || '#';
    }

    publicRead(loadingEl, function () { return db.collection(POSTS_COLLECTION).where('type', '==', opts.type).get(); })
      .then(function (snap) {
        snap.forEach(function (doc) {
          var d = doc.data(); d.id = doc.id; posts.push(d);
        });
        posts.sort(function (a, b) { return getTimestamp(b) - getTimestamp(a); });
        if (loadingEl) loadingEl.classList.add('hidden');

        if (!posts.length) {
          if (emptyEl) emptyEl.classList.remove('hidden');
          return;
        }

        var optionsHtml = '';
        posts.forEach(function (p, i) {
          var d = formatDateVN(p.createdAt && p.createdAt.toDate ? p.createdAt.toDate() : p.createdAt);
          optionsHtml += '<option value="' + i + '">' +
            escapeHTML((p.title || '(Không tiêu đề)') + ' — ' + d) +
            '</option>';
        });
        if (selectEl) {
          selectEl.innerHTML = optionsHtml;
          selectEl.value = '0';
          selectEl.addEventListener('change', function () {
            var idx = parseInt(selectEl.value, 10) || 0;
            renderCurrent(idx);
          });
        }
        container.classList.remove('hidden');
        renderCurrent(0);
      })
      .catch(function (err) {
        console.error('Lỗi tải dữ liệu:', err);
        showReadIssue(loadingEl);
      });
  }

  /* -------------------------------------------------------
     17. INIT
     ------------------------------------------------------- */
  document.addEventListener('DOMContentLoaded', function () {
    updateCurrentDate();
    updateFooterYear();
    initStickyHeader();
    initMobileMenu();
    initHeroCarousel();
    initAudioPlayer();
    initBackToTop();
    initSmoothAnchorScroll();
    initModalEvents();
    initDocModalDelegate();

    var path = window.location.pathname.split('/').pop() || 'index.html';

    if (path === '' || path === 'index.html') {
      loadHomeNews();
      loadHomeAnnouncements();
    }
    if (path === 'tintuc.html') {
      initArchiveNewsPage();
    }
    if (path === 'thongbao.html') {
      initArchiveAnnPage();
    }
    if (path === 'bai-viet.html') initArticlePage();
    if (path === 'admin.html') {
      initAdminPage();
    }
    if (path === 'thoikhoabieu.html') {
      initSheetHistoryPage({
        type: 'timetable',
        contentId: 'tkbContent', loadingId: 'tkbLoading', emptyId: 'tkbEmpty',
        selectId: 'tkbSelect', iframeId: 'tkbFrame',
        titleId: 'tkbTitle', dateId: 'tkbDate', openNewId: 'tkbOpenNew'
      });
    }
    if (path === 'ketquathi.html') {
      initSheetHistoryPage({
        type: 'exam',
        contentId: 'examContent', loadingId: 'examLoading', emptyId: 'examEmpty',
        selectId: 'examSelect', iframeId: 'examFrame',
        titleId: 'examTitle', dateId: 'examDate', openNewId: 'examOpenNew'
      });
    }
  });

})();