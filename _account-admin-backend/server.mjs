import {createServer} from 'node:http';
import {randomUUID} from 'node:crypto';
import {initializeApp,applicationDefault} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {getDatabase,ServerValue} from 'firebase-admin/database';
import {makeService,SafeError} from './service.mjs';

const env=process.env;
const project=env.WEBTTS_PROJECT_ID, databaseURL=env.WEBTTS_DATABASE_URL, apiKey=env.WEBTTS_FIREBASE_WEB_API_KEY;
const enabled=env.WEBTTS_ACCOUNTS_ENABLED==='true';
const staging=env.WEBTTS_ACCOUNTS_STAGE==='true';
const expectedOrigin=staging?env.WEBTTS_STAGE_ORIGIN:'https://thcsthpttrantruongsinh.edu.vn';
if(!expectedOrigin||new URL(expectedOrigin).origin!==expectedOrigin||!expectedOrigin.startsWith('https://'))
  throw Error('Phải cấu hình đúng origin HTTPS của giao diện quản trị.');
// No authority inferred from the browser or legacy /users role fields.
const allowedAdmins=new Set((env.WEBTTS_ACCOUNT_ADMIN_UIDS??'').split(',').map(u=>u.trim()).filter(u=>/^[\w-]{1,128}$/.test(u)));
if(!project||!databaseURL||!apiKey||allowedAdmins.size===0)throw Error('Thiếu cấu hình dự án, địa chỉ Firebase, API key công khai hoặc danh sách admin được cấp quyền.');
const dbURL=new URL(databaseURL);
if(dbURL.protocol!=='https:'||dbURL.username||dbURL.password||dbURL.port||dbURL.pathname!=='/'||dbURL.search||
  !(dbURL.hostname===project+'-default-rtdb.asia-southeast1.firebasedatabase.app'||dbURL.hostname===project+'-default-rtdb.firebaseio.com'))throw Error('Địa chỉ cơ sở dữ liệu không khớp dự án.');
if(staging&&project==='meetingsystem-b9e71')throw Error('Không dùng dự án thật cho cấu hình thử nghiệm.');
if(enabled&&project==='meetingsystem-b9e71'&&env.WEBTTS_RTDB_GUARDS_VERIFIED!=='true')throw Error('Phải kiểm chứng quy tắc thu hồi quyền RTDB trước khi bật trên dự án thật.');
const app=initializeApp({credential:applicationDefault(),projectId:project,databaseURL});
const auth=getAuth(app), db=getDatabase(app);
const base=db.ref('secureAccountAdmin');
const val=async ref=>(await ref.get()).val();
const store={
  allStaff:async()=>Object.assign(Object.create(null),await val(base.child('directory'))??{}),
  staff:uid=>val(base.child('directory').child(uid)),
  state:async uid=>(await val(base.child('state').child(uid)))??{},
  profile:uid=>val(db.ref('users').child(uid)),
  profileEmail:(uid,email)=>db.ref('users').child(uid).child('email').set(email),
  setState:(uid,data)=>base.child('state').child(uid).set(data),
  audit:async data=>{const ref=base.child('audit').push();await ref.set({...data,at:ServerValue.TIMESTAMP});return ref.key;},
  auditDone:(id,data)=>base.child('audit').child(id).update({...data,finishedAt:ServerValue.TIMESTAMP}),
  recentAudit:async()=>{const out=[];const snap=await base.child('audit').orderByKey().limitToLast(60).get();snap.forEach(c=>{out.push({id:c.key,...c.val()});});return out.reverse();},
  async limit(kind,uid,max,span){
    const ref=base.child('limits').child(kind).child(uid), now=Date.now();
    const t=await ref.transaction(v=>{if(v&&v.until>now&&v.count>=max)return;if(!v||v.until<=now)return{until:now+span,count:1};return {until:v.until,count:v.count+1};},undefined,false);
    if(!t.committed)throw new SafeError(429,'rate','Thao tác quá nhiều. Chờ ít phút trước khi thử lại.');
  },
  async lock(uid,ttl){
    const ref=base.child('locks').child(uid),nonce=randomUUID(),at=Date.now();
    const result=await ref.transaction(v=>v?.until>at?undefined:{nonce,until:at+ttl},undefined,false);
    if(!result.committed)throw new SafeError(409,'busy','Tài khoản đang được xử lý. Thử lại sau.');
    return async()=>{await ref.transaction(v=>v?.nonce===nonce?null:undefined,undefined,false);};
  }
};
const sendReset=async email=>{
  const url=new URL('https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode');
  url.searchParams.set('key',apiKey);
  const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json','X-Firebase-Locale':'vi'},body:JSON.stringify({requestType:'PASSWORD_RESET',email}),signal:AbortSignal.timeout(8000)});
  if(!r.ok){const err=new Error('Firebase chưa nhận yêu cầu đặt lại mật khẩu');err.code='reset_not_accepted';throw err;}
};
const service=makeService({auth,store,allowedAdmins,sendReset,enabled,emailChangesVerified:env.WEBTTS_EMAIL_CHANGE_VERIFIED==='true'});

