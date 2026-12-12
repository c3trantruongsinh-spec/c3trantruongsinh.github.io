(() => {
  'use strict';
  const root = document.querySelector('#sheetSourceSummary');
  const button = document.querySelector('#refreshSheetSources');
  if (!root || !button) return;
  const sync = window.schoolSync;
  const model = [
    ['Thời khóa biểu','timetableIndexCsv','Mã đợt','Tên đợt','Ngày hiệu lực'],
    ['Tin tức và Thông báo','newsCsv','Mã bài','Tiêu đề','Ngày đăng']
  ];
  function el(tag,value) {const n=document.createElement(tag);n.textContent=value;return n;}
  window.refreshSheetSources = async () => {
    if(button.disabled)return;
    button.disabled=true;root.replaceChildren();
    try{
      await Promise.all(model.map(async ([label,key,id,title,date])=>{
        const line=el('li','');root.append(line);
        const head=el('strong',label+': '), msg=el('span','Đang kiểm tra…');line.append(head,msg);
        if(!sync){msg.textContent='Không tải được bộ đọc Sheets. Luồng đăng trực tiếp không bị ảnh hưởng.';return;}
        if(!sync.config[key]){msg.textContent='Chưa bật nguồn. Quản lý bài đăng trực tiếp như bình thường.';return;}
        try {
          const items=await sync.readCsv(sync.config[key]);
          if(items?.length && ![id,title,date,'Trạng thái'].every(k=>Object.hasOwn(items[0],k)))throw Error('columns');
          const ready=(items||[]).filter(r=>['cong bo','luu tru'].includes(sync.normalize(r['Trạng thái']))&&r[id]?.trim()&&r[title]?.trim());
          const codes=new Map();for(const row of ready){const code=sync.normalize(row[id]);codes.set(code,(codes.get(code)||0)+1);}
          const dupe=[...codes.values()].filter(n=>n>1).length;
          msg.textContent=(items?.length||0)+' dòng trong nguồn; '+ready.length+' mục có mã, tiêu đề và trạng thái công bố/lưu trữ.'+(dupe?' Có '+dupe+' mã trùng, cần kiểm tra.':'');
          if(ready.length){
            const dt=el('details',''),head=el('summary','Xem '+Math.min(ready.length,12)+' mục từ Sheets (chỉ đọc)');dt.append(head);
            const ul=el('ul','');ul.className='quick-list';for(const row of ready.slice(0,12)) ul.append(el('li',row[id]+' · '+row[title]+' · '+(row[date]||'chưa có ngày')));dt.append(ul);line.append(dt);
          }
        }catch(_){msg.textContent='Chưa đọc được CSV. Kiểm tra URL, quyền xuất tab hoặc thử lại. Bài đăng trực tiếp không thay đổi.';}
      }));
    }finally{button.disabled=false;}
  };
  button.addEventListener('click',window.refreshSheetSources);
})();
