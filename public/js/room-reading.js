// Without JS these are ordinary fragment links to two visible sections.
(() => {
  const idea = document.querySelector('.room-idea');
  if (idea) {
    const invitation = document.getElementById(idea.getAttribute('aria-controls'));
    const show = open => {
      invitation.hidden = !open;
      idea.setAttribute('aria-expanded', String(open));
    };
    idea.hidden = false;
    idea.addEventListener('click', () => show(invitation.hidden));
    idea.addEventListener('keydown', event => {
      if (event.key === 'Escape') show(false);
    });
  }

  const links = [...document.querySelectorAll('[data-reading]')];
  function select() {
    const current = links.find(link => link.hash === location.hash) || links[0];
    for (const link of links) {
      const panel = document.getElementById(link.hash.slice(1));
      if (panel) panel.hidden = current !== link;
      if (current === link) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    }
  }
  for (const link of links) {
    link.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      if (location.hash !== link.hash) history.pushState(null, '', link.hash);
      select();
    });
  }
  window.addEventListener('hashchange', select);
  select();

  // The async MathJax bundle supplies spoken labels on generic containers.
  // Keep its labels and keyboard controls, and expose the equations as math.
  window.addEventListener('load', async () => {
    if (!document.querySelector('.room-math')) return;
    try {
      await window.MathJax?.startup?.promise;
    } catch {
      return;
    }
    for (const equation of document.querySelectorAll('.room-math mjx-container:not([role])')) {
      equation.setAttribute('role', 'math');
    }
  });
})();
