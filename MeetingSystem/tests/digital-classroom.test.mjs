import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { Script, createContext } from 'node:vm';
import test from 'node:test';

const read = file => readFileSync(new URL(file, import.meta.url), 'utf8');
const demo = read('../lop-hoc-so/classroom-demo.txt');
const shell = read('../lop-hoc-so/workspace.js');
const html = read('../index.html');
const inline = demo.match(/<script>\s*([\s\S]+)<\/script>/)[1];
const make = (ids = {}) => {
    const ctx = createContext({window:{},document:{getElementById: id => ids[id]}, Date, console});
    new Script(inline).runInContext(ctx);
    return ctx;
};
const action = (ctx, type, payload) =>
    new Script(`callApi(${JSON.stringify(type)}, ${JSON.stringify(payload)})`).runInContext(ctx);

test('existing navigation code compiles, including original editor handlers', () => {
    for (const file of ['ui', 'auth', 'app', 'booking-integration']) {
        const js = read(`../js/${file}.js`);
        assert.doesNotMatch(js, /tokens truncated/);
        assert.doesNotThrow(() => new Script(js));
    }
    assert.match(read('../js/ui.js'), /function setupImageDropHandler/);
    assert.match(read('../js/ui.js'), /window\._formulaModalState = \{/);
});

test('demo loads behind WEBTTS, isolated from Firebase and the source Apps Script', () => {
    assert.match(html, /id="digitalClassroom"[^>]*hidden/);
    assert.match(html, /id="accountAdminEntry"[^>]*hidden/);
    assert.match(shell, /setAttribute\('sandbox', 'allow-scripts allow-downloads'\)/);
    assert.doesNotMatch(shell, /allow-same-origin/);
    assert.match(demo, /default-src 'none'/);
    assert.doesNotMatch(inline, /script\.google\.com|localStorage|\bfetch\(|firebase/);
    assert.doesNotThrow(() => new Script(inline));
});

test('teacher creates a multi-section sample; student sees it and can discuss', async () => {
    const ctx = make();
    const lesson = await action(ctx, 'createLesson', {class_id:'10A1',title:'Bài dùng thử',
        sections:[{section_id:'one',title:'Mở đầu',body:'Ví dụ'}, {section_id:'two',title:'Luyện tập',body:'Thực hành'}]});
    const note = await action(ctx, 'postComment', {lesson_id:lesson.lesson_id,section_id:'one',class_id:'10A1',
        user_id:'hs01',user_name:'Học sinh 01',role:'student',content:'Đã đọc bài'});
    const sameClass = await action(ctx, 'bootstrap', {user_id:'hs01'});
    assert.equal(sameClass.lessons.find(row => row.lesson_id===lesson.lesson_id).sections.length, 2);
    assert.equal(sameClass.comments.find(row => row.comment_id===note.comment_id).content,'Đã đọc bài');
    const otherClass = await action(ctx,'bootstrap',{user_id:'hs03'});
    assert.equal(otherClass.lessons.some(row => row.lesson_id===lesson.lesson_id),false);
});

test('student submission gets a receipt, rejects duplicate, scores decimal answers, and can be marked', async () => {
    const ctx = make();
    const actor = 'hs01';
    const payload = {exam_id:'ex_01',class_id:'10A1',user_id:actor,user_name:'Học sinh 01',
        answers:{q1:'0',q2:'true',q3:'2,5',q4:'Đỉnh I(2; -1).'}};
    const draft = await action(ctx, 'submitExam', {...payload,isDraft:true});
    assert.equal(draft.status,'draft');
    const result = await action(ctx, 'submitExam', payload);
    assert.equal(result.status,'waiting_grade');
    assert.match(result.receipt_code, /^BN-\d+/);
    await assert.rejects(action(ctx, 'submitExam',payload), /đã nộp/);
    const teacher = await action(ctx,'bootstrap',{user_id:'gv'});
    const row = teacher.submissions.find(x => x.exam_id==='ex_01' && x.user_id===actor);
    assert.equal(row.auto_score,7.5);
    const graded = await action(ctx,'gradeSubmission',{sub_id:row.sub_id,essay_marks:{q4:2.5},release:true});
    assert.equal(graded.total_score,10);
});

test('TSV imports four distinct question types with comma decimals and rejects errors without rewriting output', () => {
    const ids = {meTsv:{value:'1\tTN\tB\t2,5\tTN\n2a\tDS\tĐúng\t2,5\tDS\n3\tNGAN\t2,5\t2,5\tN\n4\tTL\t\t2,5\tTL'}, meJson:{value:''}};
    const ctx = make(ids);
    new Script('let notice; showToast = value => { notice = value; }; parseModalTsv();').runInContext(ctx);
    const saved = ids.meJson.value;
    const rows = JSON.parse(saved);
    assert.deepEqual(rows.map(q=>[q.kind,q.points,q.key]), [['choice',2.5,'1'],['tf',2.5,'true'],['short',2.5,'2,5'],['essay',2.5,undefined]]);
    for (const invalid of ['1\tTN\tF\t2,5\tK','1\tDS\tKhác\t2,5\tK','1\t???\tB\t2,5\tK','1\tTN\tA\t0\tK','1\tTN\tA\t1\tK\n1\tTN\tB\t1\tK']) {
        ids.meTsv.value = invalid;
        assert.match(new Script('parseModalTsv(); notice').runInContext(ctx), /Dòng [12]:/);
        assert.equal(ids.meJson.value,saved);
    }
});
