'use strict';
(function (root, factory) {
 if (typeof module === 'object' && module.exports) module.exports = factory();
 else root.WebttsLearningContent = factory();
})(globalThis, () => {
 const prefix = 'WEBTTS-LMS:1\n';
 const key = /^[A-Za-z0-9_-]{1,128}$/;
 const kinds = Object.freeze({
  choice:'choice', single:'choice', mcq:'choice',
  tf:'tf', true_false:'tf', short:'short', short_answer:'short', essay:'essay', written:'essay'
 });
 const obj = v => v && typeof v === 'object' && !Array.isArray(v);
 const own = (v,k) => Object.prototype.hasOwnProperty.call(v,k);
 function str(v, max, name, allowEmpty=false) {
  if (typeof v !== 'string' || v.length>max || (!allowEmpty && !v.trim())) throw new Error(name+' không hợp lệ (tối đa '+max+' ký tự).');
  return v.trim();
 }
 function plain(v,max,name) {
  const value = str(v,max,name).replace(/<br\s*\/?\s*>/gi,'\n');
  if (/<\/?[a-z][\w-]*(?:\s+[^<>]*)?\s*\/?>/i.test(value)) throw new Error(name+' có HTML chưa hỗ trợ; dùng văn bản hoặc LaTeX.');
  return value;
 }
 function media(v, name) {
  if (v == null || v === '') return '';
  const val=str(v,420,name);
  if (!/^https:\/\/(?:drive|docs)\.google\.com\/[A-Za-z0-9_/?&=%.#~+:-]+$/.test(val)) throw new Error(name+' phải là liên kết HTTPS Google Drive/Docs.');
  return val;
 }
 const field = v => typeof v==='string' ? v : (v?.content ?? v?.text ?? v?.label);
 function importQuiz(raw) {
  if (typeof raw!=='string' || raw.length>250000) throw new Error('Tệp JSON vượt giới hạn 250.000 ký tự.');
  let data;
  try { data=JSON.parse(raw.replace(/^\uFEFF/,'')); } catch { throw new Error('Tệp JSON không đúng cú pháp.'); }
  const list=Array.isArray(data)?data:data?.questions;
  if (!Array.isArray(list) || list.length<1 || list.length>40) throw new Error('Đề cần từ 1 đến 40 câu trong questions.');
  const questions = list.map((q,i) => {
   const label='Câu '+(i+1);
   if (!obj(q)) throw new Error(label+' không hợp lệ.');
   const t=q.kind??q.type;
   if (!own(kinds,t)) throw new Error(label+' có dạng câu hỏi chưa hỗ trợ.');
   const kind=kinds[t], text=plain(q.text??q.content,2400,label);
   const rawImage=q.image??q.imageUrl??q.image_url??q.figure;
   const image=media(typeof rawImage==='object'&&rawImage!==null?(rawImage.url??rawImage.src??true):rawImage,label+' – hình');
   if(q.images?.length || q.assets?.length) throw new Error(label+' có tài sản kèm theo chưa hỗ trợ. Dùng một liên kết Drive trong trường image.');
   let choices=[];
   if (kind==='choice') {
    const o=q.opt??q.options;
    if (!Array.isArray(o)||o.length<2||o.length>8) throw new Error(label+' cần 2–8 lựa chọn.');
    choices=o.map(v=>plain(field(v),650,label+' – lựa chọn'));
   } else if (kind==='tf') {
    if (q.statements!=null) {
     if(!Array.isArray(q.statements)||q.statements.length<1||q.statements.length>8) throw new Error(label+' cần 1–8 mệnh đề.');
     choices=q.statements.map(v=>plain(field(v),650,label+' – mệnh đề'));
    }
   }
   return {kind,text,...(choices.length?{choices}:{}),...(image?{image}:{})};
  });
  const title=typeof data?.title==='string' ? str(data.title,140,'Tiêu đề đề',true) : '';
  return {title,questions};
 }
 function lesson(intro, sections) {
  if (!Array.isArray(sections)||sections.length<1||sections.length>12) throw new Error('Bài giảng cần 1–12 phần.');
  return {type:'sections', intro:str(intro,1200,'Giới thiệu',true),
   sections:sections.map(({title,body,link,sid},i)=>({title:str(title,140,'Tiêu đề phần '+(i+1)),
    body:str(body,4200,'Nội dung phần '+(i+1)),link:media(link,'Học liệu phần '+(i+1)),
    ...(sid?{sid:partId(sid)}:{})}))};
 }
 function partId(value) {
  if(typeof value!=='string'||!/^p(?:[0-9]|1[01])$/.test(value))throw new Error('Mã phần không hợp lệ.');
  return value;
 }
 function anchor(section, index) { return section.sid??partId('p'+index); }
 function orderedLesson(intro, sections) {
  const result=lesson(intro,sections);
  if(new Set(result.sections.map(anchor)).size!==sections.length)throw new Error('Các phần trùng mã.');
  return result;
 }
 function quiz(raw, target='', periodic=false) {
  const {title,questions}=importQuiz(raw);
  let parent;
  if (target) {
   const [id,n,...extra]=target.split(':');
   if (extra.length || !key.test(id) || !/^p?(?:[0-9]|1[01])$/.test(n)) throw new Error('Phần bài giảng liên kết không hợp lệ.');
   parent= n.startsWith('p') ? {id,sid:partId(n)} : {id,part:Number(n)};
  }
  if(periodic){
   const sequence=[...Array(12).fill('choice'),...Array(4).fill('tf'),...Array(6).fill('short')];
   if(questions.length!==22||questions.some((q,i)=>q.kind!==sequence[i]||
      (q.kind==='choice'||q.kind==='tf')&&q.choices?.length!==4))
    throw new Error('Đề chuẩn phải theo thứ tự 12 trắc nghiệm (4 phương án), 4 đúng/sai (4 ý), 6 trả lời ngắn.');
  }
  return {title, content:{type:'quiz',questions,...(parent?{parent}:{}),...(periodic?{periodic:true}:{})}};
 }
 function pdf(url, directions) {
  const link=media(url,'Đề PDF');
  if(!/^https:\/\/drive\.google\.com\/(?:file\/d\/[A-Za-z0-9_-]+\/(?:view|preview)|open\?id=[A-Za-z0-9_-]+)/.test(link))throw new Error('Dùng liên kết tệp PDF cụ thể trên Drive, không dùng liên kết thư mục.');
  return {type:'pdf',url:link,directions:str(directions,4000,'Yêu cầu làm bài')};
 }
 function rosterText(raw) {
  if(typeof raw!=='string'||raw.length>20000)throw new Error('Danh sách quá dài.');
  const rows=raw.trim().split(/\r?\n/).filter(x=>x.trim());
  if(!rows.length||rows.length>100)throw new Error('Nhập 1–100 học sinh mỗi lượt.');
  const seen=new Set();
  return rows.map((line,i)=>{
   const tokens=line.split('\t').map(t=>t.trim()),[uid,name]=tokens;
   if(tokens.length!==2||!key.test(uid)||seen.has(uid))throw new Error('Dòng '+(i+1)+': cần UID và họ tên, ngăn bằng Tab, không trùng UID.');
   seen.add(uid); return {uid,name:str(name,100,'Họ tên dòng '+(i+1)),role:'student'};
  });
 }
 function csv(rows) {
  const safe=x=>{
   if(typeof x==='number' && Number.isFinite(x))return String(x);
   let v=String(x??'').replace(/[\u0000\r\n]/g,' ');
   if(/^[\s\uFEFF]*[=+@-]/.test(v)||/^[\t\r]/.test(v))v="'"+v;
   return '"'+v.replace(/"/g,'""')+'"';
  };
  return '\uFEFF'+rows.map(r=>r.map(safe).join(',')).join('\r\n')+'\r\n';
 }
 function pack(data) {
  const out=prefix+JSON.stringify(data);
  if (out.length>8000) throw new Error('Nội dung vượt 8.000 ký tự khi lưu. Hãy tách thành nhiều bài hoặc đợt kiểm tra ngắn hơn.');
  return out;
 }
 function unpack(value) {
  if (typeof value!=='string' || value.length>8000 || !value.startsWith(prefix)) return null;
  try {
   const d=JSON.parse(value.slice(prefix.length));
   if (d?.type==='sections') return orderedLesson(d.intro,d.sections);
   if (d?.type==='pdf') return pdf(d.url,d.directions);
   if (d?.type==='quiz') {
    const input=d.questions.map(q=>({kind:q.kind,text:q.text,image:q.image,...(q.kind==='tf'&&q.choices?{statements:q.choices}:{opt:q.choices})}));
    return quiz(JSON.stringify({questions:input}),d.parent?d.parent.id+':'+(d.parent.sid??d.parent.part):'',d.periodic===true).content;
   }
  } catch { /* keep malformed envelopes out of the renderer */ }
  return null;
 }
 function answerText(questions, get) {
  const lines=[];
  questions.forEach((q,i)=>{
   const read=(id,max=650)=>str(String(get(id)??''),max,'Câu '+(i+1),false);
   if (q.kind==='choice') {
    const a=read('q'+i);
    if(!q.choices.some((_,j)=>a===String.fromCharCode(65+j))) throw new Error('Chọn đáp án hợp lệ cho câu '+(i+1)+'.');
    lines.push('Câu '+(i+1)+': '+a);
   } else if (q.kind==='tf') {
    const answers=Array.from({length:q.choices?.length??1},(_,j)=>{
     const a=read('q'+i+'_'+j);
     if (a!=='Đúng'&&a!=='Sai') throw new Error('Chọn Đúng hoặc Sai cho câu '+(i+1)+'.');
     return q.choices?String.fromCharCode(97+j)+') '+a:a;
    });
    lines.push('Câu '+(i+1)+': '+answers.join('; '));
   } else lines.push('Câu '+(i+1)+': '+read('q'+i,q.kind==='essay'?4000:650));
  });
  const result=lines.join('\n');
  if(result.length>12000) throw new Error('Bài làm vượt 12.000 ký tự.');
  return result;
 }
 return {importQuiz,lesson,orderedLesson,anchor,quiz,pdf,rosterText,csv,pack,unpack,answerText};
});
