(() => {
  'use strict';
  const config = window.meetingResourceConfig || {};
  const sync = window.schoolSync;
  const fold = v => String(v ?? '').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/đ/g,'d').trim().replace(/\s+/g,' ');
  const clean = (v, max = 250) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,max);
  const grades = ['6','7','8','9','10','11','12','Dùng chung'];
  const kinds = ['Giáo án','Bài giảng','Phiếu học tập','Đề ôn tập','Chuyên đề','Video','Khác'];
  const headers = ['Mã học liệu','Tiêu đề','Tổ chuyên môn','Môn học','Khối','Loại','Tác giả','Mô tả','Từ khóa','Liên kết','Ngày cập nhật','Trạng thái'];
  const catalogFile = new URL('hoc-lieu/cong-bo.csv',document.baseURI).href;
  const parseDriveUrl = value => sync?.driveUrl(value) || '';

  function resourceUrl(value) {
    const raw = String(value || '').trim();
    const drive = parseDriveUrl(raw);
    if (drive) return drive;
    try {
      const u = new URL(raw);
      if (u.protocol !== 'https:' || u.username || u.password || u.port) return '';
      if (u.hostname === 'drive.google.com' || u.hostname === 'docs.google.com') return '';
      if (u.hostname === 'www.youtube.com' && u.pathname === '/watch' && /^[\w-]{11}$/.test(u.searchParams.get('v') || '')) {
        return 'https://www.youtube.com/watch?v=' + u.searchParams.get('v');
      }
      if (u.hostname === 'youtu.be' && /^\/[\w-]{11}$/.test(u.pathname)) return 'https://www.youtube.com/watch?v=' + u.pathname.slice(1);
    } catch (_) { /* malformed URL */ }
    return '';
  }

  function formUrl(value) {
    try {
      const u = new URL(value);
      if (u.protocol !== 'https:' || u.username || u.password || u.port) return '';
      if ((u.hostname === 'docs.google.com' && /^\/forms\/d\/(?:e\/)?[\w-]+\/viewform$/.test(u.pathname))
        || (u.hostname === 'forms.gle' && /^\/[\w-]+$/.test(u.pathname))) return u.origin + u.pathname;
    } catch (_) { /* optional configuration */ }
    return '';
  }

  function normalizeRows(rows) {
    const keys = new Set(), links = new Set(), result = [];
    for (const row of rows) {
      if (fold(row['Trạng thái']) !== 'cong bo') continue;
      const [id,title,team,subject,grade,kind,author,description,tags] = headers.slice(0,9).map((h,i) => clean(row[h],i === 7 ? 600 : 250));
      const link = resourceUrl(row['Liên kết']);
      const date = clean(row['Ngày cập nhật'],10);
      const canonical = (() => { try { const u = new URL(link); return u.origin + u.pathname + (u.hostname === 'www.youtube.com' ? u.search : ''); } catch { return ''; } })();
      if (!id || !title || !link || !grades.includes(grade) || !kinds.includes(kind) || keys.has(fold(id)) || links.has(canonical)) continue;
      keys.add(fold(id)); links.add(canonical);
      result.push({id,title,team,subject,grade,kind,author,description,tags,link,date:/^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '', search:fold([title,team,subject,grade,kind,author,description,tags].join(' '))});
    }
    return result.sort((a,b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title,'vi'));
  }

  function exportDraft(values) {
    const safeCell = v => {
      const s = clean(v,600);
      return /^[=+\-@]/.test(s) ? "'" + s : s;
    };
    return [...values,'Chờ rà soát'].map(safeCell).join('\t');
  }

  async function readCatalog() {
    if (!sync) throw Error('Không tải được bộ đọc danh mục');
    if (config.publishedCsv) return sync.readCsv(config.publishedCsv);
    const r = await fetch(catalogFile,{credentials:'same-origin',cache:'no-store'});
    if (!r.ok) throw Error('Nguồn học liệu tạm thời không truy cập được');
    const source = await r.text();
    if (source.length > 2500000) throw Error('Nguồn CSV quá lớn');
    return sync.parseCsv(source);
  }

  function node(tag,text,className) {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    if (className) el.className = className;
    return el;
  }

  function resetOptions(select,label,values) {
    select.replaceChildren(new Option(label,''));
    for (const value of values) select.add(new Option(value,value));
  }

  window.renderResourceLibrary = async function (container) {
    if (!window.currentUser?.uid) {
      container.replaceChildren(node('p','Vui lòng đăng nhập để mở Kho học liệu.'));
      return;
    }
    const section = node('section','','tts-library');
    section.setAttribute('aria-label','Kho học liệu');
    section.innerHTML = `
      <header><div><h2>Kho học liệu dùng chung</h2><p>Tìm tài liệu theo tổ, môn, khối và loại học liệu.</p></div>
        <a href="../van-ban/" target="_blank" rel="noopener noreferrer">Tra cứu văn bản ↗</a></header>
      <div class="rl-panel rl-filters">
        <label class="rl-search">Tìm học liệu<input type="search" placeholder="Ví dụ: he thuc luong" maxlength="100"></label>
        <label>Tổ chuyên môn<select data-filter="team"></select></label>
        <label>Môn học<select data-filter="subject"></select></label>
        <label>Khối<select data-filter="grade"></select></label>
        <label>Loại học liệu<select data-filter="kind"></select></label>
      </div>
      <div class="rl-tools"><p role="status" data-status>Đang tải danh mục…</p><div class="rl-actions"><button type="button" data-reset>Xóa bộ lọc</button><button type="button" data-retry hidden>Thử lại</button></div></div>
      <ul class="rl-list" aria-label="Học liệu"></ul>
      <details class="rl-panel">
        <summary><strong>Đề xuất học liệu</strong></summary>
        <p class="rl-help" style="margin-top:.5rem">Chỉ gửi học liệu được phép chia sẻ. Không nhập hồ sơ, điểm hoặc thông tin học sinh. Quyền mở tài liệu do Google Drive quyết định.</p>
        <p class="rl-help" data-intake style="margin-top:.5rem"></p>
        <form class="rl-form">
          <label>Tiêu đề<input name="title" required maxlength="180"></label>
          <label>Tổ chuyên môn<input name="team" required maxlength="100"></label>
          <label>Môn học<input name="subject" required maxlength="100"></label>
          <label>Khối<select name="grade" required></select></label>
          <label>Loại học liệu<select name="kind" required></select></label>
          <label>Tác giả (không bắt buộc)<input name="author" maxlength="100"></label>
          <label class="rl-wide">Liên kết Drive hoặc YouTube<input type="url" name="link" required maxlength="600"></label>
          <label class="rl-wide">Mô tả ngắn (không bắt buộc)<textarea name="description" maxlength="400" rows="2"></textarea></label>
          <div class="rl-actions rl-wide"><button type="submit">Sao chép dòng đề xuất</button></div>
          <label class="rl-wide" data-manual hidden>Dòng đề xuất để sao chép thủ công<textarea readonly rows="2"></textarea></label>
          <p role="status" class="rl-wide rl-help" data-draft-status></p>
        </form>
      </details>`;
    container.replaceChildren(section);

    const q = sel => section.querySelector(sel);
    const search = q('input[type="search"]'), status = q('[data-status]'), list = q('.rl-list'), retry = q('[data-retry]');
    const selects = [...section.querySelectorAll('[data-filter]')], labels = ['Tất cả tổ','Tất cả môn','Tất cả khối','Tất cả loại'];
    let all = [], loaded = false;
    selects.forEach((s,i) => resetOptions(s,labels[i],[]));
    function draw() {
      if (!loaded) return;
      const words = fold(search.value).split(' ').filter(Boolean);
      const filtered = all.filter(item => words.every(w => item.search.includes(w)) && selects.every(s => !s.value || item[s.dataset.filter] === s.value));
      status.textContent = all.length ? filtered.length + ' / ' + all.length + ' học liệu' : 'Chưa có học liệu công bố. Có thể chuẩn bị đề xuất ở bên dưới.';
      list.replaceChildren();
      if (all.length && !filtered.length) list.append(node('li','Không tìm thấy học liệu phù hợp. Hãy đổi từ khóa hoặc xóa bộ lọc.','rl-panel'));
      for (const item of filtered) {
        const li = node('li','','rl-panel rl-card');
        li.append(node('h3',item.title),node('p',[item.subject,item.grade === 'Dùng chung' ? item.grade : 'Khối '+item.grade,item.kind,item.team].filter(Boolean).join(' · '),'rl-meta'));
        if (item.description) li.append(node('p',item.description));
        if (item.author || item.date) li.append(node('p',[item.author,item.date ? item.date.split('-').reverse().join('/') : ''].filter(Boolean).join(' · '),'rl-meta'));
        const a = node('a','Mở học liệu ↗','rl-open');
        a.href = item.link; a.target = '_blank'; a.rel = 'noopener noreferrer';
        a.setAttribute('aria-label','Mở học liệu: '+item.title+' (thẻ mới)');
        li.append(a); list.append(li);
      }
    }
    async function load() {
      loaded = false; status.textContent = 'Đang tải danh mục…'; retry.hidden = true;
      try {
        const rows = await readCatalog();
        if (!section.isConnected) return;
        all = normalizeRows(rows || []);
        selects.forEach((s,i) => resetOptions(s,labels[i],[...new Set(all.map(x => x[s.dataset.filter]).filter(Boolean))].sort((a,b) => a.localeCompare(b,'vi',{numeric:true}))));
        loaded = true; draw();
      } catch (_) {
        if (!section.isConnected) return;
        status.textContent = 'Chưa tải được danh mục. Hãy thử lại; Tra cứu văn bản vẫn dùng bình thường.';
        retry.hidden = false;
      }
    }

    search.addEventListener('input',draw);
    selects.forEach(s => s.addEventListener('change',draw));
    q('[data-reset]').addEventListener('click',() => { search.value=''; selects.forEach(s=>s.value=''); draw(); search.focus(); });
    retry.addEventListener('click',load);
    const form = q('form'), manual = q('[data-manual]'), draftStatus = q('[data-draft-status]');
    resetOptions(form.elements.grade,'Chọn khối',grades);
    resetOptions(form.elements.kind,'Chọn loại học liệu',kinds);
    const intake = formUrl(config.intakeForm);
    if (intake) {
      const a = node('a','Mở biểu mẫu gửi cho tổ ↗','rl-open');
      a.href = intake; a.target = '_blank'; a.rel = 'noopener noreferrer';
      q('[data-intake]').append(a);
    } else q('[data-intake]').textContent = 'Sao chép dòng bên dưới rồi gửi cho đầu mối tổ. Website không tự gửi hoặc đăng học liệu.';
    form.addEventListener('submit',async e => {
      e.preventDefault(); manual.hidden=true; draftStatus.textContent='';
      const data = new FormData(form), link = resourceUrl(data.get('link'));
      if (!link) { draftStatus.textContent = 'Dùng liên kết mở tệp Google Drive, Docs, Sheets, Slides hoặc video YouTube.'; form.elements.link.focus(); return; }
      const text = exportDraft(['',data.get('title'),data.get('team'),data.get('subject'),data.get('grade'),data.get('kind'),data.get('author'),data.get('description'),'',link,new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Ho_Chi_Minh'})]);
      try {
        await navigator.clipboard.writeText(text);
        draftStatus.textContent = 'Đã sao chép. Hãy gửi đầu mối tổ hoặc dán vào bảng tiếp nhận nếu được phân quyền.';
      } catch (_) {
        const field = manual.querySelector('textarea'); manual.hidden = false; field.value = text; field.focus(); field.select();
        draftStatus.textContent = 'Chưa sao chép tự động. Chọn và sao chép dòng đề xuất bên trên.';
      }
    });
    await load();
  };
})();
