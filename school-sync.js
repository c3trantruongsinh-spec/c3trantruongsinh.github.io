(() => {
  'use strict';
  const input = window.schoolSyncConfig || {};
  const config = Object.freeze({
    timetableIndexCsv: String(input.timetableIndexCsv || '').trim(),
    newsCsv: String(input.newsCsv || '').trim()
  });
  const cache = new Map();
  const normalize = v => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/đ/g,'d').replace(/[–—]/g,'-').replace(/\s+/g,' ').trim();
  function csvUrl(value) {
    try {
      const u = new URL(String(value || '').trim());
      if (u.protocol !== 'https:' || u.hostname !== 'docs.google.com' || u.username || u.password || u.port ||
          !/^\/spreadsheets\/d\/e\/[\w-]+\/pub$/.test(u.pathname) ||
          u.searchParams.get('single') !== 'true' || u.searchParams.get('output') !== 'csv' ||
          !/^\d+$/.test(u.searchParams.get('gid') || '')) return '';
      const qs = new URLSearchParams({gid:u.searchParams.get('gid'),single:'true',output:'csv'});
      return u.origin + u.pathname + '?' + qs;
    } catch (_) { return ''; }
  }
  function driveUrl(value) {
    const raw = String(value || '').trim();
    if (/^[\w-]{10,120}$/.test(raw)) return 'https://drive.google.com/file/d/'+raw+'/view';
    try {
      const u = new URL(raw);
      if (u.protocol !== 'https:' || u.port || u.username || u.password) return '';
      let match, path;
      if (u.hostname === 'drive.google.com') {
        match = /^\/file\/d\/([\w-]{10,120})(?:\/(?:view|preview|edit))?\/?$/.exec(u.pathname);
        const id = match?.[1] || (u.pathname === '/open' ? u.searchParams.get('id') : '');
        if (!/^[\w-]{10,120}$/.test(id || '')) return '';
        path = '/file/d/'+id+'/view';
      } else if (u.hostname === 'docs.google.com') {
        match = /^\/(document|spreadsheets|presentation)\/d\/([\w-]{10,120})(?:\/(?:view|preview|edit))?\/?$/.exec(u.pathname);
        if (!match) return '';
        path = '/'+match[1]+'/d/'+match[2]+'/view';
      } else return '';
      const clean = new URL(u.origin+path);
      const resource = u.searchParams.get('resourcekey');
      if (/^[\w-]{1,180}$/.test(resource || '')) clean.searchParams.set('resourcekey',resource);
      if (/^#(?:gid=\d+|heading=h\.[\w-]+|slide=id\.[\w.-]+)$/.test(u.hash)) clean.hash=u.hash;
      return clean.href;
    } catch (_) { return ''; }
  }
  function parseCsv(input) {
    let row=[],value='',state='start';const all=[];
    const raw=input.replace(/^\uFEFF/,'');
    const finishField=()=>{row.push(value);value='';state='start';};
    const finishRow=()=>{finishField();if(row.some(v=>v.trim()))all.push(row);row=[];};
    for(let i=0;i<raw.length;i++){
      const c=raw[i];
      if(state==='quoted'){
        if(c==='"'){if(raw[i+1]==='"'){value+='"';i++;}else state='closed';}
        else value+=c;
      }else if(c===',')finishField();
      else if(c==='\r'||c==='\n'){if(c==='\r'&&raw[i+1]==='\n')i++;finishRow();}
      else if(c==='"'&&state==='start')state='quoted';
      else if(c==='"'||(state==='closed'&&!/\s/.test(c)))throw Error('CSV không hợp lệ');
      else if(state!=='closed'){value+=c;state='plain';}
    }
    if(state==='quoted')throw Error('CSV chưa đóng dấu nháy');
    finishRow();
    const header=(all.shift() || []).map(x=>x.trim());
    if(!header.length || header.some(x=>!x) || new Set(header).size!==header.length) throw Error('Tiêu đề CSV thiếu hoặc trùng');
    if(all.length>10000)throw Error('Danh mục quá lớn');
    return all.filter(v=>v.length<=header.length).map(v=>Object.fromEntries(header.map((h,i)=>[h,v[i]??''])));
  }
  function readCsv(value) {
    if(!String(value ?? '').trim())return Promise.resolve(null);
    const url=csvUrl(value);
    if(!url)return Promise.reject(Error('URL CSV của tab chưa hợp lệ'));
    const previous=cache.get(url);
    if(previous && Date.now()-previous.time<60000)return previous.task;
    const controller=new AbortController(), timeout=setTimeout(()=>controller.abort(),7500);
    const task=fetch(url,{credentials:'omit',cache:'no-store',signal:controller.signal,referrerPolicy:'no-referrer'}).then(async r=>{
      if(!r.ok || !/^text\/csv\b/i.test(r.headers.get('content-type') || ''))throw Error('Nguồn chưa xuất CSV hoặc tạm thời không truy cập được');
      const csv=await r.text();
      if(csv.length>2500000)throw Error('Nguồn CSV quá lớn');
      return parseCsv(csv);
    }).catch(e=>{if(cache.get(url)?.task===task)cache.delete(url);throw e;}).finally(()=>clearTimeout(timeout));
    cache.set(url,{time:Date.now(),task});
    return task;
  }
  window.schoolSync=Object.freeze({config,normalize,csvUrl,driveUrl,parseCsv,readCsv});
})();
