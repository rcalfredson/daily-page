// public/js/create-block.js
let currentTooltipAnchor = null;
let currentTooltipOption = null;
let outsideClickListener = null;
let submitBtn = null;
let existingLangs = [];
let langSelect = null;

document.addEventListener('DOMContentLoaded', () => {
  // Ensure global i18n helper exists
  const t = (typeof window.i18nT === 'function')
    ? window.i18nT
    : (k) => k;

  // Placeholder responsive
  const titleInput = document.getElementById('title');
  const fullPlaceholder =
    titleInput?.dataset?.phFull
    || t('createBlock.form.title.placeholder.full');
  const shortPlaceholder =
    titleInput?.dataset?.phShort
    || t('createBlock.form.title.placeholder.short');

  const updatePlaceholder = () => {
    if (!titleInput) return;
    titleInput.placeholder =
      (window.innerWidth < 600) ? shortPlaceholder : fullPlaceholder;
  };
  updatePlaceholder();
  window.addEventListener('resize', updatePlaceholder);

  // Form
  const form = document.getElementById('block-form');
  if (!form) return;

  // Use same-tab navigation until the form contains work worth keeping.
  const createLinks = document.querySelectorAll('.nav-create, .change-room');
  const setWritingTargets = (hasInput) => {
    createLinks.forEach(link => {
      const label = link.querySelector('span:not(.sr-only)')?.textContent || t('createBlock.changeRoom');
      const name = hasInput ? label + ' (' + t('nav.newTab') + ')' : label;
      link.setAttribute('aria-label', name);
      link.title = name;
      link.target = hasInput ? '_blank' : '_self';
    });
  };
  const hasWriting = () => Array.from(form.querySelectorAll('input[type="text"], input[type="url"], textarea'))
    .some(field => field.value.length > 0);
  setWritingTargets(hasWriting());
  form.addEventListener('input', () => setWritingTargets(true), { once: true });

  const errorMessage = document.getElementById('creation-error');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();

    if (errorMessage) errorMessage.hidden = true;
    const sourceReady = await queueSourceLookup();
    const currentSourceValue = sourceInput.value.trim();
    if (
      !sourceReady
      || (currentSourceValue && resolvedSourceValue !== currentSourceValue)
    ) {
      return;
    }

    if (existingLangs.includes(langSelect.value)) {
      alert(t('createBlock.messages.langExists'));
      return;
    }

    const formData = new FormData(form);
    const data = Object.fromEntries(formData.entries());

    data.bannerImage = {
      kind: data.bannerImageKind || 'image',
      url: data.bannerImageUrl || '',
      caption: data.bannerImageCaption || ''
    };
    delete data.bannerImageKind;
    delete data.bannerImageUrl;
    delete data.bannerImageCaption;

    // tags desde el partial
    const tagContainer = document.getElementById('tag-container');
    let tagsArray = [];
    if (tagContainer) {
      const tagPills = tagContainer.querySelectorAll('.tag-pill');
      tagPills.forEach(pill =>
        tagsArray.push(pill.firstChild.textContent.trim())
      );
    }
    data.tags = tagsArray;
    if (!data.content) data.content = '';
    data.timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

    try {
      const response = await fetch(form.action, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });

      if (!response.ok) {
        const errJson = await response.json().catch(() => ({}));
        if (errorMessage && ['ROOM_UNAVAILABLE', 'SESSION_REQUIRED'].includes(errJson.code)) {
          const key = errJson.code === 'ROOM_UNAVAILABLE' ? 'roomUnavailable' : 'sessionRequired';
          errorMessage.textContent = t(`createBlock.messages.${key}`);
          errorMessage.hidden = false;
          return;
        }
        const message = (errJson?.code && form.dataset.questError)
          ? form.dataset.questError
          : (errJson?.error || t('createBlock.messages.genericError'));
        throw new Error(message);
      }

      const block = await response.json();
      window.location.href = `/rooms/${block.roomId}/blocks/${block._id}/edit`;
    } catch (error) {
      console.error('Error:', error);
      alert(error.message || t('createBlock.messages.genericError'));
    }
  });

  // Advanced helpers
  langSelect = document.getElementById('lang');
  const sourceInput = document.getElementById('source-block');
  const groupIdField = document.getElementById('groupId');
  const originalBlockField = document.getElementById('originalBlock');
  submitBtn = document.querySelector('button[type="submit"]');
  let sourceLookup = Promise.resolve(true);
  let sourceLookupValue = null;
  let sourceLookupVersion = 0;
  let resolvedSourceValue = '';

  existingLangs = [];

  // Default lang
  const guess =
    document.documentElement.lang
    || (window.I18n && typeof window.I18n.lang === 'function' && window.I18n.lang())
    || navigator.language
    || 'en';

  const short = String(guess).split('-')[0];
  langSelect.value = short;

  function clearSourceLink() {
    groupIdField.value = '';
    originalBlockField.value = '';
    resolvedSourceValue = '';
    existingLangs = [];
    langSelect.querySelectorAll('option').forEach(option => {
      option.disabled = false;
    });
    bumpIfDup();
  }

  // Resolve the source before serializing the form. A click on submit blurs this
  // input first, so submission must share and await the lookup started by blur.
  async function resolveSource(raw, version) {
    if (!raw) {
      clearSourceLink();
      return true;
    }

    const match =
      raw.match(/blocks\/([0-9a-fA-F]{24})/)
      || raw.match(/^([0-9a-fA-F]{24})$/);
    if (!match) {
      alert(t('createBlock.advanced.translate.invalid'));
      clearSourceLink();
      return false;
    }

    const id = match[1];
    try {
      const res = await fetch(`/api/v1/blocks/${id}`);
      if (!res.ok) throw new Error('NOT_FOUND');
      const json = await res.json();

      // Ignore a response for a value the user has since changed.
      if (version !== sourceLookupVersion || sourceInput.value.trim() !== raw) {
        return false;
      }

      existingLangs = json.translations.map(ti => ti.lang);
      groupIdField.value = json.block.groupId;
      originalBlockField.value = id;
      resolvedSourceValue = raw;

      langSelect.querySelectorAll('option').forEach(option => {
        option.disabled = existingLangs.includes(option.value);
      });

      // Preserve the user's choice unless that language is genuinely occupied.
      if (existingLangs.includes(langSelect.value)) {
        const firstFree = [...langSelect.options]
          .find(option => !option.disabled);
        if (firstFree) langSelect.value = firstFree.value;
      }

      bumpIfDup();
      return true;
    } catch {
      if (version !== sourceLookupVersion || sourceInput.value.trim() !== raw) {
        return false;
      }
      alert(t('createBlock.advanced.translate.fetchError'));
      clearSourceLink();
      return false;
    }
  }

  function queueSourceLookup() {
    const raw = sourceInput.value.trim();
    if (sourceLookupValue === raw) return sourceLookup;

    sourceLookupValue = raw;
    const version = ++sourceLookupVersion;
    sourceLookup = resolveSource(raw, version);
    return sourceLookup;
  }

  sourceInput.addEventListener('input', () => {
    sourceLookupVersion += 1;
    sourceLookupValue = null;
    clearSourceLink();
  });
  sourceInput.addEventListener('blur', queueSourceLookup);

  langSelect.addEventListener('change', bumpIfDup);

  function bumpIfDup() {
    if (!langSelect || !submitBtn || !Array.isArray(existingLangs)) return;
    if (existingLangs.includes(langSelect.value)) {
      submitBtn.disabled = true;
      submitBtn.title = t('createBlock.messages.langExists');
    } else {
      submitBtn.disabled = false;
      submitBtn.title = '';
    }
  }

  // Tooltips
  window.toggleTooltip = function (event, option) {
    event.stopPropagation();
    currentTooltipAnchor = event.target;
    currentTooltipOption = option;

    let tooltip = document.getElementById(`${option}-tooltip`);
    const key = `createBlock.visibility.${option}.tooltip`;

    if (!tooltip) {
      tooltip = document.createElement('div');
      tooltip.id = `${option}-tooltip`;
      tooltip.className = 'tooltip';
      tooltip.textContent = t(key);
      document.body.appendChild(tooltip);
    } else {
      tooltip.textContent = t(key);
    }

    if (tooltip.style.display !== 'block') {
      showTooltip(tooltip);
    } else {
      hideTooltip(tooltip);
    }
  };

  function showTooltip(tooltip) {
    tooltip.style.display = 'block';
    positionTooltip(currentTooltipAnchor, tooltip);
    outsideClickListener = function (e) {
      if (
        !tooltip.contains(e.target) &&
        currentTooltipAnchor &&
        !currentTooltipAnchor.contains(e.target)
      ) {
        hideTooltip(tooltip);
      }
    };
    setTimeout(() => document.addEventListener('click', outsideClickListener), 0);
  }

  function hideTooltip(tooltip) {
    tooltip.style.display = 'none';
    if (outsideClickListener) {
      document.removeEventListener('click', outsideClickListener);
      outsideClickListener = null;
    }
  }

  function positionTooltip(anchor, tooltip) {
    if (!anchor) return;
    tooltip.style.display = 'block';
    const anchorRect = anchor.getBoundingClientRect();
    const tooltipRect = tooltip.getBoundingClientRect();
    const offsetY = 4;
    let top = anchorRect.bottom + window.scrollY + offsetY;
    let left =
      anchorRect.left +
      window.scrollX +
      (anchorRect.width / 2) -
      (tooltipRect.width / 2);

    if (left + tooltipRect.width > window.innerWidth - 10) {
      left = window.innerWidth - tooltipRect.width - 10;
    }
    if (left < 10) left = 10;

    tooltip.style.top = `${top}px`;
    tooltip.style.left = `${left}px`;
    tooltip.style.maxWidth = '280px';
  }

  window.addEventListener('resize', () => {
    if (currentTooltipOption) {
      const tooltip = document.getElementById(`${currentTooltipOption}-tooltip`);
      if (tooltip && tooltip.style.display === 'block') {
        positionTooltip(currentTooltipAnchor, tooltip);
      }
    }
  });
});
