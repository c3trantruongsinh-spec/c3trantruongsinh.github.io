import {readFileSync} from 'node:fs';
if(process.argv.length!==3)throw Error('Dùng: node build-directory.mjs danh-sach-da-duyet.tsv > danh-ba-uid.json');
const input=readFileSync(process.argv[2],'utf8').replace(/^\uFEFF/,'').trimEnd().split(/\r?\n/);
if(input.shift()!=='UID\tTên\tTổ\tPhân hiệu\tĐã xác minh')throw Error('Sai tiêu đề TSV. Dùng đúng năm cột đã quy định.');
const out=Object.create(null);
for(const [i,line] of input.entries()){
 if(!line.trim())continue;
 const fields=line.split('\t').map(x=>x.trim());const [uid,name,team,site,verified]=fields;
 if(fields.length!==5||!/^[a-zA-Z0-9_-]{1,128}$/.test(uid)||!name||name.length>120||team.length>120||site.length>120||
    !['Có','Không'].includes(verified)||Object.hasOwn(out,uid))throw Error('Dòng '+(i+2)+' thiếu dữ liệu hoặc trùng UID.');
 if(verified==='Có'&&(!site||!team))throw Error('Dòng '+(i+2)+' chưa có đủ tổ và phân hiệu.');
 out[uid]={name,team,site,verified:verified==='Có'};
}
console.log(JSON.stringify(out,null,2));
