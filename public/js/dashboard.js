document.addEventListener('DOMContentLoaded', () => {
  const container = document.querySelector('.dashboard-container');
  const profileSection = document.querySelector('.profile-section');
  const profilePicInput = document.getElementById('profilePicInput');
  const profilePicImage = document.querySelector('.profile-pic');

  const feedback = document.getElementById('profilePicError');
  if (!container || !profileSection || !profilePicInput || !profilePicImage || !feedback) return;

  const userId = container.dataset.userId;

  const messages = {
    TOO_LARGE: container.dataset.uploadSize,
    TOO_MANY_PIXELS: container.dataset.uploadPixels,
    FORMAT: container.dataset.uploadFormat,
    ANIMATED: container.dataset.uploadAnimated,
    INVALID: container.dataset.uploadInvalid,
    MULTIPART: container.dataset.uploadInvalid
  };
  const msgUploadFailed = container.dataset.uploadFailed || 'Failed to upload profile picture. Please try again.';
  const msgUploadUnexpected = container.dataset.uploadUnexpected || 'An unexpected error occurred. Please try again.';

  const isTouchScreen = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  if (isTouchScreen) profileSection.classList.add('touchscreen');

  profilePicInput.addEventListener('change', async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    profilePicInput.value = '';
    feedback.textContent = '';
    if (file.size > 5 * 1024 * 1024) {
      feedback.textContent = messages.TOO_LARGE;
      return;
    }

    const hadFocus = document.activeElement === profilePicInput;
    profilePicInput.disabled = true;

    const formData = new FormData();
    formData.append('profilePic', file);

    try {
      const response = await fetch(`/api/v1/users/${userId}/uploadProfilePic`, {
        method: 'POST',
        body: formData,
      });

      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.imageUrl) {
        const code = response.status === 413 ? 'TOO_LARGE' : result?.code;
        feedback.textContent = messages[code] || msgUploadFailed;
        return;
      }

      const { imageUrl } = result;
      profilePicImage.src = imageUrl;
      window.dispatchEvent(new CustomEvent('profile:photo-changed', { detail: { imageUrl } }));
    } catch {
      feedback.textContent = msgUploadUnexpected;
    } finally {
      profilePicInput.disabled = false;
      if (hadFocus && document.activeElement === document.body) profilePicInput.focus({ preventScroll: true });
    }
  });
});
