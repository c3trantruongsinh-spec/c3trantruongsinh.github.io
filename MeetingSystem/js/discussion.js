// ============================================================
// DISCUSSION MODULE - Render and manage discussions
// ĐÃ NÂNG CẤP: Tích hợp Quill.js Rich Text Editor
// ============================================================

const discussionMedia = window.WebttsDiscussionMedia;
const isDiscussionKey = value => typeof value==='string' && /^[A-Za-z0-9_-]{1,100}$/.test(value);

// Legacy discussions and media use separate records. The image is never written to legacy content.
async function scopedDiscussionMedia(meetingId, meeting) {
    const uid=getCurrentUid();
    const team=String(meeting?.teamId||'');
    if(!uid||!/^[A-Za-z0-9_-]{1,100}$/.test(team))return '';
    try {
        const staff=(await db.ref('resourceLibraryStaff/'+uid).once('value')).val();
        return staff?.active===true&&staff.teamId===team?'discussionMediaV1/'+team+'/'+meetingId:'';
    } catch { return ''; }
}

function discussionDriveUrl(value) {
    try {
        const url = new URL(value);
        return url.protocol === 'https:' && ['drive.google.com','docs.google.com'].includes(url.hostname)
            && !url.username && !url.password && !url.port && url.href.length <= 700 ? url.href : '';
    } catch { return ''; }
}

function discussionSafeRich(raw, editing = false) {
    const input = String(raw || '');
    const output = document.createElement('div');
    if (!isHtmlContent(input)) { output.textContent = input; return output.innerHTML.replace(/\n/g,'<br>'); }
    const t = document.createElement('template');
    t.innerHTML = input;
    const inline = new Set(['P','BR','DIV','STRONG','B','EM','I','U','S','UL','OL','LI','BLOCKQUOTE','PRE','CODE','SUB','SUP']);
    const visit = (orig, target) => {
        if (orig.nodeType === 3) { target.append(document.createTextNode(orig.textContent)); return; }
        if (orig.nodeType !== 1) return;
        let next = target;
        if (orig.tagName === 'SPAN' && orig.classList.contains('ql-formula')) {
            const formula = (orig.getAttribute('data-value') || '').slice(0,1200);
            if (formula) {
                if (editing) { const span=document.createElement('span');span.className='ql-formula';span.dataset.value=formula;target.append(span); }
                else target.append(document.createTextNode('$'+formula+'$'));
            }
            return;
        }
        if (orig.tagName === 'IMG') {
            const src = orig.getAttribute('src') || '';
            if (/^https:\/\/res\.cloudinary\.com\/[A-Za-z0-9_/.%,-]+$/.test(src)) {
                const a=document.createElement('a');a.textContent='Mở ảnh đã đính kèm';a.href=src;
                a.target='_blank';a.rel='noopener noreferrer';target.append(a);
            }
            return;
        }
        if (orig.tagName === 'A') {
            const href = discussionDriveUrl(orig.getAttribute('href'));
            if(href || /^https:\/\/res\.cloudinary\.com\/[A-Za-z0-9_/.%,-]+$/.test(orig.getAttribute('href')||'')){
                next=document.createElement('a');next.href=href||orig.getAttribute('href');
                next.target='_blank';next.rel='noopener noreferrer';target.append(next);
            }
        } else if (inline.has(orig.tagName)) {next=document.createElement(orig.tagName.toLowerCase());target.append(next);}
        else if (['SCRIPT','STYLE','IFRAME','SVG','MATH','OBJECT','TEMPLATE','INPUT','FORM','VIDEO','AUDIO'].includes(orig.tagName)) return;
        for (const item of orig.childNodes) visit(item,next);
    };
    for (const item of t.content.childNodes) visit(item,output);
    return output.innerHTML;
}

