import os,json,urllib.request,sys, re
from threading import Thread
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
root=Path(__file__).resolve().parent.parent
sdk=Path(os.environ['WEBTTS_TEST_SDK'])
os.chdir(root)
def request(url,payload,method='POST',headers={}):
    req=urllib.request.Request(url, data=json.dumps(payload).encode(), method=method, headers={'Content-Type':'application/json',**headers})
    with urllib.request.urlopen(req,timeout=6) as r:return json.load(r)
ids={}
for a in ['admin','teacher','student','other']:
    email=f'{a}@webtts.example'
    ids[a]=request('http://127.0.0.1:9208/identitytoolkit.googleapis.com/v1/accounts:signUp?key=testing', {'email':email,'password':'FakeTest-WebTTS-12345','returnSecureToken':True})['localId']
def roles():
    info={'name':'Toán 10A1 mẫu','year':'2026-2027','active':True}
    return {'lmsV3':True,'classRosterV3':{'10A1':{ids['student']:{'role':'student','name':'Học sinh thử'}}},'platformAdmins':{ids['admin']:True},'roleByUser':{ids['teacher']:{'10A1':{'role':'teacher','name':'Giáo viên thử'}},ids['student']:{'10A1':{'role':'student','name':'Học sinh thử'}},ids['other']:{'11A1':{'role':'student','name':'Học sinh lớp khác'}}},'classInfo':{'10A1':info,'11A1':{**info,'name':'Lớp khác'}}}
request('http://127.0.0.1:9207/.json?ns=demo-webtts-lms-default-rtdb',roles(),'PUT',{'Authorization':'Bearer owner'})
class Handler(SimpleHTTPRequestHandler):
    def log_message(self,*args):pass
