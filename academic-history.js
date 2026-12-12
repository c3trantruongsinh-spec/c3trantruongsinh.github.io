(() => {
  'use strict';
  const DAYS = ['Thứ 2','Thứ 3','Thứ 4','Thứ 5','Thứ 6','Thứ 7','Chủ nhật'];
  const SHIFT = {'sang':'Sáng','chieu':'Chiều'};
  const LONG_HEADERS = ['Buổi','Thứ','Tiết','Lớp','Môn học','Giáo viên','Phòng học'];
  const INDEX_HEADERS = ['Mã đợt','Tên đợt','Tên sheet','Ngày hiệu lực','Trạng thái','URL CSV','Ghi chú'];
  const fold = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/đ/g,'d').replace(/[–—]/g,'-').trim();
  const timestamp = post => {
    const d = post.createdAt;
    const value = d?.toMillis ? d.toMillis() : (d?.seconds != null ? d.seconds * 1000 : Date.parse(d ?? ''));
    return Number.isFinite(value) ? value : 0;
  };
  const dateFmt = new Intl.DateTimeFormat('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',day:'2-digit',month:'2-digit',year:'numeric'});
  const sortVN = (a,b) => a.localeCompare(b,'vi',{numeric:true});
  const dateParts = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Ho_Chi_Minh',day:'2-digit',month:'2-digit',year:'numeric'});
  const isoDay = instant => {
    const parts=Object.fromEntries(dateParts.formatToParts(instant).map(p=>[p.type,p.value]));
    return [parts.year,parts.month,parts.day].join('-');
  };
  function dateKey(input) {
    const s=String(input??'').trim();
    const iso=s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    const local=s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if(!iso&&!local)return '';
    const [y,m,d]=iso?iso.slice(1):[local[3],local[2],local[1]];
    const key=y+'-'+m.padStart(2,'0')+'-'+d.padStart(2,'0');
    const t=Date.parse(key+'T00:00:00Z');
    return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===key?key:'';
  }
  const displayDay = key => key.split('-').reverse().join('/');
  const tidy = value => fold(value).replace(/\s+/g,' ');
  const dayKey = post=>dateKey(post.effectiveDate) || (timestamp(post)?isoDay(timestamp(post)):'');
  function readVersions(records, helper) {
    if(!Array.isArray(records))return {items:[],invalid:0};
    const seen=new Set(),items=[]; let invalid=0;
    for(const line of records){
      if(!INDEX_HEADERS.every(h=>Object.prototype.hasOwnProperty.call(line,h))) {
        throw Error('Invalid timetable index headers');
      }
      const state=tidy(line['Trạng thái']);
      if(state==='nhap')continue;
      const title=String(line['Tên đợt']??'').trim(), code=String(line['Mã đợt']??'').trim();
      const start=dateKey(line['Ngày hiệu lực']), sheetName=String(line['Tên sheet']??'').trim();
      const link=helper.csvUrl(line['URL CSV']);
      if(!['cong bo','luu tru'].includes(state)||!start||!title||!sheetName||!code||!link||seen.has(tidy(code))){
        invalid++;continue;
      }
      seen.add(tidy(code));
      items.push({id:'sheet:'+code, title, syncCode:code, effectiveDate:start, sheetLink:link, sheetName,
        note:String(line['Ghi chú']??'').trim(), archived:state==='luu tru', origin:'sheet'});
    }
    return {items,invalid};
  }
  function combine(manual, sheets) {
    const codes=new Set(manual.filter(x=>tidy(x.syncCode)).map(x=>tidy(x.syncCode)));
    const pairs=new Set(manual.filter(x=>!tidy(x.syncCode)&&dayKey(x)&&x.title).map(x=>tidy(x.title)+'|'+dayKey(x)));
    return manual.concat(sheets.filter(x=>!codes.has(tidy(x.syncCode))&&!pairs.has(tidy(x.title)+'|'+dayKey(x))));
  }
  function defaultVersion(posts) {
    const today=isoDay(Date.now());
    const applies=posts.find(p=>!p.archived&&(!dayKey(p)||dayKey(p)<=today));
    if(applies)return applies.id;
    return posts.find(p=>p.archived&&dayKey(p)<=today)?.id || '';
  }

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
    const longKeys=LONG_HEADERS.map(fold);
    const keys=header.map(fold);
    if(keys.length===longKeys.length&&longKeys.every(k=>keys.filter(x=>x===k).length===1)){
      const ix=longKeys.map(k=>keys.indexOf(k)), out=[],seen=new Set();
      let invalid=0;
      for(const raw of data){
        const [shiftRaw,dayRaw,periodRaw,klass,subject,teacher,room]=ix.map(i=>String(raw[i]??'').trim());
        const shift=SHIFT[tidy(shiftRaw)];
        const d=tidy(dayRaw);
        const day=DAYS.find(day=>tidy(day)===d)||(/^[2-7]$/.test(d)?DAYS[Number(d)-2]:(d==='cn'||d==='8')?'Chủ nhật':'');
        if(!klass||!shift||!day||!/^[1-9]\d?$/.test(periodRaw)||!subject){invalid++;continue;}
        const entry=[tidy(klass),shift,day,periodRaw,tidy(subject),tidy(teacher),tidy(room)].join('|');
        if(seen.has(entry)){invalid++;continue;}
        seen.add(entry);
        out.push({klass,shift,day,period:Number(periodRaw),subject,teacher,room});
      }
      return {out,invalid};
    }
    const required = ['Lớp','Buổi','Tiết',...DAYS.slice(0,6)].map(fold);
    if (keys.length !== required.length || required.some(k=>keys.filter(x=>x===k).length!==1)) throw Error('Invalid TKB columns');
    const ix = required.map(k=>keys.indexOf(k));
    const out = [];
    let invalid = 0;
    for (const raw of data) {
      const [klass, shiftRaw, periodRaw, ...subjects] = ix.map(i=>String(raw[i] ?? '').trim());
      const shift = SHIFT[fold(shiftRaw)];
      if (!subjects.some(Boolean)) continue;
      if (!klass || !shift || !/^[1-9]\d?$/.test(periodRaw)) {invalid++;continue;}
      for (let i=0;i<subjects.length;i++) if(subjects[i]) out.push({klass,shift,period:Number(periodRaw),day:DAYS[i],subject:subjects[i]});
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
    const timetable=$('timetable'), filters=$('filters'), prompt=$('unapplied');
    const klass=$('class'), shift=$('shift'), day=$('day'), subject=$('subject');
    let posts=[], active='', rows=[], invalid=0, request, selectedDefault='';
    const versionTitle = post=>String(post.title || '(Chưa đặt tên)');
    const chosenDate = post=>!exam&&dayKey(post)?displayDay(dayKey(post)):(timestamp(post) ? dateFmt.format(new Date(timestamp(post))) : 'Chưa ghi ngày');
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
      const needle=tidy(subject.value);
      if(!klass.value&&!needle){localNote('Chọn lớp hoặc nhập tên môn, giáo viên để xem thời khóa biểu.');return;}
      const visible=rows.filter(r=>(!klass.value||r.klass===klass.value) && (!shift.value || r.shift===shift.value) && (!day.value || r.day===day.value) &&
        (!needle || needle.split(' ').every(word=>tidy([r.subject,r.teacher].join(' ')).includes(word))));
      if(!visible.length){localNote('Không có tiết học phù hợp với bộ lọc.');return;}
      const layout=element('div');layout.className='academic-days';
      for (const weekday of DAYS) {
        const list=visible.filter(r=>r.day===weekday).sort((a,b)=>(a.shift==='Sáng'?0:1)-(b.shift==='Sáng'?0:1)||a.period-b.period);
        if(!list.length) continue;
        const box=element('section');box.className='academic-day';box.append(element('h4',weekday));
        const ul=element('ul');
        for(const r of list){
          const li=element('li');li.className='academic-lesson';
          const item=element('div');
          item.append(element('strong',r.subject));
          const extra=[!klass.value?('Lớp '+r.klass):'',r.teacher,r.room?('Phòng '+r.room):''].filter(Boolean).join(' · ');
          if(extra){const small=element('div',extra);small.className='academic-small';item.append(small);}
          li.append(element('span',r.shift+' · Tiết '+r.period),item);ul.append(li);
        }
        box.append(ul);layout.append(box);
      }
      timetable.replaceChildren(layout);
      if(invalid) {
        const warning=element('p',invalid+' dòng trong bảng gốc không hợp lệ hoặc trùng nhau nên chưa hiển thị.');
        warning.className='academic-small';timetable.append(warning);
      }
    }
    async function choose(id) {
      active=id;
      request?.abort();request=null;detail.hidden=!id;
      if(prompt)prompt.hidden=Boolean(id||selectedDefault||fold(find.value));
      if(!id) return;
      const post=posts.find(p=>p.id===id);
      if(!post) return;
      name.textContent=versionTitle(post);
      const latest=posts[0].id===id?'Mới nhất':'Đã lưu';
      if(exam)meta.textContent=latest+' · Ngày đăng '+chosenDate(post);
      else {
        const upcoming=dayKey(post)>isoDay(Date.now());
        const state=post.archived?'Lưu trữ':upcoming?'Sắp áp dụng':id===selectedDefault?'Đang áp dụng':'Đã lưu';
        meta.textContent=state+' · '+(dateKey(post.effectiveDate)?'Hiệu lực ':'Ngày đăng ')+chosenDate(post)+
          ' · '+(post.origin==='sheet'?'Google Sheets':'Đăng trên web');
        const notes=$('version-note');
        if(notes){notes.textContent=post.note||'';notes.hidden=!post.note;}
      }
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
        setOptions(day,DAYS.filter(v=>rows.some(r=>r.day===v)).map(v=>[v,v]),'Cả tuần');subject.value='';
        filters.hidden=false;renderSchedule();
      } catch(_) {
        if(request===current) localNote('Chưa tải được các tiết học. Hãy mở bảng gốc hoặc tải lại trang.');
      } finally {clearTimeout(timeout);}
    }
    function listVersions() {
      const query=fold(find.value);
      const matches=posts.filter(p=>fold(versionTitle(p)+' '+chosenDate(p)+(!exam?' '+(p.syncCode||'')+' '+(p.sheetName||''): '')).includes(query));
      const isFutureOnly=!exam&&!selectedDefault&&!query&&matches.length>0&&!active;
      setOptions(version,matches.map(p=>[p.id,versionTitle(p)+' · '+chosenDate(p)+
        (!exam&&p.archived?' · Lưu trữ':!exam&&dayKey(p)>isoDay(Date.now())?' · Sắp áp dụng':'')]),
        matches.length?(isFutureOnly?'Chọn đợt thời khóa biểu':null):'Không có phiên bản phù hợp');
      version.disabled=!matches.length;
      $('matches').textContent=query ? (matches.length?matches.length+' phiên bản phù hợp.':'Không tìm thấy phiên bản phù hợp.') : posts.length+' phiên bản đã công bố.';
      const next=matches.some(p=>p.id===active)?active:
        (matches.some(p=>p.id===selectedDefault)?selectedDefault:isFutureOnly?'':(matches[0]?.id||''));
      version.value=next;
      if(next!==active||isFutureOnly) choose(next);
    }
    try {
      let clock;
      const manual=Promise.race([
        Promise.resolve().then(()=>window.firebase.firestore().collection('posts').where('type','==',exam?'exam':'timetable').get()),
        new Promise((_,reject)=>{ clock=setTimeout(()=>reject(Error('Timeout')),12000); })
      ]).then(snap=>{
        const list=[];
        snap.forEach(d=>list.push({...d.data(),id:exam?d.id:'web:'+d.id}));
        return list;
      }).finally(()=>clearTimeout(clock));
      const helper=window.schoolSync, configured=!exam&&Boolean(helper?.config?.timetableIndexCsv);
      const synced=configured?Promise.resolve().then(()=>{
        const valid=helper.csvUrl(helper.config.timetableIndexCsv);
        if(!valid)throw Error('Invalid index source URL');
        return helper.readCsv(valid);
      }).then(list=>readVersions(list,helper)):Promise.resolve({items:[],invalid:0});
      const [a,b]=await Promise.allSettled([manual,synced]);
      if(exam&&a.status==='rejected')throw a.reason;
      const original=a.status==='fulfilled'?a.value:[];
      const published=b.status==='fulfilled'?b.value.items:[];
      posts=exam?original:combine(original,published);
      posts.sort((a,b)=>exam?(timestamp(b)-timestamp(a)||sortVN(a.id,b.id)):
        (dayKey(b).localeCompare(dayKey(a))||timestamp(b)-timestamp(a)||sortVN(a.id,b.id)));
      selectedDefault=exam?(posts[0]?.id||''):defaultVersion(posts);
      const issues=[];
      if(a.status==='rejected')issues.push('Tạm thời không tải được các đợt đăng trên web.');
      if(b.status==='rejected')issues.push('Tạm thời không tải được nguồn Google Sheets.');
      if(b.value?.invalid)issues.push(b.value.invalid+' dòng cấu hình Sheets không hợp lệ hoặc bị trùng.');
      if(!posts.length){status(issues.length?issues.join(' '):(exam?'Chưa có kỳ thi được công bố. Vui lòng quay lại sau.':'Chưa có thời khóa biểu được công bố. Vui lòng quay lại sau.'),a.status==='rejected'||b.status==='rejected');return;}
      if(issues.length)status(issues.join(' '),a.status==='rejected'||b.status==='rejected');else state.hidden=true;
      $('versions').hidden=false;
      find.addEventListener('input',listVersions);version.addEventListener('change',()=>choose(version.value));
      if(!exam){for(const x of [klass,shift,day]) x.addEventListener('change',renderSchedule);subject.addEventListener('input',renderSchedule);}
      listVersions();
    } catch(_) {status('Chưa tải được danh sách. Vui lòng thử lại.',true);}
  }
  document.addEventListener('DOMContentLoaded',boot);
})();
