// Keep the live viewport in place so changing presentation preserves WebGL,
// the camera, pointer targets and any in-progress construction.
export function installForestPresentation(viewport, reset, clearPointer, resize) {
  const stage = viewport.closest('[data-owner-forest-stage]');
  const toggle = viewport.querySelector('[data-forest-expand]');
  const header = document.querySelector('.site-header');
  const actions = reset.parentElement;
  const navigation = viewport.querySelector('.forest-navigation-picker');
  const preference = 'owner-forest-immersive';
  const expanded = () => stage.hasAttribute('data-immersive');

  function measureHeader() {
    stage.style.setProperty('--forest-header-height', (header?.offsetHeight ?? 0) + 'px');
  }
  function display(immersive) {
    clearPointer();
    stage.toggleAttribute('data-immersive', immersive);
    toggle.title = immersive ? 'Exit expanded view' : 'Expand forest';
    toggle.setAttribute('aria-label', toggle.title);
    (immersive ? navigation : actions).append(reset);
    measureHeader();
  }
  function change(immersive) {
    display(immersive);
    try { localStorage.setItem(preference, String(immersive)); } catch { /* Session only. */ }
    viewport.focus({ preventScroll: true });
    if (!immersive) stage.scrollIntoView({ block: 'nearest' });
  }

  toggle.hidden = false;
  toggle.addEventListener('click', () => change(!expanded()));
  viewport.addEventListener('keydown', event => {
    if (event.key === 'Escape' && expanded() && !event.defaultPrevented && !event.repeat
        && !viewport.querySelector('dialog[open]') && (event.target === viewport || event.target === toggle)) {
      event.preventDefault();
      change(false);
    }
  });

  let remembered = false;
  try { remembered = localStorage.getItem(preference) === 'true'; } catch { /* Start in the page. */ }
  display(remembered);
  if (header) new ResizeObserver(measureHeader).observe(header);
  // The compact layout puts the stage before the introduction. Keep a
  // focused game in view when rotation changes that order.
  const compact = matchMedia('(max-width: 700px), (max-height: 540px)');
  compact.addEventListener('change', () => {
    if (!expanded() && viewport.contains(document.activeElement)) stage.scrollIntoView({ block: 'nearest' });
  });
  new ResizeObserver(resize).observe(viewport);
}
