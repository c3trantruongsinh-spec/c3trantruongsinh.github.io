import assert from 'node:assert/strict';
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing';
import {get,set,ref} from 'firebase/database';
import {initializeApp,deleteApp} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {guardRules} from '../guard-rules.mjs';

const projectId='demo-webtts-account-admin';
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST,'127.0.0.1:9099');
assert.equal(process.env.FIREBASE_DATABASE_EMULATOR_HOST,'127.0.0.1:9000');
// A minimal fixture with UID-scoped data and an inherited grant. Never load production data.
const rules=guardRules({rules:{'.read':false,'.write':false,
  users:{'.read':'auth != null','$uid':{'.write':'auth.uid === $uid'}},
  teams:{'.read':'auth != null'},meetings:{'.read':'auth != null'},bookings:{'.read':'auth != null'},
  resourceLibraryStaff:{'$uid':{'.read':'auth != null && auth.uid === $uid'}},
  resourceLibraryPosts:{'.read':"auth != null && root.child('resourceLibraryStaff/' + auth.uid + '/active').val() === true"}
}});
const env=await initializeTestEnvironment({projectId,database:{rules:JSON.stringify(rules),host:'127.0.0.1',port:9000}});
const app=initializeApp({projectId});
try{
  const admin=getAuth(app), a=await admin.createUser({uid:'mock-teacher',email:'old@example.test',password:'old-testing-pass'});
  assert.equal(a.uid,'mock-teacher');
  await admin.updateUser(a.uid,{providerToLink:{providerId:'google.com',uid:'mock-google-123',email:'old@example.test'}});
  assert.ok((await admin.getUser(a.uid)).providerData.some(x=>x.providerId==='google.com'));
  const changed=await admin.updateUser(a.uid,{email:'new@example.test',emailVerified:false,password:'new-test-pass-2026',providersToUnlink:['google.com']});
  assert.equal(changed.uid,a.uid);
  assert.equal(changed.email,'new@example.test');
  assert.equal(changed.providerData.some(p=>p.providerId==='google.com'),false);
  assert.equal(changed.providerData.some(p=>p.providerId==='password'),true);
  await admin.updateUser(a.uid,{disabled:true});assert.equal((await admin.getUser(a.uid)).disabled,true);
  await admin.updateUser(a.uid,{disabled:false});assert.equal((await admin.getUser(a.uid)).disabled,false);
  const oob=await admin.generatePasswordResetLink('new@example.test');
  assert.ok(oob.includes('resetPassword')||oob.includes('oobCode'));
  console.log('Auth Emulator: đổi email Google → mật khẩu, giữ UID, khóa/mở và tạo link giả đều đạt.');

  await env.withSecurityRulesDisabled(async c=>{
    const d=c.database();
    await set(ref(d,'users/mock-teacher'),{name:'Tài khoản thử'});
    await set(ref(d,'resourceLibraryStaff/mock-teacher/active'),true);
    await set(ref(d,'resourceLibraryPosts/sample/title'),'Học liệu thử');
    await set(ref(d,'secureAccountAdmin/directory/mock-teacher'),{name:'Tài khoản thử'});
  });
  const old=env.authenticatedContext('mock-teacher',{auth_time:100}).database();
  const fresh=env.authenticatedContext('mock-teacher',{auth_time:300}).database();
  const anon=env.unauthenticatedContext().database();
  await assertSucceeds(get(ref(old,'resourceLibraryPosts')));
  await assertFails(get(ref(old,'secureAccountAdmin/directory/mock-teacher')));
  await assertFails(set(ref(old,'secureAccountAdmin/state/mock-teacher'),{blocked:false}));
  await assertFails(get(ref(anon,'resourceLibraryPosts')));
  await env.withSecurityRulesDisabled(c=>set(ref(c.database(),'secureAccountAdmin/state/mock-teacher'),{blocked:true,revokedAt:200}));
  await assertFails(get(ref(old,'users/mock-teacher')));
  await assertFails(get(ref(fresh,'resourceLibraryPosts')));
  await assertFails(set(ref(fresh,'users/mock-teacher/name'),'Không được ghi'));
  await env.withSecurityRulesDisabled(c=>set(ref(c.database(),'secureAccountAdmin/state/mock-teacher'),{blocked:false,revokedAt:200}));
  await assertFails(get(ref(old,'resourceLibraryPosts')));
  await assertSucceeds(get(ref(fresh,'resourceLibraryPosts')));
  console.log('RTDB Emulator: nhật ký/danh bạ riêng tư; khóa chặn đọc/ghi, mở khóa không hồi sinh phiên cũ.');
}finally{await env.cleanup();await deleteApp(app);}