function discussionControls(quill, host, existingImage = '', permitted = false) {
    const input=document.createElement('input');input.type='file';input.accept='image/png,image/jpeg,image/webp';
    const label=document.createElement('label');label.textContent='Chọn ảnh hoặc dán vào ô ý kiến: ';label.append(input);
    const out=document.createElement('div');out.className='discussion-inline-image';
    const preview=document.createElement('div');preview.className='discussion-live-math';preview.setAttribute('aria-label','Xem trước công thức');
    const remove=document.createElement('button');remove.type='button';remove.className='btn-secondary';remove.textContent='Bỏ ảnh';
    const note=document.createElement('p');note.className='discussion-privacy';note.setAttribute('aria-live','polite');
    const defaults='Một ảnh PNG/JPG/WebP, tệp nguồn tối đa 5 MB. Ảnh chỉ lưu trong thảo luận; không gửi dữ liệu cá nhân.';
    let current=discussionMedia.valid(existingImage)?existingImage:'', busy=false, version=0;
    const draw=()=>{out.replaceChildren();const img=discussionMedia.image(current,'Ảnh sẽ gửi');if(img)out.append(img);remove.hidden=!img;};
    const accept=async file=>{
        if(!permitted){note.textContent='Chưa có quyền đính kèm ảnh trực tiếp trong tổ này. Có thể gắn ảnh bằng link Drive được cấp quyền.';return;}
        const turn=++version;busy=true;note.textContent='Đang nén ảnh…';
        try {const value=await discussionMedia.encode(file);if(turn===version){current=value;draw();note.textContent=defaults;}}
        catch(e){if(turn===version)note.textContent=e.message;}
        finally{if(turn===version)busy=false;input.value='';}
    };
    remove.onclick=()=>{version++;busy=false;current='';draw();note.textContent=defaults;};
    input.disabled=!permitted;
    input.onchange=()=>{if(input.files[0])accept(input.files[0]);};
    // Do not let Quill paste HTML, auto-load remote images, or upload images outside Firebase.
    discussionMedia.pasteImage(quill.root,accept);
    quill.root.addEventListener('paste',e=>{
        const plain=e.clipboardData?.getData('text/plain'); if(plain===undefined)return;
        e.preventDefault();e.stopImmediatePropagation();
        const r=quill.getSelection(true)||{index:quill.getLength()-1,length:0};
        if(r.length)quill.deleteText(r.index,r.length,'user');quill.insertText(r.index,plain.slice(0,5000),'user');
        quill.setSelection(r.index+Math.min(plain.length,5000),0);
    },true);
    quill.root.addEventListener('drop',e=>{
        e.preventDefault();e.stopImmediatePropagation();
        const f=e.dataTransfer?.files?.[0];if(f)accept(f);
    },true);
    const refresh=discussionMedia.bindPreview(quill.root,preview,()=>quill.getContents().ops.map(o=>
        typeof o.insert==='string'?o.insert:o.insert?.formula?'$'+o.insert.formula+'$':'').join(''));
    quill.on('text-change',refresh);
    quill.discussionImage=()=>{if(busy)throw Error('Chờ ảnh xử lý xong.');return current;};
    quill.discussionPickImage=()=>input.click();
    const replying=document.createElement('button');replying.type='button';replying.className='btn-secondary';replying.textContent='Hủy trả lời';replying.hidden=true;
    replying.onclick=()=>{quill.discussionReplyTo=null;replying.hidden=true;quill.root.setAttribute('data-placeholder','Nhập ý kiến…');};
    quill.discussionReplyButton=replying;
    host.after(preview,replying,label,out,remove,note);note.textContent=permitted?defaults:'Ảnh trực tiếp chỉ dành cho thành viên đã xác minh cùng tổ. Các thành viên khác có thể gắn link Drive.';draw();
}
/**
 * Render discussion section for a meeting
 * @param {string} meetingId
 * @param {string} contentId
 * @param {HTMLElement} container
 * @param {boolean} readOnly
 */
