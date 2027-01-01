(function () {
  const selector = 'details.ui-lang-switcher, details.block-lang-switcher, details.notifications-menu, details.nav-disclosure, details.room-browse';

  function closeAll(except = null) {
    document.querySelectorAll(selector).forEach(d => {
      if (d !== except) d.removeAttribute('open');
    });
  }

  function closeOutside(event) {
    closeAll(event.target.closest(selector));
  }

  document.addEventListener('pointerdown', closeOutside, true);
  document.addEventListener('focusin', closeOutside, true);
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    const open = Array.from(document.querySelectorAll(selector)).find(d => d.open);
    if (!open) return;
    event.preventDefault();
    closeAll();
    open.querySelector('summary')?.focus({ preventScroll: true });
  }, true);

  document.addEventListener('toggle', event => {
    const d = event.target;
    if (d.matches(selector) && d.open) closeAll(d);
  }, true);
})();
