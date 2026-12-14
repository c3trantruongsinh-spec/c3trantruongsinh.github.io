const test=require('node:test'), assert=require('node:assert/strict'), fs=require('node:fs');
const e=require('../lop-hoc-so/learning-content.js');
const raw=fs.readFileSync(__dirname+'/examples/kiem-tra-nhanh-mau.json','utf8');
const {content}=e.quiz(raw,'-abc01:0');
test('nhập WEBMRBINH và QuizSlide, giữ 4 dạng, không mang đáp án hoặc lời giải sang lớp',()=>{
 const input=JSON.parse(raw);
 input.questions[0].explanation='LOI_GIAI_RIENG';
 input.questions[0].options[0].correct=true;
 input.questions[1].statements[0].answer='DAP_AN_RIENG';
 const q=e.quiz(JSON.stringify(input));
 assert.deepEqual(q.content.questions.map(x=>x.kind),['choice','tf','short','essay']);
 assert.deepEqual(q.content.questions[0].choices,['$5$','$6$','$7$','$8$']);
 assert.ok(!/LOI_GIAI_RIENG|DAP_AN_RIENG|"answer"|"correct"|"key"/.test(e.pack(q.content)));
});
test('trắc nghiệm WEBMRBINH opt và đúng/sai đơn',()=>{
 const q=e.quiz(JSON.stringify([{kind:'choice',text:'Chọn',opt:['A','B']},{kind:'tf',text:'Mệnh đề',key:'true'}])).content;
 assert.equal(e.answerText(q.questions,k=>({q0:'B',q1_0:'Đúng'}[k])),'Câu 1: B\nCâu 2: Đúng');
});
test('ghép phần: tròn vẹn qua định dạng lưu; bài cũ vẫn là bài cũ',()=>{
 assert.equal(e.unpack('Bài đăng cũ'),null);
 assert.deepEqual(e.unpack(e.pack(content)),content);
 assert.deepEqual(content.parent,{id:'-abc01',part:0});
 assert.throws(()=>e.quiz(raw,'..:0'));
});
test('bài nhiều phần: giữ thứ tự, công thức, chữ Việt và học liệu Drive',()=>{
 const a=e.lesson('',[{title:'Lý thuyết',body:'Hàm $y=2x+1$',link:'https://docs.google.com/document/d/abc/edit'},{title:'Vận dụng',body:'Hãy giải bài.',link:''}]);
 assert.deepEqual(e.unpack(e.pack(a)),a);
});
test('từ chối JSON lỗi, dạng lạ, đáp án thiếu lựa chọn, liên kết sai, HTML và yêu cầu quá giới hạn',()=>{
 for(const data of ['{','[]','{"questions":[{"type":"unknown","content":"Chọn"}]}',
 '{"questions":[{"kind":"choice","text":"Chọn","opt":["A"]}]}',
 '{"questions":[{"kind":"short","text":"<img src=x onerror=alert(1)>"}]}',
 '{"questions":[{"kind":"short","text":"Có hình","image":"images/anh.png"}]}']){
  assert.throws(()=>e.importQuiz(data));
 }
 assert.throws(()=>e.pack({body:'x'.repeat(8000)}),/8.000/);
 assert.throws(()=>e.lesson('',[{title:'A',body:'B',link:'https://drive.google.com.evil.test/z'}]));
});
test('chỉ cho nộp đủ các câu, định dạng phiếu chấm không chứa đáp án đúng',()=>{
 const a={q0:'C',q1_0:'Đúng',q1_1:'Sai',q2:'4',q3:'Hệ số góc dương'};
 assert.match(e.answerText(content.questions,k=>a[k]),/Câu 2: a\) Đúng; b\) Sai/);
 assert.throws(()=>e.answerText(content.questions,k=>k==='q2'?'':a[k]));
 assert.throws(()=>e.answerText(content.questions,k=>k==='q0'?'Z':a[k]));
});
test('đề định kỳ 12-4-6 và giới hạn số lựa chọn/mệnh đề',()=>{
 const src=JSON.parse(raw).questions;
 const m=src[0], t={...src[1],statements:[...src[1].statements,...src[1].statements]}, s=src[2];
 const q={questions:[...Array(12).fill(m),...Array(4).fill(t),...Array(6).fill(s)]};
 assert.equal(e.quiz(JSON.stringify(q),'',true).content.questions.length,22);
 assert.throws(()=>e.quiz(raw,'',true),/12 trắc nghiệm/);
});
test('đảo phần không đổi mã, đề gắn theo mã ổn định',()=>{
 const parts=[{sid:'p1',title:'Hai',body:'B',link:''},{sid:'p0',title:'Một',body:'A',link:''}];
 assert.equal(e.unpack(e.pack(e.orderedLesson('',parts))).sections[1].sid,'p0');
 assert.deepEqual(e.unpack(e.pack(e.quiz(raw,'lesson:p0').content)).parent,{id:'lesson',sid:'p0'});
 assert.throws(()=>e.orderedLesson('',[parts[0],parts[0]]));
});
test('PDF chỉ nhận đường dẫn tệp, CSV xử lý tên giả công thức, nhập danh sách không trùng UID',()=>{
 assert.equal(e.unpack(e.pack(e.pdf('https://drive.google.com/file/d/abc/view','Nộp tệp.'))).type,'pdf');
 assert.throws(()=>e.pdf('https://drive.google.com/drive/folders/abc','Nộp.'));
 assert.match(e.csv([['  =1+1','Nguyễn "An"',9.5]]),/'  =1\+1.*Nguyễn ""An"".*9\.5/);
 assert.deepEqual(e.rosterText('uid1\tNguyễn An\nuid2\tEm Hai').map(x=>x.uid),['uid1','uid2']);
 assert.throws(()=>e.rosterText('uid1\tEm 1\nuid1\tEm 2'));
});