async function renderDiscussions(meetingId, contentId, container, readOnly = false) {
    try {
        if(!isDiscussionKey(meetingId)||(contentId&&!isDiscussionKey(contentId)))throw Error('Mã cuộc họp hoặc nội dung không hợp lệ.');
        const discussions = (await getDiscussions(meetingId, contentId)).filter(d=>isDiscussionKey(d.id)&&(!d.contentId||isDiscussionKey(d.contentId)));
        const uid = getCurrentUid();
        const role = await getCurrentUserRole();
        const isLeader = role === 'truong_to' || role === 'admin' 
                      || role === 'to_pho' || role === 'nhom_truong';
        const meeting = await getMeeting(meetingId);
        const isClosed = meeting && meeting.status === 'CLOSED';
        const mediaPath=await scopedDiscussionMedia(meetingId,meeting);
        let photos={};
        if(mediaPath){
            try { photos=(await db.ref(mediaPath).once('value')).val()||{}; } catch {}
        }
        for(const d of discussions)d.privateImage=photos[d.id]?.data||'';

        
        const threads = [];
        const replies = {};
        
        discussions.forEach(d => {
            if (d.parentId) {
                if (!replies[d.parentId]) replies[d.parentId] = [];
                replies[d.parentId].push(d);
            } else {
                threads.push(d);
            }
        });
        
        threads.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
        
        const inputKey = contentId || 'all';
        
        let html = `
            <div class="discussion-thread">
                ${threads.length === 0 ? `
                    <div class="empty-state" style="padding:16px;">
                        <i class="fas fa-comments" style="font-size:28px;"></i>
                        <p>Chưa có ý kiến nào.</p>
                    </div>
                ` : `
                    ${threads.map(t => renderDiscussionItem(t, replies[t.id] || [], uid, isLeader, readOnly, isClosed, meetingId)).join('')}
                `}
            </div>
        `;
        
        if (!readOnly && uid && !isClosed) {
            const formKey = `disc_${inputKey}`;
            if (!window._pendingLinks) window._pendingLinks = {};
            window._pendingLinks[formKey] = [];
            
            html += `
                <div class="discussion-form" id="discussionForm_${inputKey}">
                    <h4 style="margin-bottom:8px;font-size:15px;">
                        💬 Viết ý kiến của bạn
                        <span style="font-size:11px;color:var(--gray-500);font-weight:400;margin-left:6px;">
                            (Hỗ trợ in đậm, in nghiêng, gạch chân, danh sách)
                        </span>
                    </h4>
                    <div id="discussionEditorContainer_${inputKey}" style="background:#fff;border-radius:8px;"></div>
                    
                    <div style="margin-top:12px;padding:12px;background:var(--gray-50);border-radius:8px;">
                        <div style="font-size:13px;font-weight:600;color:var(--gray-600);margin-bottom:8px;">
                            🔗 Đính kèm PDF, Word, slide hoặc tài liệu trên Drive
                        </div>
                        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
                            <input type="text" id="attachUrl_${formKey}" placeholder="https://drive.google.com/file/d/.../view" style="flex:2;min-width:200px;padding:8px 12px;border:2px solid var(--gray-200);border-radius:6px;font-size:13px;">
                            <input type="text" id="attachName_${formKey}" placeholder="Tên file (tùy chọn)" style="flex:1;min-width:120px;padding:8px 12px;border:2px solid var(--gray-200);border-radius:6px;font-size:13px;">
                            <button type="button" class="btn-secondary" style="padding:8px 14px;font-size:13px;" onclick="addAttachmentTagFromInput('${formKey}')">
                                <i class="fas fa-plus"></i> Thêm link
                            </button>
                        </div>
                        <div id="attachList_${formKey}" style="margin-top:8px;display:flex;flex-wrap:wrap;gap:4px;">
                            <span style="font-size:13px;color:var(--gray-400);font-style:italic;">Chưa có tài liệu đính kèm.</span>
                        </div>
                    </div>
                    
                    <div class="form-actions" style="margin-top:12px;">
                        <button class="btn-primary" onclick="submitDiscussion('${meetingId}', '${contentId || ''}')" style="margin-left:auto;">
                            <i class="fas fa-paper-plane"></i> Gửi
                        </button>
                    </div>
                </div>
            `;
        }
        
        container.innerHTML = html;
        container.querySelectorAll('.discussion-content').forEach(el=>discussionMedia.math(el));
        
        // ==== Khởi tạo Quill cho form input ====
        if (!readOnly && uid && !isClosed) {
                const editorKey = `discussion_${inputKey}`;
                window._discussionQuills = window._discussionQuills || {};
                window._discussionQuills[editorKey] = initQuillEditor(
                    `#discussionEditorContainer_${inputKey}`,
                    '',
                    'Nhập ý kiến. Gõ công thức giữa hai dấu $, hoặc dùng nút công thức.',
                    { privateDiscussion: true }
                );
                const editor=window._discussionQuills[editorKey];
                const host=document.getElementById('discussionEditorContainer_'+inputKey);
                if(editor&&host){editor.discussionMediaPath=mediaPath;discussionControls(editor,host,'',!!mediaPath);}
        }
        
    } catch (error) {
        console.error('Error rendering discussions:', error);
        container.innerHTML = `<p class="error">Lỗi tải thảo luận: ${escapeHtml(error.message)}</p>`;
    }
}

