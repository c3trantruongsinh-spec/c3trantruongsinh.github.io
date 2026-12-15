import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { ref, get, set, remove, serverTimestamp } from 'firebase/database';
const projectId = 'demo-webtts-lms';
let env;
let db = {};
const snap = (actor, path) => get(ref(db[actor],path));
const put = (actor, path, data) => set(ref(db[actor],path),data);
const rm = (actor, path) => remove(ref(db[actor],path));
const detail={name:'Lớp thử',year:'2026-2027',active:true};
const base = {title:'Bài tập mẫu',body:'Nộp một đoạn văn',link:'https://drive.google.com/file/d/example/view',kind:'assignment',by:'teacher',deadline:0};
const attempt = (name='Em Một') => ({name,text:'Bài làm',link:'',at:serverTimestamp(),receipt:'EFD00123456789AB'});
before(async()=>{
 env=await initializeTestEnvironment({projectId,database:{host:'127.0.0.1',port:9207,rules:readFileSync(new URL('./database.rules.json',import.meta.url),'utf8')}});
 for(const id of ['admin','teacher','student1','student2','other','unassigned']) db[id]=env.authenticatedContext(id).database();
 db.guest=env.unauthenticatedContext().database();
 await env.withSecurityRulesDisabled(async x=>{
  await set(ref(x.database()),{platformAdmins:{admin:true},classInfo:{A:detail,B:detail},
   roleByUser:{teacher:{A:{role:'teacher',name:'Giáo viên thử'}},student1:{A:{role:'student',name:'Em Một'}},student2:{A:{role:'student',name:'Em Hai'}},other:{B:{role:'student',name:'Lớp khác'}}}});
 });
});
after(async()=>{await env?.cleanup();});
test('private root, signed-out/unassigned blocked, and membership is per UID',async()=>{
 for(const a of ['guest','unassigned','other'])await assertFails(snap(a,'units/A'));
 await assertFails(snap('student1','/'));
 await assertFails(snap('student1','roleByUser/student2'));
 await assertSucceeds(snap('student1','roleByUser/student1'));
 await assertFails(put('student1','roleByUser/student1/A',{role:'teacher',name:'Em Một'}));
 await assertFails(put('teacher','classInfo/C',detail));
 await assertSucceeds(put('admin','classInfo/C',detail));
 await assertSucceeds(put('admin','roleByUser/unassigned/C',{role:'student',name:'Mới'}));
 await assertSucceeds(snap('unassigned','classInfo/C'));
});
test('teacher publishes lesson and assignment; no active HTML, extra fields or student publishing',async()=>{
 await assertFails(put('student1','units/A/a1',{...base,by:'student1',createdAt:serverTimestamp()}));
 await assertFails(put('teacher','units/A/a1',{...base,answers:'private',createdAt:serverTimestamp()}));
 await assertFails(put('teacher','units/A/a1',{...base,link:'https://evil.invalid/anything',createdAt:serverTimestamp()}));
 await assertSucceeds(put('teacher','units/A/a1',{...base,createdAt:serverTimestamp()}));
 await assertSucceeds(put('teacher','units/A/lesson',{...base,kind:'lesson',createdAt:serverTimestamp()}));
 assert.equal((await assertSucceeds(snap('student1','units/A/a1'))).val().kind,'assignment');
 await assertFails(rm('teacher','units/A/a1'));
});
test('only own receipt, one write, and submission requires an open assignment',async()=>{
 await assertFails(put('student1','submissions/A/a1/student2',attempt()));
 await assertFails(put('student1','submissions/A/lesson/student1',attempt()));
 await assertFails(put('student1','submissions/A/missing/student1',attempt()));
 await assertFails(put('student1','submissions/A/a1/student1',attempt('Giả danh')));
 await assertFails(put('student1','submissions/A/a1/student1',{...attempt(),link:'https://drive.google.com.attacker.invalid/p'}));
 await assertSucceeds(put('student1','submissions/A/a1/student1',attempt()));
 await assertFails(put('student1','submissions/A/a1/student1',attempt()));
 await assertFails(rm('student1','submissions/A/a1/student1'));
 await assertFails(snap('student2','submissions/A/a1/student1'));
 await assertFails(snap('student1','submissions/A/a1'));
 assert.equal((await assertSucceeds(snap('student1','submissions/A/a1/student1'))).val().receipt,'EFD00123456789AB');
 assert.equal((await assertSucceeds(snap('teacher','submissions/A/a1'))).size,1);
 await env.withSecurityRulesDisabled(async x=>{
  await set(ref(x.database(),'units/A/late'),{...base,createdAt:Date.now()-2000,deadline:Date.now()-1000});
 });
 await assertFails(put('student2','submissions/A/late/student2',attempt('Em Hai')));
});
test('feedback is validated and private to owning student and teacher',async()=>{
 const r={score:9.5,note:'Tốt',by:'teacher',at:serverTimestamp()};
 await assertFails(put('student1','reviews/A/a1/student1',{...r,by:'student1'}));
 await assertFails(put('teacher','reviews/A/a1/student1',{...r,score:11}));
 await assertFails(put('teacher','reviews/A/a1/student2',r));
 await assertSucceeds(put('teacher','reviews/A/a1/student1',r));
 await assertFails(snap('student2','reviews/A/a1/student1'));
 assert.equal((await assertSucceeds(snap('student1','reviews/A/a1/student1'))).val().score,9.5);
});
test('discussion verifies author and class; closing class and removing membership take effect',async()=>{
 const message={text:'Em đã đọc bài',name:'Em Hai',by:'student2',at:serverTimestamp()};
 await assertFails(put('student1','discussion/A/a1/p1',message));
 await assertFails(put('student2','discussion/A/missing/p1',message));
 await assertFails(put('other','discussion/A/a1/p1',message));
 await assertSucceeds(put('student2','discussion/A/a1/p1',message));
 await assertSucceeds(snap('student1','discussion/A/a1'));
 await assertSucceeds(put('admin','classInfo/A',{...detail,active:false}));
 await assertFails(snap('student1','submissions/A/a1/student1'));
 await assertFails(snap('teacher','submissions/A/a1'));
 await assertSucceeds(put('admin','classInfo/A',detail));
 await assertSucceeds(rm('admin','roleByUser/student1/A'));
 await assertFails(snap('student1','reviews/A/a1/student1'));
});

