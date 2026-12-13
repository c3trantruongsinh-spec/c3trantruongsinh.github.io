(() => {
  'use strict';
  const initCompactAccountMenu = () => {
    const menu = document.getElementById('accountMenu');
    if (!menu || menu.dataset.ready) return;
    menu.dataset.ready = '1';
    const trigger = menu.querySelector('summary');
    const close = () => { menu.open = false; };
    const avatar = document.getElementById('userAvatar');
    // Reuse the authentication flow and existing action handlers, not another login.
    const refresh = () => {
      if (!menu.open) return;
      const user = window.currentUser;
      document.getElementById('accountMenuEmail').textContent =
        user?.email && user.email !== document.getElementById('userName').textContent ? user.email : '';
      const providers = window.auth?.currentUser?.providerData || [];
      const googleOnly = providers.some(p => p.providerId === 'google.com') &&
        !providers.some(p => p.providerId === 'password');
      document.getElementById('changePasswordBtn').hidden = googleOnly;
      document.getElementById('accountGoogleSecurity').hidden = !googleOnly;
      if (avatar && user && !avatar.querySelector('img')) {
        avatar.textContent = (user.displayName || 'T').trim().charAt(0).toUpperCase() || 'T';
      }
    };
    menu.addEventListener('toggle', refresh);
    ['changePasswordBtn', 'logoutBtn'].forEach(id => document.getElementById(id)?.addEventListener('click', close));
    document.addEventListener('pointerdown', event => {
      if (menu.open && !menu.contains(event.target)) close();
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && menu.open) {
        close();
        if (menu.contains(document.activeElement)) trigger?.focus();
      }
    });
  };

  const initDigitalClassroom = () => {
    const start = document.getElementById('launchDigitalClassroom');
    if (!start || start.dataset.ready) return;
    start.dataset.ready = '1';
    const status = document.getElementById('digitalClassroomStatus');
    const host = document.getElementById('digitalClassroomFrame');
    const source = new URL('lop-hoc-so/classroom-demo.txt?v=1', document.baseURI);
    start.addEventListener('click', async () => {
      if (host.querySelector('iframe')) return;
      start.disabled = true;
      status.hidden = false;
      status.textContent = 'Đang mở lớp mẫu…';
      const controller = new AbortController();
      const expiry = setTimeout(() => controller.abort(), 12000);
      try {
        const response = await fetch(source, {signal: controller.signal, credentials: 'same-origin'});
        if (!response.ok) throw new Error('Lỗi tải lớp mẫu');
        const markup = await response.text();
        if (!markup.startsWith('<!DOCTYPE html>') || !markup.includes('id="demoQuickBox"')) {
          throw new Error('Tệp lớp mẫu không hợp lệ');
        }
        const frame = document.createElement('iframe');
        frame.title = 'Lớp học số: dữ liệu mẫu';
        frame.className = 'digital-classroom-frame';
        // Opaque origin: the lesson content cannot read or reuse WEBTTS/Firebase sessions.
        frame.setAttribute('sandbox', 'allow-scripts allow-downloads');
        frame.referrerPolicy = 'no-referrer';
        frame.srcdoc = markup;
        host.replaceChildren(frame);
        status.hidden = true;
        start.hidden = true;
        frame.focus();
      } catch {
        status.textContent = 'Chưa mở được lớp mẫu. Thầy cô có thể thử lại.';
        start.textContent = 'Thử lại';
        start.disabled = false;
      } finally {
        clearTimeout(expiry);
      }
    });
  };

  window.initCompactAccountMenu = initCompactAccountMenu;
  window.initDigitalClassroom = initDigitalClassroom;
})();
