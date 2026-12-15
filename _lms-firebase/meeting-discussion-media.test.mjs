import { test, after } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { get, update, set, ref } from 'firebase/database';
const patch=JSON.parse(readFileSync(new URL('../MeetingSystem/firebase/discussion-media.rules.json',import.meta.url),'utf8')).rules;
let env;
after(async()=>await env?.cleanup());
test('meeting media trusts school staff roster, not the editable profile; legacy text remains separate',async()=>{
 // Existing legacy path simulated; the new rule must gate media independently of it.
 const projectId='demo-webtts-lms';
 env=await initializeTestEnvironment({projectId,database:{host:'127.0.0.1',port:9207,rules:JSON.stringify({rules:{'.read':false,'.write':false,
  discussions:{$meeting:{'.read':'auth != null','.write':'auth != null'}},
  ...patch}})}});
 const staff={author:{active:true,teamId:'math'},peer:{active:true,teamId:'math'},other:{active:true,teamId:'science'},disabled:{active:false,teamId:'math'}};
 await env.withSecurityRulesDisabled(async a=>set(ref(a.database()),{resourceLibraryStaff:staff,
   users:{outsider:{role:'admin',teamId:'math'}},meetings:{m1:{teamId:'math',status:'OPEN'},locked:{teamId:'math',status:'CLOSED'}}}));
 const db=id=>id?env.authenticatedContext(id).database():env.unauthenticatedContext().database();
 const img='data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==', path='discussionMediaV1/math/m1/p1';
 const writer=(id,mediaPath=path,postPath='discussions/m1/p1',data=img,by=id)=>update(ref(db(id)),{
   [mediaPath]:{by,data}, [postPath]:{authorId:id,content:'Plain comment'}
 });
 await assertSucceeds(writer('author'));
 await assertSucceeds(get(ref(db('peer'),path)));
 for(const id of ['outsider','other','disabled',null])await assertFails(get(ref(db(id),path)));
 await assertFails(writer('outsider','discussionMediaV1/math/m1/p2','discussions/m1/p2'));
 await assertFails(writer('peer'));
 await assertFails(writer('author','discussionMediaV1/math/missing/p1','discussions/missing/p1'));
 await assertFails(writer('author','discussionMediaV1/math/locked/p1','discussions/locked/p1'));
 await assertFails(writer('author','discussionMediaV1/math/m1/p2','discussions/m1/p2',img+'A'.repeat(65536)));
 await assertFails(set(ref(db('author'),'discussionMediaV1/math/m1/nonexistent'),{by:'author',data:img}));
 await assertSucceeds(set(ref(db('author'),path),null));
});
