(() => {
  'use strict';
  const DAYS = ['Thứ 2','Thứ 3','Thứ 4','Thứ 5','Thứ 6','Thứ 7'];
  const fold = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/đ/g,'d').replace(/[–—]/g,'-').trim();
  const timestamp = post => {
    const d = post.createdAt;
    const value = d?.toMillis ? d.toMillis() : (d?.seconds != null ? d.seconds * 1000 : Date.parse(d ?? ''));
    return Number.isFinite(value) ? value : 0;
  };
  const dateFmt = new Intl.DateTimeFormat('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',day:'2-digit',month:'2-digit',year:'numeric'});
  const sortVN = (a,b) => a.localeCompare(b,'vi',{numeric:true});
  const validLink = (value, exam = false) => {
    try {
      const url = new URL(value);
      if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
      if (url.hostname === 'docs.google.com') {
        if (/^\/spreadsheets\/d\/[\w-]+\/(?:edit|view|preview)\/?$/.test(url.pathname)) return url;
        if (!exam && /^\/spreadsheets\/d\/e\/[\w-]+\/(?:pub|pubhtml)\/?$/.test(url.pathname)) return url;
      }
      if (url.hostname === 'drive.google.com' && /^\/file\/d\/[\w-]+\/view\/?$/.test(url.pathname)) return url;
    } catch (_) { /* No valid document link. */ }
    return null;
  };
  const csvUrl = url => url?.hostname === 'docs.google.com' && /^\/spreadsheets\/d\/e\/[\w-]+\/pub\/?$/.test(url.pathname) && url.searchParams.get('output') === 'csv' && url.searchParams.get('single') === 'true' && /^\d+$/.test(url.searchParams.get('gid') ?? '');
  function parseCsv(input) {
    const rows = []; let row = [], value = '', quoted = false;
    input = input.replace(/^\uFEFF/,'');
    for (let i=0;i<input.length;i++) {
      const ch = input[i];
      if (ch === '"') {
        if (quoted && input[i+1] === '"') { value += '"'; i++; }
        else if (quoted || !value) quoted = !quoted;
        else throw Error('Invalid CSV quote');
      } else if (!quoted && (ch === ',' || ch === '\r' || ch === '\n')) {
        row.push(value); value = '';
        if (ch !== ',') {
          if (ch === '\r' && input[i+1] === '\n') i++;
          if (row.some(x=>x.trim())) rows.push(row);
          row = [];
        }
      } else value += ch;
    }
    if (quoted) throw Error('Incomplete CSV');
    row.push(value); if (row.some(x=>x.trim())) rows.push(row);
    return rows;
  }
  function schedule(input) {
    const [header = [], ...data] = parseCsv(input);
    const required = ['Lớp','Buổi','Tiết',...DAYS].map(fold);
    const keys = header.map(fold);
    if (keys.length !== required.length || required.some(k=>keys.filter(x=>x===k).length!==1)) throw Error('Invalid TKB columns');
    const ix = required.map(k=>keys.indexOf(k));
    const out = [];
    let invalid = 0;
    for (const raw of data) {
      const [klass, shiftRaw, periodRaw, ...subjects] = ix.map(i=>String(raw[i] ?? '').trim());
      const shift = {'sang':'Sáng','chieu':'Chiều'}[fold(shiftRaw)];
      if (!subjects.some(Boolean)) continue;
      if (!klass || !shift || !/^[1-9]\d?$/.test(periodRaw)) {invalid++;continue;}
      for (let i=0;i<DAYS.length;i++) if(subjects[i]) out.push({klass,shift,period:Number(periodRaw),day:DAYS[i],subject:subjects[i]});
    }
    return {out,invalid};
  }
  const element = (tag,value) => {const n=document.createElement(tag); if(value) n.textContent=value; return n;};
  const option = (value,label) => {const n=element('option',label); n.value=value;return n;};
  function setOptions(select, items, label) {
    select.replaceChildren(...(label === null ? [] : [option('',label)]), ...items.map(([v,t])=>option(v,t)));
  }
  async function boot() {
    const root=document.querySelector('[data-academic]');
    if(!root) return;
    const exam=root.dataset.academic==='exam', $=name=>root.querySelector('[data-'+name+']');
    const state=$('state'), detail=$('detail'), version=$('version');
    const open=$('open'), meta=$('meta'), name=$('title'), find=$('find');
    const timetable=$('timetable'), filters=$('filters');
    const klass=$('class'), shift=$('shift'), day=$('day'), subject=$('subject');
    let posts=[], active='', rows=[], invalid=0, request;
    const versionTitle = post=>String(post.title || '(Chưa đặt tên)');
    const chosenDate = post=>timestamp(post) ? dateFmt.format(new Date(timestamp(post))) : 'Chưa ghi ngày';
    function status(message,retry=false) {
      state.hidden=false;state.textContent=message;
      if(retry) {
        const b=element('button','Thử lại');b.type='button';b.className='academic-button';
        b.addEventListener('click',()=>location.reload());state.append(b);
      }
    }
    function localNote(message) {
      const p=element('p',message);p.className='academic-note';timetable.replaceChildren(p);
    }
    function renderSchedule() {
      if(!klass.value){localNote('Chọn lớp để xem thời khóa biểu.');return;}
      const needle=fold(subject.value);
      const visible=rows.filter(r=>r.klass===klass.value && (!shift.value || r.shift===shift.value) && (!day.value || r.day===day.value) && (!needle || fold(r.subject).includes(needle)));
      if(!visible.length){localNote('Không có tiết học phù hợp với bộ lọc.');return;}
      const layout=element('div');layout.className='academic-days';
      for (const weekday of DAYS) {
        const list=visible.filter(r=>r.day===weekday).sort((a,b)=>(a.shift==='Sáng'?0:1)-(b.shift==='Sáng'?0:1)||a.period-b.period);
        if(!list.length) continue;
        const box=element('section');box.className='academic-day';box.append(element('h4',weekday));
        const ul=element('ul');
        for(const r of list){
          const li=element('li');li.className='academic-lesson';
          li.append(element('span',r.shift+' · Tiết '+r.period),element('strong',r.subject));ul.append(li);
        }
        box.append(ul);layout.append(box);
      }
      timetable.replaceChildren(layout);
      if(invalid) {
        const warning=element('p',invalid+' dòng trong bảng gốc thiếu lớp, buổi hoặc tiết nên chưa hiển thị.');
        warning.className='academic-small';timetable.append(warning);
      }
    }
    async function choose(id) {
      active=id;
      request?.abort();request=null;detail.hidden=!id;
      if(!id) return;
      const post=posts.find(p=>p.id===id);
      if(!post) return;
      name.textContent=versionTitle(post);
      const latest=posts[0].id===id?'Mới nhất':'Đã lưu';
      meta.textContent=latest+' · Ngày đăng '+chosenDate(post);
      const link=validLink(post.sheetLink,exam);
      const isCsv=csvUrl(link);
      open.hidden=!link;
      if(link) {
        const href=new URL(link);
        if(isCsv){href.pathname=href.pathname.replace(/\/pub\/?$/,'/pubhtml');href.searchParams.delete('output');}
        open.href=href.href;
      } else open.removeAttribute('href');
      if(exam) {
        $('exam-note').textContent=link?'Nếu Google yêu cầu đăng nhập, hãy dùng tài khoản được nhà trường cấp quyền. Nếu chưa có quyền, liên hệ nhà trường.':'Đợt này chưa có liên kết kết quả phù hợp. Vui lòng liên hệ nhà trường.';
        return;
      }
      const previousClass=klass.value;
      filters.hidden=true; rows=[]; invalid=0;
      if(!link){localNote('Chưa có liên kết thời khóa biểu cho đợt này.');return;}
      if(!isCsv){localNote('Đây là bảng lưu theo định dạng cũ. Chọn “Mở bảng gốc” để xem.');return;}
      localNote('Đang tải các tiết học…');
      const current=new AbortController();request=current;
      const timeout=setTimeout(()=>current.abort(),10000);
      try {
        const res=await fetch(link.href,{signal:current.signal,credentials:'omit',cache:'no-store'});
        if(!res.ok || !/^(text\/csv|application\/octet-stream)/i.test(res.headers.get('content-type')||'')) throw Error('TKB source not available');
        const data=schedule(await res.text());
        if(request!==current) return;
        rows=data.out;invalid=data.invalid;
        if(!rows.length){localNote(invalid?'Bảng có dòng nhập chưa đúng mẫu. Hãy xem bảng gốc.':'Đợt này đang cập nhật, chưa có tiết học.');return;}
        const classes=[...new Set(rows.map(r=>r.klass))].sort(sortVN);
        setOptions(klass,classes.map(v=>[v,v]),'Chọn lớp');
        if(classes.includes(previousClass)) klass.value=previousClass;
        setOptions(shift,[['Sáng','Sáng'],['Chiều','Chiều']],'Cả hai buổi');
        setOptions(day,DAYS.map(v=>[v,v]),'Cả tuần');subject.value='';
        filters.hidden=false;renderSchedule();
      } catch(_) {
        if(request===current) localNote('Chưa tải được các tiết học. Hãy mở bảng gốc hoặc tải lại trang.');
      } finally {clearTimeout(timeout);}
    }
    function listVersions() {
      const query=fold(find.value);
      const matches=posts.filter(p=>fold(versionTitle(p)+' '+chosenDate(p)).includes(query));
      setOptions(version,matches.map(p=>[p.id,versionTitle(p)+' · '+chosenDate(p)]),matches.length?null:'Không có phiên bản phù hợp');
      version.disabled=!matches.length;
      $('matches').textContent=query ? (matches.length?matches.length+' phiên bản phù hợp.':'Không tìm thấy phiên bản phù hợp.') : posts.length+' phiên bản đã công bố.';
      const next=matches.some(p=>p.id===active)?active:(matches[0]?.id||'');
      version.value=next;
      if(next!==active) choose(next);
    }
    try {
      let clock;
      const snap=await Promise.race([
        Promise.resolve().then(()=>window.firebase.firestore().collection('posts').where('type','==',exam?'exam':'timetable').get()),
        new Promise((_,reject)=>{ clock=setTimeout(()=>reject(Error('Timeout')),12000); })
      ]).finally(()=>clearTimeout(clock));
      snap.forEach(d=>posts.push({...d.data(),id:d.id}));
      posts.sort((a,b)=>timestamp(b)-timestamp(a)||sortVN(a.id,b.id));
      if(!posts.length){status(exam?'Chưa có kỳ thi được công bố. Vui lòng quay lại sau.':'Chưa có thời khóa biểu được công bố. Vui lòng quay lại sau.');return;}
      state.hidden=true;$('versions').hidden=false;
      find.addEventListener('input',listVersions);version.addEventListener('change',()=>choose(version.value));
      if(!exam){for(const x of [klass,shift,day]) x.addEventListener('change',renderSchedule);subject.addEventListener('input',renderSchedule);}
      listVersions();
    } catch(_) {status('Chưa tải được danh sách. Vui lòng thử lại.',true);}
  }
  document.addEventListener('DOMContentLoaded',boot);
})();
