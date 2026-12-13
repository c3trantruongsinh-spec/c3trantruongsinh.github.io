import assert from 'node:assert/strict';
import {test} from 'node:test';
import {makeService,SafeError} from '../service.mjs';
import {guardRules} from '../guard-rules.mjs';

function fixture(){let clock=Date.UTC(2026,11,13), state={},profile={email:'old@example.org',role:'giao_vien',teamId:'toan'},events=[],writes=[],mails=[];
 let curr={uid:'teacher1',email:'old@example.org',disabled:false,providerData:[{providerId:'password'}],emailVerified:true};
 let matched=true, profileFailure=false, locked=false;
 const clone=x=>structuredClone(x);
 const notFound=Object.assign(new Error('missing'),{code:'auth/user-not-found'});
 const store={
 allStaff:async()=>({teacher1:{name:'Nguyễn Thanh',team:'Toán',site:'PHÂN HIỆU I',verified:matched}}),
 staff:async()=>({verified:matched}),
 state:async()=>clone(state),profile:async()=>clone(profile),
 profileEmail:async(uid,next)=>{if(profileFailure)throw Error('network');writes.push(['profile',uid,next]);profile.email=next;},
 setState:async(uid,x)=>{writes.push(['state',uid,clone(x)]);state=clone(x);},
 audit:async x=>{events.push(clone(x));return events.length-1;},
 auditDone:async(i,x)=>{Object.assign(events[i],clone(x));},
 limit:async()=>{},lock:async()=>{if(locked)throw new SafeError(409,'busy','Bận');locked=true;return async()=>{locked=false;};},
 };
 const auth={
 verifyIdToken:async(token,revoked)=>{assert.equal(revoked,true);if(token==='revoked')throw Error('revoked');return {uid:token==='fakeadmin'?'fakeadmin':'acct-admin',auth_time:clock/1000-(token==='old'?1000:1)};},
 getUser:async()=>clone(curr),
 getUserByEmail:async x=>{if(x==='owner@example.org')return {uid:'other1',email:x};throw notFound;},
 listUsers:async(_,page)=>page?{users:[{uid:'other1',email:'owner@example.org',providerData:[]}]}:{users:[clone(curr)],pageToken:'more'},
 updateUser:async(uid,changes)=>{assert.equal(uid,curr.uid);writes.push(['auth',uid,clone(changes)]);
   if(changes.password&&!curr.providerData.some(p=>p.providerId==='password'))curr.providerData.push({providerId:'password'});
   if(changes.providersToUnlink)curr.providerData=curr.providerData.filter(p=>!changes.providersToUnlink.includes(p.providerId));
   for(const k of ['email','emailVerified','disabled'])if(k in changes)curr[k]=changes[k];return clone(curr);
 },
 revokeRefreshTokens:async uid=>writes.push(['revoke',uid])
 };
 const env={auth,store,allowedAdmins:new Set(['acct-admin']),sendReset:async s=>mails.push(s),now:()=>clock,enabled:true,emailChangesVerified:true};
 return {...makeService(env),env,events,writes,mails,getUser:()=>curr,getProfile:()=>profile,getState:()=>state,setMatch:x=>{matched=x;},setProfileFailure:x=>{profileFailure=x;}};
}
const original={uid:'teacher1',verified:true,caseId:'WEB-2026-001',expectedEmail:'old@example.org'};
const checkCode=code=>e=>e instanceof SafeError&&e.code===code;
test('Backend Fails closed, không tin vai trò từ trình duyệt, từ chối phiên cũ',async ()=>{
 const f=fixture();
 await assert.rejects(makeService({...f.env,enabled:false}).actor('Bearer a'),checkCode('disabled'));
 await assert.rejects(f.actor(''),checkCode('signin'));await assert.rejects(f.actor('Bearer revoked'),checkCode('signin'));
 await assert.rejects(f.actor('Bearer fakeadmin'),checkCode('admin_only'));
 await assert.rejects(f.actor('Bearer old',true),checkCode('recent_login'));assert.equal(await f.actor('Bearer a',true),'acct-admin');
});
test('Tra cứu theo họ tên không dấu, email, UID, tổ và phân hiệu, có nhật ký',async()=>{
 const f=fixture(), args=[{q:'nguyen thanh'},{q:'old@example.org'},{q:'teacher1'},{team:'Toán',site:'PHÂN HIỆU I'}];
 for(const a of args){const p=await f.search('acct-admin',a);assert.equal(p.total,2);assert.deepEqual(p.rows.map(r=>r.uid),['teacher1']);}
 assert.equal(f.events.length,4);assert.ok(f.events.every(e=>e.action==='search'&&e.count===1&&!e.query));
});
test('Đổi email không được bật trước khi nghiệm thu dịch vụ gửi mã trên Firebase',async()=>{
 const f=fixture();
 await assert.rejects(makeService({...f.env,emailChangesVerified:false}).change('acct-admin',
   {...original,action:'email',newEmail:'new@example.org',ownsEmail:true}),checkCode('email_flow_not_verified'));
 assert.deepEqual(f.writes,[]);
});
test('Đổi email cùng UID, giữ nguyên vai trò/tổ, buộc đặt mật khẩu mới, không gửi email tự động',async()=>{
 const f=fixture();const r=await f.change('acct-admin',{...original,action:'email',newEmail:'new@example.org',ownsEmail:true});
 assert.equal(r.ok,true);assert.equal(f.getUser().uid,'teacher1');assert.equal(f.getUser().email,'new@example.org');assert.equal(f.getUser().emailVerified,false);
 assert.deepEqual(f.getProfile(),{email:'new@example.org',role:'giao_vien',teamId:'toan'});
 assert.ok(f.writes.find(x=>x[0]==='auth')[2].password.length>30);assert.ok(f.writes.find(x=>x[0]==='revoke'));
 assert.deepEqual(f.mails,[]);assert.equal(f.events[0].result,'ok');assert.ok(!JSON.stringify(f.events).includes('old@example.org'));
});
test('Từ chối thiếu đối chiếu/địa chỉ trùng/nhầm UID/thông tin cũ',async()=>{
 const f=fixture(), req={...original,action:'email',newEmail:'owner@example.org',ownsEmail:true};
 await assert.rejects(f.change('acct-admin',{...req,verified:false}),checkCode('verification'));
 await assert.rejects(f.change('acct-admin',req),checkCode('email_in_use'));
 await assert.rejects(f.change('acct-admin',{...req,uid:'acct-admin'}),checkCode('protected'));
 await assert.rejects(f.change('acct-admin',{...req,expectedEmail:'stale@example.org'}),checkCode('stale'));
 f.setMatch(false);await assert.rejects(f.change('acct-admin',req),checkCode('staff_unverified'));
 assert.deepEqual(f.writes,[]);
});
test('Google: không reset nhầm; ngắt liên kết cũ chỉ sau xác nhận, vẫn là UID ban đầu',async()=>{
 const f=fixture();f.getUser().providerData=[{providerId:'google.com'}];
 await assert.rejects(f.change('acct-admin',{...original,action:'reset',ownsEmail:true}),checkCode('google_only'));
 const req={...original,action:'email',newEmail:'new@example.org',ownsEmail:true};
 await assert.rejects(f.change('acct-admin',req),checkCode('google_linked'));
 await f.change('acct-admin',{...req,detachGoogle:true});
 assert.deepEqual(f.getUser().providerData,[{providerId:'password'}]);assert.equal(f.getUser().uid,'teacher1');
 await f.change('acct-admin',{...original,action:'reset',expectedEmail:'new@example.org',ownsEmail:true});
 assert.deepEqual(f.mails,['new@example.org']);assert.equal(f.events.at(-1).result,'ok');
});
test('Khóa/mở khóa giữ UID và thu hồi phiên, khóa thì không gửi reset',async()=>{
 const f=fixture();await f.change('acct-admin',{...original,action:'lock'});assert.equal(f.getUser().disabled,true);assert.equal(f.getState().blocked,true);
 await assert.rejects(f.change('acct-admin',{...original,action:'reset',ownsEmail:true}),checkCode('locked'));
 await f.change('acct-admin',{...original,action:'unlock'});assert.equal(f.getUser().disabled,false);assert.equal(f.getState().blocked,false);
 assert.equal(f.writes.filter(x=>x[0]==='revoke').length,2);
});
test('Auth đã đổi nhưng đồng bộ lỗi: giữ chặn, nhật ký thất bại, sau đó sửa cùng UID',async()=>{
 const f=fixture();f.setProfileFailure(true);
 await assert.rejects(f.change('acct-admin',{...original,action:'email',newEmail:'new@example.org',ownsEmail:true}),checkCode('incomplete'));
 assert.equal(f.getState().pending,true);assert.equal(f.getState().blocked,true);assert.equal(f.events.at(-1).step,'profile_sync');
 const now={...original,expectedEmail:'new@example.org'};
 await assert.rejects(f.change('acct-admin',{...now,action:'reset',ownsEmail:true}),checkCode('pending'));
 f.setProfileFailure(false);await f.change('acct-admin',{...now,action:'repair'});
 assert.equal(f.getState().pending,false);assert.equal(f.getProfile().email,'new@example.org');assert.equal(f.getUser().uid,'teacher1');
});
test('Ghép quyền chỉ bọc quy tắc cấp quyền; bảo toàn index/validate và nhánh kín',()=>{
 const r={rules:{'.read':false,'.write':false,users:{'.read':'auth != null','.indexOn':['email'],'$uid':{'.write':'auth.uid === $uid','.validate':'true'}},teams:{},meetings:{},bookings:{},resourceLibraryStaff:{},resourceLibraryPosts:{}}};
 const out=guardRules(r);
 assert.equal(out.rules.users['.indexOn'][0],'email');assert.equal(out.rules.users.$uid['.validate'],'true');
 assert.match(out.rules.users['.read'],/auth.token.auth_time/);assert.match(out.rules.users.$uid['.write'],/secureAccountAdmin/);
 assert.deepEqual(out.rules.secureAccountAdmin,{'.read':false,'.write':false});assert.equal(r.rules.users['.read'],'auth != null');
 assert.throws(()=>guardRules(out));assert.throws(()=>guardRules({rules:{'.read':true}}));
});