test('structured lessons and quick quizzes retain existing class and submission rules',async()=>{
 const {default:edu}=await import('../lop-hoc-so/learning-content.js');
 const raw=readFileSync(new URL('./examples/kiem-tra-nhanh-mau.json',import.meta.url),'utf8');
 const parts=edu.pack(edu.lesson('Mở bài',[{title:'Lý thuyết',body:'Hàm số',link:''},{title:'Bài tập',body:'Tính x',link:''}]));
 const q=edu.quiz(raw,'multi:1').content;
 const body=edu.pack(q);
 assert.ok(!/"answer"|"key"|"explanation"/.test(body));
 await assertSucceeds(put('teacher','units/A/multi',{...base,kind:'lesson',body:parts,link:'',createdAt:serverTimestamp()}));
 await assertSucceeds(put('teacher','units/A/quick',{...base,body,link:'',createdAt:serverTimestamp()}));
 await assertFails(put('student2','units/A/otherquiz',{...base,by:'student2',body,createdAt:serverTimestamp()}));
 assert.equal(edu.unpack((await assertSucceeds(snap('student2','units/A/multi'))).val().body).sections.length,2);
 await assertFails(snap('other','units/A/quick'));
 await assertFails(put('student2','submissions/A/multi/student2',attempt('Em Hai')));
 await assertSucceeds(put('student2','submissions/A/quick/student2',{...attempt('Em Hai'),text:'Câu 1: C'}));
 await assertFails(put('student2','submissions/A/quick/student2',attempt('Em Hai')));
 await assertFails(snap('student1','submissions/A/quick/student2'));
 await assertSucceeds(put('teacher','reviews/A/quick/student2',{score:9,note:'Khá',by:'teacher',at:serverTimestamp()}));
 assert.equal((await assertSucceeds(snap('student2','reviews/A/quick/student2'))).val().score,9);
});