/**
 * Render một discussion item
 * ĐÃ NÂNG CẤP: Render content dùng renderRichContent (backward compat)
 * @param {Object} discussion
 * @param {Array} replies
 * @param {string} currentUid
 * @param {boolean} isLeader
 * @param {boolean} readOnly
 * @param {boolean} isClosed
 * @param {string} meetingId
 * @returns {string} HTML
 */
function renderDiscussionItem(discussion, replies, currentUid, isLeader, readOnly, isClosed, meetingId) {
    const isAuthor = discussion.authorId === currentUid;
    const canEdit = (isAuthor || isLeader) && !isClosed;
    const canDelete = (isAuthor || isLeader) && !isClosed;
    const time = formatDate(discussion.createdAt, true);
    const isEdited = discussion.status === 'EDITED';
    const parentMeetingId = meetingId || discussion.meetingId || '';
    
    let html = `
        <div class="discussion-item" id="disc_${discussion.id}">
            <div class="discussion-author">
                <span class="avatar">${escapeHtml(String(discussion.authorName || 'U').charAt(0).toUpperCase())}</span>
                <span>${escapeHtml(discussion.authorName || 'Người dùng')}</span>
                <span class="discussion-time">${time}</span>
                ${isEdited ? `<span style="font-size:12px;color:var(--gray-400);margin-left:4px;">✏️ Đã sửa</span>` : ''}
            </div>
            <div class="discussion-content" style="line-height:1.7;">${discussionSafeRich(discussion.content)}</div>
    `;
    
    const picture = discussionMedia.image(discussion.privateImage);
    if(picture) html += '<div class="discussion-inline-image">'+picture.outerHTML+'</div>';
    if (discussion.attachments && Object.keys(discussion.attachments).length > 0) {
        html += `<div class="discussion-attachments">`;
        Object.values(discussion.attachments).forEach(att => {
            const safeUrl = discussionDriveUrl(att.url);
            if (!safeUrl) return;
            const fileId = String(att.fileId || extractGoogleDriveId(safeUrl) || '');
            const fileIdShort = fileId.substring(0, 12);
            
            html += `
                <a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer"
                   class="attachment"
                   style="display:inline-flex;align-items:center;gap:8px;padding:6px 12px;background:var(--gray-100);border-radius:8px;text-decoration:none;color:var(--primary);font-size:13px;margin:2px;"
                   title="File ID: ${escapeHtml(fileId)}">
                    <i class="fas fa-external-link-alt"></i>
                    <span style="font-weight:500;">${escapeHtml(att.fileName)}</span>
                    <span style="font-size:10px;color:var(--gray-400);font-family:monospace;">
                        [${escapeHtml(fileIdShort)}…]
                    </span>
                </a>
            `;
        });
        html += `</div>`;
    }
    
    if (!readOnly && currentUid) {
        html += `
            <div class="discussion-actions">
                ${!isClosed ? `
                    <button class="btn-secondary" style="padding:4px 12px;font-size:13px;" onclick="showReplyForm('${discussion.id}', '${discussion.contentId || ''}')">
                        <i class="fas fa-reply"></i> Phản hồi
                    </button>
                ` : ''}
                ${canEdit ? `
                    <button class="btn-secondary" style="padding:4px 12px;font-size:13px;" onclick="editDiscussion('${parentMeetingId}', '${discussion.id}', '${discussion.contentId || ''}')">
                        <i class="fas fa-edit"></i> Sửa
                    </button>
                ` : ''}
                ${canDelete ? `
                    <button class="btn-danger" style="padding:4px 12px;font-size:13px;background:#dc2626;color:#fff;border:none;border-radius:6px;font-weight:600;cursor:pointer;display:inline-flex;align-items:center;gap:4px;" onclick="deleteDiscussionConfirm('${parentMeetingId}', '${discussion.id}', '${discussion.contentId || ''}')">
                        <i class="fas fa-trash-alt"></i> Xóa
                    </button>
                ` : ''}
            </div>
        `;
    }
    
    if (replies && replies.length > 0) {
        html += `
            <div class="discussion-reply-count" onclick="toggleReplies('${discussion.id}')">
                💬 ${replies.length} phản hồi
            </div>
            <div id="replies_${discussion.id}" style="display:none;">
                ${replies.map(r => renderDiscussionItem(r, [], currentUid, isLeader, readOnly, isClosed, meetingId)).join('')}
            </div>
        `;
    }
    
    html += `</div>`;
    return html;
}

