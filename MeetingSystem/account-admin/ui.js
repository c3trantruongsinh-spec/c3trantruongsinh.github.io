(() => {
  'use strict';
  const el=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n;};
  const providerNames={'password':'Email/Mật khẩu','google.com':'Google'};
  const actionNames={email:'Đổi email',reset:'Gửi link đặt lại mật khẩu',lock:'Khóa tài khoản',unlock:'Mở khóa',repair:'Đồng bộ lại'};
  function endpoint() {
    try{const u=new URL(window.accountAdminConfig?.endpoint??'');return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&u.pathname==='/'&&!u.search&&!u.hash&&u.hostname.endsWith('.run.app')?u.origin:'';}catch{return '';}
  }
  window.updateAccountAdminNav=()=>{
    document.getElementById('accountAdminEntry')?.toggleAttribute('hidden',window.currentUser?.role!=='admin'||!endpoint());
  };
  window.renderAccountAdmin=async container=>{
    if(window.currentUser?.role!=='admin'){container.replaceChildren(el('p','Chức năng này chỉ dành cho quản trị được cấp quyền.'));return;}
    const base=endpoint();
    if(!base){container.replaceChildren(el('p','Quản trị tài khoản chưa được kích hoạt trên web này.'));return;}
    const root=el('section');root.className='account-admin';
    root.innerHTML=`
      <header><h2>Quản trị tài khoản giáo viên</h2><p>Mỗi tài khoản được xác định bằng UID. Không tạo tài khoản khác để thay cho tài khoản bị mất quyền truy cập.</p></header>
      <form data-search><label>Tìm họ tên, email hoặc UID<input name="q" maxlength="150" autocomplete="off" type="search"></label><label>Tổ chuyên môn<select name="team"><option value="">Tất cả</option></select></label><label>Phân hiệu<select name="site"><option value="">Tất cả</option></select></label><button>Tìm tài khoản</button></form>
      <p data-state role="status"></p><div data-results></div>
      <div class="aa-actions"><button type="button" data-prev hidden>Trang trước</button><button type="button" data-next hidden>Trang sau</button><button type="button" data-audit hidden>Xem nhật ký</button></div>
      <section data-audit-list aria-label="Nhật ký"></section>
      <dialog data-dialog aria-labelledby="aa-title"><form data-change>
        <h3 id="aa-title"></h3><p data-target></p><p data-note></p>
        <label>Mã hồ sơ / phiếu yêu cầu<input name="caseId" maxlength="64" required placeholder="VD: WEB-2026-001"></label>
        <label data-new hidden>Email mới<input name="newEmail" type="email" maxlength="254" autocomplete="off"></label>
        <label><input name="verified" type="checkbox" required> Tôi đã xác minh danh tính và đối chiếu đúng tài khoản.</label>
        <label data-own hidden><input name="ownsEmail" type="checkbox"> Tôi đã xác minh giáo viên kiểm soát hộp thư nhận.</label>
        <label data-google hidden><input name="detachGoogle" type="checkbox"> Tôi xác nhận ngắt Google cũ. Giáo viên sẽ đặt mật khẩu mới và đăng nhập bằng email mới, giữ nguyên UID.</label>
        <p role="alert" data-operation></p><div class="aa-actions"><button type="button" data-close>Hủy</button><button type="submit" data-submit>Xác nhận</button></div>
      </form></dialog>`;
    container.replaceChildren(root);
    const q=s=>root.querySelector(s), search=q('[data-search]'), state=q('[data-state]'), results=q('[data-results]'),
      dialog=q('[data-dialog]'), form=q('[data-change]'), px=q('[data-prev]'), nx=q('[data-next]');
    let page=1, busy=false, focused=null;
    async function req(path,data=null){
      if(!window.currentUser?.uid||typeof auth==='undefined'||auth.currentUser?.uid!==window.currentUser.uid)throw new Error('Phiên đăng nhập không còn hợp lệ.');
      const token=await auth.currentUser.getIdToken();
      const response=await fetch(base+path,{method:data?'POST':'GET',cache:'no-store',credentials:'omit',headers:{Authorization:'Bearer '+token,...(data?{'Content-Type':'application/json'}:{})},...(data?{body:JSON.stringify(data)}:{}),signal:AbortSignal.timeout(13000)});
      const answer=await response.json();
      if(!response.ok)throw new Error(answer.message||'Chưa thực hiện được thao tác.');
      return answer;
    }
    function options(select,items){
      const old=select.value; select.replaceChildren(new Option('Tất cả',''),...items.map(x=>new Option(x,x)));select.value=items.includes(old)?old:'';
    }
    function open(x,action){
      focused={x,action};form.reset();q('[data-operation]').textContent='';q('#aa-title').textContent=actionNames[action];
      q('[data-target]').textContent=(x.name||x.email)+' · '+x.email+' · UID: '+x.uid;
      q('[data-new]').hidden=action!=='email';form.elements.newEmail.required=action==='email';
      q('[data-own]').hidden=!['email','reset'].includes(action);form.elements.ownsEmail.required=['email','reset'].includes(action);
      const google=action==='email'&&x.providers.includes('google.com');q('[data-google]').hidden=!google;form.elements.detachGoogle.required=google;
      q('[data-note]').textContent=action==='email'?'Đổi địa chỉ sẽ vô hiệu mật khẩu cũ. Sau đó gửi liên kết để giáo viên tự đặt mật khẩu mới.':
        action==='reset'?'Liên kết chỉ được gửi tới email đang gắn với đúng UID; không hiển thị mã hoặc mật khẩu.':
        action==='repair'?'Chỉ dùng khi thao tác trước báo dở dang. Khôi phục đồng bộ email và trạng thái từ Firebase Auth.':
        action==='lock'?'Giáo viên sẽ bị đăng xuất hoặc bị từ chối truy cập. Không xóa học liệu hay lịch sử.':'Cho phép giáo viên đăng nhập lại.';
      dialog.showModal();
    }
    function cards(data){
      results.replaceChildren();
      for(const x of data.rows){
        const card=el('article'),id=el('p',x.email+' · UID: '+x.uid);id.className='aa-id';
        card.append(el('h3',x.name||'Chưa đối chiếu họ tên'),id,el('p',[x.team||'Chưa có tổ',x.site||'Chưa có phân hiệu',x.disabled?'Đã khóa':'Đang hoạt động',...x.providers.map(p=>providerNames[p]||p)].join(' · ')));
        if(!x.matched)card.append(el('p','Chưa xác minh với danh sách nhân sự; không sửa tự động.'));
        else{
          const bar=el('div');bar.className='aa-actions';
          for(const action of ['email',...(!x.disabled&&x.providers.includes('password')?['reset']:[]),x.disabled?'unlock':'lock','repair']){
            const b=el('button',actionNames[action]);b.type='button';b.onclick=()=>open(x,action);bar.append(b);
          }
          card.append(bar);
        }
        results.append(card);
      }
      if(!data.rows.length)results.append(el('p','Không có tài khoản phù hợp.'));
    }
    async function load(note=''){
      if(busy)return;busy=true;results.replaceChildren();px.hidden=nx.hidden=true;state.textContent='Đang tra cứu…';
      try{
        const params=new URLSearchParams(Object.fromEntries(new FormData(search)));params.set('page',String(page));
        const data=await req('/v1/accounts?'+params);
        options(search.elements.site,data.sites);options(search.elements.team,data.teams);
        state.textContent=(note?note+' ':'')+data.count+' tài khoản phù hợp / '+data.total+' · Trang '+page;
        cards(data);px.hidden=page===1;nx.hidden=page*40>=data.count;q('[data-audit]').hidden=false;
      }catch(e){state.textContent=e.message;q('[data-audit]').hidden=true;}
      finally{busy=false;}
    }
    search.onsubmit=e=>{e.preventDefault();page=1;load();};
    px.onclick=()=>{if(!busy){page--;load();}};nx.onclick=()=>{if(!busy){page++;load();}};
    q('[data-close]').onclick=()=>dialog.close();
    dialog.addEventListener('cancel',e=>{if(q('[data-submit]').disabled)e.preventDefault();});
    form.onsubmit=async e=>{
      e.preventDefault();const b=q('[data-submit]');if(!focused||b.disabled)return;b.disabled=true;q('[data-close]').disabled=true;
      q('[data-operation]').textContent='Đang xử lý…';
      const data=Object.fromEntries(new FormData(form));for(const k of ['verified','ownsEmail','detachGoogle'])data[k]=data[k]==='on';
      try{const answer=await req('/v1/actions',{...data,uid:focused.x.uid,action:focused.action,expectedEmail:focused.x.email});dialog.close();await load(answer.message);}
      catch(e){q('[data-operation]').textContent=e.message;}
      finally{b.disabled=false;q('[data-close]').disabled=false;}
    };
    q('[data-audit]').onclick=async()=>{
      const panel=q('[data-audit-list]');panel.replaceChildren(el('p','Đang đọc nhật ký…'));
      try{
        const {entries}=await req('/v1/audit');const ul=el('ul');
        for(const a of entries){const at=typeof a.at==='number'?new Date(a.at).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}):'';
          ul.append(el('li',[at,actionNames[a.action]||a.action,({ok:'Hoàn tất',started:'Đang xử lý',failed:'Chưa hoàn tất'})[a.result]||a.result,a.caseId,a.targetUid?'UID '+a.targetUid:'',a.step].filter(Boolean).join(' · ')));}
        panel.replaceChildren(el('h3','Nhật ký gần đây'),ul);
      } catch(e){panel.replaceChildren(el('p',e.message));}
    };
    await load();
  };
})();