test('V3 optional lesson editing, roster access, part replies and teacher pins remain scoped',async()=>{
 const {default:edu}=await import('../lop-hoc-so/learning-content.js');
 const body=edu.pack(edu.orderedLesson('',[{sid:'p0',title:'Lý thuyết',body:'Giới thiệu',link:''},{sid:'p1',title:'Vận dụng',body:'Bài tập',link:''}]));
 const getRootData=async()=>{
  await env.withSecurityRulesDisabled(async x=>{
   await set(ref(x.database(),'lmsV3'),true);
   await set(ref(x.database(),'roleByUser/student1/A'),{role:'student',name:'Em Một'});
  });
 };
 await assertFails(put('teacher','lmsV3',true));
 await getRootData();
 await assertSucceeds(put('teacher','units/A/structured',{...base,kind:'lesson',body,link:'',createdAt:serverTimestamp()}));
 const saved=(await snap('teacher','units/A/structured')).val();
 await assertSucceeds(put('teacher','units/A/structured',{...saved,title:'Tiêu đề đã sửa'}));
 await assertFails(put('teacher','units/A/structured',{...saved,kind:'assignment'}));
 await assertFails(put('teacher','units/A/structured',{...saved,createdAt:serverTimestamp()}));
 await assertFails(put('teacher','units/A/a1',{...(await snap('teacher','units/A/a1')).val(),title:'Đổi đề đã giao'}));
 await assertSucceeds(put('admin','classRosterV3/A/student1',{role:'student',name:'Em Một'}));
 await assertSucceeds(snap('teacher','classRosterV3/A'));
 await assertFails(snap('student1','classRosterV3/A'));
 await assertFails(snap('other','classRosterV3/A'));
 await assertFails(put('teacher','classRosterV3/A/student1',{role:'teacher',name:'Em Một'}));
 const thread='partPostsV3/A/structured/p0', pin='partPinsV3/A/structured/p0';
 const comment={by:'student1',name:'Em Một',text:'Dùng $x$.',link:'',at:serverTimestamp(),replyTo:''};
 await assertSucceeds(put('student1',thread+'/m1',comment));
 await assertSucceeds(put('student1',thread+'/m2',{...comment,replyTo:'m1',link:'https://drive.google.com/file/d/abc/view'}));
 await assertFails(put('student1',thread+'/m3',{...comment,replyTo:'m2'}));
 await assertFails(put('student1',thread+'/m3',{...comment,link:'https://other.invalid/image.png'}));
 await assertFails(put('student1',pin+'/m1',true));
 await assertSucceeds(put('teacher',pin+'/m1',true));
 await assertFails(put('teacher',pin+'/m2',true));
 await assertFails(snap('other',thread));
 await assertFails(snap('other',pin));
 await assertSucceeds(rm('teacher',pin+'/m1'));
});

test('discussion media is bounded and readable only by members of the same class',async()=>{
 const base={by:'student2',name:'Em Hai',text:'',at:serverTimestamp()};
 const pic='data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==';
 const f='https://drive.google.com/file/d/fixture/view';
 for(const [path,extra] of [['discussion/A/a1',{}],['partPostsV3/A/structured/p0',{link:'',replyTo:''}]]){
  await assertSucceeds(put('student2',path+'/photo',{...base,...extra,image:pic}));
  await assertSucceeds(put('student2',path+'/document',{...base,...extra,link:f}));
  await assertFails(put('student2',path+'/empty',{...base,...extra}));
  await assertFails(put('student2',path+'/big',{...base,...extra,image:pic.replace('==','A'.repeat(65536))}));
  await assertFails(put('student2',path+'/vector',{...base,...extra,image:'data:image/svg+xml;base64,PHN2Zz4='}));
  await assertFails(put('student2',path+'/away',{...base,...extra,image:'https://example.com/photo.jpg'}));
  await assertFails(put('student2',path+'/link',{...base,...extra,link:'https://example.com/file.pdf'}));
  await assertFails(put('student2',path+'/overwrite',{...base,...extra,by:'teacher',image:pic}));
  assert.equal((await assertSucceeds(snap('teacher',path+'/photo'))).val().image,pic);
  await assertFails(snap('guest',path+'/photo'));
  await assertFails(snap('other',path+'/photo'));
 }
});