/**
 * Submit a discussion — Lấy HTML từ Quill
 * @param {string} meetingId
 * @param {string} contentId
 * @param {string} parentId
 */
async function submitDiscussion(meetingId, contentId, parentId = null) {
    const uid = getCurrentUid();
    if (!uid) {
        showToast('Vui lòng đăng nhập', 'error');
        return;
    }
    
    const inputKey = contentId || 'all';
    const editorKey = `discussion_${inputKey}`;
    
    // Lấy Quill instance
    const quill = window._discussionQuills && window._discussionQuills[editorKey];
    if (!quill) {
        showToast('Editor chưa sẵn sàng. Vui lòng refresh trang.', 'error');
        return;
    }
    
    if (quill.discussionSending) return;
    let image;
    try { image=quill.discussionImage(); } catch(e) { showToast(e.message,'warning'); return; }
    const htmlContent = discussionSafeRich(quill.root.innerHTML,true);
    const plainText = quill.getText().trim() || quill.root.querySelector('.ql-formula');
    if(htmlContent.length>16000){showToast('Ý kiến quá dài, vui lòng rút gọn.','warning');return;}
    const formKey = `disc_${inputKey}`;
    const pendingInput = document.getElementById('attachUrl_'+formKey);
    if(pendingInput?.value.trim() && !addAttachmentTagFromInput(formKey))return;
    const pendingLinks = getPendingLinks(formKey).filter(l=>discussionDriveUrl(l.url));
    if(!plainText&&!image&&!pendingLinks.length){showToast('Nhập ý kiến hoặc đính kèm ảnh/tài liệu.','warning');return;}
    parentId = parentId || quill.discussionReplyTo || null;
    const attachments = {};
    pendingLinks.forEach(link => {
        const firebaseKey = `gdrive_${link.fileId}`;
        attachments[firebaseKey] = {
            fileName: link.fileName,
            fileType: 'application/octet-stream',
            url: link.url,
            fileId: link.fileId,
            source: 'googledrive',
            uploadedBy: uid,
            uploadedAt: firebase.database.ServerValue.TIMESTAMP
        };
    });
    
    quill.discussionSending=true;
    try {
        await addDiscussion(meetingId, {
            contentId: contentId || null,
            content: htmlContent,
            parentId: parentId,
            attachments: attachments
        },image?{path:quill.discussionMediaPath,data:image}:null);
        
        showToast('Đã gửi ý kiến thành công!', 'success');
        
        // Reset Quill
        quill.setContents([]);
        resetPendingLinks(formKey);
        
        const container = document.getElementById(`discussions_${inputKey}`);
        if (container && typeof renderDiscussions === 'function') {
            await renderDiscussions(meetingId, contentId, container);
            container.dataset.loaded = 'true';
        }
        
        if (contentId) {
            const toggleBtn = document.querySelector(`[data-disc-toggle="${contentId}"]`);
            if (toggleBtn) {
                const badge = toggleBtn.querySelector('.count-badge');
                if (badge) {
                    const current = parseInt(badge.textContent) || 0;
                    badge.textContent = current + 1;
                }
            }
        }
    } catch (error) {
        console.error('Error submitting discussion:', error);
        showToast('Lỗi gửi ý kiến: ' + error.message, 'error');
    } finally { quill.discussionSending=false; }
}

