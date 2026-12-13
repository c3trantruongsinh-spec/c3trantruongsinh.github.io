import {readFileSync} from 'node:fs';
import {after,before,test} from 'node:test';
import assert from 'node:assert/strict';
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing';
import {get,set,ref,remove,serverTimestamp} from 'firebase/database';

const rules = readFileSync(new URL('../firebase/resource-library.rules.json',import.meta.url),'utf8');
const projectId = 'demo-webtts-library';
const env = await initializeTestEnvironment({projectId,database:{rules,host:'127.0.0.1',port:9000}});
const staff = (name,teamId,role='giao_vien') => ({active:true,name,teamId,team:'Tổ '+teamId,role});
const teacher = env.authenticatedContext('teacher').database(), lead = env.authenticatedContext('lead').database();
const outsider = env.authenticatedContext('outsider',{admin:true}).database();
const admin = env.authenticatedContext('admin').database(), other = env.authenticatedContext('other').database();
const loggedOut = env.unauthenticatedContext().database();
const path = 'resourceLibraryPosts/post-1', confirm = path+'/confirmation';
const post = () => ({title:'Hệ thức lượng',subject:'Toán',grade:'10',kind:'Bài giảng',link:'https://drive.google.com/file/d/FictionalFile001/view',
  authorId:'teacher',author:'GV Một',teamId:'A',team:'Tổ A',createdAt:serverTimestamp()});
before(async () => {
  await env.clearDatabase();
  await env.withSecurityRulesDisabled(async c => {
    await set(ref(c.database(),'resourceLibraryStaff'),{
      teacher:staff('GV Một','A'),lead:staff('TT A','A','truong_to'),other:staff('TT B','B','truong_to'),admin:staff('Quản trị','A')
    });
    await set(ref(c.database(),'users/outsider'),{role:'admin',teamId:'A'});
  });
});
after(async () => env.cleanup());

test('Chỉ tài khoản có trong danh sách được đọc kho; chỉ đọc hồ sơ quyền của mình',async () => {
  await assertSucceeds(get(ref(teacher,'resourceLibraryStaff/teacher')));
  await assertFails(get(ref(teacher,'resourceLibraryStaff/lead')));
  await assertFails(get(ref(outsider,'resourceLibraryPosts')));
  await assertFails(get(ref(loggedOut,'resourceLibraryPosts')));
  await assertFails(set(ref(outsider,'resourceLibraryStaff/outsider'),staff('Tự gán','A','truong_to')));
});
test('Giáo viên đăng và các tổ khác đọc được ngay, không cần xác nhận',async () => {
  await assertSucceeds(set(ref(teacher,path),post()));
  const item = (await assertSucceeds(get(ref(other,path)))).val();
  assert.equal(item.title,'Hệ thức lượng');
  assert.equal(item.confirmation,undefined);
  assert.equal(typeof item.createdAt,'number');
});
test('Từ chối đăng sai danh tính, sai tổ, sai link, tự xác nhận, sai thời gian',async () => {
  const bad = 'resourceLibraryPosts/bad';
  for (const changes of [{authorId:'lead'},{author:'TT A'},{teamId:'B'},{team:'Tổ B'},
    {link:'http://example.com/a'},{confirmation:{by:'teacher',at:serverTimestamp()}},
    {createdAt:10000},{desc:'Thừa'},{kind:'Sai'},{grade:'13'}]) {
    await assertFails(set(ref(teacher,bad),{...post(),...changes}));
  }
  await assertFails(set(ref(outsider,bad),post()));
});
test('Chỉ tổ trưởng đúng tổ xác nhận / bỏ xác nhận; giữ nguyên nội dung',async () => {
  const stamp = id => ({by:id,at:serverTimestamp()});
  for (const [d,id] of [[teacher,'teacher'],[admin,'admin'],[other,'other']]) await assertFails(set(ref(d,confirm),stamp(id)));
  await assertFails(set(ref(lead,confirm),stamp('admin')));
  await assertFails(set(ref(lead,'resourceLibraryPosts/not-there/confirmation'),stamp('lead')));
  await assertSucceeds(set(ref(lead,confirm),stamp('lead')));
  assert.equal((await get(ref(teacher,confirm))).val().by,'lead');
  await assertFails(remove(ref(teacher,confirm)));
  await assertFails(set(ref(teacher,path+'/title'),'Nội dung đã đổi'));
  await assertFails(remove(ref(lead,path)));
  await assertSucceeds(remove(ref(lead,confirm)));
  assert.equal((await get(ref(teacher,confirm))).exists(),false);
});
test('Thu hồi quyền thì không đọc hoặc đăng, học liệu cũ vẫn còn',async () => {
  await env.withSecurityRulesDisabled(c=>set(ref(c.database(),'resourceLibraryStaff/teacher/active'),false));
  await assertFails(get(ref(teacher,'resourceLibraryPosts')));
  await assertFails(set(ref(teacher,'resourceLibraryPosts/new'),post()));
  assert.equal((await get(ref(lead,path))).exists(),true);
});
