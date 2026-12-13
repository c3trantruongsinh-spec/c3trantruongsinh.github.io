import {readFileSync} from 'node:fs';
export function guardRules(input) {
 const out=structuredClone(input);
 if(!out?.rules||typeof out.rules!=='object'||Array.isArray(out.rules)||out.rules['.read']!==false||out.rules['.write']!==false)
   throw Error('Rules cấp gốc không ở chế độ đóng hoặc không đúng cấu trúc. Dừng để kiểm tra.');
 if(Object.hasOwn(out.rules,'secureAccountAdmin')||Object.keys(out.rules).some(k=>k.startsWith('$')))
   throw Error('Đã tồn tại nhánh quản trị hoặc có quy tắc đại diện cấp gốc. Không ghi đè.');
 for(const required of ['users','teams','meetings','bookings','resourceLibraryStaff','resourceLibraryPosts'])if(!Object.hasOwn(out.rules,required))
   throw Error('Không phải đầy đủ Rules MeetingSystem đang chạy: thiếu '+required+'.');
 const ref="root.child('secureAccountAdmin/state/' + auth.uid)";
 const guard="(auth == null || ("+ref+".child('blocked').val() !== true && (!"+ref+".child('revokedAt').exists() || auth.token.auth_time > "+ref+".child('revokedAt').val())))";
 function visit(obj){
   for(const [k,v] of Object.entries(obj)){
     if(k==='.read'||k==='.write'){
       if(v===false||v==='false')continue;
       if(typeof v!=='string'&&v!==true)throw Error('Kiểu Rule không hợp lệ: '+k);
       obj[k]='('+v+') && '+guard;
     }else if(!k.startsWith('.')&&v&&typeof v==='object'&&!Array.isArray(v))visit(v);
   }
 }
 visit(out.rules);
 out.rules.secureAccountAdmin={'.read':false,'.write':false};
 return out;
}
if(process.argv[1]&&new URL(import.meta.url).pathname===process.argv[1]){
 const data=JSON.parse(readFileSync(process.argv[2],'utf8'));console.log(JSON.stringify(guardRules(data),null,2));
}