/**
 * Show reply form
 */
function showReplyForm(parentId, contentId) {
    const inputKey = contentId || 'all';
    const editorKey = `discussion_${inputKey}`;
    const quill = window._discussionQuills && window._discussionQuills[editorKey];
    if (quill) {
        quill.focus();
        const editorEl = document.querySelector(`#discussionEditorContainer_${inputKey} .ql-editor`);
        if (editorEl) {
            editorEl.setAttribute('data-placeholder', 'Phản hồi ý kiến này...');
        }
        quill.discussionReplyTo = parentId;
        if(quill.discussionReplyButton)quill.discussionReplyButton.hidden=false;
    }
}

/**
 * Edit a discussion — Dùng Quill editor
 */
async function editDiscussion(meetingId, discussionId, contentId) {
    if (!meetingId) {
        showToast('Không xác định được cuộc họp. Vui lòng refresh trang.', 'error');
        return;
    }
    
    const snapshot = await db.ref(`discussions/${meetingId}/${discussionId}`).once('value');
    const disc = snapshot.val();
    if (!disc) {
        showToast('Không tìm thấy ý kiến', 'error');
        return;
    }
    
    if (await isMeetingClosed(meetingId)) {
        showToast('Không thể sửa ý kiến trong cuộc họp đã chốt', 'error');
        return;
    }
    
    const currentContent = disc.content || '';
    const oldAttachments = disc.attachments || {};
    const mediaPath=await scopedDiscussionMedia(meetingId,await getMeeting(meetingId));
    let originalImage='';
    if(mediaPath){
        try {originalImage=(await db.ref(mediaPath+'/'+discussionId).once('value')).val()?.data||'';} catch {}
    }
    
    const lockedLinks = Object.values(oldAttachments).map(att => ({
        url: att.url,
        fileId: att.fileId || extractGoogleDriveId(att.url) || '',
        fileName: att.fileName || 'Tài liệu',
        isNew: false
    }));
    
    const formKey = `edit_disc_${discussionId}`;
    if (!window._pendingLinks) window._pendingLinks = {};
    window._pendingLinks[formKey] = [...lockedLinks];
    
    window._activeEditDiscussionQuill = null;
    
    showModal('✏️ Sửa ý kiến', `
        <div class="form-group">
            <label>Nội dung</label>
            <div id="editDiscussionEditorContainer" style="background:#fff;border-radius:8px;"></div>
        </div>
        
        <div class="form-group">
            <label>🔗 Tài liệu đính kèm</label>
            <div style="padding:12px;background:var(--gray-50);border-radius:8px;">
                <div id="attachList_${formKey}" style="display:flex;flex-wrap:wrap;gap:4px;margin-bottom:8px;">
                    ${renderAttachmentTags(lockedLinks, formKey)}
                </div>
                <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:8px;">
                    <input type="text" id="attachUrl_${formKey}" placeholder="https://drive.google.com/file/d/.../view" style="flex:2;min-width:180px;padding:8px 12px;border:2px solid var(--gray-200);border-radius:6px;font-size:13px;">
                    <input type="text" id="attachName_${formKey}" placeholder="Tên file" style="flex:1;min-width:100px;padding:8px 12px;border:2px solid var(--gray-200);border-radius:6px;font-size:13px;">
                    <button type="button" class="btn-secondary" style="padding:8px 14px;font-size:13px;" onclick="addAttachmentTagFromInput('${formKey}', true)">
                        <i class="fas fa-plus"></i> Thêm link
                    </button>
                </div>
                <p style="font-size:12px;color:var(--gray-500);margin-top:8px;">
                    <i class="fas fa-lock"></i> Link cũ đã được khóa để đảm bảo tính toàn vẹn – chỉ có thể thêm link mới.
                </p>
            </div>
        </div>
    `, [
        { text: 'Hủy', class: 'btn-secondary', action: 'close' },
        {
            text: 'Lưu',
            class: 'btn-primary',
            action: 'save',
            onClick: async (close) => {
                const quill = window._activeEditDiscussionQuill;
                if (!quill) {
                    showToast('Editor chưa sẵn sàng. Vui lòng đóng và mở lại.', 'error');
                    return;
                }
                
                let image;
                try { image=quill.discussionImage(); } catch(e) { showToast(e.message,'warning'); return; }
                const htmlContent = discussionSafeRich(quill.root.innerHTML,true);
                const plainText = quill.getText().trim() || quill.root.querySelector('.ql-formula');
                if(htmlContent.length>16000){showToast('Ý kiến quá dài, vui lòng rút gọn.','warning');return;}
                const pendingInput=document.getElementById('attachUrl_'+formKey);
                if(pendingInput?.value.trim()&&!addAttachmentTagFromInput(formKey,true))return;
                if (!plainText&&!image&&!getPendingLinks(formKey).some(l=>discussionDriveUrl(l.url))) {
                    showToast('Vui lòng nhập nội dung', 'warning');
                    return;
                }
                
                const allLinks = getPendingLinks(formKey);
                const newLinks = allLinks.filter(l => l.isNew === true && discussionDriveUrl(l.url));
                
                const newAttachments = {};
                newLinks.forEach(link => {
                    const key = `gdrive_${link.fileId}`;
                    newAttachments[key] = {
                        fileName: link.fileName,
                        fileType: 'application/octet-stream',
                        url: link.url,
                        fileId: link.fileId,
                        source: 'googledrive',
                        uploadedBy: getCurrentUid(),
                        uploadedAt: firebase.database.ServerValue.TIMESTAMP
                    };
                });
                
                try {
                    await updateDiscussion(meetingId, discussionId, { content: htmlContent },
                        mediaPath&&image!==originalImage?{path:mediaPath,data:image}:null);
                    
                    for (const key of Object.keys(newAttachments)) {
                        await db.ref(`discussions/${meetingId}/${discussionId}/attachments/${key}`).set(newAttachments[key]);
                    }
                    
                    showToast('✅ Đã cập nhật ý kiến', 'success');
                    window._activeEditDiscussionQuill = null;
                    close();
                    resetPendingLinks(formKey);
                    
                    const container = document.getElementById(`discussions_${contentId || 'all'}`);
                    if (container) {
                        await renderDiscussions(meetingId, contentId || null, container);
                    }
                } catch (error) {
                    showToast('Lỗi: ' + error.message, 'error');
                }
            }
        }
    ]);
    
    setTimeout(function() {
        window._activeEditDiscussionQuill = initQuillEditor(
            '#editDiscussionEditorContainer',
            discussionSafeRich(currentContent,true),
            'Nhập nội dung. Gõ công thức giữa hai dấu $.',
            { privateDiscussion: true }
        );
        if (window._activeEditDiscussionQuill) {
            discussionControls(window._activeEditDiscussionQuill,document.getElementById('editDiscussionEditorContainer'),originalImage,!!mediaPath && disc.authorId===getCurrentUid());
            window._activeEditDiscussionQuill.focus();
        }
    }, 80);
}

