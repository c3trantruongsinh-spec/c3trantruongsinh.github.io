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
 const edu=window.WebttsLearningContent;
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
 let prepared=null, importVersion=0;
 function clearPreview() {
  ++importVersion; prepared=null; quizPreview.hidden=true; quizPreview.replaceChildren(); $('publish-quiz').disabled=true;
 }
 function addSection() {
  if(sectionFields.children.length>=12) {message('Tối đa 12 phần cho một bài giảng.',true);return;}
  const group=node('fieldset',null,'lesson-editor');
  const title=node('legend','Phần '+(sectionFields.children.length+1)), remove=btn('Bỏ phần này');
  remove.type='button';
  remove.onclick=()=>{
   if(sectionFields.children.length===1) {message('Giữ ít nhất một phần bài giảng.',true);return;}
   group.remove();
   [...sectionFields.children].forEach((f,i)=>{f.querySelector('legend').textContent='Phần '+(i+1);});
  };
  group.append(title,formField('input','Tên phần','part-title',{required:true,maxLength:140}),
   formField('textarea','Nội dung (có thể gõ công thức LaTeX)','part-body',{required:true,maxLength:4200,rows:3}),
   formField('input','Liên kết Drive/Docs của phần (không bắt buộc)','part-link',{type:'url',maxLength:420}),remove);
  sectionFields.append(group);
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
  $('add-section').onclick=addSection;
  quizForm.addEventListener('input',clearPreview);
  quizForm.addEventListener('change',clearPreview);
  $('preview-quiz').onclick=()=>run(null,async()=>{
   const ctx=requireTeacher(); clearPreview(); const ticket=importVersion;
   const pasted=text(quizForm,'json'), file=quizFile.files[0];
   if(file&&pasted)throw new Error('Chỉ chọn một cách: tệp JSON hoặc dán JSON.');
   if(file&&file.size>750000)throw new Error('Tệp JSON quá lớn.');
   const imported=edu.quiz(pasted||(file?await file.text():''),target.value);
   if(ticket!==importVersion)return;
   requireSameClass(ctx);
   const title=text(quizForm,'title')||imported.title;
   if(!title)throw new Error('Nhập tiêu đề đề.');
   edu.pack(imported.content);
   const deadlineRaw=text(quizForm,'deadline'), deadline=deadlineRaw?Date.parse(deadlineRaw+':00+07:00'):0;
   if(!Number.isFinite(deadline)||(deadline>0&&deadline<=Date.now()))throw new Error('Hạn nộp phải là một thời điểm trong tương lai.');
   prepared={ctx,title,content:imported.content,deadline};
   quizPreview.replaceChildren(node('strong',title+' · '+imported.content.questions.length+' câu'),
    ...questionBlocks(imported.content.questions,false));
   quizPreview.hidden=false; $('publish-quiz').disabled=false; message('Đề đã được kiểm tra. Xem trước rồi mới đăng.');
  });
  bind('sections-form',async f=>{
   const ctx=requireTeacher();
   const read=(box,n)=>String(box.querySelector('[name="'+n+'"]').value).trim();
   const content=edu.lesson(text(f,'intro'),[...sectionFields.children].map(box=>({
    title:read(box,'part-title'),body:read(box,'part-body'),link:read(box,'part-link')
   })));
   await addContent(ctx,text(f,'title'),content,'lesson');
   if(ctx.cid===current&&ctx.uid===user?.uid) {
    f.reset(); sectionFields.replaceChildren(); addSection();
    await refreshUnits(ctx.cid); message('Đã đăng bài giảng nhiều phần.');
   }
  });
  quizForm.addEventListener('submit',async event=>{
   event.preventDefault(); const f=event.currentTarget;
   await run(f,async()=>{
   if(!prepared)throw new Error('Xem trước đề trước khi đăng.');
   const {ctx,title,content,deadline}=prepared;
   await addContent(ctx,title,content,'assignment',deadline);
   if(ctx.cid===current&&ctx.uid===user?.uid) {
    f.reset(); clearPreview(); await refreshUnits(ctx.cid); message('Đã đăng kiểm tra nhanh. Đáp án không được công bố.');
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
  const head=node('h2',title);
  wrap.replaceChildren(head);
  if(data.intro)wrap.append(formatted('p',data.intro,'content-body'));
  for(const [i,sec] of data.sections.entries()){
   const part=node('details',null,'lesson-part'); part.open=i===0;
   part.append(node('summary',(i+1)+'. '+sec.title),formatted('p',sec.body,'content-body'));
   if(sec.link)part.append(link(sec.link,'Mở học liệu của phần ↗'));
   for(const [qid,u] of modules) {
    const parent=u.learning?.parent;
    if(parent?.id!==id||parent.part!==i)continue;
    const b=btn('Kiểm tra nhanh: '+u.title,'entry'); b.type='button';
    b.onclick=()=>run(null,()=>openUnit(qid,u)); part.append(b);
   }
   wrap.append(part);
  }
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
  await refreshUnits(id); message('Đã đăng vào '+profile.title+'.');
 });
 async function loadClass(id) {
  const ver=++selVersion; if(!assignments[id]) return;
  current=id; profile=assignments[id]; modules=[]; openId='';
  $('classroom').hidden=false; $('teach').hidden=profile.role!=='teacher';
  advanced.hidden=!edu||profile.role!=='teacher'; quizForm.reset(); clearPreview();
  if(edu){ sectionsForm.reset(); sectionFields.replaceChildren(); addSection(); }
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
   target.add(new Option(u.title+' → '+sec.title,id+':'+i));
  if([...target.options].some(o=>o.value===selected))target.value=selected;
  renderList();
 }
 $('find').addEventListener('input',renderList);
 function renderList(){
  const matches=modules.filter(([,u])=>fold(u.title).includes(fold($('find').value.trim())));
  $('units').replaceChildren(...matches.map(([id,u])=>{
   const label=u.learning?.type==='quiz'?'Kiểm tra nhanh: ':u.learning?.type==='sections'?'Bài nhiều phần: ':u.kind==='lesson'?'Bài giảng: ':'Bài tập: ';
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
   if(teacher)wrap.append(...questionBlocks(questions,false));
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
})();
