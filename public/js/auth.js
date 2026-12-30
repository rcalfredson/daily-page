document.addEventListener('DOMContentLoaded', async () => {
  const { userId, username, isLoggedIn, uiBase } = document.body.dataset;
  const base = (uiBase || '').replace(/\/$/, '');
  const serverUser = isLoggedIn === 'true' && userId && username
    ? { id: userId, username }
    : null;

  function showPhoto(avatar, src) {
    const previous = avatar.querySelector('img');
    if (!src || src === '/assets/img/default-pic.png') {
      previous?.remove();
      return;
    }

    const photo = previous || document.createElement('img');
    photo.alt = '';
    photo.referrerPolicy = 'no-referrer';
    photo.onerror = () => photo.remove();
    if (photo.getAttribute('src') !== src) photo.src = src;
    if (!previous) avatar.append(photo);
    // The server-rendered image might have failed before the listener ran.
    if (photo.complete && !photo.naturalWidth) photo.remove();
  }

  function publishAuthState(user) {
    const member = Boolean(user);
    const name = user?.username || '';
    const profilePath = name ? base + '/users/' + encodeURIComponent(name) : '';
    const path = window.location.pathname.replace(/\/$/, '');

    document.querySelectorAll('[data-nav-username]').forEach(el => { el.textContent = name; });
    document.querySelectorAll('[data-nav-profile]').forEach(link => {
      if (profilePath) link.setAttribute('href', profilePath);
      else link.removeAttribute('href');
      if (profilePath && (path === profilePath || path.startsWith(profilePath + '/'))) {
        link.setAttribute('aria-current', 'page');
      } else {
        link.removeAttribute('aria-current');
      }
    });
    const initial = Array.from(name.trim())[0] || '';
    document.querySelectorAll('.nav-avatar').forEach(avatar => {
      avatar.querySelector('[data-nav-initial]').textContent = initial.toLocaleUpperCase(document.documentElement.lang || 'en');
      const src = serverUser ? avatar.querySelector('img')?.getAttribute('src') : user?.profilePic;
      showPhoto(avatar, src);
    });

    document.querySelectorAll('[data-nav-member]').forEach(el => { el.hidden = !member; });
    document.querySelectorAll('[data-nav-guest]').forEach(el => { el.hidden = member; });
    document.body.dataset.isLoggedIn = String(member);
    document.body.dataset.userId = user?.id || '';
    document.body.dataset.username = name;
    window.dispatchEvent(new CustomEvent('auth:state-changed', {
      detail: { isLoggedIn: member, user }
    }));
  }

  async function logout() {
    try {
      await fetch('/api/v1/auth/logout', { method: 'POST', credentials: 'include' });
      window.location.href = base + '/';
    } catch (err) {
      console.error('Logout error:', err);
    }
  }

  document.querySelectorAll('[data-nav-logout]').forEach(el => el.addEventListener('click', logout));
  window.addEventListener('profile:photo-changed', event => {
    document.querySelectorAll('.nav-avatar').forEach(avatar => showPhoto(avatar, event.detail.imageUrl));
  });

  if (serverUser) {
    publishAuthState(serverUser);
    return;
  }

  let user = null;
  try {
    const res = await fetch('/api/v1/auth/me', { credentials: 'include' });
    if (res.ok) {
      const viewer = await res.json();
      if (viewer?.id && viewer.username) user = viewer;
    } else if (res.status !== 401) {
      console.warn('auth/me non-OK:', res.status);
    }
  } catch (error) {
    console.warn('auth/me network error:', error);
  }
  publishAuthState(user);
});
