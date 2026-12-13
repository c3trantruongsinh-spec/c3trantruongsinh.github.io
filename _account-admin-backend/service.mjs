import {randomBytes} from 'node:crypto';
export class SafeError extends Error {
  constructor(status,code,message){super(message);this.status=status;this.code=code;}
}
const fail=(status,code,message)=>{throw new SafeError(status,code,message);};
const clean=(s,n)=>typeof s==='string'?s.trim().slice(0,n):'';
export const fold=s=>String(s??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/đ/g,'d').trim();
const email=s=>clean(s,254).toLowerCase();
const validEmail=s=>/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,63}$/i.test(s);
const validUID=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(s);
const providers=u=>[...new Set((u.providerData??[]).map(p=>p.providerId))];
const statusOf=(u,p)=>({uid:u.uid, email:u.email??'',name:p?.name||u.displayName||'',team:p?.team||'',site:p?.site||'',
  matched:p?.verified===true,disabled:u.disabled===true,providers:providers(u),emailVerified:u.emailVerified===true});
const actions=new Set(['email','reset','lock','unlock','repair']);
const masked=s=>{const [a,b]=email(s).split('@');return b?(a.slice(0,1)+'***@'+b):'';};

export function makeService({auth,store,allowedAdmins,sendReset,now=Date.now,enabled=false,emailChangesVerified=false}) {
  async function actor(bearer,requireRecent=false) {
    if(!enabled)fail(503,'disabled','Chưa kích hoạt quản trị tài khoản.');
    if(!bearer||!/^Bearer [A-Za-z0-9._-]+$/.test(bearer))fail(401,'signin','Đăng nhập lại bằng tài khoản quản trị.');
    let t;
    try{t=await auth.verifyIdToken(bearer.slice(7),true);}catch{fail(401,'signin','Phiên đăng nhập không còn hợp lệ.');}
    if(!allowedAdmins.has(t.uid))fail(403,'admin_only','Tài khoản chưa được cấp quyền quản trị.');
    if(requireRecent&&(!Number.isFinite(t.auth_time)||now()/1000-t.auth_time>600||t.auth_time-now()/1000>30)){
      fail(401,'recent_login','Hãy đăng xuất rồi đăng nhập lại, sau đó thực hiện thao tác trong vòng 10 phút.');
    }
    return t.uid;
  }

  async function search(actorUid,filters) {
    await store.limit('list',actorUid,30,60_000);
    const query=fold(clean(filters.q,150)),team=clean(filters.team,100),site=clean(filters.site,100);
    const roster=await store.allStaff();
    let page,users=[];
    do{
      const result=await auth.listUsers(1000,page);
      users.push(...result.users);page=result.pageToken;
      if(users.length>10_000)fail(503,'too_large','Danh mục vượt số lượng được cấu hình.');
    }while(page);
    const rows=users.map(u=>statusOf(u,Object.hasOwn(roster,u.uid)?roster[u.uid]:undefined)).sort((a,b)=>(a.name||a.email).localeCompare(b.name||b.email,'vi'));
    const selected=rows.filter(r=>(!site||site===r.site)&&(!team||team===r.team)&&
      (!query||query.split(/\s+/).every(word=>fold([r.name,r.email,r.uid,r.team,r.site].join(' ')).includes(word))));
    const start=Math.max(0,Math.min(10000,(Number.parseInt(filters.page??'1',10)||1)*40-40));
    await store.audit({actorUid,action:'search',result:'ok',count:selected.length});
    return {rows:selected.slice(start,start+40),count:selected.length,total:rows.length,
      teams:[...new Set(rows.map(r=>r.team).filter(Boolean))].sort(),sites:[...new Set(rows.map(r=>r.site).filter(Boolean))].sort()};
  }

  async function change(actorUid,request) {
    if(!request||typeof request!=='object'||Array.isArray(request))fail(400,'bad','Dữ liệu không hợp lệ.');
    const {uid,action}=request,caseId=clean(request.caseId,64),expected=email(request.expectedEmail);
    if(!validUID(uid)||!actions.has(action)||!/^[\p{L}\p{N}._/-]{3,64}$/u.test(caseId)||request.verified!==true)
      fail(400,'verification','Cần xác minh danh tính và ghi mã hồ sơ xử lý (không nhập CCCD).');
    await store.limit('mutation',actorUid,15,60_000);
    await store.limit(action,uid,action==='reset'?2:6,600_000);
    let event=await store.audit({actorUid,targetUid:uid,action,caseId,result:'started'});
    let step='preflight',release;
    try {
      if(allowedAdmins.has(uid)||actorUid===uid)fail(403,'protected','Tài khoản quản trị không được thay đổi bằng mô-đun này.');
      release=await store.lock(uid,90_000);
      const [u,p,profile,guard]=await Promise.all([auth.getUser(uid),store.staff(uid),store.profile(uid),store.state(uid)]);
      if(!p?.verified)fail(409,'staff_unverified','Tài khoản chưa được xác minh với danh sách nhân sự. Không sửa tự động.');
      if(email(u.email)!==expected)fail(409,'stale','Email đã thay đổi. Hãy tra cứu lại trước khi thao tác.');
      const pv=providers(u),hasPassword=pv.includes('password'),hasGoogle=pv.includes('google.com');
      // An incomplete operation leaves its private marker for a controlled repair, never auto-unblocks.
      if(guard.pending && action!=='repair')fail(409,'pending','Có cập nhật dở dang. Dùng chức năng Đồng bộ lại trước.');
      if(action==='repair'){
        if(!guard.pending)fail(409,'not_pending','Không có cập nhật nào cần đồng bộ lại.');
        step='repair'; if(profile)await store.profileEmail(uid,u.email??null);
        await auth.revokeRefreshTokens(uid);
        await store.setState(uid,{blocked:u.disabled===true,revokedAt:Math.floor(now()/1000),pending:false});
      } else if(action==='reset'){
        if(u.disabled)fail(409,'locked','Tài khoản đang khóa. Hãy mở khóa trước khi gửi.');
        if(!hasPassword)fail(409,'google_only','Tài khoản không có Email/Mật khẩu. Khôi phục Google hoặc chuyển sang Email/Mật khẩu trước.');
        if(!validEmail(u.email??''))fail(409,'no_email','Tài khoản chưa có địa chỉ nhận hợp lệ.');
        if(request.ownsEmail!==true)fail(400,'email_check','Cần xác nhận giáo viên đang truy cập được email nhận.');
        step='send_reset';
        await sendReset(u.email);
      } else if(action==='email'){
        if(!emailChangesVerified)fail(503,'email_flow_not_verified','Chưa nghiệm thu luồng đổi email ở dự án triển khai; không thực hiện thay đổi.');
        const next=email(request.newEmail);
        if(!validEmail(next)||next===expected||request.ownsEmail!==true)fail(400,'email_check','Nhập email mới khác email cũ và xác minh giáo viên kiểm soát địa chỉ mới.');
        if(pv.some(x=>x!=='password'&&x!=='google.com'))fail(409,'provider_manual','Tài khoản có phương thức liên kết khác. Cần quản trị kiểm tra riêng.');
        if(!hasPassword&&!hasGoogle)fail(409,'provider_manual','Chưa xác định được cách đăng nhập. Cần kiểm tra riêng.');
        if(hasGoogle&&request.detachGoogle!==true)fail(409,'google_linked','Email Google cũ sẽ bị hủy liên kết. Cần xác nhận chuyển sang Email/Mật khẩu cùng UID.');
        if(profile?.email&&email(profile.email)!==expected&&email(profile.email)!==next)fail(409,'legacy_email_mismatch','Email hồ sơ cũ không trùng tài khoản. Đối soát trước khi đổi.');
        const conflict=await auth.getUserByEmail(next).catch(e=>{if(e.code==='auth/user-not-found')return null;throw e;});
        if(conflict&&conflict.uid!==uid)fail(409,'email_in_use','Email mới đang thuộc một UID khác. Không tự động gộp hay ghi đè.');
        step='mark_pending';await store.setState(uid,{blocked:true,pending:true,revokedAt:Math.floor(now()/1000)});
        step='auth_change';await auth.updateUser(uid,{email:next,emailVerified:false,password:randomBytes(36).toString('base64url'),...(hasGoogle?{providersToUnlink:['google.com']}:{} )});
        step='profile_sync';if(profile)await store.profileEmail(uid,next);
        step='revoke';await auth.revokeRefreshTokens(uid);
        step='finish';await store.setState(uid,{blocked:u.disabled===true,pending:false,revokedAt:Math.floor(now()/1000)});
        await store.auditDone(event,{result:'ok',step,from:masked(expected),to:masked(next),googleDetached:hasGoogle});
        return {ok:true,message:'Đã đổi email trên cùng UID. Hãy gửi liên kết đặt mật khẩu tới địa chỉ mới khi đã sẵn sàng.'};
      } else {
        const disabled=action==='lock';
        if(u.disabled===disabled&&!!guard.blocked===disabled)fail(409,'already','Tài khoản đã ở trạng thái yêu cầu.');
        step='mark_pending';await store.setState(uid,{blocked:true,pending:true,revokedAt:Math.floor(now()/1000)});
        step='auth_status';await auth.updateUser(uid,{disabled});
        step='revoke';await auth.revokeRefreshTokens(uid);
        step='finish';await store.setState(uid,{blocked:disabled,pending:false,revokedAt:Math.floor(now()/1000)});
      }
      await store.auditDone(event,{result:'ok',step});
      return {ok:true,message:action==='reset'?'Firebase đã nhận yêu cầu gửi liên kết đặt lại mật khẩu. Hãy kiểm tra hộp thư hoặc thư rác.':'Đã cập nhật trên cùng UID.'};
    } catch(e) {
      try{await store.auditDone(event,{result:'failed',step,code:e instanceof SafeError?e.code:clean(e.code,80)||'internal'});}catch{/* started record remains for investigation */}
      if(e instanceof SafeError)throw e;
      if(e.code==='auth/email-already-exists')fail(409,'email_in_use','Email mới đã được sử dụng. Kiểm tra và dùng Đồng bộ lại nếu có báo dở dang.');
      fail(503,'incomplete','Chưa xác nhận thao tác hoàn tất. Không lặp lại ngay; tra cứu và kiểm tra nhật ký.');
    } finally{if(release)try{await release();}catch{/* expiry releases the lock */}}
  }
  return {actor,search,change};
}
