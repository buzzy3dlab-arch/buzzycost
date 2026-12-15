/**
 * Number fields in Brazil: the browser's number field only understands a dot, so a typed "99,90" became 9990.
 * A comma typed or pasted into any number field turns into the decimal point, and a pasted "R$ 1.234,56" into 1234.56.
 */

/** A number written the Brazilian way (or the international way), as the field expects it. */
export function normalizeDecimal(text: string) {
  const kept = text.replace(/[^\d.,-]/g, '');
  // With a comma, the dots are thousands separators: 1.234,56. Without one, a dot is already the decimal point.
  return kept.includes(',') ? kept.replace(/\./g, '').replace(/,/g, '.') : kept;
}

function handle(event: InputEvent) {
  const field = event.target;
  if (!(field instanceof HTMLInputElement) || field.type !== 'number') return;
  const pasted = event.inputType === 'insertFromPaste' || event.inputType === 'insertFromDrop';
  const text = pasted ? event.dataTransfer?.getData('text/plain') ?? null : event.data;
  if (!text) return;
  const fixed = pasted ? normalizeDecimal(text) : text.replace(/,/g, '.');
  if (fixed === text) return;
  event.preventDefault();
  // Goes through the browser's editing, so the field and React see a normal input event.
  document.execCommand('insertText', false, fixed);
}

/** Installs the comma handling for every number field on the page; returns the uninstaller. */
export function acceptDecimalComma() {
  document.addEventListener('beforeinput', handle, true);
  return () => document.removeEventListener('beforeinput', handle, true);
}
