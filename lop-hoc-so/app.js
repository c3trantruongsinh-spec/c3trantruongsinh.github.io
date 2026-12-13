'use strict';
(() => {
 const $ = id => document.getElementById(id);
 const node = (tag, text, cls) => {
  const n = document.createElement(tag); if (text != null) n.textContent = text;
  if (cls) n.className = cls; return n;
 };
 const message = (text, error = false) => { $('status').textContent = text; $('status').classList.toggle('error', error); };
 const text = (element, value) => String(new FormData(element).get(value) ?? '').trim();
 const fold = s => String(s).toLocaleLowerCase('vi').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d');
 const logDate = new Intl.DateTimeFormat('vi-VN',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Ho_Chi_Minh'});
 const time = value => typeof value === 'number' && value > 0 ? logDate.format(value) : 'Không giới hạn';
 const drive = value => {
  const s = String(value || '').trim();
  if (!s) return '';
  if (!/^https:\/\/(drive|docs)\.google\.com\/[A-Za-z0-9_/?&=%.#~+:-]+$/.test(s) || s.length > 420) {
   throw new Error('Chỉ dùng đường dẫn HTTPS từ Google Drive hoặc Google Docs.');
  }
  return s;
 };
 const link = (url, label) => {
  try { if (!drive(url)) return node('span'); } catch { return node('span'); }
  const a=node('a',label,'selected-link'); a.href=url; a.target='_blank'; a.rel='noopener noreferrer'; return a;
 };
 const formField = (tag, label, name, options={}) => {
  const l = node('label',label);
  const el = node(tag); el.name=name; Object.assign(el,options); l.append(el); return l;
 };
 const btn = (label,cls) => node('button',label,cls);
 const fail = e => {
  if (e.code && /permission.denied/i.test(e.code)) return 'Thao tác không được phép. Kiểm tra quyền vào lớp và hạn nộp.';
  const code = e.code || '';
  if (code.includes('too-many-requests')) return 'Thử quá nhiều lần. Vui lòng đợi rồi thử lại.';
  if (code.includes('network')) return 'Không kết nối được. Kiểm tra mạng rồi thử lại.';
  if (code.startsWith('auth/')) return 'Không đăng nhập được. Kiểm tra email, mật khẩu hoặc liên hệ quản trị viên.';
  return e.message || 'Thao tác chưa hoàn tất.';
 };
 const run = async (form, fn) => {
  const b = form?.querySelector('button[type=submit],button:not([type])');
  if (b?.disabled) return;
  if (b) b.disabled=true;
  try { return await fn(); } catch(e) { message(fail(e),true); }
  finally { if (b) b.disabled=false; }
 };
 if (!window.firebase) { message('Chưa kết nối được hệ thống. Vui lòng tải lại trang.',true); return; }

 // This is the public web configuration of the isolated school LMS. No admin credentials.
 const conf = {
  apiKey:'AIzaSyAnuH588lfbgvAhPqEvQfzUi-gnoJRGbM4',
  authDomain:'webtts-lop-hoc-so.firebaseapp.com',
  projectId:'webtts-lop-hoc-so',
  databaseURL:'https://webtts-lop-hoc-so-default-rtdb.asia-southeast1.firebasedatabase.app',
  appId:'1:787773968735:web:1b619734daca50d78666ea'
 };
 const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && location.hash === '#kiem-thu';
 const app = firebase.initializeApp(local ? {
  apiKey:'demo-webtts-lms',projectId:'demo-webtts-lms', authDomain:'localhost',
  databaseURL:'https://demo-webtts-lms-default-rtdb.firebaseio.com'
 } : conf);
 const auth = app.auth(), db = app.database();
 if (local) { auth.useEmulator('http://127.0.0.1:9208',{disableWarnings:true}); db.useEmulator('127.0.0.1',9207); }
 const ts = () => firebase.database.ServerValue.TIMESTAMP;
 const val = async path => (await db.ref(path).get()).val();
 let user=null,current='',profile={}, epoch=0, selVersion=0, assignments={}, modules=[], openId='';
 const clearView = () => {
  current=''; ++selVersion; profile={}; assignments={}; modules=[]; openId='';
  $('classroom').hidden=true; $('class-selector').hidden=true; $('admin').hidden=true;
  $('content').replaceChildren(node('p','Chọn một bài để xem.'));
 };
 const bind = (id, fn) => $(id).addEventListener('submit', e => { e.preventDefault(); run(e.currentTarget, () => fn(e.currentTarget)); });
 bind('login-form', async form => {
  await auth.setPersistence(firebase.auth.Auth.Persistence.SESSION);
  await auth.signInWithEmailAndPassword(text(form,'email'),new FormData(form).get('password'));
  form.reset();
 });
 $('reset').addEventListener('click', async () => {
  const email = $('login-form').elements.email;
  if (!email.value || !email.checkValidity()) { message('Điền email trường cấp trước.'); email.focus(); return; }
  try { await auth.sendPasswordResetEmail(email.value.trim()); }
  catch (e) { if (e.code !== 'auth/user-not-found') {message('Chưa gửi được yêu cầu. Vui lòng thử lại sau.',true); return;} }
  message('Nếu email đã được cấp tài khoản, hãy kiểm tra thư đặt lại mật khẩu, kể cả thư rác.');
 });
 $('logout').addEventListener('click', () => run(null,() => auth.signOut()));
 auth.onAuthStateChanged(async u => {
  const turn=++epoch; user=u; clearView();
  $('login').hidden=!!u; $('desk').hidden=!u; $('logout').hidden=!u;
  $('identity').replaceChildren();
  if (!u) { message(''); return; }
  message('Đang đọc quyền vào lớp…');
  $('identity').append(node('strong','Tài khoản: ' + (u.email || 'Người dùng')));
  try {
   const [membership, isAdmin]=await Promise.all([val('roleByUser/'+u.uid),val('platformAdmins/'+u.uid)]);
   if (turn!==epoch) return;
   const management=isAdmin===true;
   $('admin').hidden=!management;
   const roles=Object.entries(membership||{}).filter(([,r])=>['teacher','student'].includes(r?.role));
   const choices=await Promise.all(roles.map(async ([id,p])=> {
    try { const info=await val('classInfo/'+id); return info?.active===true ? [id,{...p,title:info.name,year:info.year}]:null; }
    catch { return null; }
   }));
   if (turn!==epoch) return;
   assignments=Object.fromEntries(choices.filter(Boolean));
   $('classes').replaceChildren(...Object.entries(assignments).map(([id,p])=>{
    const option=node('option',p.title+' · '+(p.role==='teacher'?'Giáo viên':'Học sinh')); option.value=id; return option;
   }));
   const cid=Object.keys(assignments)[0];
   if (cid) { $('class-selector').hidden=false; await loadClass(cid); }
   else {
    const idNote=node('p','Mã tài khoản (UID): '+u.uid,'small');
    $('identity').append(idNote);
    message(management ? 'Tạo lớp và cấp quyền để bắt đầu.' : 'Chưa được xếp vào lớp đang mở. Nếu cần, gửi mã tài khoản trên màn hình cho giáo viên hoặc quản trị viên qua kênh riêng.');
   }
  } catch(e){ if(turn===epoch) message(fail(e),true); }
 });
 $('classes').addEventListener('change',() => run(null,()=>loadClass($('classes').value)));
 bind('class-form',async f=>{
  await db.ref('classInfo/'+text(f,'cid')).set({name:text(f,'name'),year:text(f,'year'),active:f.elements.active.checked});
  message('Đã lưu lớp. Thông tin và quyền không tự chia sẻ ra ngoài.');
 });
 bind('member-form',async f=>{
  const member = db.ref('roleByUser/'+text(f,'uid')+'/'+text(f,'cid'));
  const role=text(f,'role');
  if (role==='remove') { await member.remove(); message('Đã thu hồi quyền vào lớp. Không xóa bài nộp đã lưu.'); return; }
  const name=text(f,'name'); if (!name) throw new Error('Nhập họ tên hiển thị của thành viên đã xác minh.');
  await member.set({role,name}); message('Đã cấp quyền. Thành viên tải lại trang để thấy lớp.');
 });
 const unitForm=$('unit-form');
 unitForm.elements.kind.addEventListener('change',()=>{$('deadline').hidden=unitForm.elements.kind.value!=='assignment';});
 bind('unit-form',async f=>{
  const id=current; if(!id) return;
  const kind=text(f,'kind'), raw=text(f,'deadline');
  const deadline=kind==='assignment'&&raw ? Date.parse(raw+':00+07:00'):0;
  if (!Number.isFinite(deadline)) throw new Error('Không đọc được hạn nộp.');
  const data={kind,title:text(f,'title'),body:text(f,'body'),link:drive(text(f,'link')),deadline,by:user.uid,createdAt:ts()};
  const newRef=db.ref('units/'+id).push(); await newRef.set(data);
  f.reset(); $('deadline').hidden=true; if(id!==current) return;
  await refreshUnits(id); message('Đã đăng vào '+profile.title+'.');
 });
 async function loadClass(id) {
  const ver=++selVersion; if(!assignments[id]) return;
  current=id; profile=assignments[id]; modules=[]; openId='';
  $('classroom').hidden=false; $('teach').hidden=profile.role!=='teacher';
  $('class-heading').replaceChildren(node('h2',profile.title+' · '+profile.year));
  $('units').replaceChildren(node('p','Đang tải bài…')); $('content').replaceChildren(node('p','Chọn một bài để xem.'));
  $('find').value=''; await refreshUnits(id);
  if (ver===selVersion) message('');
 }
 async function refreshUnits(cid){
  const obj=(await db.ref('units/'+cid).orderByChild('createdAt').limitToLast(100).get()).val();
  if(cid!==current) return;
  modules=Object.entries(obj||{}).sort((a,b)=>b[1].createdAt-a[1].createdAt);
  renderList();
 }
 $('find').addEventListener('input',renderList);
 function renderList(){
  const matches=modules.filter(([,u])=>fold(u.title).includes(fold($('find').value.trim())));
  $('units').replaceChildren(...matches.map(([id,u])=>{
   const b=btn((u.kind==='lesson'?'Bài giảng: ':'Bài tập: ')+u.title,'entry');
   if(id===openId)b.setAttribute('aria-current','true');
   b.onclick=()=>run(null,()=>openUnit(id,u)); return b;
  }));
  if(!matches.length)$('units').append(node('p',modules.length?'Không tìm thấy bài phù hợp.':'Lớp chưa có bài được đăng.','small'));
 }
 async function openUnit(id,u) {
  const cid=current, ver=++selVersion, displayName=profile.name; openId=id; renderList();
  const wrap=$('content'), teacher=profile.role==='teacher', uid=user.uid;
  const p='discussion/'+cid+'/'+id, sub='submissions/'+cid+'/'+id, rev='reviews/'+cid+'/'+id;
  wrap.replaceChildren(node('h2',u.title),node('p',u.body,'content-body'),link(u.link,'Mở tài liệu Google Drive ↗'));
  if(u.kind==='assignment') wrap.append(node('p','Hạn nộp: '+time(u.deadline),'small'));
  const work=node('div',null,'separator'), discussion=node('div',null,'separator');
  if(u.kind==='assignment') {wrap.append(work); work.append(node('p','Đang đọc tình trạng bài nộp…'));}
  wrap.append(discussion);
  const chatLoad=async () => {
   const o=(await db.ref(p).orderByChild('at').limitToLast(35).get()).val();
   if(ver!==selVersion)return;
   const h=node('h3','Thảo luận chung của lớp'), f=node('form');
   const post=btn('Gửi ý kiến','primary'); post.type='submit';
   f.append(formField('textarea','Viết ý kiến (không nhập điểm hay thông tin riêng)','comment',{maxLength:1500,rows:2,required:true}),post);
   f.onsubmit=e=>{e.preventDefault();run(f,async()=>{
    const note=text(f,'comment'); if(!note)throw new Error('Nhập ý kiến trước khi gửi.');
    await db.ref(p).push({by:uid,name:displayName,text:note,at:ts()});
    await chatLoad(); message('Đã gửi ý kiến cho lớp.');
   });};
   discussion.replaceChildren(h,...Object.values(o||{}).sort((a,b)=>a.at-b.at).map(q=>{
    const x=node('div',null,'note'); x.append(node('strong',q.name),node('p',q.text,'content-body'),node('small',time(q.at)));return x;
   }),f);
  };
  const workLoad=async () => {
   if(u.kind!=='assignment') return;
   const [a,b]=await Promise.all([val(teacher?sub:sub+'/'+uid),val(teacher?rev:rev+'/'+uid)]);
   if(ver!==selVersion)return;
   if(!teacher){
    if(a){
     work.replaceChildren(node('h3','Đã nộp bài'),node('p','Mã biên nhận: '+a.receipt+' · '+time(a.at),'note'),node('p',a.text,'content-body'),link(a.link,'Mở bài đã nộp ↗'),
      node('p',b ? 'Điểm: '+b.score+'/10. '+b.note : 'Chưa có nhận xét của giáo viên.','note'));return;
    }
    work.replaceChildren(node('h3','Nộp bài'));
    if(u.deadline>0 && Date.now()>u.deadline){work.append(node('p','Bài đã hết hạn nộp.'));return;}
    const f=node('form');f.append(formField('textarea','Bài làm (hoặc điền liên kết bên dưới)','text',{maxLength:12000,rows:4}),
     formField('input','Liên kết bài làm Google Drive (nếu có)','link',{type:'url',maxLength:420}), node('p','Chỉ nộp một lần. Hãy kiểm tra giáo viên có quyền mở tệp.','small'),btn('Nộp bài','primary'));
    f.onsubmit=e=>{e.preventDefault();run(f,async()=>{
     if(ver!==selVersion)return;
     const answer=text(f,'text'), url=drive(text(f,'link'));
     if(!answer && !url)throw new Error('Nhập bài làm hoặc liên kết trước khi nộp.');
     const stamp=[...crypto.getRandomValues(new Uint8Array(8))].map(n=>n.toString(16).padStart(2,'0')).join('').toUpperCase();
     try {await db.ref(sub+'/'+uid).set({name:displayName,text:answer,link:url,receipt:stamp,at:ts()});}
     catch(error){ const saved=await val(sub+'/'+uid).catch(()=>null); if(!saved)throw error; }
     await workLoad(); message('Đã nộp. Xem mã biên nhận trong bài.');
    });};
    work.append(f); return;
   }
   const received=Object.entries(a||{}).sort((x,y)=>x[1].at-y[1].at);
   work.replaceChildren(node('h3','Bài đã nộp: '+received.length));
   if(!received.length){work.append(node('p','Chưa có bài nộp.','small'));return;}
   for(const [student,entry] of received){
    const box=node('details',null,'note'); box.append(node('summary',entry.name+' · '+entry.receipt+(b?.[student]?' · Đã phản hồi':'')),node('p',entry.text,'content-body'),link(entry.link,'Mở bài nộp ↗'));
    const f=node('form');f.append(formField('input','Điểm /10','score',{type:'number',step:'0.01',min:'0',max:'10',required:true,value:b?.[student]?.score??''}),
     formField('textarea','Nhận xét riêng cho học sinh','note',{maxLength:1500,rows:2,required:true,value:b?.[student]?.note??''}),btn('Lưu phản hồi','primary'));
    f.onsubmit=e=>{e.preventDefault();run(f,async()=>{
     if(ver!==selVersion)return;
     const scoreRaw=text(f,'score'), score=Number(scoreRaw), note=text(f,'note');
     if(!scoreRaw || !note || !Number.isFinite(score) || score<0 || score>10)throw new Error('Kiểm tra điểm và nhận xét.');
     await db.ref(rev+'/'+student).set({score,note,by:uid,at:ts()}); await workLoad(); message('Đã lưu phản hồi riêng.');
    });};
    box.append(f);work.append(box);
   }
  };
  await Promise.all([chatLoad(),workLoad()]);
 }
})();
