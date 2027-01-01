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
  const groups = Array.from(root.querySelectorAll('details'), group => ({
    group,
    topic: normalize(group.querySelector('summary bdi').textContent),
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
      if (!searching) item.wasOpen = group.open;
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
      group.open = query ? Boolean(matches) : item.wasOpen;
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
  search.hidden = false;
  filter();
}

document.querySelectorAll('[data-room-picker]').forEach(enhanceRoomPicker);
