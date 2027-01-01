function enhanceRoomPicker(root) {
  const locale = document.documentElement.lang || 'en';
  // Fold Latin accents without removing meaningful vowel marks in other scripts.
  const normalize = text => text.toLocaleLowerCase(locale).normalize('NFD')
    .replace(/(\p{Script=Latin})\p{M}+/gu, '$1').normalize('NFC').trim();
  const search = root.querySelector('[data-picker-search]');
  const input = search.querySelector('input');
  const clear = search.querySelector('button');
  const starred = root.querySelector('.room-picker__stars');
  const browse = root.querySelector('[data-picker-browse]');
  const status = root.querySelector('[role="status"]');
  const groups = Array.from(root.querySelectorAll('[data-picker-group]'), group => ({
    group,
    topic: normalize(group.querySelector('[data-picker-topic]').textContent),
    rooms: Array.from(group.querySelectorAll('[data-room-id]'), link => ({
      link,
      name: normalize(link.querySelector('bdi').textContent),
      suggestions: JSON.parse(link.dataset.suggestions || '[]'),
      hint: link.querySelector('.room-picker__suggestion'),
      aliases: normalize(link.dataset.aliases)
    }))
  }));
  let searching = false;

  function filter() {
    const query = normalize(input.value);
    clear.hidden = !input.value;
    if (!query && !searching) return;
    let count = 0;
    for (const item of groups) {
      const { group, topic, rooms } = item;
      if (!searching && group.matches('details')) item.wasOpen = group.open;
      let matches = 0;
      for (const { link, name, aliases, suggestions, hint } of rooms) {
        const direct = name.includes(query) || topic.includes(query) || aliases.includes(query);
        const match = !direct && suggestions.find(({ name, english }) =>
          normalize(name).includes(query) || normalize(english).includes(query));
        link.hidden = !direct && !match;
        if (hint) {
          hint.hidden = !match;
          const arrow = document.documentElement.dir === 'rtl' ? ' ← ' : ' → ';
          hint.textContent = match ? match.name + arrow + link.querySelector('bdi').textContent : '';
        }
        if (!link.hidden) matches++;
      }
      group.hidden = !matches;
      if (group.matches('details')) group.open = query ? Boolean(matches) : item.wasOpen;
      count += matches;
    }
    searching = Boolean(query);
    root.classList.toggle('is-searching', searching);
    if (starred) starred.hidden = searching;
    browse.hidden = searching;
    status.textContent = searching
      ? (count ? status.dataset.matches.replace('{count}', count.toLocaleString(locale)) : status.dataset.empty)
      : '';
  }

  function reset() {
    input.value = '';
    filter();
    input.focus();
  }

  input.addEventListener('input', filter);
  input.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !event.isComposing && input.value) {
      event.preventDefault();
      reset();
    }
  });
  clear.addEventListener('click', reset);
  if (root.hasAttribute('data-directory')) {
    const jump = browse.querySelector('select');
    jump.hidden = false;
    jump.addEventListener('change', () => {
      if (jump.value) location.hash = jump.value;
      jump.value = '';
    });

    // Keep searches out of crawlable URLs. Restore on Back, including a
    // full reload when personalized pages aren't kept in the browser cache.
    input.value = history.state?.roomQuery || '';
    input.addEventListener('input', remember);
    clear.addEventListener('click', remember);
    input.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !event.isComposing) remember();
    });
    function remember() {
      history.replaceState({ ...history.state, roomQuery: input.value }, '');
    }
  }
  search.hidden = false;
  filter();
}

document.querySelectorAll('[data-room-picker]').forEach(enhanceRoomPicker);
