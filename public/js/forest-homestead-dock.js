// Share the exploration dock between top-down and perspective. Move the
// existing controls once so commands, focus and save behavior stay with them.
export function compactForestHomesteadDock(viewport, dock, bar) {
  const actions = dock.querySelector('.owner-forest__hud-actions');
  const more = dock.querySelector('[data-owner-forest-more-panel]');
  if (!actions || !more) return null;

  const before = more.querySelector('[data-owner-forest-place-marker]');
  function group(name) {
    const details = document.createElement('details');
    details.className = 'forest-homestead-dock-group';
    details.hidden = true;
    const summary = document.createElement('summary');
    summary.textContent = name;
    details.append(summary);
    more.insertBefore(details, before);
    return details;
  }

  for (const query of ['[data-garden-open]', '[data-garden-plant]']) {
    const control = dock.querySelector(query);
    if (control) more.insertBefore(control, before);
  }
  const atHome = group('At home');
  const homeActions = [...bar.querySelectorAll('.home-study-workshop, [data-orchard-choose]')];
  atHome.append(...homeActions);

  const driving = group('Driving');
  driving.append(...bar.querySelectorAll('[data-study-reverse], [data-study-careful], [data-study-careful-help]'));
  const companionActions = dock.querySelector('.forest-companion-actions');
  const companion = companionActions && group('Mallow');
  companion?.append(companionActions);
  for (const detail of more.querySelectorAll(':scope > details')) {
    detail.name = 'forest-more-actions';
    const summary = detail.querySelector('summary');
    const content = document.createElement('div');
    content.className = 'forest-more-detail';
    while (summary.nextSibling) content.append(summary.nextSibling);
    detail.append(content);
  }
  actions.prepend(bar.querySelector('[data-study-mount]'));
  viewport.querySelector('.owner-forest__status-stack')?.append(bar.querySelector('[data-study-guide]'));
  viewport.dataset.forestCompactDock = 'true';

  return {
    update(mounted) {
      atHome.hidden = homeActions.every(control => control.hidden);
      driving.hidden = !mounted;
      if (companion) {
        companion.hidden = companionActions.hidden;
        if (companion.hidden) companion.open = false;
      }
      if (atHome.hidden) atHome.open = false;
      if (driving.hidden) driving.open = false;
    }
  };
}
