// Runs inside the page: finds layout problems a person would see.
// Kept as plain JavaScript and injected as a script, so no build step touches the code that runs in the browser.
window.buzzyLayoutAudit = function buzzyLayoutAudit() {
  const issues = new Set();
  const describe = el => {
    // The app's own class names say where it is; utility classes (inline-flex, px-2…) only add noise.
    const utility = /^(inline-flex|flex|grid|items-|justify-|gap-|font-|min-h-|min-w-|px-|py-|p-|m-|text-|rounded|border|bg-|w-|h-)|:/;
    const own = typeof el.className === 'string' ? el.className.trim().split(/\s+/).filter(name => name && !utility.test(name)) : [];
    const classes = own.length ? '.' + own.slice(0, 2).join('.') : '';
    const label = (el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40);
    return `${el.tagName.toLowerCase()}${classes} «${label}»`;
  };
  const visible = el => {
    if (el.closest('.sr-only')) return false;
    const box = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    return box.width > 0 && box.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
  };
  const scrollsInside = (el, stop) => {
    for (let parent = el.parentElement; parent && parent !== stop; parent = parent.parentElement) {
      const overflow = getComputedStyle(parent).overflowX;
      if (overflow === 'auto' || overflow === 'scroll') return true;
    }
    return false;
  };
  const root = document.documentElement;
  if (root.scrollWidth > root.clientWidth + 1) issues.add(`a página rola para o lado (${root.scrollWidth} > ${root.clientWidth})`);

  // 1. Something sticking out of its card, panel, row or dialog.
  const containers = '.panel, article, .roll-card, .supply-card, dialog[open], .order-card, .more-sheet, .table-card, tr, .attention, .undo-toast';
  const content = 'main button, main a, main input, main select, main textarea, main .tag, main strong, main small, main h2, main h3, ' +
    'main p, main label, main span, main dd, main dt, dialog[open] *';
  for (const el of document.querySelectorAll(content)) {
    if (!visible(el) || getComputedStyle(el).position === 'fixed') continue;
    const box = el.parentElement && el.parentElement.closest(containers);
    if (!box || scrollsInside(el, box)) continue;
    const inner = el.getBoundingClientRect();
    const outer = box.getBoundingClientRect();
    const over = Math.max(inner.right - outer.right, outer.left - inner.left);
    if (over > 1.5) issues.add(`${describe(el)} sai de ${describe(box).slice(0, 60)} em ${Math.round(over)}px`);
  }

  // 2. Text cut off by a box that hides overflow without an ellipsis.
  for (const el of document.querySelectorAll('main *, dialog[open] *')) {
    if (!visible(el) || (el.children.length > 0 && el.tagName !== 'BUTTON')) continue;
    const style = getComputedStyle(el);
    if ((style.overflowX === 'hidden' || style.overflow === 'hidden') && el.scrollWidth > el.clientWidth + 2 && style.textOverflow !== 'ellipsis') {
      issues.add(`${describe(el)} tem texto cortado (${el.scrollWidth} > ${el.clientWidth})`);
    }
  }

  // 3. Buttons, tags and selects narrower than what they show.
  for (const el of document.querySelectorAll('main button, main .button, main .tag, main select, dialog[open] button, dialog[open] .tag, dialog[open] select')) {
    if (visible(el) && getComputedStyle(el).textOverflow !== 'ellipsis' && el.scrollWidth > el.clientWidth + 1) issues.add(`${describe(el)} é menor que o conteúdo (${el.scrollWidth} > ${el.clientWidth})`);
  }

  // 4. Buttons side by side that overlap.
  const groups = new Map();
  for (const el of document.querySelectorAll('main button, dialog[open] button')) {
    if (!visible(el) || !el.parentElement || getComputedStyle(el).position === 'absolute') continue;
    const list = groups.get(el.parentElement) || [];
    list.push(el.getBoundingClientRect());
    groups.set(el.parentElement, list);
  }
  for (const [parent, boxes] of groups) {
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i], b = boxes[j];
        if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2) {
          issues.add(`botões sobrepostos em ${describe(parent).slice(0, 50)}`);
        }
      }
    }
  }
  return [...issues];
};
