// Контурные значки 24×24. Первые — те, что можно выбрать для своей категории.
const PICKABLE = {
  fuel: '<path d="M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M3 21h12M4 10h10M14 8h2a2 2 0 0 1 2 2v6a1.5 1.5 0 0 0 3 0V8l-3-3"/>',
  cart: '<path d="M3 4h2l2.4 11h10.2L20 7H6"/><circle cx="9" cy="19.5" r="1.3"/><circle cx="17" cy="19.5" r="1.3"/>',
  cafe: '<path d="M5 9h12v5a6 6 0 0 1-12 0zM17 10h1.5a2.5 2.5 0 0 1 0 5H17M9 3v3M13 3v3"/>',
  food: '<path d="M6 3v6a2 2 0 0 0 4 0V3M8 11v10M17 21V3c-2.5 1.5-3.5 4-3.5 8H17"/>',
  bus: '<rect x="5" y="3" width="14" height="15" rx="3"/><path d="M5 11h14M8 18v2.5M16 18v2.5M8.5 14.5h.01M15.5 14.5h.01"/>',
  car: '<path d="M4 17v-5l2-5.5A2 2 0 0 1 7.9 5h8.2A2 2 0 0 1 18 6.5l2 5.5v5H4zM4 12h16M7 17v2M17 17v2M7.5 14.5h.01M16.5 14.5h.01"/>',
  home: '<path d="M3 11l9-7 9 7M5 10v10h14V10M10 20v-6h4v6"/>',
  health: '<path d="M12 20S3.5 15 3.5 9A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8.500 2c0 6-8.5 11-8.5 11zM12 10v5M9.5 12.5h5"/>',
  shirt: '<path d="M9 4L4 6.500 5.500 11 7 10.500V20h10v-9.500l1.500.5L20 6.500 15 4a3 3 0 0 1-6 0z"/>',
  game: '<path d="M7 8h10a5 5 0 0 1 4 8c-1.500 2-3.500 1-5-1H8c-1.500 2-3.500 3-5 1a5 5 0 0 1 4-8zM8 10.500v3M6.500 12h3M15.500 11h.01M17.500 13h.01"/>',
  phone: '<rect x="7" y="3" width="10" height="18" rx="2.500"/><path d="M11 18h2"/>',
  gift: '<path d="M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7S10.500 3 8 4s0 3 4 3zM12 7s1.500-4 4-3 0 3-4 3z"/>',
  pet: '<circle cx="6" cy="10" r="1.800"/><circle cx="10" cy="6" r="1.800"/><circle cx="14" cy="6" r="1.800"/><circle cx="18" cy="10" r="1.800"/><path d="M12 11c-3 0-5.500 4-5.500 6.500S9 20 12 19c3 1 5.500.5 5.500-1.500S15 11 12 11z"/>',
  book: '<path d="M12 6C10 4 6.500 4 4 5v14c2.500-1 6-1 8 1 2-2 5.500-2 8-1V5c-2.500-1-6-1-8 1zM12 6v14"/>',
  plane: '<path d="M21 3L3 10.500l7 3 3 7zM10 13.500L21 3"/>',
  scissors: '<circle cx="6" cy="7" r="2.500"/><circle cx="6" cy="17" r="2.500"/><path d="M8 8.500L20 18M8 15.500L20 6"/>',
  sport: '<path d="M4 9v6M7 6v12M17 6v12M20 9v6M7 12h10"/>',
  tool: '<path d="M14.500 6a4.500 4.500 0 0 0-5 6L4 17.500 6.500 20l5.500-5.500a4.500 4.500 0 0 0 6-5l-3 3-3.500-3.500z"/>',
  film: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M8 5v14M16 5v14M3 12h18"/>',
  music: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
  work: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 12.500h18"/>',
  hammer: '<path d="M13 8l-9.500 9.500 3 3L16 11M11 5l3-2 7 7-2 3z"/>',
  back: '<path d="M9 7L4 12l5 5M4 12h11a5 5 0 0 1 0 10"/>',
  tag: '<path d="M3 12V4h8l10 10-7 7zM7.500 8.500h.01"/>',
  percent: '<path d="M19 5L5 19"/><circle cx="7" cy="7" r="2.500"/><circle cx="17" cy="17" r="2.500"/>',
  coin: '<circle cx="12" cy="12" r="9"/><path d="M10 17V7h3.500a3 3 0 0 1 0 6H8.500M8.500 15.500h5"/>',
  dots: '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3"/>',
  child: '<circle cx="12" cy="13" r="8"/><path d="M12 5c0-2 1.500-3 3-2.500M9 12h.01M15 12h.01M9 16c1.800 1.600 4.200 1.600 6 0"/>',
  stroller: '<path d="M4 12h14a7 7 0 0 1-7 5 7 7 0 0 1-7-5zM11 12V4a8 8 0 0 1 7 8M18 12V6h3"/><circle cx="7" cy="20" r="1.500"/><circle cx="16" cy="20" r="1.500"/>',
  toy: '<path d="M12 15c-3.500 0-6-3-6-6.500a6 6 0 0 1 12 0c0 3.500-2.500 6.500-6 6.500zM12 15l-1 2h2zM12 17c-2 2 2 3 0 5"/>',
  study: '<path d="M2 9l10-5 10 5-10 5zM6 11v5c3.500 3 8.500 3 12 0v-5M22 9v6"/>',
  bulb: '<path d="M9 17h6M10 21h4M9 17c0-3-3-4-3-8a6 6 0 0 1 12 0c0 4-3 5-3 8"/>',
  water: '<path d="M12 3s6.500 7 6.500 11.500a6.500 6.500 0 0 1-13 0C5.500 10 12 3 12 3z"/>',
  wifi: '<path d="M3 9a14 14 0 0 1 18 0M6 12.500a9 9 0 0 1 12 0M9 16a4.500 4.500 0 0 1 6 0M12 19.500h.01"/>',
  receipt: '<path d="M6 3h12v18l-2-1.500-2 1.500-2-1.500-2 1.500-2-1.500L6 21zM9 8h6M9 12h6"/>',
  beauty: '<path d="M8 21h8v-8H8zM10 13V9h4v4M10 9V5l4-2v6"/>',
  tooth: '<path d="M8 3C5 3 4 5.500 4 8c0 3 1.500 4 2 7s.5 6 2 6 1.500-6 4-6 2.500 6 4 6 1.500-3 2-6 2-4 2-7c0-2.500-1-5-4-5-2 0-2.500 1-4 1s-2-1-4-1z"/>',
  bike: '<circle cx="6" cy="16" r="4"/><circle cx="18" cy="16" r="4"/><path d="M6 16l4-7h6l2 7M10 9l3 7H6M9 6h3M16 9l-1-3h3"/>',
  flower: '<circle cx="12" cy="9" r="2"/><path d="M12 7c-2-6 7-4 2 1 6-2 4 7-1 2 2 6-7 4-2-1-6 2-4-7 1-2M12 13v8M12 19c-1-3-3-4-5-4 0 3 2 4 5 4z"/>',
  pizza: '<path d="M12 21L3 6c5-4 13-4 18 0zM5 9.500c4-2.500 10-2.500 14 0M10 12h.01M14 11h.01M12 16h.01"/>',
  bag: '<path d="M5 8h14l1 13H4zM9 10V6a3 3 0 0 1 6 0v4"/>'
};

const UI_ICONS = {
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/>',
  wallet: '<path d="M4 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h11v3M16 13.500h.01"/>',
  chart: '<path d="M5 20v-6M12 20V5M19 20V10"/>',
  gear: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  loan: '<path d="M4 20h16M6 20v-9m4 9v-9m4 9v-9m4 9v-9M3 10l9-6 9 6z"/>',
  bell: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
  card: '<rect x="3" y="5" width="18" height="14" rx="2.500"/><path d="M3 10h18M7 15h4"/>',
  cash: '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.500"/><path d="M6.500 12h.01M17.500 12h.01"/>',
  swap: '<path d="M7 7h13l-3-3M17 17H4l3 3"/>',
  left: '<path d="M15 5l-7 7 7 7"/>',
  right: '<path d="M9 5l7 7-7 7"/>',
  erase: '<path d="M9 5h11v14H9l-6-7zM12 9l5 6M17 9l-5 6"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  pencil: '<path d="M4 20l1-4L16 5l3 3L8 19zM14 7l3 3"/>'
};

function icon(name) {
  const body = PICKABLE[name] || UI_ICONS[name] || PICKABLE.dots;
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}
