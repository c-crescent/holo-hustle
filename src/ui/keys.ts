/** Keyboard help that works on every page: arrows move through a grid of cards, / goes to the search box. */
addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('.veil')) return;
  const at = document.activeElement as HTMLElement | null;
  if (e.key === '/' && !at?.matches('input, textarea, select')) {
    e.preventDefault();
    return document.querySelector<HTMLInputElement>('.search input')?.focus();
  }
  if (e.key === 'Escape' && !at?.matches('input, textarea, select')) {
    const row = document.querySelector<HTMLElement>('.row[aria-pressed=true]');
    document.querySelector<HTMLElement>('.detail .close')?.click();
    return row?.focus();   // so the arrows carry on from there
  }
  const list = at?.closest('.tiles, .album');
  if (!list || !e.key.startsWith('Arrow')) return;
  const all = [...list.querySelectorAll<HTMLElement>('button:not(:disabled)')], i = all.indexOf(at!);
  if (i < 0) return;
  e.preventDefault();
  const here = at!.getBoundingClientRect();
  let next: HTMLElement | undefined;
  if (e.key === 'ArrowLeft') next = all[i - 1];
  else if (e.key === 'ArrowRight') next = all[i + 1];
  else {   // the nearest card in the row above or below
    const down = e.key === 'ArrowDown', away = (x: HTMLElement) => Math.abs(x.getBoundingClientRect().left - here.left);
    const rest = down ? all.slice(i + 1) : all.slice(0, i).reverse();
    const row = rest.find(x => down ? x.getBoundingClientRect().top > here.top + 4 : x.getBoundingClientRect().top < here.top - 4)?.getBoundingClientRect().top;
    if (row !== undefined) next = rest.filter(x => Math.abs(x.getBoundingClientRect().top - row) < 4).sort((a, b) => away(a) - away(b))[0];
  }
  next?.focus();
});
