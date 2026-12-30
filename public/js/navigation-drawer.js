document.addEventListener('DOMContentLoaded', () => {
  const siteHeader = document.querySelector('.site-header');
  const row = siteHeader?.querySelector('.navbar-header');
  const tools = row?.querySelector('.navbar-right');
  const drawer = document.querySelector('#main-menu');
  const toggle = document.querySelector('#main-menu-toggle');
  const closeButton = document.querySelector('#main-menu-close');
  const backdrop = drawer?.nextElementSibling;

  if (!drawer || !toggle || !closeButton || !backdrop?.classList.contains('backdrop')) return;

  const inlineClass = 'site-header--nav-inline';
  const isInline = () => siteHeader?.classList.contains(inlineClass);
  const isOpen = () => toggle.getAttribute('aria-expanded') === 'true';
  const background = document.querySelectorAll(
    '.navbar-header, .ui-lang-fallback-banner, .with-margins, .footer'
  );
  const madeInert = new Set();

  function clearDrawerHash() {
    if (window.location.hash === '#main-menu') {
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
    }
  }

  function setDrawerOpen(open) {
    toggle.setAttribute('aria-expanded', String(open));
    drawer.setAttribute('aria-expanded', String(open));
    drawer.toggleAttribute('inert', !open);
    document.body.classList.toggle('main-menu-open', open);
    if (open) {
      background.forEach(el => {
        if (!el.hasAttribute('inert')) {
          el.setAttribute('inert', '');
          madeInert.add(el);
        }
      });
      drawer.removeAttribute('aria-hidden');
      drawer.scrollTop = 0;
      window.requestAnimationFrame(() => {
        if (isOpen()) closeButton.focus({ preventScroll: true });
      });
    } else {
      madeInert.forEach(el => el.removeAttribute('inert'));
      madeInert.clear();
      drawer.setAttribute('aria-hidden', 'true');
      clearDrawerHash();
      if (!isInline()) toggle.focus({ preventScroll: true });
    }
  }

  function closeDrawer() {
    if (isOpen()) setDrawerOpen(false);
  }

  function syncHash() {
    if (window.location.hash !== '#main-menu') closeDrawer();
    else if (!isInline()) setDrawerOpen(true);
    else clearDrawerHash();
  }

  // Measure the actual translated row, including account state and loaded fonts.
  // The drawer is a separate sibling, so its width and open panels never count.
  function updateLayout() {
    if (!row || !tools) return;
    const previous = isInline();
    const focused = document.activeElement;
    let inline = false;
    if (window.innerWidth >= 980) {
      siteHeader.classList.add(inlineClass);
      const bounds = row.getBoundingClientRect();
      const end = tools.getBoundingClientRect();
      const style = window.getComputedStyle(row);
      const space = style.direction === 'rtl' ? end.left - bounds.left : bounds.right - end.right;
      inline = space >= parseFloat(style.paddingInlineEnd) - 0.5;
    }
    siteHeader.classList.toggle(inlineClass, inline);
    if (previous !== inline) {
      const movingFocus = drawer.contains(focused) || focused === toggle || focused?.closest('.nav-desktop, .theme-toggle');
      if (inline) closeDrawer();
      else row.querySelectorAll('.nav-disclosure[open]').forEach(d => { d.open = false; });
      if (movingFocus) {
        const destination = inline ? row.querySelector('.nav-primary a') : toggle;
        destination.focus({ preventScroll: true });
      }
    }

    const height = Math.ceil(siteHeader.getBoundingClientRect().height);
    document.documentElement.style.setProperty('--site-header-height', height + 'px');
  }

  let pending = false;
  function scheduleLayout() {
    if (pending) return;
    pending = true;
    window.requestAnimationFrame(() => {
      pending = false;
      updateLayout();
    });
  }

  // Keep real fragment links as a fallback and expose button behavior once enhanced.
  for (const control of [toggle, closeButton]) {
    control.setAttribute('role', 'button');
    control.addEventListener('keydown', event => {
      if (event.key === ' ') {
        event.preventDefault();
        control.click();
      }
    });
  }

  toggle.addEventListener('click', event => {
    event.preventDefault();
    if (!isInline()) setDrawerOpen(true);
  });

  for (const control of [closeButton, backdrop]) {
    control.addEventListener('click', event => {
      event.preventDefault();
      closeDrawer();
    });
  }

  drawer.addEventListener('click', event => {
    if (event.target.closest('a[href]')) closeDrawer();
  });

  document.addEventListener('keydown', event => {
    if (!isOpen() || event.defaultPrevented) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      closeDrawer();
      return;
    }
    if (event.key !== 'Tab') return;

    const focusable = Array.from(drawer.querySelectorAll(
      'a[href], summary, button:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )).filter(el => !el.closest('[hidden], [inert]') && window.getComputedStyle(el).visibility !== 'hidden');
    if (event.shiftKey && document.activeElement === focusable[0]) {
      event.preventDefault();
      focusable.at(-1).focus();
    } else if (!event.shiftKey && document.activeElement === focusable.at(-1)) {
      event.preventDefault();
      focusable[0].focus();
    }
  });

  drawer.setAttribute('aria-hidden', 'true');
  drawer.setAttribute('inert', '');
  updateLayout();
  syncHash();
  window.addEventListener('hashchange', syncHash);
  window.addEventListener('resize', scheduleLayout);
  window.addEventListener('auth:state-changed', scheduleLayout);
  window.visualViewport?.addEventListener('resize', scheduleLayout);
  document.fonts?.ready.then(scheduleLayout);
  if (siteHeader && window.ResizeObserver) {
    new window.ResizeObserver(scheduleLayout).observe(siteHeader);
  }
});
