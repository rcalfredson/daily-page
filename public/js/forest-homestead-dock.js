// Share the exploration dock between top-down and perspective. Move the
// existing controls once so commands, focus and save behavior stay with them.
export function compactForestHomesteadDock(viewport, dock, bar) {
  const actions = dock.querySelector('.owner-forest__hud-actions');
  const more = dock.querySelector('[data-owner-forest-more-panel]');
  if (!actions || !more) return null;

  const home = more.querySelector('[data-forest-home-menu]');
  home.hidden = false;
  delete home.dataset.unsettled;
  home.append(bar.querySelector('.home-study-workshop'));
  const before = more.querySelector('[data-forest-help-menu]');
  function group(name) {
    const details = document.createElement('details');
    details.name = 'forest-more-actions';
    details.className = 'forest-homestead-dock-group';
    details.hidden = true;
    const summary = document.createElement('summary');
    summary.textContent = name;
    details.append(summary);
    more.insertBefore(details, before);
    return details;
  }

  const driving = group('Cart');
  const recover = more.querySelector('[data-study-recover]');
  driving.append(...bar.querySelectorAll('[data-study-reverse], [data-study-careful], [data-study-careful-help]'), recover);
  const companionActions = dock.querySelector('.forest-companion-actions');
  const companion = companionActions && group('Mallow');
  companion?.append(companionActions);
  actions.prepend(bar.querySelector('[data-study-mount]'));
  viewport.querySelector('.owner-forest__status-stack')?.append(bar.querySelector('[data-study-guide]'));
  viewport.dataset.forestCompactDock = 'true';

  return {
    update(mounted) {
      driving.hidden = !mounted && recover.hidden;
      if (companion) {
        companion.hidden = companionActions.hidden;
        if (companion.hidden) companion.open = false;
      }
      if (driving.hidden) driving.open = false;
    }
  };
}
