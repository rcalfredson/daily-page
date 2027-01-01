document.addEventListener('DOMContentLoaded', () => {
  const button = document.querySelector('.star-btn');
  if (!button) return;
  const archived = button.dataset.archived === 'true';
  const status = document.querySelector('.room-star-status');
  const { roomId, on, off, remove, error } = button.dataset;
  button.hidden = false;

  function updateLabel() {
    const selected = button.getAttribute('aria-pressed') === 'true';
    button.title = selected ? remove : off;
    button.querySelector('span').textContent = archived ? remove : selected ? on : off;
  }

  updateLabel();
  button.addEventListener('click', async () => {
    if (document.body.dataset.isLoggedIn !== 'true') {
      window.showLoginModal('actions.starRoom');
      return;
    }
    if (button.hasAttribute('aria-busy')) return;
    button.setAttribute('aria-busy', 'true');
    status.textContent = '';
    const selected = button.getAttribute('aria-pressed') === 'true';
    try {
      const user = encodeURIComponent(document.body.dataset.userId);
      const response = await fetch('/api/v1/users/' + user + '/starredRooms', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomId, action: selected ? 'unstar' : 'star' })
      });
      if (!response.ok) throw new Error();
      const { starredRooms } = await response.json();
      if (!Array.isArray(starredRooms) || starredRooms.includes(roomId) === selected) throw new Error();
      if (archived) {
        document.querySelector('.room-identity h1').focus({ preventScroll: true });
        button.remove();
        status.textContent = button.dataset.removed;
      } else {
        button.setAttribute('aria-pressed', String(!selected));
        updateLabel();
      }
    } catch {
      status.textContent = error;
    } finally {
      button.removeAttribute('aria-busy');
    }
  });
});