/**
 * Xác nhận xóa ý kiến
 */
function deleteDiscussionConfirm(meetingId, discussionId, contentId) {
    if (!meetingId) {
        showToast('Không xác định được cuộc họp. Vui lòng refresh trang.', 'error');
        return;
    }
    
    showConfirm(
        '🗑️ Xóa ý kiến',
        `<div style="line-height:1.7;">
            Bạn có chắc chắn muốn xóa ý kiến này?
            <br><br>
            <div style="padding:12px;background:#fef2f2;border-left:3px solid #dc2626;border-radius:6px;">
                <strong style="color:#991b1b;">⚠️ Lưu ý:</strong>
                <div style="color:#7f1d1d;font-size:14px;margin-top:4px;">
                    Nếu ý kiến này có phản hồi của người khác, các phản hồi cũng sẽ bị xóa theo.
                    Hành động này không thể hoàn tác.
                </div>
            </div>
        </div>`,
        async () => {
            try {
                const mediaPath=await scopedDiscussionMedia(meetingId,await getMeeting(meetingId));
                if(mediaPath)await db.ref(mediaPath+'/'+discussionId).remove().catch(()=>{});
                await removeDiscussion(meetingId, discussionId);
                showToast('🗑️ Đã xóa ý kiến thành công!', 'success', 3000);
                
                const container = document.getElementById(`discussions_${contentId || 'all'}`);
                if (container) {
                    await renderDiscussions(meetingId, contentId || null, container);
                }
                
                if (contentId) {
                    const toggleBtn = document.querySelector(`[data-disc-toggle="${contentId}"]`);
                    if (toggleBtn) {
                        const badge = toggleBtn.querySelector('.count-badge');
                        if (badge) {
                            const current = parseInt(badge.textContent) || 0;
                            badge.textContent = Math.max(0, current - 1);
                        }
                    }
                }
            } catch (error) {
                console.error('Delete discussion error:', error);
                showToast('❌ Lỗi xóa ý kiến: ' + error.message, 'error', 5000);
            }
        },
        '🗑️ Xóa ý kiến'
    );
}

