// A removed or unavailable portrait reveals the initial underneath it.
document.querySelectorAll('.member-avatar img').forEach(image => {
  image.addEventListener('error', () => image.remove(), { once: true });
  if (image.complete && !image.naturalWidth) image.remove();
});
