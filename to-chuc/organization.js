(() => {
  'use strict';
  const groups = ['ban-giam-hieu','to-chuyen-mon','ke-hoach','bieu-mau'];
  const columns = ['Mục','Năm học','Họ tên / Tiêu đề','Vai trò','Tổ chuyên môn','Khối','Môn học','Nội dung','Liên kết Drive','Thứ tự'];
  const empty = ['Thông tin Ban Giám hiệu','Thông tin tổ chuyên môn','Kế hoạch giáo dục','Biểu mẫu và tài liệu'];
  const kinds = {'ban giam hieu':groups[0],'to chuyen mon':groups[1],'ke hoach giao duc':groups[2],'bieu mau':groups[3]};
  const collator = new Intl.Collator('vi',{numeric:true});
  const simple = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/đ/g,'d').replace(/[–—]/g,'-').replace(/\s+/g,' ').trim();
  const q = (s,root=document) => root.querySelector(s);
  const node = (tag,text='',klass='') => {const x=document.createElement(tag);x.textContent=text;if(klass)x.className=klass;return x;};
  const status=q('#source-hint');
  const year=q('[data-year]');
  const form=q('#ke-hoach');
  const filters=[...form.querySelectorAll('[data-filter]')];
  let rows=[];
  function parseCsv(raw) {
    const out=[];let quoted=false,value='',row=[];
    raw=raw.replace(/^\uFEFF/,'');
    for (let i=0;i<raw.length;i++){const c=raw[i];
      if(c==='"'){if(quoted&&raw[i+1]==='"'){value+='"';i++;}else if(quoted||!value)quoted=!quoted;else throw Error('quote');}
      else if(!quoted&&(c===','||c==='\n'||c==='\r')){row.push(value);value='';if(c!==','){if(c==='\r'&&raw[i+1]==='\n')i++;if(row.some(s=>s.trim()))out.push(row);row=[];}}
      else value+=c;
    }
    if(quoted)throw Error('CSV');row.push(value);if(row.some(s=>s.trim()))out.push(row);return out;
  }
  function sourceUrl(value) {
    try {
      const u=new URL(value);
      return u.protocol==='https:' && u.hostname==='docs.google.com' && !u.username&&!u.password&&!u.port &&
        /^\/spreadsheets\/d\/e\/[\w-]+\/pub$/.test(u.pathname) && u.searchParams.get('single')==='true' &&
        /^\d+$/.test(u.searchParams.get('gid')??'') && u.searchParams.get('output')==='csv' ? u.href : '';
    } catch(_) {return '';}
  }
  function driveLink(value) {
    try {
      const u=new URL(value);
      if(u.protocol!=='https:'||u.username||u.password||u.port)return '';
      if(u.hostname==='drive.google.com'&&!/^\/(?:file\/d\/[\w-]+\/view|drive\/(?:u\/\d+\/)?folders\/[\w-]+)\/?$/.test(u.pathname))return '';
      if(u.hostname==='docs.google.com'&&!/^\/(?:document|spreadsheets|presentation)\/d\/[\w-]+\/(?:edit|view|preview)\/?$/.test(u.pathname))return '';
      if(!['drive.google.com','docs.google.com'].includes(u.hostname))return '';
      for(const k of [...u.searchParams.keys()]) if(!['gid','resourcekey'].includes(k))u.searchParams.delete(k);
      if(!/^#(?:gid=\d+|heading=h\.[\w-]+|slide=id\.[\w.-]+)$/.test(u.hash))u.hash='';
      return u.href;
    }catch(_){return '';}
  }
  function fromCsv(text) {
    const [head=[],...items]=parseCsv(text);
    const order=columns.map(x=>head.map(simple).indexOf(simple(x)));
    if(head.length!==columns.length||order.some(x=>x<0))throw Error('header');
    return items.map(raw=>{
      if(raw.length!==columns.length)return null;
      let [category,yr,title,role,team,grade,subject,body,url,priority]=order.map(i=>String(raw[i]??'').trim());
      const group=kinds[simple(category)];
      const validYear=/^(\d{4})-(\d{4})$/.exec(simple(yr).replace(/\s*-\s*/g,'-'));
      if(!group||!groups.includes(group)||!title||!validYear||Number(validYear[2])!==Number(validYear[1])+1)return null;
      const gradeList=grade.split(/[,\s;]+/).filter(x=>/^(?:[6-9]|1[0-2])$/.test(x));
      return {group,year:validYear[0],title,role,team,grade:gradeList,subject,body,url:driveLink(url),priority:/^\d+$/.test(priority)?Number(priority):9999};
    }).filter(Boolean).sort((a,b)=>a.priority-b.priority||collator.compare(a.title,b.title));
  }
  function options(select,values,placeholder) {
    const prior=select.value;
    const items=[...new Set(values.filter(Boolean))].sort(collator.compare);
    select.replaceChildren(...(placeholder?[new Option(placeholder,'')]:[]),...items.map(v=>new Option(v,v)));
    if(items.includes(prior))select.value=prior;
  }
  function renderCard(row,group) {
    const a=node('article'),content=node('div');
    for(const value of [row.role,row.team,...row.grade.map(x=>'Khối '+x),row.subject].filter(Boolean)) content.append(node('span',value,'badge'));
    content.append(node('h3',row.title));
    if(row.body&&group===groups[0]) {
      const d=node('details');d.append(node('summary','Xem nhiệm vụ phụ trách'),node('p',row.body));content.append(d);
    } else if(row.body) content.append(node('p',row.body));
    a.append(content);
    if(row.url) {
      const link=node('a','Mở trên Google Drive ↗','link');link.href=row.url;link.target='_blank';link.rel='noopener noreferrer';
      link.setAttribute('aria-label','Mở '+row.title+' trên Google Drive (tab mới)');a.append(link);
    }
    return a;
  }
  function render() {
    let list=rows.filter(r=>r.year===year.value);
    for(const [index,group] of groups.entries()){
      let subset=list.filter(r=>r.group===group);
      const panel=q('#'+group), box=q('[data-list]',panel), groupFilters=q('[data-filter-group]',panel), count=q('[data-count]',panel);
      if(groupFilters)groupFilters.hidden=!subset.length;
      if(index===2&&subset.length){
        options(filters[0],subset.map(r=>r.team),'Tất cả tổ');
        options(filters[1],subset.flatMap(r=>r.grade),'Tất cả khối');
        options(filters[2],subset.map(r=>r.subject),'Tất cả môn');
        const [team,grade,subject]=filters.map(x=>x.value);
        subset=subset.filter(r=>(!team||r.team===team)&&(!grade||r.grade.includes(grade))&&(!subject||r.subject===subject));
      }
      const query=simple(q('[data-search]',panel)?.value);
      if(query)subset=subset.filter(r=>query.split(' ').every(token=>simple([r.title,r.role,r.team,r.subject,r.grade.join(' '),r.body].join(' ')).includes(token)));
      if(count)count.textContent=subset.length?subset.length+' mục':'';
      if(!subset.length){box.replaceChildren(node('p',groupFilters&&!groupFilters.hidden?'Không tìm thấy mục phù hợp.':empty[index]+' đang cập nhật.','empty'));continue;}
      const grid=node('div','',index<2?'cards':'reports');
      grid.append(...subset.map(r=>renderCard(r,group)));box.replaceChildren(grid);
    }
  }
  function reset(){
    for(const e of document.querySelectorAll('[data-search], [data-filter]'))e.value='';
  }
  async function load(){
    status.textContent='Đang tải danh mục…';
    const url=sourceUrl(window.schoolOrganization?.publishedCsv);
    if(!url){status.textContent='Nhà trường đang cập nhật danh mục.';render();return;}
    const controller=new AbortController(), timeout=setTimeout(()=>controller.abort(),12000);
    try {
      const res=await fetch(url,{signal:controller.signal,credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer'});
      if(!res.ok||!/^text\/csv\b/i.test(res.headers.get('content-type')||''))throw Error('source');
      const csv=await res.text();if(csv.length>2000000)throw Error('size');
      rows=fromCsv(csv);
      const years=[...new Set(rows.map(r=>r.year))].sort().reverse();
      year.replaceChildren(...years.map(x=>new Option(x,x)));
      q('[data-tools]').hidden=!years.length;
      status.textContent=years.length?'Danh mục được cập nhật từ Google Sheets.':'Chưa có thông tin được công bố.';
    }catch(_){
      status.textContent='Chưa tải được danh mục. ';
      const retry=node('button','Thử lại');retry.type='button';retry.addEventListener('click',load,{once:true});status.append(retry);
    }finally{clearTimeout(timeout);render();}
  }
  for(const input of document.querySelectorAll('[data-search]'))input.addEventListener('input',render);
  for(const select of filters)select.addEventListener('change',render);
  year.addEventListener('change',()=>{reset();render();});
  q('[data-clear]').addEventListener('click',()=>{reset();render();});
  load();
})();