/**
 * Toggle replies visibility
 */
function toggleReplies(discussionId) {
    const container = document.getElementById(`replies_${discussionId}`);
    if (container) {
        container.style.display = container.style.display === 'none' ? 'block' : 'none';
    }
}

/**
 * Open image preview in modal
 */
function openImagePreview(url) {
    showModal('Xem ảnh', `
        <div style="text-align:center;">
            <img src="${url}" alt="Hình ảnh" style="max-width:100%;max-height:70vh;border-radius:4px;">
        </div>
    `, []);
}

/**
 * Open PDF preview in modal
 */
function openPDFPreview(url, fileName) {
    showModal(`📄 ${fileName}`, `
        <div style="text-align:center;padding:10px;">
            <iframe src="${url}" style="width:100%;height:60vh;border:none;border-radius:4px;"></iframe>
            <div style="margin-top:10px;">
                <a href="${url}" target="_blank" class="btn-primary" style="display:inline-flex;gap:8px;">
                    <i class="fas fa-external-link-alt"></i> Mở trong tab mới
                </a>
            </div>
        </div>
    `, []);
}

// ============================================================
// EXPORTS
// ============================================================
window.renderDiscussions = renderDiscussions;
window.renderDiscussionItem = renderDiscussionItem;
window.submitDiscussion = submitDiscussion;
window.showReplyForm = showReplyForm;
window.editDiscussion = editDiscussion;
window.deleteDiscussionConfirm = deleteDiscussionConfirm;
window.toggleReplies = toggleReplies;
window.openImagePreview = openImagePreview;
window.openPDFPreview = openPDFPreview;