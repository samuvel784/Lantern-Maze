/**
 * Copies text with the async Clipboard API and falls back to the legacy
 * `document.execCommand('copy')` path. The fallback is needed on plain-HTTP
 * LAN origins (where `navigator.clipboard` is unavailable) and on older
 * browsers where the API exists but is blocked by permissions policy.
 *
 * Returns true only when the text actually reached the clipboard.
 */
export async function copyText(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to the legacy path.
    }
  }

  if (typeof document === 'undefined') return false;

  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.setAttribute('aria-hidden', 'true');
  area.style.position = 'fixed';
  area.style.top = '-1000px';
  area.style.left = '-1000px';
  area.style.opacity = '0';
  document.body.appendChild(area);

  const selection = document.getSelection();
  const previousRange = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;

  let copied = false;
  try {
    area.focus({ preventScroll: true });
    area.select();
    area.setSelectionRange(0, text.length);
    copied = document.execCommand('copy');
  } catch {
    copied = false;
  } finally {
    area.remove();
    // Restore the player's previous selection when possible.
    if (selection && previousRange) {
      try {
        selection.removeAllRanges();
        selection.addRange(previousRange);
      } catch {
        // Ignore: the old range may point at removed DOM.
      }
    }
  }

  return copied;
}
