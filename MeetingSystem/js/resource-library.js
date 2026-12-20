(() => {
  'use strict';
  const config = window.meetingResourceConfig || {};
  const sync = window.schoolSync;
  const fold = v => String(v ?? '').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/đ/g,'d').trim().replace(/\s+/g,' ');
  const clean = (v, max = 250) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,max);
  const formats = ['PDF','Word','Slide','LaTeX','Drive/Web'];
  // An optional, recognized first line is backward-compatible with existing Firebase rules and rows.
  const formatLine = /^Định dạng: (PDF|Word|Slide|LaTeX|Drive\/Web)\n/;
  function identifyFormat(link,title) {
    try {
      const u = new URL(link);
      if (u.hostname === 'docs.google.com' && u.pathname.startsWith('/document/')) return 'Word';
      if (u.hostname === 'docs.google.com' && u.pathname.startsWith('/presentation/')) return 'Slide';
    } catch (_) { /* No usable URL. */ }
    if (/\.pdf\b/i.test(title)) return 'PDF';
    if (/\.(docx?|odt)\b/i.test(title)) return 'Word';
    if (/\.(pptx?|odp)\b/i.test(title)) return 'Slide';
    if (/\.(tex|latex)\b/i.test(title)) return 'LaTeX';
    return 'Drive/Web';
  }
  function details(value,link,title) {
    const raw = String(value ?? '');
    const match = raw.match(formatLine);
    return {format:match?.[1] || identifyFormat(link,title),description:clean(raw.replace(formatLine,''),600)};
  }
  function searchable(item) {
    return fold([item.title,item.author,item.team,item.subject,item.grade,item.kind,item.format,item.description,item.tags].join(' '));
  }
  const grades = ['6','7','8','9','10','11','12','Dùng chung'];
  const kinds = ['Giáo án','Bài giảng','Phiếu học tập','Đề ôn tập','Chuyên đề','Video','Khác'];
  const headers = ['Mã học liệu','Tiêu đề','Tổ chuyên môn','Môn học','Khối','Loại','Tác giả','Mô tả','Từ khóa','Liên kết','Ngày cập nhật','Trạng thái'];
  const postsPath = 'resourceLibraryPosts';
  const staffPath = 'resourceLibraryStaff';
  const dayFormatter = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit'});
  function dayOf(timestamp) {
    const parts = Object.fromEntries(dayFormatter.formatToParts(timestamp).map(p => [p.type,p.value]));
    return parts.year + '-' + parts.month + '-' + parts.day;
  }
  function schoolYear(day) {
    const y = Number(day.slice(0,4)) - (day.slice(5,10) < '09-01' ? 1 : 0);
    return y + '–' + (y+1);
  }
  function postRows(snapshot) {
    const result = [];
    snapshot.forEach(child => {
      const p = child.val();
      const timestamp = p?.createdAt;
      const link = resourceUrl(p?.link);
      if (!p?.title || !p.authorId || !p.teamId || !link || !Number.isFinite(timestamp) || timestamp < 0 || timestamp > 8640000000000000) return false;
      const date = dayOf(timestamp);
      const row = { id:child.key, live:true, authorId:p.authorId, teamId:p.teamId, link, date, year:schoolYear(date), timestamp, confirmed:!!p.confirmation?.by };
      for (const key of ['title','author','team','subject','grade','kind']) row[key] = clean(p[key],180);
      Object.assign(row,details(p.description,link,row.title));
      row.search = searchable(row);
      result.push(row);
      return false;
    });
    return result.sort((a,b) => b.timestamp-a.timestamp || a.title.localeCompare(b.title,'vi'));
  }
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
      const item = {id,title,team,subject,grade,kind,author,tags,link,date:/^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '',...details(row['Mô tả'],link,title)};
      if (formats.includes(row['Định dạng'])) item.format = row['Định dạng'];
      item.search = searchable(item);
      result.push(item);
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
    const uid = window.currentUser.uid;
    const section = node('section','','tts-library');
    section.setAttribute('aria-label','Kho học liệu');
    section.innerHTML = `
      <header class="ws-hero"><div><span class="ws-kicker">Tài nguyên dạy học</span><h2>Kho học liệu dùng chung</h2><p>Tìm bài giảng, đề kiểm tra và tài liệu theo môn, khối hoặc tổ.</p></div>
        <a href="../van-ban/" target="_blank" rel="noopener noreferrer">Tra cứu văn bản ↗</a></header>
      <details class="rl-panel" data-post-panel hidden>
        <summary><strong>Đăng học liệu</strong></summary>
        <p class="rl-help" data-poster></p>
        <p class="rl-help">Dán liên kết học liệu được phép chia sẻ, không đưa hồ sơ hoặc thông tin học sinh. Học liệu xuất hiện ngay sau khi đăng; tổ trưởng xác nhận sau. Website không thay đổi quyền mở tệp.</p>
        <form class="rl-form" data-post-form>
          <label>Tiêu đề<input name="title" required maxlength="180"></label>
          <label>Môn học<input name="subject" required maxlength="100"></label>
          <label>Khối<select name="grade" required></select></label>
          <label>Loại học liệu<select name="kind" required></select></label>
          <label>Định dạng<select name="format"></select></label>
          <label class="rl-wide">Liên kết Drive hoặc YouTube<input name="link" type="url" required maxlength="600"></label>
          <label class="rl-wide">Mô tả ngắn (không bắt buộc)<textarea name="description" maxlength="370" rows="2"></textarea></label>
          <div class="rl-actions rl-wide"><button type="submit">Đăng học liệu</button></div>
        </form>
      </details>
      <p role="status" class="rl-feedback" data-post-status></p>
      <div class="ws-library-browser">
        <details class="rl-panel ws-library-filters" open>
          <summary>Bộ lọc học liệu</summary>
          <div class="rl-filters">
        <label>Tổ chuyên môn<select data-filter="team"></select></label>
        <label>Tác giả<select data-filter="author"></select></label>
        <label>Định dạng<select data-filter="format"></select></label>
        <label>Môn học<select data-filter="subject"></select></label>
        <label>Khối<select data-filter="grade"></select></label>
        <label>Loại học liệu<select data-filter="kind"></select></label>
        <label data-year-box hidden>Năm học<select data-year></select></label>
        <label data-confirm-box hidden>Xác nhận<select data-confirm-filter><option value="">Tất cả trạng thái</option><option value="yes">Đã xác nhận</option><option value="no">Chưa xác nhận</option></select></label>
          </div>
        </details>
        <div class="ws-library-results">
          <div class="rl-panel ws-search-panel"><label class="rl-search">Tìm học liệu<input type="search" placeholder="Ví dụ: hệ thức lượng" maxlength="100"></label></div>
      <div class="rl-tools"><p role="status" data-status>Đang tải danh mục…</p><div class="rl-actions">
        <label>Sắp xếp<select data-sort><option value="recent">Mới nhất</option><option value="oldest">Cũ nhất</option><option value="title">Tiêu đề A–Z</option><option value="author">Tác giả A–Z</option></select></label>
        <div class="rl-views" role="group" aria-label="Chế độ hiển thị">
          <button type="button" data-view="grid" aria-pressed="true">Lưới</button><button type="button" data-view="list" aria-pressed="false">Danh sách</button>
        </div>
        <button type="button" data-reset>Xóa bộ lọc</button><button type="button" data-retry hidden>Thử lại kết nối</button></div></div>
      <ul class="rl-list" aria-label="Học liệu"></ul>
        </div>
      </div>
      <details class="rl-panel rl-stats" data-stats hidden>
        <summary><strong>Thống kê kho học liệu theo năm học</strong></summary>
        <label>Năm học báo cáo<select data-stats-year></select></label>
        <p class="rl-help" data-stats-total></p>
        <div class="rl-stats-grid" data-stats-tables></div>
        <p class="rl-help">Tính học liệu đăng trực tiếp, kể cả chưa xác nhận. Danh mục nhập từ bảng tính không tính vào báo cáo vì chưa gắn tài khoản người đăng.</p>
      </details>
      <details class="rl-panel" data-propose>
        <summary><strong>Gửi đề xuất khi chưa có quyền đăng</strong></summary>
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
    if (window.matchMedia?.('(max-width: 760px)').matches) q('.ws-library-filters').open = false;
    const search = q('input[type="search"]'), status = q('[data-status]'), list = q('.rl-list'), retry = q('[data-retry]');
    const selects = [...section.querySelectorAll('[data-filter]')], labels = ['Tất cả tổ','Tất cả tác giả','Tất cả định dạng','Tất cả môn','Tất cả khối','Tất cả loại'];
    const sort = q('[data-sort]');
    const liveDb = typeof db !== 'undefined' ? db : null;
    const postPanel = q('[data-post-panel]'), postStatus = q('[data-post-status]'), postForm = q('[data-post-form]');
    const year = q('[data-year]'), confirmed = q('[data-confirm-filter]'), stats = q('[data-stats]'), statsYear = q('[data-stats-year]');
    const todayYear = schoolYear(dayOf(Date.now()));
    let all = [], posts = [], member = null, loaded = false, loading = false, postAccess = false;
    let view = 'grid';
    try { if (localStorage.getItem('webtts.resourceView') === 'list') view = 'list'; } catch (_) { /* Storage can be disabled. */ }
    function setView(next) {
      view = next;
      list.classList.toggle('rl-list-view',view === 'list');
      section.querySelectorAll('[data-view]').forEach(button => button.setAttribute('aria-pressed',String(button.dataset.view === view)));
    }
    setView(view);
    const statusSuffix = new Map();
    const staffIsActive = () => member?.active === true;
    const validProfile = () => [['name',120],['teamId',100],['team',120]].every(([key,max]) => typeof member?.[key] === 'string' && !!member[key].trim() && member[key].length <= max);
    const canPost = () => postAccess && staffIsActive() && validProfile();
    const canConfirm = item => item.live && staffIsActive() && member.role === 'truong_to' && member.teamId === item.teamId;
    const listOpts = (select,label,values,defaultValue) => {
      const old = select.value;
      resetOptions(select,label,values);
      select.value = values.includes(old) || old === '' && defaultValue === '' ? old : defaultValue;
    };
    function makeStatsTable(title,rows,withTeam) {
      const table = node('table','','rl-stat-table'), cap = node('caption',title), head = node('thead'), tr = node('tr'), body = node('tbody');
      for (const label of [...(withTeam ? ['Giáo viên','Tổ'] : ['Tổ chuyên môn']), 'Tổng','Đã xác nhận','Chưa xác nhận']) {
        const th = node('th',label); th.scope = 'col'; tr.append(th);
      }
      head.append(tr); table.append(cap,head,body);
      for (const row of rows) {
        const r = node('tr'); const name = node('th',row.label); name.scope = 'row'; r.append(name);
        for (const v of [...(withTeam ? [row.team] : []),row.total,row.yes,row.total-row.yes]) r.append(node('td',String(v)));
        body.append(r);
      }
      return table;
    }
    function drawStats() {
      if (stats.hidden) return;
      const rows = posts.filter(p => p.year === statsYear.value), teams = new Map(), people = new Map();
      function add(map,key,label,team,item) {
        if (!map.has(key)) map.set(key,{label,team,total:0,yes:0});
        const target = map.get(key); target.total++; if (item.confirmed) target.yes++;
      }
      for (const item of rows) {
        add(teams,item.teamId,item.team,'',item);
        add(people,item.authorId,item.author,item.team,item);
      }
      // One teacher is counted once, even when they change teams mid-year.
      const byName = m => [...m.values()].sort((a,b) => b.total-a.total || a.label.localeCompare(b.label,'vi'));
      const numConfirmed = rows.filter(x => x.confirmed).length;
      q('[data-stats-total]').textContent = rows.length
        ? rows.length+' học liệu · '+numConfirmed+' đã xác nhận · '+(rows.length-numConfirmed)+' chưa xác nhận · '+teams.size+' tổ · '+people.size+' người đăng'
        : 'Chưa có học liệu đăng trực tiếp trong năm học này.';
      const pane = q('[data-stats-tables]'); pane.replaceChildren();
      if (rows.length) for (const table of [makeStatsTable('Theo tổ chuyên môn',byName(teams),false),makeStatsTable('Theo giáo viên (tổ ở lần đăng gần nhất)',byName(people),true)]) {
        const wrap = node('div','','rl-stat-scroll'); wrap.tabIndex = 0; wrap.setAttribute('role','region'); wrap.setAttribute('aria-label',table.caption.textContent); wrap.append(table); pane.append(wrap);
      }
    }
    selects.forEach((s,i) => resetOptions(s,labels[i],[]));
    function draw() {
      if (!loaded) return;
      const words = fold(search.value).split(' ').filter(Boolean);
      const filtered = all.filter(item => (!year.value || item.year === year.value)
        && (!confirmed.value || item.live && item.confirmed === (confirmed.value === 'yes')) && words.every(w => item.search.includes(w)) && selects.every(s => !s.value || item[s.dataset.filter] === s.value));
      const collate = (x,y) => x.localeCompare(y,'vi',{numeric:true,sensitivity:'base'});
      const order = {recent:(a,b)=>b.date.localeCompare(a.date)||(b.timestamp||0)-(a.timestamp||0),oldest:(a,b)=>(a.date||'9999').localeCompare(b.date||'9999')||(a.timestamp||0)-(b.timestamp||0),title:(a,b)=>collate(a.title,b.title),author:(a,b)=>collate(a.author||'\uFFFF',b.author||'\uFFFF')};
      filtered.sort((a,b)=>(order[sort.value]||order.recent)(a,b)||collate(a.title,b.title));
      status.textContent = all.length ? filtered.length + ' / ' + all.length + ' học liệu' : 'Chưa có học liệu trong kho.';
      // Reports use only rows already authorized and displayed by the school library.
      let actions = section.querySelector('[data-ntb-report]');
      if (actions) actions.remove();
      if (window.currentUser?.uid === uid && window.currentUser.role === 'admin' && postAccess) {
        actions = node('div','','rl-actions');
        actions.dataset.ntbReport = '1';
        const download = (format) => {
          if (window.currentUser?.uid !== uid || window.currentUser.role !== 'admin' || !section.isConnected) return;
          const rows = filtered.filter(x => x.live).map(x => ({
            id:x.id,title:x.title,teacher:x.author,group:x.team,grade:x.grade,subject:x.subject,
            kind:x.kind,year:x.year,date:x.date,confirmed:!!x.confirmed
          }));
          let data;
          if(format==='json') data=JSON.stringify({schema:'TTS-KTNB-1',created:new Date().toISOString(),rows},null,2);
          else {
            const table = [['Năm học','Tổ','Giáo viên','Môn','Khối','Loại','Tên học liệu','Ngày','Xác nhận của tổ']];
            rows.forEach(x=>table.push([x.year,x.group,x.teacher,x.subject,x.grade,x.kind,x.title,x.date,x.confirmed?'Đã xác nhận':'Chưa xác nhận']));
            data='\ufeff'+table.map(line=>line.map(c=>'"'+String(c??'').replace(/^([=+@\s-])/,"'$1").replaceAll('"','""')+'"').join(',')).join('\r\n');
          }
          const a=document.createElement('a');
          a.href=URL.createObjectURL(new Blob([data],{type:format==='json'?'application/json':'text/csv;charset=utf-8'}));
          a.download='TTS-KTNB-'+new Date().toISOString().slice(0,10)+'.'+format;a.click();
          setTimeout(()=>URL.revokeObjectURL(a.href),3000);
        };
        if(postAccess){
          actions.append(node('small','Đã đọc Firebase · '+filtered.filter(x=>x.live).length+' / '+posts.length+' bài · Nội bộ'));
          if(window.opener && new URLSearchParams(location.search).get('report')==='ntb'){
            const send=node('button','Chuyển tổng hợp sang trang điều hành');
            send.type='button';
            send.onclick=()=>{
              if(!postAccess||!section.isConnected||window.currentUser?.uid!==uid||window.currentUser.role!=='admin')return;
              const rows=filtered.filter(x=>x.live).map((x,i)=>({id:String(i+1),teacher:x.author,group:x.team,subject:x.subject,kind:x.kind,year:x.year,confirmed:!!x.confirmed}));
              const dest='https://nguyenthanhbinhedu.online';
              if(!window.opener||window.opener.closed){send.textContent='Trang điều hành đã đóng. Hãy xuất JSON.';return}
              window.opener.postMessage({schema:'TTS-KTNB-1',created:new Date().toISOString(),rows},dest);
              send.textContent='Đã gửi yêu cầu · Xem kết quả ở trang điều hành';
            };
            actions.append(send);
          }
          for (const format of ['csv','json']) {
            const b=node('button',format==='csv'?'Xuất minh chứng CSV':'Xuất báo cáo JSON');
            b.type='button'; b.onclick=()=>download(format); actions.append(b);
          }
          status.after(actions);
        }
      }
      list.replaceChildren();
      if (all.length && !filtered.length) list.append(node('li','Không tìm thấy học liệu phù hợp. Hãy đổi từ khóa hoặc xóa bộ lọc.','rl-panel'));
      for (const item of filtered) {
        const li = node('li','','rl-panel rl-card');
        const cover = node('div','','ws-resource-cover');
        cover.setAttribute('aria-hidden','true');
        cover.append(node('span',item.format || 'Học liệu'),node('span',item.kind || 'Tài nguyên dạy học'));
        li.append(cover);
        li.append(node('h3',item.title),node('p',[item.subject,item.grade === 'Dùng chung' ? item.grade : 'Khối '+item.grade,item.kind,item.team].filter(Boolean).join(' · '),'rl-meta'));
        li.append(node('span',item.format,'rl-format'));
        if (item.description) li.append(node('p',item.description));
        if (item.author || item.date) li.append(node('p',[item.author,item.date ? item.date.split('-').reverse().join('/') : ''].filter(Boolean).join(' · '),'rl-meta'));
        const a = node('a','Mở học liệu ↗','rl-open');
        a.href = item.link; a.target = '_blank'; a.rel = 'noopener noreferrer';
        a.setAttribute('aria-label','Mở học liệu: '+item.title+' (thẻ mới)');
        const actions = node('div','','rl-actions');
        actions.append(a);
        if (item.live) {
          const badge = node('span',item.confirmed ? 'Đã xác nhận của tổ' : 'Chưa xác nhận của tổ',item.confirmed ? 'rl-badge rl-confirmed' : 'rl-badge');
          li.append(badge);
          if (canConfirm(item)) {
            const button = node('button',item.confirmed ? 'Bỏ xác nhận' : 'Xác nhận học liệu');
            button.type = 'button';
            button.setAttribute('aria-label',button.textContent+': '+item.title);
            button.addEventListener('click',async () => {
              button.disabled = true;
              const ref = liveDb.ref(postsPath+'/'+item.id+'/confirmation');
              try {
                if (item.confirmed) await ref.remove();
                else await ref.set({by:uid,at:firebase.database.ServerValue.TIMESTAMP});
                statusSuffix.set(item.id,item.confirmed ? 'Đã bỏ xác nhận.' : 'Đã xác nhận học liệu.');
                await load();
              } catch (_) { button.disabled = false; postStatus.textContent = 'Không cập nhật được xác nhận. Kiểm tra quyền của tổ trưởng hoặc thử lại.'; }
            });
            actions.append(button);
          }
        }
        li.append(actions);
        if (statusSuffix.has(item.id)) li.append(node('p',statusSuffix.get(item.id),'rl-help'));
        list.append(li);
      }
    }
    async function load() {
      if (loading) return;
      loading = true; status.textContent = 'Đang tải danh mục…'; retry.hidden = true;
      const csv = readCatalog().then(rows => ({items:normalizeRows(rows||[])}),() => ({error:true}));
      const live = (async () => {
        if (!liveDb) return {unavailable:true};
        let profile = null;
        try {
          const snapshot = await liveDb.ref(staffPath+'/'+uid).once('value');
          profile = snapshot.val();
          if (profile?.active !== true) return {inactive:true,missing:!snapshot.exists()};
          const result = await liveDb.ref(postsPath).once('value');
          return {profile,posts:postRows(result),permitted:true};
        } catch (error) { return {profile,unavailable:true,denied:String(error?.code||'').toLowerCase().includes('permission_denied')}; }
      })();
      try {
        const [legacy,data] = await Promise.all([csv,live]);
        if (!section.isConnected || window.currentUser?.uid !== uid) return;
        posts = data.posts || []; member = data.profile || null; postAccess = data.permitted === true;
        const sameLink = new Set(posts.map(x=>x.link));
        all = [...posts,...(legacy.items||[]).filter(x=>!sameLink.has(x.link))];
        postPanel.hidden = !canPost();
        q('[data-propose]').hidden = !data.inactive;
        stats.hidden = q('[data-year-box]').hidden = q('[data-confirm-box]').hidden = !postAccess;
        if (staffIsActive()) {
          q('[data-poster]').textContent = canPost() ? 'Người đăng: '+member.name+' · '+member.team : '';
          if (!validProfile()) postStatus.textContent = 'Hồ sơ đăng học liệu thiếu hoặc sai tên/tổ. Nhờ quản trị đối chiếu lại hồ sơ của tài khoản đang dùng.';
          else if (!postAccess) postStatus.textContent = data.denied ? 'Hồ sơ đã kích hoạt nhưng máy chủ từ chối truy cập kho. Nhờ quản trị kiểm tra quyền Firebase của Kho học liệu.' : 'Chưa tải được Kho học liệu trực tiếp. Bấm Thử lại kết nối.';
          const years = [...new Set([todayYear,...posts.map(x=>x.year)])].sort().reverse();
          listOpts(year,'Tất cả năm học',years,'');
          listOpts(statsYear,'Chọn năm học',years,todayYear);
        } else {
          year.value = ''; confirmed.value = '';
          postStatus.textContent = data.inactive
            ? (data.missing ? 'Tài khoản này chưa có hồ sơ cấp quyền Kho học liệu. Nếu dùng nhiều Gmail, hãy kiểm tra đúng tài khoản nhà trường đã cấp.' : 'Quyền Kho học liệu của tài khoản này đang tắt. Nhờ quản trị đối chiếu hồ sơ.')
            : (data.denied ? 'Máy chủ chưa cho phép đọc hồ sơ Kho học liệu bằng tài khoản này. Nhờ quản trị kiểm tra quyền Firebase.' : 'Chưa kết nối được Kho học liệu trực tiếp. Danh mục cũ vẫn dùng được nếu tải thành công.');
        }
        selects.forEach((select,i) => listOpts(select,labels[i],[...new Set(all.map(x=>x[select.dataset.filter]).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'vi',{numeric:true})),''));
        loaded = true; draw(); drawStats();
        if (legacy.error || data.unavailable) {
          retry.hidden = false;
          status.textContent += ' · Có nguồn chưa tải được.';
        }
      } finally { loading = false; }
    }

    resetOptions(postForm.elements.format,'Tự nhận dạng (nếu có)',formats);
    sort.addEventListener('change',draw);
    section.querySelectorAll('[data-view]').forEach(button=>button.addEventListener('click',() => {
      setView(button.dataset.view);
      try { localStorage.setItem('webtts.resourceView',view); } catch (_) { /* Optional. */ }
    }));
    resetOptions(postForm.elements.grade,'Chọn khối',grades);
    resetOptions(postForm.elements.kind,'Chọn loại học liệu',kinds);
    year.addEventListener('change',draw);
    confirmed.addEventListener('change',draw);
    statsYear.addEventListener('change',drawStats);
    postForm.addEventListener('submit',async e => {
      e.preventDefault();
      if (!canPost() || window.currentUser?.uid !== uid) return;
      const button = postForm.querySelector('button[type="submit"]');
      if (button.disabled) return;
      const data = new FormData(postForm), link = resourceUrl(data.get('link'));
      const title = clean(data.get('title'),180), subject = clean(data.get('subject'),100);
      if (!link || !title || !subject) {
        postStatus.textContent = 'Điền tiêu đề, môn học và liên kết Drive hoặc YouTube hợp lệ.';
        return;
      }
      button.disabled = true;
      try {
        const record = {title,subject,link,grade:data.get('grade'),kind:data.get('kind'),authorId:uid,author:member.name,teamId:member.teamId,team:member.team,createdAt:firebase.database.ServerValue.TIMESTAMP};
        const format = formats.includes(data.get('format')) ? data.get('format') : '';
        const description = clean(data.get('description'),370);
        if (description || format) record.description = (format ? 'Định dạng: '+format+'\n' : '') + description;
        await liveDb.ref(postsPath).push().set(record);
        postForm.reset();
        search.value = ''; selects.forEach(s=>s.value=''); year.value=''; confirmed.value='';
        postStatus.textContent = 'Đã đăng học liệu. Trạng thái: Chưa xác nhận của tổ.';
        await load();
      } catch (error) {
        postStatus.textContent = String(error?.code||'').toLowerCase().includes('permission_denied')
          ? 'Máy chủ từ chối lưu. Bài chưa được đăng, nội dung đang nhập vẫn còn. Nhờ quản trị đối chiếu đúng tài khoản và tổ.'
          : 'Chưa đăng được. Nội dung vẫn còn; kiểm tra kết nối rồi thử lại.';
      }
      finally { button.disabled = false; }
    });
    search.addEventListener('input',draw);
    selects.forEach(s => s.addEventListener('change',draw));
    q('[data-reset]').addEventListener('click',() => { search.value=''; selects.forEach(s=>s.value=''); year.value=''; confirmed.value=''; draw(); search.focus(); });
    retry.addEventListener('click',load);
    const form = q('[data-propose] form'), manual = q('[data-manual]'), draftStatus = q('[data-draft-status]');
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

;(()=>{
 const home='https://hoclieu-tts-binh.khakigoat129.chatgpt.site',target='school',parentWin=window.opener
 if(!parentWin||new URLSearchParams(location.search).get('from')!=='ntb-hub')return
 const ready=()=>{return section.isConnected&&window.currentUser?.uid===uid&&canPost()?member.name+' · '+member.team:''}
 const channel=crypto.randomUUID()
 let busy=false
 const send=msg=>parentWin.postMessage({channel,target,protocol:'ntb-delivery-1',...msg},home)
 const ping=()=>{try{send({op:'status',label:ready()})}catch{send({op:'status',label:''})}}
 const respond=async ev=>{
 if(ev.origin!==home||ev.source!==parentWin||ev.data?.target!==target||ev.data?.protocol!=='ntb-delivery-1')return
 if(ev.data.op==='ping'){ping();return}
 if(ev.data.channel!==channel||ev.data.op!=='deliver'||busy)return
 const {ticket,dry,payload:x,label}=ev.data
 if(!ticket||!x)return
 const done=(ok,msg)=>send({op:'result',ticket,ok,msg})
 busy=true
 try{
 if(!label||ready()!==label)throw Error('Kiểm tra lại tài khoản và lớp đang chọn.')
 if(typeof x.title!=='string'||!x.title.trim()||x.title.length>140||typeof x.description!=='string'||x.description.length>350||!/^https:\/\//.test(x.url)||/[<>"'\s]/.test(x.url)||!['drive.google.com','docs.google.com','www.youtube.com','youtu.be','nguyenthanhbinhedu.online'].includes(new URL(x.url).hostname))throw Error('Kiểm tra tiêu đề và liên kết.')
 
 const link=resourceUrl(x.url),subject=clean(x.subject,100),title=clean(x.title,140)
 if(!link||!grades.includes(x.grade)||!kinds.includes(x.kind)||!subject)throw Error('Kho trường nhận liên kết Drive, Docs hoặc YouTube.')
 if(posts.some(v=>v.link===link))throw Error('Liên kết đã có trong kho trường.')
 if(dry)return done(true,'Hợp lệ · chờ xác nhận của tổ sau khi đăng')
 const record={title,subject,link,grade:x.grade,kind:x.kind,authorId:uid,author:member.name,teamId:member.teamId,team:member.team,createdAt:firebase.database.ServerValue.TIMESTAMP}
 const desc=clean(x.description,350)
 if(desc)record.description=desc
 await liveDb.ref(postsPath).push().set(record)
 done(true,'Đã đăng · chờ tổ xác nhận')
 load().catch(()=>{})

 }catch(err){done(false,err.message||'Không gửi được. Kiểm tra trang đích.')}finally{busy=false}
 }
 window.addEventListener('message',respond);ping()
})()

  };
})();