function body(req) {
  return new Promise((resolve,reject)=>{
    const media=String(req.headers['content-type']??'').split(';')[0].trim().toLowerCase();
    if(media!=='application/json')return reject(new SafeError(415,'media','Yêu cầu phải là JSON.'));
    const chunks=[];let size=0;
    req.on('data',chunk=>{size+=chunk.length;if(size<=8192)chunks.push(chunk);});
    req.on('end',()=>{if(size>8192)return reject(new SafeError(413,'large','Dữ liệu quá dài.'));try{resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));}catch{reject(new SafeError(400,'bad','Dữ liệu không hợp lệ.'));}});
    req.on('error',reject);
  });
}
const server=createServer({requestTimeout:15000,headersTimeout:10000},async(req,res)=>{
  const reqId=randomUUID();
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Vary','Origin');res.setHeader('Content-Type','application/json; charset=utf-8');
  function send(code,data){res.writeHead(code);res.end(JSON.stringify(data));}
  const origin=req.headers.origin??'';
  try {
    const u=new URL(req.url,'http://localhost');
    if(req.method==='GET'&&u.pathname==='/healthz')return send(200,{ok:true});
    if(origin!==expectedOrigin)throw new SafeError(403,'origin','Nguồn yêu cầu không hợp lệ.');
    res.setHeader('Access-Control-Allow-Origin',expectedOrigin);
    res.setHeader('Access-Control-Allow-Headers','Authorization,Content-Type');
    res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS');
    if(req.method==='OPTIONS'){res.writeHead(204);return res.end();}
    const edit=req.method==='POST'&&u.pathname==='/v1/actions';
    const list=req.method==='GET'&&u.pathname==='/v1/accounts';
    const audits=req.method==='GET'&&u.pathname==='/v1/audit';
    if(!edit&&!list&&!audits)throw new SafeError(404,'route','Không tìm thấy chức năng.');
    const actor=await service.actor(req.headers.authorization,edit);
    if(list)return send(200,await service.search(actor,Object.fromEntries(u.searchParams)));
    if(audits){
      await store.limit('audit_view',actor,10,60_000);
      const entries=await store.recentAudit();
      await store.audit({actorUid:actor,action:'read_audit',result:'ok',count:entries.length});
      return send(200,{entries});
    }
    return send(200,await service.change(actor,await body(req)));
  } catch(e) {
    if(!(e instanceof SafeError))console.error(JSON.stringify({id:reqId,code:cleanError(e)}));
    return send(e instanceof SafeError?e.status:503,{error:e instanceof SafeError?e.code:'unavailable',message:e instanceof SafeError?e.message:'Dịch vụ tạm thời không phản hồi. Thử lại sau.',requestId:reqId});
  }
});
function cleanError(e){return /^[A-Za-z0-9_/-]{1,80}$/.test(e?.code??'')?e.code:'internal';}
server.listen(Number(env.PORT??8080),'0.0.0.0');
