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
 let user=null,current='',profile={}, epoch=0, selVersion=0, assignments={}, modules=[], openId='', v3=false, manager=false, view='lessons', reportVersion=0;
 const clearView = () => {
  current=''; ++selVersion; profile={}; assignments={}; modules=[]; openId=''; v3=false; manager=false; view='lessons'; ++reportVersion;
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
   const [membership, isAdmin, enabled]=await Promise.all([val('roleByUser/'+u.uid),val('platformAdmins/'+u.uid),val('lmsV3').catch(()=>false)]);
   if (turn!==epoch) return;
   const management=isAdmin===true; manager=management; v3=enabled===true;
   $('roster-admin').hidden=!(manager&&v3);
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
  const uid=text(f,'uid'), cid=text(f,'cid');
  if (role==='remove') {
   if(v3)await db.ref().update({['roleByUser/'+uid+'/'+cid]:null,['classRosterV3/'+cid+'/'+uid]:null});
   else await member.remove();
   message('Đã thu hồi quyền vào lớp. Không xóa bài nộp đã lưu.'); return;
  }
  const name=text(f,'name'); if (!name) throw new Error('Nhập họ tên hiển thị của thành viên đã xác minh.');
  if(v3)await db.ref().update({['roleByUser/'+uid+'/'+cid]:{role,name},['classRosterV3/'+cid+'/'+uid]:{role,name}});
  else await member.set({role,name});
  message('Đã cấp quyền. Thành viên tải lại trang để thấy lớp.');
 });
 const edu=window.WebttsLearningContent;
 bind('bulk-members',async f=>{
  if(!v3||!manager)throw new Error('Chỉ quản trị viên được thêm danh sách.');
  const cid=text(f,'cid'), rows=edu.rosterText(text(f,'rows')), seenUser=user?.uid;
  const [classes, directory]=await Promise.all([val('classInfo/'+cid),val('roleByUser')]);
  if(!classes)throw new Error('Không tìm thấy lớp.');
  if(seenUser!==user?.uid)throw new Error('Tài khoản đã thay đổi.');
  const updates={}, duplicate=[];
  for(const {uid,name,role} of rows){
   if(directory?.[uid]?.[cid]){duplicate.push(name);continue;}
   updates['roleByUser/'+uid+'/'+cid]={name,role};
   updates['classRosterV3/'+cid+'/'+uid]={name,role};
  }
  if(!Object.keys(updates).length){message('Không thêm: tất cả tài khoản đã có trong lớp.');return;}
  await db.ref().update(updates);
  f.reset();message('Đã thêm '+Object.keys(updates).length/2+' học sinh. Bỏ qua '+duplicate.length+' bản đã có; không đổi quyền hiện tại.');
 });
 bind('sync-roster',async f=>{
  if(!v3||!manager)throw new Error('Chỉ quản trị viên được đồng bộ.');
  const cid=text(f,'cid'), owner=user?.uid;
  const [info,directory,old]=await Promise.all([val('classInfo/'+cid),val('roleByUser'),val('classRosterV3/'+cid)]);
  if(!info)throw new Error('Không tìm thấy lớp.');
  if(owner!==user?.uid)throw new Error('Tài khoản đã thay đổi.');
  const updates={}, roster={};
  for(const [uid,roles] of Object.entries(directory||{})){
   if(roles[cid]){const {name,role}=roles[cid];roster[uid]={name,role};updates['classRosterV3/'+cid+'/'+uid]={name,role};}
  }
  for(const uid of Object.keys(old||{}))if(!roster[uid])updates['classRosterV3/'+cid+'/'+uid]=null;
  if(Object.keys(updates).length)await db.ref().update(updates);
  message('Đã cập nhật danh sách báo cáo: '+Object.values(roster).filter(m=>m.role==='student').length+' học sinh.');
 });
 function deadlineOf(f) {
  const raw=text(f,'deadline'), value=raw?Date.parse(raw+':00+07:00'):0;
  if(!Number.isFinite(value)||(value>0&&(value<=Date.now()||value>=Date.now()+31536000000)))throw new Error('Hạn nộp phải trong tương lai và dưới một năm.');
  return value;
 }
 const formatted = (tag,t,cls) => {
  const el=node(tag,t,cls);
  try { window.renderMathInElement?.(el,{delimiters:[
   {left:'$$',right:'$$',display:true},{left:'$',right:'$',display:false},
   {left:'\\(',right:'\\)',display:false},{left:'\\[',right:'\\]',display:true}
  ],throwOnError:false,trust:false,maxExpand:150,maxSize:20}); } catch { /* readable source if unavailable */ }
  return el;
 };
 const advanced=$('advanced-teach'), sectionsForm=$('sections-form'), quizForm=$('quiz-form');
 const sectionFields=$('section-fields'), target=$('quiz-target'), quizPreview=$('quiz-preview'), quizFile=$('quiz-file');
 let prepared=null, importVersion=0, editLesson=null, reservedSections=new Set();
 function clearPreview() {
  ++importVersion; prepared=null; quizPreview.hidden=true; quizPreview.replaceChildren(); $('publish-quiz').disabled=true;
 }
 function addSection(values=null, locked=false) {
  if(sectionFields.children.length>=12) {message('Tối đa 12 phần cho một bài giảng.',true);return;}
  const group=node('fieldset',null,'lesson-editor');
  const used=new Set([...sectionFields.children].map(x=>x.dataset.sid));
  const sid=values?.sid??Array.from({length:12},(_,i)=>'p'+i).find(x=>!used.has(x)&&!reservedSections.has(x));
  if(!sid){message('Không còn mã phần trong bài này.',true);return;}
  group.dataset.sid=sid;
  const title=node('legend','Phần '+(sectionFields.children.length+1)), remove=btn('Bỏ phần này');
  remove.type='button'; remove.hidden=locked;
  remove.onclick=()=>{
   if(sectionFields.children.length===1) {message('Giữ ít nhất một phần bài giảng.',true);return;}
   group.remove();
   numberSections();
  };
  const up=btn('↑ Lên'), down=btn('↓ Xuống');
  up.type=down.type='button';
  up.onclick=()=>{const prev=group.previousElementSibling;if(prev)prev.before(group);numberSections();};
  down.onclick=()=>{const next=group.nextElementSibling;if(next)next.after(group);numberSections();};
  const actions=node('div',null,'actions');actions.append(up,down,remove);
  group.append(title,formField('input','Tên phần','part-title',{required:true,maxLength:140,value:values?.title??''}),
   formField('textarea','Nội dung (có thể gõ công thức LaTeX)','part-body',{required:true,maxLength:4200,rows:3,value:values?.body??''}),
   formField('input','Liên kết Drive/Docs của phần (không bắt buộc)','part-link',{type:'url',maxLength:420,value:values?.link??''}),actions);
  sectionFields.append(group); numberSections();
 }
 function numberSections(){
  [...sectionFields.children].forEach((f,i)=>{f.querySelector('legend').textContent='Phần '+(i+1);});
 }
 function resetSections(){
  editLesson=null;reservedSections=new Set();sectionsForm.reset();sectionFields.replaceChildren();addSection();
  sectionsForm.querySelector('button[type=submit]').textContent='Đăng bài nhiều phần';
  if($('cancel-edit-lesson'))$('cancel-edit-lesson').remove();
 }
 function startEdit(id,u){
  const ctx=requireTeacher();
  if(!v3||u.by!==ctx.uid)throw new Error('Chỉ người đăng mới sửa bài nhiều phần.');
  resetSections();editLesson={id,ctx,baseBody:u.body,baseTitle:u.title};
  sectionsForm.elements.title.value=u.title;
  sectionsForm.elements.intro.value=u.learning.intro;
  sectionFields.replaceChildren();
  const sections=u.learning.sections.map((sec,i)=>({...sec,sid:edu.anchor(sec,i)}));
  reservedSections=new Set(sections.map(sec=>sec.sid));
  sections.forEach(sec=>addSection(sec,true));
  sectionsForm.querySelector('button[type=submit]').textContent='Lưu thay đổi bài giảng';
  const cancel=btn('Hủy sửa');cancel.id='cancel-edit-lesson';cancel.type='button';cancel.onclick=resetSections;
  sectionsForm.append(cancel);
  advanced.open=true; sectionsForm.scrollIntoView({block:'start'});
 }
 function requireTeacher() {
  if(!edu||!user||!current||profile.role!=='teacher')throw new Error('Chỉ giáo viên được phân công lớp này mới đăng được.');
  return {cid:current, uid:user.uid, version:selVersion};
 }
 function requireSameClass(ctx) {
  if(ctx.uid!==user?.uid||ctx.cid!==current||ctx.version!==selVersion)throw new Error('Đã đổi lớp hoặc tài khoản. Vui lòng kiểm tra lại trước khi đăng.');
 }
 async function addContent(ctx, title, body, kind, deadline=0) {
  requireSameClass(ctx);
  if(!title||title.length>140)throw new Error('Nhập tiêu đề từ 1 đến 140 ký tự.');
  await db.ref('units/'+ctx.cid).push().set({title,body:edu.pack(body),kind,link:'',deadline,by:ctx.uid,createdAt:ts()});
 }
 if (edu) {
  addSection();
  $('add-section').onclick=()=>addSection();
  quizForm.addEventListener('input',clearPreview);
  quizForm.addEventListener('change',clearPreview);
  $('preview-quiz').onclick=()=>run(null,async()=>{
   const ctx=requireTeacher(); clearPreview(); const ticket=importVersion;
   const pasted=text(quizForm,'json'), file=quizFile.files[0];
   if(file&&pasted)throw new Error('Chỉ chọn một cách: tệp JSON hoặc dán JSON.');
   if(file&&file.size>750000)throw new Error('Tệp JSON quá lớn.');
   const periodic=text(quizForm,'mode')==='periodic';
   const imported=edu.quiz(pasted||(file?await file.text():''),periodic?'':target.value,periodic);
   if(ticket!==importVersion)return;
   requireSameClass(ctx);
   const title=text(quizForm,'title')||imported.title;
   if(!title)throw new Error('Nhập tiêu đề đề.');
   edu.pack(imported.content);
   const deadline=deadlineOf(quizForm);
   prepared={ctx,title,content:imported.content,deadline};
   quizPreview.replaceChildren(node('strong',title+' · '+imported.content.questions.length+' câu'),
    ...questionBlocks(imported.content.questions,false));
   quizPreview.hidden=false; $('publish-quiz').disabled=false; message('Đề đã được kiểm tra. Xem trước rồi mới đăng.');
  });
  bind('sections-form',async f=>{
   const ctx=requireTeacher();
   const read=(box,n)=>String(box.querySelector('[name="'+n+'"]').value).trim();
   const content=edu.orderedLesson(text(f,'intro'),[...sectionFields.children].map(box=>({
    title:read(box,'part-title'),body:read(box,'part-body'),link:read(box,'part-link'),sid:box.dataset.sid
   })));
   const title=text(f,'title');
   if(editLesson){
    requireSameClass(editLesson.ctx);
    if(!title||title.length>140)throw new Error('Tiêu đề phải từ 1 đến 140 ký tự.');
    const edit=editLesson, body=edu.pack(content);
    const unitRef=db.ref('units/'+ctx.cid+'/'+edit.id), keepActive=()=>{};
    unitRef.on('value',keepActive);
    try {
     await unitRef.once('value');
     const result=await unitRef.transaction(old=>{
      if(!old||old.body!==edit.baseBody||old.title!==edit.baseTitle)return;
      return {...old,title,body};
     },undefined,false);
     if(!result.committed)throw new Error('Bài giảng đã thay đổi ở phiên khác. Mở lại bài trước khi sửa.');
    } finally { unitRef.off('value',keepActive); }
   } else await addContent(ctx,title,content,'lesson');
   if(ctx.cid===current&&ctx.uid===user?.uid) {
    const edited=!!editLesson;resetSections();
    await refreshUnits(ctx.cid); selectView('lessons'); message(edited?'Đã lưu thay đổi.':'Đã đăng bài giảng nhiều phần.');
   }
  });
  quizForm.addEventListener('submit',async event=>{
   event.preventDefault(); const f=event.currentTarget;
   await run(f,async()=>{
   if(!prepared)throw new Error('Xem trước đề trước khi đăng.');
   const {ctx,title,content,deadline}=prepared;
   await addContent(ctx,title,content,'assignment',deadline);
   if(ctx.cid===current&&ctx.uid===user?.uid) {
    f.reset(); clearPreview(); await refreshUnits(ctx.cid); selectView('exams'); message('Đã giao đề. Đáp án không được công bố.');
   }
   });
   $('publish-quiz').disabled=!prepared;
  });
 }
 function questionBlocks(questions, interactive) {
  const selector=(id,items)=> {
   const sel=node('select'); sel.name=id; sel.required=true; sel.append(node('option','Chọn câu trả lời'));
   sel.firstChild.value='';
   for (const answer of items) {const o=node('option',answer);o.value=answer;sel.append(o);}
   return sel;
  };
  return questions.map((q,i)=>{
   const box=node('fieldset',null,'quiz-question');
   box.append(node('legend','Câu '+(i+1)),formatted('p',q.text,'content-body'));
   if(q.image)box.append(link(q.image,'Mở hình của câu hỏi ↗'));
   if(q.kind==='choice') {
    for(const [j,option] of q.choices.entries()){
     const a=String.fromCharCode(65+j), l=node('label',null,'quiz-option');
     if(interactive){const el=node('input');el.type='radio';el.name='q'+i;el.value=a;el.required=true;l.append(el);}
     l.append(formatted('span',a+'. '+option));box.append(l);
    }
   } else if(q.kind==='tf') {
    for(const [j,statement] of (q.choices??['Chọn Đúng hoặc Sai']).entries()){
     const l=node('label',null,'quiz-option');
     l.append(formatted('span',(q.choices?String.fromCharCode(97+j)+') ':'')+statement));
     if(interactive)l.append(selector('q'+i+'_'+j,['Đúng','Sai']));box.append(l);
    }
   } else if(interactive) {
    box.append(formField(q.kind==='essay'?'textarea':'input','Trả lời','q'+i,
     {required:true,maxLength:q.kind==='essay'?4000:650,...(q.kind==='essay'?{rows:3}:{type:'text'})}));
   } else box.append(node('p',q.kind==='essay'?'Tự luận':'Trả lời ngắn','small'));
   return box;
  });
 }
 function renderLesson(wrap,id,title,data) {
  const head=node('h2',title), item=modules.find(([key])=>key===id)?.[1];
  wrap.replaceChildren(head);
  if(data.intro)wrap.append(formatted('p',data.intro,'content-body'));
  if(v3&&profile.role==='teacher'&&user.uid===item?.by){
   const b=btn('Sửa và sắp xếp các phần');b.type='button';b.onclick=()=>run(null,()=>startEdit(id,item));wrap.append(b);
  }
  for(const [i,sec] of data.sections.entries()){
   const part=node('details',null,'lesson-part'); part.open=i===0;
   const sid=edu.anchor(sec,i);
   part.append(node('summary',(i+1)+'. '+sec.title),formatted('p',sec.body,'content-body'));
   if(sec.link)part.append(link(sec.link,'Mở học liệu của phần ↗'));
   else {
    const last=String(sec.body||'').split('\n').pop();
    if(/^https:\/\/(?:www\.youtube\.com\/watch\?v=|youtu\.be\/|nguyenthanhbinhedu\.online\/quiz-slide\/)[^\s]+$/.test(last)){
     const a=node('a','Mở học liệu của phần ↗','selected-link');a.href=last;a.target='_blank';a.rel='noopener noreferrer';part.append(a)
    }
   }
   for(const [qid,u] of modules) {
    const parent=u.learning?.parent;
    if(parent?.id!==id||(parent.sid??'p'+parent.part)!==sid)continue;
    const b=btn('Kiểm tra nhanh: '+u.title,'entry'); b.type='button';
    b.onclick=()=>run(null,()=>openUnit(qid,u)); part.append(b);
    part.append(quizOutcome(qid));

   }
   if(v3)part.append(partDiscussion(id,sid,part));
   wrap.append(part);
  }
 }
 const pdfForm=$('pdf-form'), pdfPreview=$('pdf-preview');
 let pendingPdf=null;
 function resetPdf(clear=true){
  pendingPdf=null;pdfPreview.hidden=true;pdfPreview.replaceChildren();$('publish-pdf').disabled=true;
  if(clear)pdfForm.reset();
 }
 pdfForm.addEventListener('input',()=>resetPdf(false));
 $('preview-pdf').onclick=()=>run(null,()=>{
  const ctx=requireTeacher();
  const title=text(pdfForm,'title'), config=edu.pdf(text(pdfForm,'url'),text(pdfForm,'directions'));
  const deadline=deadlineOf(pdfForm);
  if(!title)throw new Error('Nhập tên đề PDF.');
  const frame=node('iframe',null,'pdf-embed'); frame.title='Xem trước đề PDF'; frame.loading='lazy'; frame.referrerPolicy='no-referrer';
  const id=config.url.match(/\/file\/d\/([A-Za-z0-9_-]+)/)?.[1]??new URL(config.url).searchParams.get('id');
  frame.src='https://drive.google.com/file/d/'+id+'/preview';
  const field=formField('input','Đã mở đủ trang và kiểm tra quyền xem của lớp','verified',{type:'checkbox',required:true});
  field.querySelector('input').oninput=ev=>{$('publish-pdf').disabled=!ev.target.checked;};
  // Confirmation within the preview does not invalidate the preview itself.
  field.addEventListener('input',ev=>ev.stopPropagation());
  pdfPreview.replaceChildren(node('strong',title),formatted('p',config.directions,'content-body'),
   link(config.url,'Mở toàn bộ đề PDF trên Drive ↗'),frame,field);
  pdfPreview.hidden=false;pendingPdf={ctx,title,config,deadline};message('Mở đề, kiểm tra toàn bộ trang rồi xác nhận trước khi giao.');
 });
 pdfForm.addEventListener('submit',async ev=>{
  ev.preventDefault();
  await run(pdfForm,async()=>{
   if(!pendingPdf||!pdfForm.elements.verified?.checked)throw new Error('Kiểm tra và xác nhận xem trước PDF.');
   const {ctx,title,config,deadline}=pendingPdf;
   await addContent(ctx,title,config,'assignment',deadline);
   if(ctx.uid===user?.uid&&ctx.cid===current){resetPdf();await refreshUnits(ctx.cid);selectView('exams');message('Đã giao đề PDF.');}
  });
  $('publish-pdf').disabled=!pendingPdf||!pdfForm.elements.verified?.checked;
 });
 const courseTabs=$('course-tabs'), reports=$('reports');
 const filename=(s)=>s.replace(/[^A-Za-z0-9_-]+/g,'_').slice(0,64);
 function table(caption,head,rows){
  const sc=node('div',null,'report-scroll'), t=node('table',null,'report-table');
  t.append(node('caption',caption));
  const th=node('thead'), tr=node('tr');
  for(const value of head)tr.append(node('th',value));
  th.append(tr);t.append(th);
  const bd=node('tbody');
  for(const row of rows){const rr=node('tr');for(const value of row){const td=node('td');td.append(value instanceof Node?value:node('span',value??'—'));rr.append(td);}bd.append(rr);}
  t.append(bd);sc.append(t);return sc;
 }
 function exportCsv(name,rows){
  const uri=URL.createObjectURL(new Blob([edu.csv(rows)],{type:'text/csv;charset=utf-8'}));
  const a=node('a');a.href=uri;a.download=filename(name)+'.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(uri),2000);
 }
 function selectView(next) {
  view=next; ++reportVersion;
  courseTabs.hidden=false;
  for(const b of courseTabs.querySelectorAll('[data-view]')){
   const k=b.dataset.view;
   b.hidden=k==='manage'?!manager:['grades','progress'].includes(k)&&profile.role!=='teacher';
   b.setAttribute('aria-pressed',String(k===next));
  }
  const normal=['lessons','exams'].includes(next);
  $('unit-browser').hidden=!normal; reports.hidden=normal;
  $('teach').hidden=!normal||profile.role!=='teacher';
  advanced.hidden=!normal||!edu||profile.role!=='teacher';
  if(normal){renderList();return;}
  if(next==='manage'){
   reports.replaceChildren(node('p','Tạo lớp, phân công giáo viên và quản lý danh sách ở mục Quản trị lớp và thành viên.'));
   if(manager){$('admin').open=true;$('admin').scrollIntoView({block:'start'});}
   return;
  }
  if(profile.role==='teacher')run(null,()=>showReport(next));
 }
 courseTabs.addEventListener('click',ev=>{const b=ev.target.closest('[data-view]');if(b&&!b.hidden)selectView(b.dataset.view);});
 async function showReport(which) {
  const token=reportVersion, ctx=requireTeacher();
  reports.replaceChildren(node('p','Đang tổng hợp dữ liệu lớp…'));
  const exams=modules.filter(([,u])=>u.kind==='assignment');
  if(!exams.length){reports.replaceChildren(node('p','Lớp chưa có bài giao.'));return;}
  const roster = v3 ? await val('classRosterV3/'+ctx.cid).catch(()=>null) : null;
  if(token!==reportVersion||ctx.cid!==current||ctx.uid!==user?.uid)return;
  const rosterStudents=Object.entries(roster||{}).filter(([,p])=>p.role==='student');
  const memberSet=new Set(rosterStudents.map(([uid])=>uid));
  const known = rosterStudents.length>0;
  const cache=new Map(), read=async id=>{
   if(!cache.has(id))cache.set(id,Promise.all([val('submissions/'+ctx.cid+'/'+id),val('reviews/'+ctx.cid+'/'+id)]));
   return cache.get(id);
  };
  const label=(u)=>u.learning?.parent?modules.find(([id])=>u.learning.parent.id===id)?.[1]?.title??'Bài nhiều phần':u.learning?.periodic?'Kiểm tra định kỳ':u.learning?.type==='pdf'?'Đề PDF':'Bài tập/kiểm tra nhanh';
  const makeSelect=()=>{const el=node('select');for(const [id,u] of exams)el.add(new Option(u.title,id));return el;};
  const stack=node('section'), note=node('p',known?'Tỷ lệ dựa trên danh sách học sinh đã đồng bộ của lớp.':'Chưa có danh sách đã đồng bộ: không tính tỷ lệ hoàn thành. Vẫn xem số bài nộp và điểm đã chấm.','small');
  const select=makeSelect(), one=node('label',which==='grades'?'Chọn bài cần chấm và xuất điểm':'Lần 1');one.append(select);
  reports.replaceChildren(node('h2',which==='grades'?'Chấm bài và xuất điểm':'Bổ trợ và đối chiếu tiến bộ'),note,one,stack);
  if(which==='grades'){
   let seq=0;
   const render=async()=>{
    const n=++seq,id=select.value,u=exams.find(([key])=>id===key)[1];stack.replaceChildren(node('p','Đang tải bài nộp…'));
    const [sub,grades]=await read(id);
    if(n!==seq||token!==reportVersion)return;
    const who=new Map(rosterStudents.map(([uid,p])=>[uid,p.name]));
    for(const [uid,entry] of Object.entries(sub||{}))if(!who.has(uid))who.set(uid,entry.name);
    const rows=[...who.entries()].sort((a,b)=>a[1].localeCompare(b[1],'vi')).map(([uid,name])=>[
     name,sub?.[uid]?'Đã nộp':'Chưa nộp',grades?.[uid]?.score??null,sub?.[uid]?.receipt??'',grades?.[uid]?.note??''
    ]);
    const heads=['Họ tên','Tình trạng','Điểm /10','Biên nhận','Nhận xét riêng'];
    const gradeBtn=btn('Mở bài nộp để chấm','primary'), download=btn('Tải CSV (mở bằng Excel)');
    gradeBtn.onclick=()=>run(null,async()=>{selectView('exams'); await openUnit(id,u);});
    download.onclick=()=>{if(token===reportVersion&&ctx.cid===current&&ctx.uid===user?.uid)exportCsv(ctx.cid+'_'+id,[heads,...rows]);};
    stack.replaceChildren(gradeBtn,download,table(u.title,heads.slice(0,4),rows.map(row=>row.slice(0,4))),node('p','Tệp CSV có nhận xét riêng. Chỉ lưu và chuyển trong phạm vi được phép.','small'));
    // Table omits private comment text; the individual review and authorized export retain it.

   };
   select.onchange=()=>run(null,render); await render(); return;
  }
  const select2=makeSelect(), two=node('label','Lần 2');two.append(select2);
  if(exams.length>1)select.selectedIndex=1;
  reports.insertBefore(two,stack);
  const compute=btn('Đối chiếu hai bài','primary');reports.insertBefore(compute,stack);
  const overview=node('details');overview.append(node('summary','Thống kê theo bài và chủ đề đang hiển thị'));
  reports.append(overview);
  let seq=0;
  const compare=async()=>{
   const n=++seq;
   if(select.value===select2.value){stack.replaceChildren(node('p','Chọn hai bài khác nhau để đối chiếu.'));return;}
   const [[a,b],[c,d]]=await Promise.all([read(select.value),read(select2.value)]);
   if(n!==seq||token!==reportVersion)return;
   const ids=Object.keys(b||{}).filter(uid=>Number.isFinite(b[uid]?.score)&&Number.isFinite(d?.[uid]?.score)&&(!known||memberSet.has(uid)));
   const mean=(o)=>ids.reduce((z,uid)=>z+o[uid].score,0)/ids.length;
   const rows=ids.map(uid=>[c?.[uid]?.name??a?.[uid]?.name??'Học sinh',b[uid].score,d[uid].score,(d[uid].score-b[uid].score).toFixed(2),
    d[uid].score<b[uid].score?'Cần xem lại nội dung':'']);
   stack.replaceChildren(node('p',ids.length?'Có '+ids.length+' học sinh có điểm ở cả hai bài. Trung bình: '+mean(b).toFixed(2)+' → '+mean(d).toFixed(2)+'.':'Chưa có học sinh được chấm ở cả hai bài.'),
    node('p','Chỉ so sánh khi hai bài có nội dung và mức độ tương đương. Không tính học sinh thiếu một trong hai điểm.','small'),
    ...(rows.length?[table('Các cặp điểm',['Học sinh','Lần 1','Lần 2','Chênh lệch','Gợi ý'],rows)]:[]));
  };
  compute.onclick=()=>run(null,compare);
  let loaded=false;
  overview.ontoggle=()=>{if(!overview.open||loaded)return;run(null,async()=>{
   const data=[];
   for(const [id,u] of exams.slice(0,30)){
    if(token!==reportVersion)return;
    const [a,b]=await read(id), ids=Object.keys(a||{}).filter(uid=>!known||memberSet.has(uid));
    const scores=ids.map(uid=>b?.[uid]?.score).filter(Number.isFinite);
    data.push([label(u),u.title,ids.length,known?(100*ids.length/rosterStudents.length).toFixed(1)+'%':'—',scores.length,scores.length?(scores.reduce((s,n)=>s+n,0)/scores.length).toFixed(2):'—']);
   }
   if(token!==reportVersion)return;
   loaded=true;overview.append(table('Tối đa 30 bài gần đây',['Chủ đề','Bài','Đã nộp','Tỷ lệ','Đã chấm','Điểm TB'],data));
  });};
  await compare();
 }
 function quizOutcome(qid) {
  const target=node('p','Đang đọc kết quả…','small'), cid=current,uid=user.uid,ver=selVersion;
  if(profile.role==='teacher'){
   val('submissions/'+cid+'/'+qid).then(a=>{if(ver===selVersion)target.textContent='Đã nộp: '+Object.keys(a||{}).length;}).catch(()=>{target.textContent='Chưa đọc được kết quả.';});
  }else{
   Promise.all([val('submissions/'+cid+'/'+qid+'/'+uid),val('reviews/'+cid+'/'+qid+'/'+uid)]).then(([a,b])=>{
    if(ver===selVersion)target.textContent=b?'Điểm của em: '+b.score+'/10 · '+b.note:a?'Đã nộp · Biên nhận '+a.receipt:'Chưa nộp.';
   }).catch(()=>{target.textContent='Chưa đọc được kết quả.';});
  }
  return target;
 }
 const media=window.WebttsDiscussionMedia;
 function discussionInput(f,input) {
  const preview=node('div',null,'discussion-preview');
  preview.setAttribute('aria-label','Xem trước công thức');preview.hidden=true;
  const chooser=formField('input','Chọn ảnh hoặc dán vào ô ý kiến','photo',{type:'file',accept:'image/png,image/jpeg,image/webp'});
  const imageSlot=node('div',null,'discussion-preview'), status=node('p','','small');
  status.setAttribute('aria-live','polite'); imageSlot.hidden=true;
  const remove=btn('Bỏ ảnh');remove.type='button';remove.hidden=true;
  let data='',version=0,busy=false;
  const clear=()=>{++version;data='';busy=false;imageSlot.replaceChildren();imageSlot.hidden=true;remove.hidden=true;status.textContent='';f.elements.photo.value='';};
  const accept=async file=>{
   clear();const turn=version;busy=true;status.textContent='Đang nén ảnh…';
   try{
    const result=await media.encode(file);if(turn!==version)return;
    data=result;imageSlot.append(media.image(result,'Ảnh sẽ gửi'));imageSlot.hidden=false;remove.hidden=false;
    status.textContent='Ảnh chỉ hiển thị trong lớp. Không gửi thông tin riêng hoặc đáp án.';
   }catch(e){if(turn===version)status.textContent=e.message;}
   finally{if(turn===version)busy=false;}
  };
  remove.onclick=clear;
  f.append(preview,chooser,imageSlot,remove,status);
  const refresh=media.bindPreview(input,preview);
  f.elements.photo.onchange=e=>{if(e.target.files?.[0])accept(e.target.files[0]);};
  media.pasteImage(input,accept);f.addEventListener('reset',()=>{clear();refresh();});
  return ()=>{if(busy)throw Error('Chờ ảnh xử lý xong.');return data;};
 }
 function discussionAttachments(el,p) {
  const img=media?.image(p.image);if(img)el.append(img);
  if(p.link)el.append(link(p.link,'Mở tài liệu đính kèm ↗'));
 }
 function partDiscussion(id,sid,details){
  const box=node('section',null,'part-discussion'), heading=node('h4','Thảo luận phần này');
  const cid=current, uid=user.uid, ver=selVersion, name=profile.name, teacher=profile.role==='teacher';
  const path='partPostsV3/'+cid+'/'+id+'/'+sid, pinPath='partPinsV3/'+cid+'/'+id+'/'+sid;
  const displayed=node('div'), prompt=node('p','','small'), f=node('form');
  let replyTo='', loaded=false;
  const cancel=btn('Hủy trả lời');cancel.type='button';cancel.hidden=true;
  cancel.onclick=()=>{replyTo='';prompt.textContent='';cancel.hidden=true;};
  f.append(prompt,formField('textarea','Ý kiến (gõ công thức giữa hai dấu $)','text',{rows:3,maxLength:1500}));
  const imageValue=discussionInput(f,f.elements.text);
  f.append(formField('input','Link Drive của PDF, Word, slide hoặc tài liệu khác','link',{type:'url',maxLength:420}),cancel,btn('Gửi thảo luận','primary'));
  async function load(){
   if(ver!==selVersion)return;
   const [posts,pins]=await Promise.all([db.ref(path).orderByChild('at').limitToLast(60).get().then(r=>r.val()),val(pinPath)]);
   if(ver!==selVersion)return;
   const all=Object.entries(posts||{}).sort((a,b)=>a[1].at-b[1].at);
   const roots=all.filter(([,o])=>!o.replyTo).sort((a,b)=>Number(pins?.[b[0]]===true)-Number(pins?.[a[0]]===true)||a[1].at-b[1].at);
   const card=(ref,p,child)=>{
    const el=node('div',null,child?'note comment-reply':'note'), actions=node('div',null,'actions post-actions');
    el.append(node('strong',(pins?.[ref]===true?'Ghim · ':'')+p.name),node('small',time(p.at)),formatted('p',p.text,'content-body'));
    discussionAttachments(el,p);
    if(p.link){
     const id=p.link.match(/^https:\/\/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]+)\//)?.[1];
     if(id){
      const toggle=btn('Xem tệp trong thảo luận');toggle.type='button';
      toggle.onclick=()=>{
       const prior=el.querySelector('iframe');
       if(prior){prior.remove();toggle.textContent='Xem tệp trong thảo luận';return;}
       const frame=node('iframe',null,'pdf-embed');frame.title='Ảnh hoặc tài liệu đính kèm từ Drive';frame.loading='lazy';frame.referrerPolicy='no-referrer';
       frame.src='https://drive.google.com/file/d/'+id+'/preview';el.append(frame);
       toggle.textContent='Đóng xem trước';
      };actions.append(toggle);
     }
    }
    if(!child){
     const b=btn('Trả lời');b.type='button';b.onclick=()=>{replyTo=ref;prompt.textContent='Trả lời '+p.name;cancel.hidden=false;f.elements.text.focus();};actions.append(b);
     if(teacher){const pin=btn(pins?.[ref]?'Bỏ ghim':'Ghim');pin.type='button';pin.onclick=()=>run(null,async()=>{
      if(ver!==selVersion)return;const refPin=db.ref(pinPath+'/'+ref); if(pins?.[ref])await refPin.remove();else await refPin.set(true);await load();
     });actions.append(pin);}
    }
    el.append(actions);return el;
   };
   displayed.replaceChildren(...roots.flatMap(([key,p])=>[card(key,p,false),...all.filter(([,q])=>q.replyTo===key).map(([rid,q])=>card(rid,q,true))]),
    ...all.filter(([,q])=>q.replyTo&&!posts?.[q.replyTo]).map(([rid,q])=>card(rid,q,true)));
   if(!all.length)displayed.append(node('p','Chưa có ý kiến.','small'));
  }
  f.onsubmit=ev=>{ev.preventDefault();run(f,async()=>{
   if(ver!==selVersion)return;
   const note=text(f,'text'), file=drive(text(f,'link'));
   const image=imageValue();
   if(!note&&!file&&!image)throw new Error('Nhập ý kiến hoặc đính kèm ảnh/tài liệu.');
   await db.ref(path).push({by:uid,name,text:note,link:file,replyTo,at:ts(),...(image?{image}:{})}); f.reset();cancel.onclick();await load();
  });};
  box.append(heading,displayed,f);
  const start=()=>{if(!details.open||loaded)return;loaded=true;load().catch(e=>{loaded=false;displayed.textContent=fail(e);});};
  details.addEventListener('toggle',start);if(details.open)start();
  return box;
 }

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
  await refreshUnits(id); selectView(kind==='assignment'?'exams':'lessons'); message('Đã đăng vào '+profile.title+'.');
 });
 async function loadClass(id) {
  const ver=++selVersion; if(!assignments[id]) return;
  current=id; profile=assignments[id]; modules=[]; openId='';
  $('classroom').hidden=false; $('teach').hidden=profile.role!=='teacher';
  advanced.hidden=!edu||profile.role!=='teacher'; quizForm.reset(); clearPreview();
  if(edu)resetSections(); resetPdf(); selectView('lessons');
  $('class-heading').replaceChildren(node('h2',profile.title+' · '+profile.year));
  $('units').replaceChildren(node('p','Đang tải bài…')); $('content').replaceChildren(node('p','Chọn một bài để xem.'));
  $('find').value=''; await refreshUnits(id);
  if (ver===selVersion) message('');
 }
 async function refreshUnits(cid){
  const obj=(await db.ref('units/'+cid).orderByChild('createdAt').limitToLast(100).get()).val();
  if(cid!==current) return;
  modules=Object.entries(obj||{}).map(([key,u])=>[key,{...u,learning:edu?.unpack(u.body)}]).sort((a,b)=>b[1].createdAt-a[1].createdAt);
  const selected=target.value;
  target.replaceChildren(new Option('Đề riêng của lớp',''));
  for(const [id,u] of modules)if(u.learning?.type==='sections')for(const [i,sec] of u.learning.sections.entries())
   target.add(new Option(u.title+' → '+sec.title,id+':'+edu.anchor(sec,i)));
  if([...target.options].some(o=>o.value===selected))target.value=selected;
  renderList();
 }
 $('find').addEventListener('input',renderList);
 function renderList(){
  const matches=modules.filter(([,u])=>(view==='exams'?u.kind==='assignment':u.kind==='lesson')&&fold(u.title).includes(fold($('find').value.trim())));
  $('units').replaceChildren(...matches.map(([id,u])=>{
   const label=u.learning?.periodic?'Đề định kỳ: ':u.learning?.type==='pdf'?'Đề PDF: ':u.learning?.type==='quiz'?'Kiểm tra nhanh: ':u.learning?.type==='sections'?'Bài nhiều phần: ':u.kind==='lesson'?'Bài giảng: ':'Bài tập: ';
   const b=btn(label+u.title,'entry');
   if(id===openId)b.setAttribute('aria-current','true');
   b.onclick=()=>run(null,()=>openUnit(id,u)); return b;
  }));
  if(!matches.length)$('units').append(node('p',modules.length?'Không tìm thấy bài phù hợp.':'Lớp chưa có bài được đăng.','small'));
 }
 async function openUnit(id,u) {
  const cid=current, ver=++selVersion, displayName=profile.name; openId=id; renderList();
  const wrap=$('content'), teacher=profile.role==='teacher', uid=user.uid;
  const p='discussion/'+cid+'/'+id, sub='submissions/'+cid+'/'+id, rev='reviews/'+cid+'/'+id;
  const learning=u.learning, questions=learning?.type==='quiz'?learning.questions:null;
  if(learning?.type==='sections')renderLesson(wrap,id,u.title,learning);
  else if(questions){
   wrap.replaceChildren(node('h2',u.title),node('p',questions.length+' câu · Nộp một lần · Giáo viên chấm và phản hồi riêng.','small'));
   const parent=learning.parent&&modules.find(([key])=>key===learning.parent.id);
   if(parent){const back=btn('Về bài giảng');back.type='button';back.onclick=()=>run(null,async()=>{selectView('lessons');await openUnit(...parent);});wrap.append(back);}
   if(teacher)wrap.append(...questionBlocks(questions,false));
  } else if(learning?.type==='pdf'){
   wrap.replaceChildren(node('h2',u.title),formatted('p',learning.directions,'content-body'),link(learning.url,'Mở đề PDF trên Drive ↗'));
  } else wrap.replaceChildren(node('h2',u.title),node('p',u.body,'content-body'),link(u.link,'Mở tài liệu Google Drive ↗'));
  if(u.kind==='assignment') wrap.append(node('p','Hạn nộp: '+time(u.deadline),'small'));
  const work=node('div',null,'separator'), discussion=node('div',null,'separator');
  if(u.kind==='assignment') {wrap.append(work); work.append(node('p','Đang đọc tình trạng bài nộp…'));}
  wrap.append(discussion);
  const chatLoad=async () => {
   const o=(await db.ref(p).orderByChild('at').limitToLast(35).get()).val();
   if(ver!==selVersion)return;
   const h=node('h3','Thảo luận chung của lớp'), f=node('form');
   const post=btn('Gửi ý kiến','primary'); post.type='submit';
   f.append(formField('textarea','Viết ý kiến (gõ công thức giữa hai dấu $)','comment',{maxLength:1500,rows:3}));
   const imageValue=discussionInput(f,f.elements.comment);
   f.append(formField('input','Link Drive của PDF, Word, slide hoặc tài liệu khác','link',{type:'url',maxLength:420}),post);
   f.onsubmit=e=>{e.preventDefault();run(f,async()=>{
    if(ver!==selVersion)return;
    const note=text(f,'comment'), image=imageValue(), file=drive(text(f,'link'));
    if(!note&&!file&&!image)throw new Error('Nhập ý kiến hoặc đính kèm ảnh/tài liệu.');
    await db.ref(p).push({by:uid,name:displayName,text:note,at:ts(),...(image?{image}:{}),...(file?{link:file}:{})});
    await chatLoad(); message('Đã gửi ý kiến cho lớp.');
   });};
   discussion.replaceChildren(h,...Object.values(o||{}).sort((a,b)=>a.at-b.at).map(q=>{
    const x=node('div',null,'note'); x.append(node('strong',q.name),formatted('p',q.text,'content-body'),node('small',time(q.at)));discussionAttachments(x,q);return x;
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
    const f=node('form');
    if(questions)f.append(...questionBlocks(questions,true),node('p','Kiểm tra lại các câu trả lời trước khi nộp. Bài đã nộp không sửa được.','small'),btn('Nộp kiểm tra nhanh','primary'));
    else f.append(formField('textarea','Bài làm (hoặc điền liên kết bên dưới)','text',{maxLength:12000,rows:4}),
     formField('input','Liên kết bài làm Google Drive (nếu có)','link',{type:'url',maxLength:420}), node('p','Chỉ nộp một lần. Hãy kiểm tra giáo viên có quyền mở tệp.','small'),btn('Nộp bài','primary'));
    f.onsubmit=e=>{e.preventDefault();run(f,async()=>{
     if(ver!==selVersion)return;
     const values=new FormData(f);
     const answer=questions?edu.answerText(questions,n=>values.get(n)):text(f,'text');
     const url=questions?'':drive(text(f,'link'));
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

;(()=>{
 const home='https://hoclieu-tts-binh.khakigoat129.chatgpt.site',target='teacher',parentWin=window.opener
 if(!parentWin||new URLSearchParams(location.search).get('from')!=='ntb-hub')return
 const ready=()=>{return user&&profile.role==='teacher'&&current&&edu?profile.title+' · '+current+' · '+(profile.name||'Giáo viên'):''}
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
 
 const ctx=requireTeacher()
 const isDrive=/^https:\/\/(drive|docs)\.google\.com\//.test(x.url)
 const content=edu.orderedLesson('',[{title:x.title,body:x.description||x.title,link:isDrive?x.url:''}])
 if(!isDrive)content.sections[0].body+='\n'+x.url
 if(modules.some(([,v])=>v.title===x.title))throw Error('Đã có bài cùng tên trong lớp.')
 if(dry)return done(true,'Bài giảng hợp lệ')
 await addContent(ctx,x.title,content,'lesson')
 done(true,'Đã đăng bài giảng')
 if(current===ctx.cid)refreshUnits(current).catch(()=>{})

 }catch(err){done(false,err.message||'Không gửi được. Kiểm tra trang đích.')}finally{busy=false}
 }
 window.addEventListener('message',respond);ping()
})()

})();