server=ThreadingHTTPServer(('127.0.0.1',0), Handler)
Thread(target=server.serve_forever,daemon=True).start()
URL=f'http://127.0.0.1:{server.server_port}/lop-hoc-so/#kiem-thu'
def start(browser,w,who=None):
    p=browser.new_page(viewport={'width':w,'height':860})
    for name in ('app','auth','database'):
        p.route(f'**/firebase-{name}-compat.js', lambda route,_req,n=name: route.fulfill(status=200,content_type='application/javascript',body=(sdk/f'{n}.js').read_bytes()))
    for script in ('katex.min.js','auto-render.min.js'):
        if (sdk/script).exists():
            p.route('**/'+script, lambda route,_req,n=script: route.fulfill(status=200, content_type='application/javascript', body=(sdk/n).read_bytes()))
    p.route('https://drive.google.com/file/d/mock_pdf/preview',lambda route: route.fulfill(status=200,body='PDF mock'))
    p.goto(URL)
    expect(p.locator('#login')).to_be_visible(timeout=12000)
    if who:
        p.get_by_label('Email',exact=True).fill(f'{who}@webtts.example')
        p.get_by_label('Mật khẩu',exact=True).fill('FakeTest-WebTTS-12345')
        p.get_by_role('button',name='Đăng nhập',exact=True).click()
        expect(p.locator('#desk')).to_be_visible(timeout=12000)
    return p
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('WEBTTS_CHROMIUM','/usr/bin/chromium'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
    for w in (390,1440):
        errors=[]
        teacher=start(browser,w,'teacher')
        teacher.on('pageerror',lambda e:errors.append(str(e)))
        lesson=f'Bài nhiều phần {w} px'
        quiz=f'Kiểm tra {w} px'
        teacher.locator('#advanced-teach summary').click()
        f=teacher.locator('#sections-form')
        f.locator('[name=title]').fill(lesson)
        f.locator('[name=intro]').fill('Mở đầu.')
        f.locator('[name=part-title]').fill('Lý thuyết')
        f.locator('[name=part-body]').fill('Hàm số $y=2x+1$.')
        f.locator('#add-section').click()
        f.locator('[name=part-title]').nth(1).fill('Vận dụng')
        f.locator('[name=part-body]').nth(1).fill('Hãy trả lời bốn câu.')
        f.get_by_role('button',name='Đăng bài nhiều phần').click()
        expect(teacher.get_by_role('button',name='Bài nhiều phần: '+lesson)).to_be_visible(timeout=12000)
        teacher.get_by_role('button',name='Bài nhiều phần: '+lesson).click()
        part=teacher.locator('.lesson-part').first
        part.get_by_label('Ý kiến (gõ công thức giữa hai dấu $)').fill('Nhận xét $x+1$.')
        expect(part.locator('.discussion-preview .katex')).to_be_visible()
        part.locator('[name=link]').fill('https://drive.google.com/file/d/mock_doc/view')
        part.locator('[name=text]').evaluate("""el=>{
          const canvas=document.createElement('canvas');canvas.width=40;canvas.height=25;
          const bits=canvas.toDataURL('image/png').split(',')[1];
          const file=new File([Uint8Array.from(atob(bits),c=>c.charCodeAt(0))],'paste.png',{type:'image/png'});
          const dt=new DataTransfer();dt.items.add(file);
          el.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:dt}));
        }""")
        expect(part.get_by_alt_text('Ảnh sẽ gửi')).to_be_visible()
        part.get_by_role('button',name='Gửi thảo luận').click()
        expect(part.get_by_alt_text('Ảnh đính kèm')).to_be_visible()
        expect(part.get_by_role('link',name='Mở tài liệu đính kèm')).to_be_visible()
        expect(part).to_contain_text('Nhận xét')
        part.get_by_role('button',name='Ghim',exact=True).click()
        expect(part).to_contain_text('Ghim ·')
        teacher.get_by_role('button',name='Sửa và sắp xếp các phần').click()
        f.locator('fieldset').nth(1).get_by_role('button',name='↑ Lên').click()
        f.get_by_role('button',name='Lưu thay đổi bài giảng').click()
        expect(teacher.locator('#status')).to_contain_text('Đã lưu thay đổi')
        q=teacher.locator('#quiz-form')
        q.locator('[name=title]').fill(quiz)
        q.locator('[name=target]').select_option(label=lesson+' → Vận dụng')
        q.locator('#quiz-file').set_input_files(str(root/'_lms-firebase/examples/kiem-tra-nhanh-mau.json'))
        q.locator('#preview-quiz').click()
        expect(q.locator('#quiz-preview')).to_contain_text('4 câu')
        q.locator('#publish-quiz').click()
        expect(teacher.get_by_role('button',name='Kiểm tra nhanh: '+quiz)).to_be_visible(timeout=12000)
        expect(q.locator('#publish-quiz')).to_be_disabled()
        student=start(browser,w,'student')
        student.on('pageerror',lambda e:errors.append(str(e)))
        expect(student.locator('#advanced-teach')).to_be_hidden()
        student.get_by_role('button',name='Bài nhiều phần: '+lesson).click()
        expect(student.locator('#content')).to_contain_text('Lý thuyết')
        expect(student.locator('#content')).to_contain_text('1. Vận dụng')
        student.get_by_text('2. Lý thuyết',exact=True).click()
        theory=student.locator('.lesson-part').nth(1)
        expect(theory).to_contain_text('Nhận xét')
        expect(theory.get_by_alt_text('Ảnh đính kèm')).to_be_visible()
        expect(theory.locator('.note .katex').first).to_be_visible()
        theory.get_by_role('button',name='Trả lời').click()
        theory.get_by_label('Ý kiến (gõ công thức giữa hai dấu $)').fill('Em đã đọc.')
        theory.get_by_role('button',name='Gửi thảo luận').click()
        expect(theory).to_contain_text('Em đã đọc.')
        student.locator('#content').get_by_role('button',name='Kiểm tra nhanh: '+quiz).click()
        c=student.locator('#content')
        c.locator('input[name=q0][value=C]').check()
        c.locator('select[name=q1_0]').select_option('Đúng')
        c.locator('select[name=q1_1]').select_option('Sai')
        c.locator('[name=q2]').fill('4')
        c.locator('[name=q3]').fill('Hệ số góc dương.')
        c.get_by_role('button',name='Nộp kiểm tra nhanh').click()
        expect(c).to_contain_text('Mã biên nhận:',timeout=12000)
        expect(c.get_by_role('button',name='Nộp kiểm tra nhanh')).to_have_count(0)
        teacher.locator('#units').get_by_role('button',name='Kiểm tra nhanh: '+quiz).click()
        teacher.get_by_text(re.compile('Học sinh thử · ')).click()
        expect(teacher.locator('#content')).to_contain_text('Câu 2: a) Đúng; b) Sai')
        teacher.get_by_label('Điểm /10').fill('10')
        teacher.get_by_label('Nhận xét riêng cho học sinh').fill('Đã chấm bài thử.')
        teacher.get_by_role('button',name='Lưu phản hồi').click()
        expect(teacher.locator('#status')).to_contain_text('Đã lưu phản hồi riêng')
        student.get_by_role('button',name='Kiểm tra JSON/PDF').click()
        student.locator('#units').get_by_role('button',name='Kiểm tra nhanh: '+quiz).click()
        expect(c).to_contain_text('Đã chấm bài thử.')
        teacher.get_by_role('button',name='Chấm và xuất điểm').click()
        expect(teacher.locator('#reports')).to_contain_text('Học sinh thử')
        with teacher.expect_download() as dl:
            teacher.get_by_role('button',name='Tải CSV (mở bằng Excel)').click()
        assert 'Đã chấm bài thử.' in Path(dl.value.path()).read_text(encoding='utf-8')
        teacher.get_by_role('button',name='Đối chiếu tiến bộ').click()
        teacher.get_by_text('Thống kê theo bài và chủ đề đang hiển thị',exact=True).click()
        expect(teacher.locator('#reports')).to_contain_text('100.0%')
        teacher.get_by_role('button',name='Kiểm tra JSON/PDF').click()
        pdf=teacher.locator('#pdf-form')
        pdf.get_by_label('Tiêu đề').fill('PDF lớp thử '+str(w))
        pdf.get_by_label('Liên kết tệp đề PDF trên Drive').fill('https://drive.google.com/file/d/mock_pdf/view')
        pdf.get_by_label('Yêu cầu và cách nộp bài').fill('Giải rồi nộp đường dẫn bài làm.')
        pdf.get_by_role('button',name='Mở và xem trước đề PDF').click()
        expect(pdf.locator('iframe')).to_have_attribute('src','https://drive.google.com/file/d/mock_pdf/preview')
        pdf.get_by_label('Đã mở đủ trang và kiểm tra quyền xem của lớp').check()
        pdf.get_by_role('button',name='Giao đề PDF').click()
        expect(teacher.locator('#units')).to_contain_text('PDF lớp thử '+str(w))
        for page in (student,teacher):
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
        assert not errors,errors
        print(f'PASS {w}px: hai phần → tải JSON → nộp → nhận biên nhận và phản hồi',flush=True)
        teacher.close(); student.close()
    admin=start(browser,1440,'admin')
    admin.locator('#admin summary').click()
    bulk=admin.locator('#bulk-members')
    bulk.get_by_label('Mã lớp').fill('10A1')
    bulk.locator('textarea').fill(ids['other']+'\tHọc sinh lớp khác')
    bulk.get_by_role('button',name='Đối chiếu và thêm học sinh').click()
    expect(admin.locator('#status')).to_contain_text('Đã thêm 1 học sinh')
    admin.locator('#member-form').get_by_label('Mã lớp').fill('10A1')
    admin.locator('#member-form').get_by_label('UID từ trang Authentication của dự án LMS').fill(ids['other'])
    admin.locator('#member-form').get_by_label('Thao tác').select_option('remove')
    admin.get_by_role('button',name='Cập nhật quyền').click()
    expect(admin.locator('#status')).to_contain_text('Đã thu hồi quyền')
    admin.close()
    other=start(browser,390,'other')
    expect(other.locator('#classroom')).to_be_visible()
    expect(other.locator('#units')).not_to_contain_text('Kiểm tra')
    print('PASS lớp khác không thấy đề',flush=True)
