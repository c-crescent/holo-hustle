const PATHS = {
  market: 'M4 9l1.5-5h13L20 9M4 9v11h16V9M4 9h16M9 20v-6h6v6',
  cards: 'M8 4h11v15H8zM8 7l-4 1 3 12 5-1',
  tag: 'M4 4h8l8 8-8 8-8-8zM8 8h.01',
  gavel: 'M13 4l7 7M10 7l7 7M12 5.5l-4 4 6.5 6.5 4-4M10 12l-7 7M12 21h9',
  shop: 'M3 21h18M5 21V10M19 21V10M3 7l2-4h14l2 4a3 3 0 01-6 0 3 3 0 01-6 0 3 3 0 01-6 0M10 21v-6h4v6',
  offers: 'M4 8h14l-4-4M20 16H6l4 4',
  clock: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 7v5l3 2',
  flag: 'M5 21V4M5 4h13l-3 4.5L18 13H5',
  gear: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4',
  news: 'M4 5h13v14H6a2 2 0 01-2-2zM17 9h3v8a2 2 0 01-2 2M7.5 9h6M7.5 12.5h6M7.5 16h3',
  pen: 'M4 20l1-5L16 4l4 4L9 19zM13.5 6.5l4 4',
  refresh: 'M20 5v5h-5M4 19v-5h5M19 10a7.5 7.5 0 00-13-3M5 14a7.5 7.5 0 0013 3',
  search: 'M10.5 4a6.5 6.5 0 100 13 6.5 6.5 0 000-13zM15.5 15.5L21 21',
};
export type IconName = keyof typeof PATHS;

export const Icon = ({ name }: { name: IconName }) => (
  <svg class="icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2"
    stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>
);
