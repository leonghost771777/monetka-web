'use strict';

const KEY = 'monetka.v1';
const VERSION = '1.5m';
const DEVELOPER = 'Дрейк';
const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Основной счёт хранится как card и cash, дополнительные — в state.accounts.
const BASE = { card: 'Карта', cash: 'Наличные' };
const isBase = id => id === 'card' || id === 'cash';
const extras = () => state.accounts.filter(a => !a.hidden);

function accName(id) {
  if (isBase(id)) return state.twoAccounts ? BASE[id] : 'Основной';
  return state.accounts.find(a => a.id === id)?.name || 'Счёт';
}

// Название стороны перевода: между наличными и картой всегда пишем их имена.
const sideName = (id, other) => (isBase(id) && isBase(other) ? BASE[id] : accName(id));

function accountChoices(keep = [], transfer = false) {
  const base = state.twoAccounts || (transfer && keep.includes('cash')) ? ['cash', 'card'] : ['card'];
  return [...base, ...state.accounts.filter(a => !a.hidden || keep.includes(a.id)).map(a => a.id)];
}

function defaults() {
  const list = rows => rows.map(([id, name, ic]) => ({ id, name, icon: ic, hidden: false }));
  return {
    onboarded: false,
    twoAccounts: false,
    theme: 'system',
    sound: true,
    blurred: false,
    loansOn: false,
    loansBlurred: false,
    loans: [],
    accounts: [],
    cats: list([
      ['c-fuel', 'Бензин', 'fuel'], ['c-food', 'Продукты', 'cart'], ['c-cafe', 'Кафе', 'cafe'], ['c-bus', 'Транспорт', 'bus'],
      ['c-home', 'Дом', 'home'], ['c-health', 'Здоровье', 'health'], ['c-wear', 'Одежда', 'shirt'], ['c-fun', 'Отдых', 'game'],
      ['c-phone', 'Связь', 'phone'], ['c-child', 'Дети', 'child'], ['c-bills', 'Коммуналка', 'bulb'], ['c-gifts', 'Подарки', 'gift'],
      ['c-pets', 'Питомцы', 'pet'], ['c-beauty', 'Красота', 'beauty'], ['c-other', 'Другое', 'dots']
    ]),
    sources: list([
      ['s-work', 'Заработок', 'work'], ['s-gift', 'Подарок', 'gift'], ['s-side', 'Подработка', 'hammer'], ['s-debt', 'Вернули долг', 'back'],
      ['s-sale', 'Продажа', 'tag'], ['s-cashback', 'Кэшбэк', 'percent'], ['s-other', 'Другое', 'dots']
    ]),
    ops: []
  };
}

/* ---------- Хранилище ---------- */

const day = v => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');

function makeAccount(a) {
  const r = a.remind || {};
  return {
    id: String(a.id), name: String(a.name).slice(0, 20), include: !!a.include, hidden: !!a.hidden,
    blurred: !!a.blurred, credit: !!a.credit,
    limit: Number.isFinite(a.limit) && a.limit > 0 ? Math.round(a.limit) : 0,
    grace: day(a.grace), // конец льготного периода
    paid: day(a.paid),   // дата платежа, отмеченного оплаченным
    remind: {
      on: !!r.on,
      day: Number.isInteger(r.day) && r.day >= 1 && r.day <= 31 ? r.day : 1,
      before: Array.isArray(r.before) ? [3, 1, 0].filter(n => r.before.includes(n)) : [3, 0],
      time: /^([01]\d|2[0-3]):[0-5]\d$/.test(r.time) ? r.time : '12:00'
    }
  };
}

// Приводит сохранённые или загруженные из файла данные к безопасному виду.
function normalize(raw) {
  if (!raw || !Array.isArray(raw.ops) || !Array.isArray(raw.cats) || !Array.isArray(raw.sources)) throw new Error('bad data');
  const item = c => ({ id: String(c.id), name: String(c.name).slice(0, 20), icon: String(c.icon), hidden: !!c.hidden });
  const accounts = (Array.isArray(raw.accounts) ? raw.accounts : [])
    .map(makeAccount)
    .filter(a => !isBase(a.id) && a.id !== 'total');
  const ids = new Set(['card', 'cash', ...accounts.map(a => a.id)]);
  const acc = a => (ids.has(a) ? a : 'card');
  const cats = raw.cats.map(item);
  // Стандартные категории, появившиеся позже, добавляются и в уже сохранённые данные.
  // Удалённые не возвращаются: они остаются в списке скрытыми.
  for (const fresh of defaults().cats) {
    if (cats.some(c => c.id === fresh.id)) continue;
    const other = cats.findIndex(c => c.id === 'c-other');
    cats.splice(other < 0 ? cats.length : other, 0, fresh);
  }
  return {
    onboarded: !!raw.onboarded,
    twoAccounts: !!raw.twoAccounts,
    theme: ['light', 'dark'].includes(raw.theme) ? raw.theme : 'system',
    sound: raw.sound !== false,
    blurred: !!raw.blurred,
    loansOn: !!raw.loansOn,
    loansBlurred: !!raw.loansBlurred,
    loans: (Array.isArray(raw.loans) ? raw.loans : []).map(makeLoan),
    accounts,
    cats,
    sources: raw.sources.map(item),
    ops: raw.ops
      .filter(o => ['expense', 'income', 'start', 'transfer', 'adjust'].includes(o.type) && Number.isFinite(o.amount) && Number.isFinite(o.ts))
      .map(o => ({ id: String(o.id), type: o.type, amount: Math.round(o.amount), acc: acc(o.acc), to: acc(o.to), ref: String(o.ref || ''), note: String(o.note || '').slice(0, 60), ts: o.ts, loan: String(o.loan || ''), due: day(o.due) }))
  };
}

function load() {
  try { return normalize(JSON.parse(localStorage.getItem(KEY))); }
  catch { return defaults(); }
}

let state = load();
const save = () => {
  localStorage.setItem(KEY, JSON.stringify(state));
  syncReminders();
};

/* ---------- Деньги и даты ---------- */

function money(kop, sign = false) {
  const abs = Math.abs(kop);
  const text = (abs / 100).toLocaleString('ru-RU', { minimumFractionDigits: abs % 100 ? 2 : 0, maximumFractionDigits: 2 });
  const prefix = kop < 0 ? '−' : (sign && kop > 0 ? '+' : '');
  return `${prefix}${text} ₽`;
}

function balances(ops = state.ops) {
  const b = { card: 0, cash: 0 };
  for (const a of state.accounts) b[a.id] = 0;
  for (const o of ops) {
    if (o.type === 'expense') b[o.acc] -= o.amount;
    else if (o.type === 'transfer') { b[o.acc] -= o.amount; b[o.to] += o.amount; }
    else b[o.acc] += o.amount;
  }
  b.total = 0;
  for (const a of state.accounts) {
    // Если после удаления счёта поправили его старую запись, разница уходит на основной.
    if (a.hidden) { b.card += b[a.id]; b[a.id] = 0; }
    else if (a.include) b.total += b[a.id];
  }
  b.total += b.card + b.cash;
  return b;
}

const startOfDay = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const dateValue = ts => { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const parseDate = v => { const [y, m, d] = v.split('-').map(Number); return new Date(y, m - 1, d); };
function withDate(value, baseTs) {
  const d = parseDate(value), t = new Date(baseTs);
  d.setHours(t.getHours(), t.getMinutes(), t.getSeconds());
  return d.getTime();
}
function dayTitle(d) {
  const diff = Math.round((startOfDay(new Date()) - startOfDay(d)) / 864e5);
  if (diff === 0) return 'Сегодня';
  if (diff === 1) return 'Вчера';
  const opts = { day: 'numeric', month: 'long' };
  if (d.getFullYear() !== new Date().getFullYear()) opts.year = 'numeric';
  return d.toLocaleDateString('ru-RU', opts);
}

/* ---------- Тема ---------- */

const darkQuery = matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  const dark = state.theme === 'dark' || (state.theme === 'system' && darkQuery.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#16120f' : '#fcf8ec');
  window.AndroidApp?.setTheme(dark);
  iosApp()?.postMessage({ action: 'theme', theme: state.theme });
}
// Мост к оболочке на iPhone.
function iosApp() { return window.webkit?.messageHandlers?.monetka; }
darkQuery.addEventListener('change', applyTheme);

/* ---------- Навигация ---------- */

let tab = 'home';
let editMode = false;

let shownExtra = null;

function render() {
  if (tab === 'loans' && !state.loansOn) tab = 'home';
  const editing = tab === 'home' && editMode;
  $('#trash').classList.remove('show', 'over');
  const screen = $('#screen');
  screen.className = editing ? `${tab} editing` : tab;
  ({ home: renderHome, stats: renderStats, loans: renderLoans, settings: renderSettings })[tab](screen);
  $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
}

function initTabs() {
  const meta = { home: ['wallet', 'Главная'], stats: ['chart', 'Статистика'], loans: ['loan', 'Кредиты'], settings: ['gear', 'Настройки'] };
  const order = ['home', ...(state.loansOn ? ['loans'] : []), 'stats', 'settings'];
  const bar = $('#tabs');
  bar.style.setProperty('--n', order.length);
  bar.innerHTML = order.map(k => `<button data-tab="${k}">${icon(meta[k][0])}<span>${meta[k][1]}</span></button>`).join('');
  $$('#tabs button').forEach(b => {
    b.onclick = () => { tab = b.dataset.tab; editMode = false; $('#screen').scrollTop = 0; render(); };
  });
}

/* ---------- Главная ---------- */

function rerender() {
  const y = $('#screen').scrollTop;
  render();
  $('#screen').scrollTop = y;
}

function renderHome(root) {
  const b = balances();
  const today = startOfDay(new Date()).getTime();
  const spent = state.ops.filter(o => o.type === 'expense' && o.ts >= today).reduce((s, o) => s + o.amount, 0);
  const cats = state.cats.filter(c => !c.hidden);
  const list = extras();
  const shown = list.find(a => a.id === shownExtra) || list[0];
  shownExtra = shown ? shown.id : null;
  const arrow = (id, dir, label) => `<button class="arrow" id="${id}" aria-label="${label}" ${list.length < 2 ? 'style="visibility:hidden"' : ''}>${icon(dir)}</button>`;

  root.innerHTML = `
    <header class="brand"><img src="icon.webp" alt=""><b>Монетка</b><button class="link mode" id="edit">${editMode ? 'Готово' : `${icon('pencil')} Изменить`}</button></header>
    <section class="hero ${editMode ? 'editing' : ''}">
      <div id="private" class="${state.blurred ? 'blurred' : ''}">
      <div class="label">Баланс</div>
      <div class="balance-wrap main" ${editMode ? 'data-fix role="button" tabindex="0"' : ''}><div class="balance" data-bal="total"></div></div>
      <div class="sub">${editMode ? 'Нажмите на сумму, чтобы поправить' : spent ? `Сегодня потрачено ${money(spent)}` : 'Сегодня трат нет'}</div>
      ${state.twoAccounts ? `
        <div class="accounts">
          ${['cash', 'card'].map(a => `<div class="account" ${editMode ? 'data-split role="button" tabindex="0"' : ''}>${icon(a)}<span>${BASE[a]}</span><b data-bal="${a}"></b></div>`).join('')}
        </div>` : ''}
      </div>
      ${editMode ? `
        <button class="switch-row split" id="two" role="switch" aria-checked="${state.twoAccounts}">
          <span><b>Разделить на наличные и карту</b></span><i class="switch"></i>
        </button>` : ''}
      ${shown ? `
        <div class="extra" id="extra">
          ${arrow('acc-prev', 'left', 'Предыдущий счёт')}
          <div class="extra-mid ${shown.blurred ? 'blurred' : ''}" id="extra-mid" role="button" tabindex="0">
            <div class="label">${shown.credit ? icon('card') : ''}${esc(shown.name)}</div>
            <div class="balance-wrap mini"><div class="balance small" data-bal="${esc(shown.id)}" data-add="${shown.credit ? shown.limit : 0}"></div></div>
          </div>
          ${arrow('acc-next', 'right', 'Следующий счёт')}
        </div>` : ''}
      ${editMode ? `<button class="add-account" id="add-acc">${icon('plus')} Добавить счёт</button>`
        : state.twoAccounts || shown ? `<button class="link" id="transfer">${icon('swap')} Перевести между счетами</button>` : ''}
    </section>
    ${editMode ? '' : `<button class="primary add" id="add">${icon('plus')} Добавить деньги</button>`}
    <div class="section-head">
      <h2>${editMode ? 'Траты: нажмите или удерживайте' : 'Потратить на'}</h2>
    </div>
    <div class="grid ${editMode ? 'editing' : ''}">
      ${cats.map(c => `<button class="tile" data-id="${esc(c.id)}"><i>${icon(c.icon)}</i><span>${esc(c.name)}</span></button>`).join('')}
      <button class="tile new" id="new-cat"><i>${icon('plus')}</i><span>Своя</span></button>
    </div>`;

  paintBalances(b);
  if ($('#add')) $('#add').onclick = () => openOpSheet({ type: 'income' });
  if ($('#two')) $('#two').onclick = () => {
    state.twoAccounts = !state.twoAccounts;
    stats.acc = 'all';
    save();
    rerender();
  };
  $$('[data-split]', root).forEach(el => el.onclick = openSplitSheet);
  $('#edit').onclick = () => { editMode = !editMode; rerender(); };
  $('#new-cat').onclick = () => openItemSheet('cats');
  $$('[data-fix]', root).forEach(el => el.onclick = openCorrectSheet);
  if ($('#add-acc')) $('#add-acc').onclick = () => openAccountSheet();
  if ($('#transfer')) $('#transfer').onclick = () => openOpSheet({ type: 'transfer', to: state.twoAccounts ? 'cash' : shownExtra });
  if (shown) initExtra();
  if (!editMode) {
    holdToHide($('#private'), () => { state.blurred = !state.blurred; save(); return state.blurred; });
    if (shown) holdToHide($('#extra-mid'), () => { shown.blurred = !shown.blurred; save(); return shown.blurred; });
  }
  $$('.tile[data-id]', root).forEach(t => {
    t.onclick = () => {
      if (Date.now() - dragEndedAt < 350) return;
      if (editMode) openItemSheet('cats', t.dataset.id);
      else openOpSheet({ type: 'expense', ref: t.dataset.id });
    };
    if (editMode) enableDrag(t);
  });
}

function switchExtra(dir) {
  const list = extras();
  if (list.length < 2) return;
  const i = list.findIndex(a => a.id === shownExtra);
  shownExtra = list[(i + dir + list.length) % list.length].id;
  rerender();
  $('#extra-mid').animate([{ transform: `translateX(${dir * 70}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 260, easing: 'ease-out' });
}

// Дополнительный счёт: стрелки, свайп и нажатие на сумму.
function initExtra() {
  let swipedAt = 0;
  $('#acc-prev').onclick = () => switchExtra(-1);
  $('#acc-next').onclick = () => switchExtra(1);
  $('#extra').onpointerdown = down => {
    if (down.target.closest('.arrow')) return;
    const up = e => {
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      const dx = e.clientX - down.clientX;
      if (Math.abs(dx) > 35) { swipedAt = Date.now(); switchExtra(dx < 0 ? 1 : -1); }
    };
    const cancel = () => { window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', cancel); };
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
  };
  $('#extra-mid').onclick = () => {
    if (Date.now() - swipedAt < 350) return;
    if (editMode) openAccountSheet(shownExtra);
    else openAccountMenu(shownExtra);
  };
}

/* ---------- Перетаскивание значков ---------- */

let dragEndedAt = 0;

function enableDrag(tile) {
  tile.oncontextmenu = e => e.preventDefault();
  // Пока значок в руке, экран не должен прокручиваться.
  tile.addEventListener('touchmove', e => { if (tile.classList.contains('dragged')) e.preventDefault(); }, { passive: false });
  tile.addEventListener('pointerdown', down => {
    if (down.button !== 0 || $('.tile.ghost')) return;
    const grid = tile.parentNode, trash = $('#trash');
    let pos = { x: down.clientX, y: down.clientY }, ghost = null, grip, frame, overTrash = false;
    const hold = down.pointerType === 'mouse' ? 0 : setTimeout(() => begin(), 200);

    const begin = () => {
      const r = tile.getBoundingClientRect();
      grip = { x: down.clientX - r.left, y: down.clientY - r.top };
      ghost = tile.cloneNode(true);
      ghost.classList.add('ghost');
      ghost.style.width = `${r.width}px`;
      $('#app').append(ghost);
      tile.classList.add('dragged');
      trash.classList.add('show');
      navigator.vibrate?.(15);
      follow();
      frame = requestAnimationFrame(scroll);
    };

    const follow = () => {
      const app = $('#app').getBoundingClientRect();
      ghost.style.left = `${pos.x - app.left - grip.x}px`;
      ghost.style.top = `${pos.y - app.top - grip.y}px`;
      overTrash = pos.y >= trash.getBoundingClientRect().top - 8;
      trash.classList.toggle('over', overTrash);
      ghost.classList.toggle('doomed', overTrash);
      if (!overTrash) reorder();
    };

    // Сдвигаем соседей вокруг перетаскиваемого значка.
    const reorder = () => {
      const target = document.elementFromPoint(pos.x, pos.y)?.closest('.tile[data-id]');
      if (!target || target === tile || target.parentNode !== grid) return;
      const at = el => [...grid.children].indexOf(el);
      const goal = at(target);
      if (goal > at(tile)) while (at(tile) < goal) grid.insertBefore(tile.nextElementSibling, tile);
      else while (at(tile) > goal) grid.insertBefore(tile.previousElementSibling, tile.nextSibling);
    };

    const scroll = () => {
      const screen = $('#screen'), box = screen.getBoundingClientRect(), edge = trash.getBoundingClientRect().top;
      const step = pos.y < box.top + 60 ? -7 : pos.y > edge - 50 && pos.y < edge - 8 ? 7 : 0;
      if (step) { screen.scrollTop += step; reorder(); }
      frame = requestAnimationFrame(scroll);
    };

    const move = e => {
      if (e.pointerId !== down.pointerId) return;
      pos = { x: e.clientX, y: e.clientY };
      if (ghost) return follow();
      const far = Math.hypot(pos.x - down.clientX, pos.y - down.clientY);
      if (down.pointerType === 'mouse') { if (far > 6) begin(); }
      else if (far > 10) stop(); // палец поехал сразу: это прокрутка
    };

    const stop = () => {
      clearTimeout(hold);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
    };

    const end = e => {
      if (e.pointerId !== down.pointerId) return;
      stop();
      if (!ghost) return;
      dragEndedAt = Date.now();
      cancelAnimationFrame(frame);
      ghost.remove();
      tile.classList.remove('dragged');
      trash.classList.remove('show', 'over');
      if (e.type === 'pointercancel') rerender();
      else if (overTrash) removeCategory(tile.dataset.id);
      else saveOrder(grid);
    };

    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  });
}

function saveOrder(grid) {
  const queue = $$('.tile[data-id]', grid).map(t => state.cats.find(c => c.id === t.dataset.id));
  state.cats = state.cats.map(c => (c.hidden ? c : queue.shift()));
  save();
  rerender();
}

// Значок только скрывается: история и статистика по нему остаются.
function removeCategory(id) {
  const cat = state.cats.find(c => c.id === id);
  cat.hidden = true;
  save();
  rerender();
  toast(`«${cat.name}» удалён, история сохранена`, () => {
    state.cats.find(c => c.id === id).hidden = false;
    save();
    rerender();
  });
}

function paintValue(el, value) {
  el.textContent = money(Math.round(value));
  el.classList.toggle('negative', value < 0);
  if (el.classList.contains('balance')) {
    const len = el.textContent.length;
    const sizes = el.classList.contains('small') ? ['22px', '27px', '34px'] : ['30px', '40px', '52px'];
    el.style.fontSize = sizes[len > 15 ? 0 : len > 11 ? 1 : 2];
  }
}

// У кредитки с лимитом на главной показывается доступный остаток: лимит плюс баланс.
const shownValue = (el, b) => (b[el.dataset.bal] || 0) + Number(el.dataset.add || 0);

function paintBalances(b) {
  $$('[data-bal]').forEach(el => paintValue(el, shownValue(el, b)));
}

let animationRun = 0;

// Плавно пересчитывает суммы: красным при списании, зелёным при пополнении.
function animateBalances(from, to) {
  const run = ++animationRun;
  const parts = $$('[data-bal]').map(el => ({ el, a: shownValue(el, from), z: shownValue(el, to) })).filter(p => p.a !== p.z);
  parts.forEach(p => { paintValue(p.el, p.a); p.el.classList.add(p.z < p.a ? 'down' : 'up'); });

  for (const [selector, key] of [['.balance-wrap.main', 'total'], ['.balance-wrap.mini', shownExtra]]) {
    const wrap = $(selector);
    const delta = (to[key] || 0) - (from[key] || 0);
    if (!wrap || !delta) continue;
    const fly = document.createElement('div');
    fly.className = `fly ${delta < 0 ? 'down' : 'up'}`;
    fly.textContent = money(delta, true);
    wrap.append(fly);
    setTimeout(() => fly.remove(), 1500);
  }

  const duration = 1100;
  const start = performance.now();
  const step = now => {
    if (run !== animationRun) return;
    const t = Math.min(1, Math.max(0, (now - start) / duration));
    const eased = 1 - Math.pow(1 - t, 3);
    parts.forEach(p => paintValue(p.el, t === 1 ? p.z : Math.round((p.a + (p.z - p.a) * eased) / 100) * 100));
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  setTimeout(() => {
    if (run !== animationRun) return;
    parts.forEach(p => { paintValue(p.el, p.z); p.el.classList.remove('up', 'down'); });
  }, duration + 350);
}

// Меняет операции и показывает анимацию изменения баланса.
function commit(mutate) {
  const before = balances();
  mutate();
  save();
  const after = balances();
  rerender();
  if (tab === 'home') {
    paintBalances(before);
    setTimeout(() => animateBalances(before, after), 220);
  }
}

/* ---------- Всплывающие окна ---------- */

let keyHandler = null;

function openSheet(html) {
  const sheet = $('#sheet');
  keyHandler = null;
  sheet.innerHTML = `<div class="grip"></div><button class="close" aria-label="Закрыть">${icon('close')}</button>${html}`;
  sheet.scrollTop = 0;
  sheet.classList.add('open');
  $('#backdrop').classList.add('open');
  $('.close', sheet).onclick = closeSheet;
  return sheet;
}

function closeSheet() {
  keyHandler = null;
  document.activeElement?.blur();
  $('#sheet').classList.remove('open');
  $('#backdrop').classList.remove('open');
}

// Кнопка, требующая второго нажатия для подтверждения.
function confirmTap(button, question, action) {
  let armed = false;
  const label = button.textContent;
  button.onclick = () => {
    if (armed) return action();
    armed = true;
    button.textContent = question;
    setTimeout(() => { armed = false; button.textContent = label; }, 3500);
  };
}

function toast(text, undo) {
  const el = $('#toast');
  el.innerHTML = `<span>${esc(text)}</span>${undo ? '<button>Отменить</button>' : ''}`;
  el.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { el.hidden = true; }, 5000);
  if (undo) $('button', el).onclick = () => { el.hidden = true; undo(); };
}

/* ---------- Операция: трата, доход, перевод ---------- */

function openOpSheet({ type, ref = '', op = null, to = null, from = null, loan = null, due = '', amount: preset = 0, title: heading = '' }) {
  const lastBase = state.twoAccounts && localStorage.getItem('monetka.acc') === 'cash' ? 'cash' : 'card';
  const sign = op && op.amount < 0 ? -1 : 1;
  const pickCat = type === 'expense' && !ref && !op; // категория ещё не выбрана
  const first = list => list.find(s => !s.hidden)?.id || '';
  const draft = {
    ref: op ? op.ref : ref || (type === 'income' ? first(state.sources) : pickCat ? first(state.cats) : ''),
    acc: op ? op.acc : from || (type === 'transfer' ? 'card' : lastBase),
    to: op ? op.to : to || accountChoices().find(a => a !== 'card') || 'cash',
    text: op ? String(Math.abs(op.amount) / 100).replace('.', ',') : preset ? String(preset / 100).replace('.', ',') : '',
    note: op ? op.note : '',
    date: dateValue(op ? op.ts : Date.now())
  };
  const listName = type === 'income' ? 'sources' : 'cats';
  const amount = () => Math.round(parseFloat((draft.text || '0').replace(',', '.')) * 100);

  function draw() {
    const items = state[listName].filter(i => !i.hidden || i.id === draft.ref);
    const current = state[listName].find(i => i.id === draft.ref);
    const title = {
      expense: heading || (current ? current.name : 'Трата'),
      income: op ? 'Пополнение' : 'Добавить деньги',
      transfer: 'Перевод',
      start: 'Начальный баланс'
    }[type];
    const head = type === 'expense' && current ? current.icon : { income: 'plus', transfer: 'swap', start: 'wallet' }[type] || 'dots';
    const showChips = type === 'income' || (type === 'expense' && (op || pickCat));

    const sheet = openSheet(`
      <div class="sheet-title"><i class="${type}">${icon(head)}</i><h3>${esc(title)}</h3></div>
      ${showChips ? `<div class="chips">
        ${items.map(i => `<button class="chip ${i.id === draft.ref ? 'on' : ''}" data-ref="${esc(i.id)}">${icon(i.icon)}${esc(i.name)}</button>`).join('')}
        ${type === 'income' && !op ? `<button class="chip dashed" id="new-source">${icon('plus')}Свой</button>` : ''}
      </div>` : ''}
      <div class="amount ${type}" id="amount"></div>
      ${type === 'transfer' ? ['acc', 'to'].map(side => `<div class="row-label">${side === 'acc' ? 'Откуда' : 'Куда'}</div>
          <div class="acc-row">${accountChoices(op ? [op.acc, op.to] : [], true).map(a => `<button class="chip ${draft[side] === a ? 'on' : ''}" data-side="${side}" data-v="${esc(a)}">${esc(sideName(a, draft[side === 'acc' ? 'to' : 'acc']))}</button>`).join('')}</div>`).join('')
        : type !== 'start' && accountChoices(op ? [op.acc] : []).length > 1 ? `<div class="acc-row" id="acc">${accountChoices(op ? [op.acc] : []).map(a => `<button class="chip ${draft.acc === a || (!state.twoAccounts && a === 'card' && draft.acc === 'cash') ? 'on' : ''}" data-v="${esc(a)}">${esc(accName(a))}</button>`).join('')}</div>` : ''}
      <div class="fields">
        <input id="note" maxlength="60" placeholder="Комментарий" value="${esc(draft.note)}" autocomplete="off">
        <input id="date" type="date" value="${draft.date}" max="${dateValue(Date.now())}">
      </div>
      <div class="keypad">
        ${['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', 'del'].map(k => `<button data-k="${k}">${k === 'del' ? icon('erase') : k}</button>`).join('')}
      </div>
      <button class="primary wide ${type}" id="ok"></button>
      ${op ? '<button class="danger wide" id="remove">Удалить запись</button>' : ''}
    `);

    const refresh = () => {
      const [int, frac] = draft.text.split(',');
      const shown = Number(int || 0).toLocaleString('ru-RU') + (frac !== undefined ? ',' + frac : '');
      $('#amount').innerHTML = `<span class="${draft.text ? '' : 'zero'}">${shown}</span> ₽`;
      const ok = $('#ok');
      ok.disabled = amount() <= 0;
      const verb = op ? 'Сохранить' : loan ? 'Оплатить' : { expense: 'Потратить', income: 'Добавить', transfer: 'Перевести' }[type];
      ok.textContent = amount() > 0 ? `${verb} ${money(amount())}` : verb;
    };

    const press = k => {
      let t = draft.text;
      const [int, frac] = t.split(',');
      if (k === 'del') t = t.slice(0, -1);
      else if (k === ',') { if (frac === undefined) t = (t || '0') + ','; }
      else if (frac !== undefined) { if (frac.length < 2) t += k; }
      else if (int === '0') t = k;
      else if (int.length < 9) t += k;
      draft.text = t;
      refresh();
    };

    const submit = () => {
      if (amount() <= 0) return;
      const data = {
        type, amount: amount() * sign, acc: draft.acc, to: type === 'transfer' ? draft.to : 'card',
        ref: draft.ref, note: draft.note.trim(), loan: op ? op.loan || '' : loan || '', due: op ? op.due || '' : due,
        ts: op && dateValue(op.ts) === draft.date ? op.ts : withDate(draft.date || dateValue(Date.now()), op ? op.ts : Date.now())
      };
      if (type !== 'transfer' && isBase(draft.acc)) localStorage.setItem('monetka.acc', draft.acc);
      // Показываем тот дополнительный счёт, который изменился.
      const touched = (type === 'transfer' ? [data.to, data.acc] : [data.acc]).find(a => !isBase(a));
      if (touched) shownExtra = touched;
      closeSheet();
      navigator.vibrate?.(25);
      if (op) {
        commit(() => Object.assign(op, data));
        toast('Запись изменена');
      } else {
        const created = { id: uid(), ...data };
        commit(() => state.ops.push(created));
        // Задержка совпадает с началом анимации баланса.
        if (state.sound) playSound(type, tab === 'home' ? 0.2 : 0);
        const label = type === 'transfer' ? 'Перевод' : state[listName].find(i => i.id === created.ref)?.name || '';
        const signed = type === 'expense' ? money(-created.amount) : type === 'income' ? money(created.amount, true) : money(created.amount);
        toast(`${label} ${signed}`, () => commit(() => { state.ops = state.ops.filter(o => o.id !== created.id); }));
      }
    };

    $$('[data-k]', sheet).forEach(b => b.onclick = () => press(b.dataset.k));
    $$('[data-ref]', sheet).forEach(b => b.onclick = () => {
      draft.ref = b.dataset.ref;
      if (type === 'expense') return draw();
      $$('[data-ref]', sheet).forEach(x => x.classList.toggle('on', x === b));
    });
    $$('#acc button', sheet).forEach(b => b.onclick = () => {
      draft.acc = b.dataset.v;
      $$('#acc button', sheet).forEach(x => x.classList.toggle('on', x === b));
    });
    $$('[data-side]', sheet).forEach(b => b.onclick = () => {
      const side = b.dataset.side, other = side === 'acc' ? 'to' : 'acc';
      if (draft[other] === b.dataset.v) draft[other] = draft[side];
      draft[side] = b.dataset.v;
      draw();
    });
    if ($('#new-source')) $('#new-source').onclick = () => openItemSheet('sources', null, id => { if (id) draft.ref = id; draw(); });
    $('#note').oninput = e => { draft.note = e.target.value; };
    $('#date').onchange = e => { draft.date = e.target.value; };
    $('#ok').onclick = submit;
    if (op) confirmTap($('#remove'), 'Нажмите ещё раз, чтобы удалить', () => {
      closeSheet();
      commit(() => { state.ops = state.ops.filter(o => o.id !== op.id); });
      toast('Запись удалена', () => commit(() => state.ops.push(op)));
    });

    keyHandler = e => {
      if (e.target.tagName === 'INPUT') return;
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === ',' || e.key === '.') press(',');
      else if (e.key === 'Backspace') press('del');
      else if (e.key === 'Enter') { e.preventDefault(); submit(); }
    };
    refresh();
  }

  draw();
}

/* ---------- Своя категория или источник ---------- */

function openItemSheet(listName, id = null, done = null) {
  const list = state[listName];
  const existing = list.find(i => i.id === id);
  let chosen = existing ? existing.icon : 'coin';
  const noun = listName === 'cats' ? (existing ? 'Категория' : 'Новая категория') : (existing ? 'Источник' : 'Новый источник');
  const finish = newId => { if (done) done(newId); else { closeSheet(); render(); } };

  const sheet = openSheet(`
    <div class="sheet-title"><i id="preview">${icon(chosen)}</i><h3>${noun}</h3></div>
    <input class="big-input" id="name" maxlength="20" placeholder="Название" value="${existing ? esc(existing.name) : ''}" autocomplete="off">
    <div class="icon-grid">${Object.keys(PICKABLE).map(n => `<button data-icon="${n}" class="${n === chosen ? 'on' : ''}">${icon(n)}</button>`).join('')}</div>
    ${existing ? `<div class="row"><button class="secondary" id="up">${icon('left')} Раньше</button><button class="secondary" id="dn">Позже ${icon('right')}</button></div>` : ''}
    <button class="primary wide" id="save">Сохранить</button>
    ${existing ? '<button class="danger wide" id="remove">Удалить</button><p class="hint">История с этой записью сохранится.</p>' : ''}
  `);

  const name = $('#name');
  const ok = $('#save');
  ok.disabled = !name.value.trim();
  name.oninput = () => { ok.disabled = !name.value.trim(); };
  $$('[data-icon]', sheet).forEach(b => b.onclick = () => {
    chosen = b.dataset.icon;
    $('#preview').innerHTML = icon(chosen);
    $$('[data-icon]', sheet).forEach(x => x.classList.toggle('on', x === b));
  });
  ok.onclick = () => {
    const value = name.value.trim();
    if (!value) return;
    let target = existing;
    if (target) Object.assign(target, { name: value, icon: chosen });
    else list.push(target = { id: uid(), name: value, icon: chosen, hidden: false });
    save();
    finish(target.id);
  };
  if (!existing) return;

  const move = dir => {
    const visible = list.filter(i => !i.hidden);
    const other = visible[visible.indexOf(existing) + dir];
    if (!other) return;
    const a = list.indexOf(existing), b = list.indexOf(other);
    [list[a], list[b]] = [list[b], list[a]];
    save();
    render();
    toast(`«${existing.name}»: позиция ${visible.indexOf(existing) + dir + 1} из ${visible.length}`);
  };
  $('#up').onclick = () => move(-1);
  $('#dn').onclick = () => move(1);
  confirmTap($('#remove'), 'Нажмите ещё раз, чтобы удалить', () => { existing.hidden = true; save(); finish(null); });
}

/* ---------- Счета и поправка суммы ---------- */

const sumText = kop => (kop ? String(kop / 100).replace('.', ',') : '');
const sumField = (id, kop) => `<div class="sum-field"><button class="secondary" data-sign="${id}" aria-label="Сменить знак">±</button><input class="big-input" id="${id}" inputmode="decimal" placeholder="0" value="${sumText(kop)}" autocomplete="off"></div>`;

function initSigns(sheet) {
  $$('[data-sign]', sheet).forEach(b => b.onclick = () => {
    const input = $('#' + b.dataset.sign);
    input.value = /^[-−]/.test(input.value) ? input.value.slice(1) : '-' + input.value;
  });
}

const adjustment = (acc, amount) => ({ id: uid(), type: 'adjust', amount, acc, to: 'card', ref: '', note: '', ts: Date.now() });

function commitAdjustments(made, change = () => {}) {
  commit(() => { change(); state.ops.push(...made); });
  if (made.length) toast('Сумма поправлена', () => commit(() => { state.ops = state.ops.filter(o => !made.includes(o)); }));
}

// Поправка основного счёта: меняет баланс, но не считается доходом или расходом.
function openCorrectSheet() {
  const b = balances();
  const keys = state.twoAccounts ? ['cash', 'card'] : ['total'];
  const included = extras().filter(a => a.include);
  const sheet = openSheet(`
    <div class="sheet-title"><i>${icon('pencil')}</i><h3>Поправить сумму</h3></div>
    ${keys.map(k => `<div class="row-label">${k === 'total' ? 'Сколько на самом деле' : BASE[k]}</div>${sumField('fix-' + k, b[k])}`).join('')}
    <p class="hint">Поправка не попадёт в статистику.${included.length && !state.twoAccounts ? ` В эту сумму входят: ${esc(included.map(a => a.name).join(', '))}.` : ''}</p>
    <button class="primary wide" id="save">Сохранить</button>
  `);
  initSigns(sheet);
  $('#save').onclick = () => {
    const made = [];
    for (const k of keys) {
      const value = parseAmount($('#fix-' + k).value);
      if (value === null) return toast('Введите число');
      if (value !== b[k]) made.push(adjustment(k === 'total' ? 'card' : k, value - b[k]));
    }
    closeSheet();
    if (made.length) commitAdjustments(made);
  };
}

function openAccountSheet(id = null) {
  const account = state.accounts.find(a => a.id === id);
  const balance = account ? balances()[id] : 0;
  let include = account ? account.include : false;
  let credit = account ? account.credit : false;
  const old = account || makeAccount({ id: '', name: '' });
  let remindOn = old.remind.on;
  const before = new Set(old.remind.before);
  const target = state.twoAccounts ? 'на карту' : 'на основной';
  const source = state.twoAccounts ? 'с карты' : 'с основного';

  const sheet = openSheet(`
    <div class="sheet-title"><i>${icon('wallet')}</i><h3>${account ? 'Счёт' : 'Новый счёт'}</h3></div>
    <input class="big-input" id="name" maxlength="20" placeholder="Название, например «Кредитка»" value="${account ? esc(account.name) : ''}" autocomplete="off">
    <button class="switch-row include" id="credit" role="switch" aria-checked="${credit}">
      <span><b>Это кредитная карта</b></span><i class="switch"></i>
    </button>
    <div class="row-label" id="sum-label"></div>
    ${sumField('sum', credit ? -balance : balance)}
    <div id="credit-fields">
      <div class="row-label">Кредитный лимит, ₽</div>
      <input class="big-input" id="limit" inputmode="decimal" placeholder="0" value="${sumText(old.limit)}" autocomplete="off">
      <div class="row-label">Льготный период без процентов до</div>
      <input class="wide-input" id="grace" type="date" value="${old.grace}">
      <button class="switch-row include" id="remind" role="switch" aria-checked="${remindOn}">
        <span><b>Напоминать о платеже</b>${window.AndroidApp?.setReminders || iosApp() ? '' : '<small>В браузерной версии уведомления не приходят</small>'}</span><i class="switch"></i>
      </button>
      <div id="remind-fields">
        <div class="row-label">День платежа каждого месяца</div>
        <input class="wide-input" id="pay-day" inputmode="numeric" maxlength="2" placeholder="Число от 1 до 31" value="${old.remind.on ? old.remind.day : ''}" autocomplete="off">
        <div class="row-label">Когда напомнить</div>
        <div class="chips">${BEFORE.map(([n, label]) => `<button class="chip ${before.has(n) ? 'on' : ''}" data-before="${n}">${label}</button>`).join('')}</div>
        <div class="row-label">Время</div>
        <input class="wide-input" id="pay-time" type="time" value="${old.remind.time}">
      </div>
    </div>
    <button class="switch-row include" id="include" role="switch" aria-checked="${include}">
      <span><b>Учитывать в основном</b><small>Прибавлять к общей сумме</small></span><i class="switch"></i>
    </button>
    ${account && extras().length > 1 ? `<div class="row"><button class="secondary" id="up">${icon('left')} Раньше</button><button class="secondary" id="dn">Позже ${icon('right')}</button></div>` : ''}
    <button class="primary wide" id="save">${account ? 'Сохранить' : 'Добавить счёт'}</button>
    ${account && balance ? `<button class="secondary wide" id="move">${balance > 0 ? `Перевести ${money(balance)} ${target} и удалить` : `Закрыть долг ${money(-balance)} ${source} и удалить`}</button>` : ''}
    ${account ? `<button class="danger wide" id="remove">${balance ? 'Удалить вместе с суммой' : 'Удалить счёт'}</button><p class="hint">История счёта сохранится.</p>` : ''}
  `);

  initSigns(sheet);
  const name = $('#name'), ok = $('#save');
  ok.disabled = !name.value.trim();
  name.oninput = () => { ok.disabled = !name.value.trim(); };
  $('#include').onclick = () => { include = !include; $('#include').setAttribute('aria-checked', include); };

  // У кредитки вводится долг обычным числом, у обычного счёта — сумма на нём.
  const showKind = () => {
    $('#credit').setAttribute('aria-checked', credit);
    $('#sum-label').textContent = credit ? 'Долг сейчас, ₽' : 'Сколько на нём сейчас, ₽ (долг — со знаком минус)';
    $('[data-sign="sum"]').hidden = credit;
    $('#credit-fields').hidden = !credit;
    $('#remind').setAttribute('aria-checked', remindOn);
    $('#remind-fields').hidden = !remindOn;
  };
  showKind();
  $('#credit').onclick = () => {
    credit = !credit;
    const typed = parseAmount($('#sum').value);
    if (typed) $('#sum').value = sumText(-typed);
    showKind();
  };
  $('#remind').onclick = () => { remindOn = !remindOn; showKind(); };
  $$('[data-before]', sheet).forEach(b => b.onclick = () => {
    const n = Number(b.dataset.before);
    if (!before.delete(n)) before.add(n);
    b.classList.toggle('on', before.has(n));
  });

  ok.onclick = () => {
    const title = name.value.trim();
    const typed = parseAmount($('#sum').value);
    if (!title) return;
    if (typed === null) return toast('Введите число');
    const value = credit ? 0 - typed : typed;
    const extra = { name: title, include, credit };
    if (credit) {
      const limit = parseAmount($('#limit').value);
      if (limit === null || limit < 0) return toast('Проверьте лимит');
      const payDay = Number($('#pay-day').value);
      if (remindOn && !(Number.isInteger(payDay) && payDay >= 1 && payDay <= 31)) return toast('Укажите день платежа: от 1 до 31');
      if (remindOn && !before.size) return toast('Выберите, когда напомнить');
      const dayChanged = remindOn && payDay !== old.remind.day;
      Object.assign(extra, {
        limit,
        grace: $('#grace').value,
        paid: dayChanged ? '' : old.paid,
        remind: { on: remindOn, day: remindOn ? payDay : old.remind.day, before: [3, 1, 0].filter(n => before.has(n)), time: $('#pay-time').value || '12:00' }
      });
      if (remindOn) askNotifications();
    }
    closeSheet();
    if (account) {
      commitAdjustments(value !== balance ? [adjustment(id, value - balance)] : [], () => Object.assign(account, extra));
      return;
    }
    const fresh = { ...old, ...extra, id: 'a-' + uid() };
    shownExtra = fresh.id;
    commit(() => {
      state.accounts.push(fresh);
      if (value) state.ops.push({ id: uid(), type: 'start', amount: value, acc: fresh.id, to: 'card', ref: '', note: '', ts: Date.now() });
    });
  };
  if (!account) return;

  const move = dir => {
    const visible = extras();
    const other = visible[visible.indexOf(account) + dir];
    if (!other) return;
    const a = state.accounts.indexOf(account), b = state.accounts.indexOf(other);
    [state.accounts[a], state.accounts[b]] = [state.accounts[b], state.accounts[a]];
    save();
    rerender();
    toast(`«${account.name}»: позиция ${visible.indexOf(account) + dir + 1} из ${visible.length}`);
  };
  if ($('#up')) { $('#up').onclick = () => move(-1); $('#dn').onclick = () => move(1); }

  const remove = transfer => {
    closeSheet();
    shownExtra = null;
    commit(() => {
      if (balance && transfer) {
        state.ops.push({ id: uid(), type: 'transfer', amount: Math.abs(balance), acc: balance > 0 ? id : 'card', to: balance > 0 ? 'card' : id, ref: '', note: 'Счёт закрыт', ts: Date.now() });
      } else if (balance) state.ops.push(adjustment(id, -balance));
      account.hidden = true;
    });
  };
  if ($('#move')) confirmTap($('#move'), 'Нажмите ещё раз для подтверждения', () => remove(true));
  confirmTap($('#remove'), 'Нажмите ещё раз для подтверждения', () => remove(false));
}

/* ---------- Статистика ---------- */

const PERIODS = { day: 'День', week: 'Неделя', month: 'Месяц', year: 'Год', all: 'Всё', custom: 'Свой' };
const stats = { period: 'month', shift: 0, kind: 'expense', acc: 'all', filter: null, from: dateValue(addDays(new Date(), -13).getTime()), to: dateValue(Date.now()), limit: 60 };

function range() {
  const now = new Date(), today = startOfDay(now), s = stats.shift;
  const short = d => d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
  if (stats.period === 'day') { const a = addDays(today, s); return { a, z: addDays(a, 1), title: dayTitle(a) }; }
  if (stats.period === 'week') {
    const a = addDays(today, -((today.getDay() + 6) % 7) + s * 7);
    return { a, z: addDays(a, 7), title: `${short(a)} – ${short(addDays(a, 6))}` };
  }
  if (stats.period === 'month') {
    const a = new Date(now.getFullYear(), now.getMonth() + s, 1);
    const t = a.toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' }).replace(' г.', '');
    return { a, z: new Date(a.getFullYear(), a.getMonth() + 1, 1), title: t[0].toUpperCase() + t.slice(1) };
  }
  if (stats.period === 'year') { const y = now.getFullYear() + s; return { a: new Date(y, 0, 1), z: new Date(y + 1, 0, 1), title: `${y} год` }; }
  if (stats.period === 'custom') {
    let a = parseDate(stats.from), b = parseDate(stats.to);
    if (a > b) [a, b] = [b, a];
    return { a, z: addDays(b, 1), title: '' };
  }
  const first = state.ops.reduce((m, o) => Math.min(m, o.ts), Date.now());
  return { a: startOfDay(new Date(first)), z: addDays(today, 1), title: 'За всё время' };
}

function buckets(a, z) {
  const days = Math.round((z - a) / 864e5);
  if (days <= 1) return [];
  const mode = days <= 31 ? 'day' : days <= 731 ? 'month' : 'year';
  const out = [];
  let d = mode === 'day' ? a : mode === 'month' ? new Date(a.getFullYear(), a.getMonth(), 1) : new Date(a.getFullYear(), 0, 1);
  while (d < z) {
    const next = mode === 'day' ? addDays(d, 1) : mode === 'month' ? new Date(d.getFullYear(), d.getMonth() + 1, 1) : new Date(d.getFullYear() + 1, 0, 1);
    const tick = mode === 'year' ? String(d.getFullYear())
      : mode === 'month' ? d.toLocaleDateString('ru-RU', { month: 'short' }).replace('.', '')
      : days <= 7 ? d.toLocaleDateString('ru-RU', { weekday: 'short' }) : String(d.getDate());
    const full = mode === 'year' ? `${d.getFullYear()} год`
      : mode === 'month' ? d.toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' }).replace(' г.', '')
      : dayTitle(d);
    out.push({ a: d.getTime(), z: next.getTime(), tick, full, income: 0, expense: 0 });
    d = next;
  }
  return out;
}

function renderStats(root) {
  const { a, z, title } = range();
  const filters = state.twoAccounts || extras().length ? ['all', ...accountChoices()] : [];
  if (!filters.includes(stats.acc)) stats.acc = 'all';
  const match = a => a === stats.acc || (!state.twoAccounts && stats.acc === 'card' && a === 'cash');
  const inAcc = o => stats.acc === 'all' || match(o.acc) || (o.type === 'transfer' && match(o.to));
  // Поправки суммы в статистике не участвуют и не показываются.
  const ops = state.ops.filter(o => o.type !== 'adjust' && o.ts >= a.getTime() && o.ts < z.getTime() && inAcc(o)).sort((x, y) => y.ts - x.ts);
  const sum = t => ops.filter(o => o.type === t).reduce((s, o) => s + o.amount, 0);
  const income = sum('income'), expense = sum('expense');

  const bars = buckets(a, z);
  for (const o of ops) {
    const b = bars.find(x => o.ts >= x.a && o.ts < x.z);
    if (b && (o.type === 'income' || o.type === 'expense')) b[o.type] += o.amount;
  }
  const max = Math.max(1, ...bars.map(b => Math.max(b.income, b.expense)));
  const every = Math.ceil(bars.length / 8);

  const listName = stats.kind === 'expense' ? 'cats' : 'sources';
  const totals = new Map();
  ops.filter(o => o.type === stats.kind).forEach(o => totals.set(o.ref, (totals.get(o.ref) || 0) + o.amount));
  const rows = [...totals].sort((x, y) => y[1] - x[1]);
  const total = stats.kind === 'expense' ? expense : income;
  if (stats.filter && !totals.has(stats.filter)) stats.filter = null;

  const history = stats.filter ? ops.filter(o => o.type === stats.kind && o.ref === stats.filter) : ops;
  const days = new Map();
  history.slice(0, stats.limit).forEach(o => {
    const k = dateValue(o.ts);
    if (!days.has(k)) days.set(k, []);
    days.get(k).push(o);
  });
  const filterName = stats.filter ? state[listName].find(i => i.id === stats.filter)?.name : '';

  root.innerHTML = `
    <h1>Статистика</h1>
    <div class="seg small" id="period">${Object.entries(PERIODS).map(([k, v]) => `<button data-v="${k}" class="${stats.period === k ? 'on' : ''}">${v}</button>`).join('')}</div>
    ${stats.period === 'custom' ? `<div class="fields dates"><input type="date" id="from" value="${stats.from}"><span>—</span><input type="date" id="to" value="${stats.to}"></div>`
      : `<div class="pager">
          ${stats.period === 'all' ? '<span></span>' : `<button id="prev" aria-label="Назад">${icon('left')}</button>`}
          <b>${title}</b>
          ${stats.period === 'all' ? '<span></span>' : `<button id="next" aria-label="Вперёд" ${stats.shift >= 0 ? 'disabled' : ''}>${icon('right')}</button>`}
        </div>`}
    ${filters.length ? `<div class="acc-row" id="sacc">${filters.map(k => `<button class="chip ${stats.acc === k ? 'on' : ''}" data-v="${esc(k)}">${k === 'all' ? 'Все счета' : esc(accName(k))}</button>`).join('')}</div>` : ''}

    <div class="summary">
      <div><span><i class="dot in"></i>Получено</span><b>${money(income)}</b></div>
      <div><span><i class="dot out"></i>Потрачено</span><b>${money(expense)}</b></div>
      <div class="full"><span>Разница за период</span><b class="${income - expense < 0 ? 'negative' : ''}">${money(income - expense, true)}</b></div>
    </div>

    ${bars.length && (income || expense) ? `
    <section class="card">
      <div class="card-head"><h2>По времени</h2><div class="legend"><span><i class="dot in"></i>Доход</span><span><i class="dot out"></i>Расход</span></div></div>
      <div class="readout" id="readout">Нажмите на столбец · максимум ${money(max)}</div>
      <div class="plot">
        ${bars.map((b, i) => `<button class="col" data-i="${i}" aria-label="${esc(b.full)}: доход ${money(b.income)}, расход ${money(b.expense)}">
          <span class="pair"><i class="in" style="height:${b.income / max * 100}%"></i><i class="out" style="height:${b.expense / max * 100}%"></i></span>
        </button>`).join('')}
      </div>
      <div class="axis">${bars.map((b, i) => `<span>${i % every === 0 ? esc(b.tick) : ''}</span>`).join('')}</div>
    </section>` : ''}

    <section class="card">
      <div class="seg small" id="kind"><button data-v="expense" class="${stats.kind === 'expense' ? 'on' : ''}">Расходы</button><button data-v="income" class="${stats.kind === 'income' ? 'on' : ''}">Доходы</button></div>
      ${rows.length ? rows.map(([ref, value]) => {
        const item = state[listName].find(i => i.id === ref) || { name: 'Без категории', icon: 'dots' };
        return `<button class="share ${stats.filter === ref ? 'on' : ''}" data-ref="${esc(ref)}">
          <i>${icon(item.icon)}</i>
          <span class="share-body">
            <span class="share-line"><span>${esc(item.name)}</span><b>${money(value)}</b></span>
            <span class="track"><span class="${stats.kind === 'expense' ? 'out' : 'in'}" style="width:${value / total * 100}%"></span></span>
          </span>
          <em>${value / total < 0.01 ? '<1' : Math.round(value / total * 100)}%</em>
        </button>`;
      }).join('') : `<p class="empty">${stats.kind === 'expense' ? 'Расходов' : 'Доходов'} за этот период нет</p>`}
    </section>

    <div class="section-head"><h2>История${filterName ? `: ${esc(filterName)}` : ''}</h2>${stats.filter ? '<button class="link" id="reset">Показать всё</button>' : ''}</div>
    ${days.size ? '<p class="hint swipe-hint">Смахните запись влево, чтобы удалить</p>' : ''}
    ${days.size ? [...days].map(([k, list]) => {
      const net = list.reduce((s, o) => s + (o.type === 'income' ? o.amount : o.type === 'expense' ? -o.amount : 0), 0);
      return `<div class="day"><div class="day-head"><span>${dayTitle(parseDate(k))}</span><span>${net ? money(net, true) : ''}</span></div>${list.map(opRow).join('')}</div>`;
    }).join('') : '<p class="empty">Записей нет</p>'}
    ${history.length > stats.limit ? '<button class="secondary wide" id="more">Показать ещё</button>' : ''}
  `;

  const again = () => { const y = root.scrollTop; render(); root.scrollTop = y; };
  const pick = (sel, fn) => $$(`${sel} button`, root).forEach(b => b.onclick = () => { fn(b.dataset.v); again(); });
  pick('#period', v => { stats.period = v; stats.shift = 0; stats.limit = 60; });
  pick('#kind', v => { stats.kind = v; stats.filter = null; });
  pick('#sacc', v => { stats.acc = v; });
  if ($('#prev')) $('#prev').onclick = () => { stats.shift--; again(); };
  if ($('#next')) $('#next').onclick = () => { stats.shift++; again(); };
  for (const id of ['from', 'to']) if ($('#' + id)) $('#' + id).onchange = e => { if (e.target.value) { stats[id] = e.target.value; again(); } };
  $$('.col', root).forEach(c => {
    const show = () => {
      const b = bars[c.dataset.i];
      $('#readout').innerHTML = `<b>${esc(b.full)}</b> · <i class="dot in"></i>${money(b.income)} · <i class="dot out"></i>${money(b.expense)}`;
      $$('.col', root).forEach(x => x.classList.toggle('on', x === c));
    };
    c.onclick = show;
    c.onpointerenter = show;
    c.onfocus = show;
  });
  $$('.share', root).forEach(b => b.onclick = () => { stats.filter = stats.filter === b.dataset.ref ? null : b.dataset.ref; again(); });
  if ($('#reset')) $('#reset').onclick = () => { stats.filter = null; again(); };
  if ($('#more')) $('#more').onclick = () => { stats.limit += 60; again(); };
  $$('.opw', root).forEach(enableSwipe);
  $$('.op', root).forEach(r => r.onclick = () => {
    const op = state.ops.find(o => o.id === r.dataset.id);
    openOpSheet({ type: op.type, op });
  });
}

// Свайп влево удаляет запись: баланс и статистика пересчитываются сами.
let swipedAt = 0;
function enableSwipe(wrap) {
  const row = $('.op', wrap);
  row.addEventListener('click', e => {
    if (Date.now() - swipedAt > 350) return;
    e.stopImmediatePropagation();
    e.preventDefault();
  }, true);
  wrap.addEventListener('pointerdown', down => {
    if (down.button !== 0) return;
    let dx = 0, active = false;
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
    };
    const move = e => {
      if (e.pointerId !== down.pointerId) return;
      dx = e.clientX - down.clientX;
      if (!active) {
        if (Math.abs(dx) < 12 || Math.abs(dx) < Math.abs(e.clientY - down.clientY) * 1.5) return;
        active = true;
        row.style.transition = 'none';
      }
      row.style.transform = `translateX(${Math.min(0, dx)}px)`;
    };
    const end = e => {
      if (e.pointerId !== down.pointerId) return;
      stop();
      if (!active) return;
      swipedAt = Date.now();
      row.style.transition = '';
      if (e.type === 'pointercancel' || dx > -Math.min(110, wrap.offsetWidth * 0.35)) { row.style.transform = ''; return; }
      row.style.transform = 'translateX(-105%)';
      const op = state.ops.find(o => o.id === row.dataset.id);
      setTimeout(() => {
        commit(() => { state.ops = state.ops.filter(o => o !== op); });
        toast('Запись удалена, баланс пересчитан', () => commit(() => state.ops.push(op)));
      }, 180);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  });
}

function opRow(o) {
  const list = o.type === 'income' ? state.sources : state.cats;
  let item, value, cls = '';
  if (o.type === 'transfer') { item = { name: `${sideName(o.acc, o.to)} → ${sideName(o.to, o.acc)}`, icon: 'swap' }; value = money(o.amount); }
  else if (o.type === 'start') { item = { name: isBase(o.acc) ? 'Начальный баланс' : `Начальный баланс: ${accName(o.acc)}`, icon: 'wallet' }; value = money(o.amount); }
  else {
    item = list.find(i => i.id === o.ref) || { name: 'Без категории', icon: 'dots' };
    cls = o.type === 'income' ? 'in' : 'out';
    const loan = o.loan && state.loans.find(l => l.id === o.loan);
    if (loan) item = { ...item, name: `Кредит: ${loan.name}` };
    value = money(o.type === 'income' ? o.amount : -o.amount, true);
  }
  const time = new Date(o.ts).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  const acc = (state.twoAccounts || state.accounts.length) && (o.type === 'income' || o.type === 'expense') ? ` · ${esc(accName(o.acc))}` : '';
  return `<div class="opw"><div class="op-del">${icon('trash')}<span>Удалить</span></div><button class="op" data-id="${esc(o.id)}">
    <i>${icon(item.icon)}</i>
    <span><span>${esc(item.name)}</span><small>${time}${acc}${o.note ? ` · ${esc(o.note)}` : ''}</small></span>
    <b class="${cls}">${value}</b>
  </button></div>`;
}

/* ---------- Настройки ---------- */

function renderSettings(root) {
  const manage = (listName, title) => `
    <section class="card">
      <div class="card-head"><h2>${title}</h2><button class="link" data-new="${listName}">${icon('plus')} Добавить</button></div>
      <div class="chips">${state[listName].filter(i => !i.hidden).map(i => `<button class="chip" data-list="${listName}" data-id="${esc(i.id)}">${icon(i.icon)}${esc(i.name)}</button>`).join('')}</div>
    </section>`;

  root.innerHTML = `
    <h1>Настройки</h1>
    <section class="card">
      <h2>Тема</h2>
      <div class="seg" id="theme">${[['system', 'Как в системе'], ['light', 'Светлая'], ['dark', 'Тёмная']].map(([k, v]) => `<button data-v="${k}" class="${state.theme === k ? 'on' : ''}">${v}</button>`).join('')}</div>
    </section>
    <section class="card">
      <button class="switch-row" id="sound" role="switch" aria-checked="${state.sound}">
        <span><b>Звуки</b><small>При трате и пополнении</small></span><i class="switch"></i>
      </button>
    </section>
    <section class="card">
      <button class="switch-row" id="loans-on" role="switch" aria-checked="${state.loansOn}">
        <span><b>Кредиты</b><small>Отдельная вкладка с выплатами</small></span><i class="switch"></i>
      </button>
    </section>
    <section class="card">
      <h2>Пин-код</h2>
      ${pinValue() ? '<button class="secondary wide" id="pin-change">Изменить пин-код</button><button class="danger wide" id="pin-off">Отключить пин-код</button>'
        : '<button class="secondary wide" id="pin-set">Установить пин-код</button>'}
    </section>
    ${manage('cats', 'Категории трат')}
    ${manage('sources', 'Источники дохода')}
    <section class="card">
      <h2>Данные</h2>
      <p class="hint">Всё хранится только на этом устройстве.</p>
      <button class="secondary wide" id="export">Сохранить копию в файл</button>
      <button class="secondary wide" id="import">Восстановить из файла</button>
      <input type="file" id="file" accept=".json,application/json" hidden>
      <button class="secondary wide" id="demo">Заполнить примером</button>
      <button class="danger wide" id="wipe">Стереть всё</button>
    </section>
    <footer class="about">Монетка · версия ${VERSION}<br>Разработчик: ${DEVELOPER}</footer>`;

  $$('#theme button').forEach(b => b.onclick = () => { state.theme = b.dataset.v; save(); applyTheme(); render(); });
  $('#sound').onclick = () => {
    state.sound = !state.sound;
    save();
    render();
    if (state.sound) playSound('income');
  };
  $('#loans-on').onclick = () => {
    state.loansOn = !state.loansOn;
    save();
    initTabs();
    render();
  };
  const newPin = message => setupPin(() => { pinBypass = false; render(); toast(message); }, closePin);
  if ($('#pin-set')) $('#pin-set').onclick = () => newPin('Пин-код установлен');
  if ($('#pin-change')) $('#pin-change').onclick = () => confirmPin(() => newPin('Пин-код изменён'));
  if ($('#pin-off')) $('#pin-off').onclick = () => confirmPin(() => { localStorage.setItem(PIN_KEY, ''); render(); toast('Пин-код отключён'); });
  $$('[data-new]', root).forEach(b => b.onclick = () => openItemSheet(b.dataset.new));
  $$('.chip[data-list]', root).forEach(b => b.onclick = () => openItemSheet(b.dataset.list, b.dataset.id));

  $('#export').onclick = () => {
    if (window.AndroidApp) return window.AndroidApp.saveBackup(`monetka-${dateValue(Date.now())}.json`, JSON.stringify(state));
    if (iosApp()) return iosApp().postMessage({ action: 'save', name: `monetka-${dateValue(Date.now())}.json`, json: JSON.stringify(state) });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(state)], { type: 'application/json' }));
    a.download = `monetka-${dateValue(Date.now())}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  $('#import').onclick = () => $('#file').click();
  $('#file').onchange = async e => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      state = normalize(JSON.parse(await file.text()));
      state.onboarded = true;
      save(); applyTheme(); initTabs(); render();
      toast('Данные восстановлены');
    } catch { toast('Этот файл не похож на копию «Монетки»'); }
  };
  confirmTap($('#demo'), 'Заменить мои записи примером?', () => { fillDemo(); render(); toast('Пример загружен'); });
  confirmTap($('#wipe'), 'Нажмите ещё раз: всё удалится', () => {
    localStorage.removeItem(KEY);
    localStorage.removeItem(PIN_KEY);
    state = defaults();
    syncReminders();
    tab = 'home';
    applyTheme(); initTabs(); render(); showWelcome();
  });
}

function openSplitSheet() {
  const b = balances();
  openSheet(`
    <div class="sheet-title"><i>${icon('cash')}</i><h3>Сколько наличными?</h3></div>
    <p class="hint">На основном счёте ${money(b.card + b.cash)}. Остальное будет считаться на карте.</p>
    <input class="big-input" id="cash" inputmode="decimal" placeholder="0" value="${b.cash / 100 || ''}">
    <button class="primary wide" id="save">Сохранить</button>
  `);
  $('#save').onclick = () => {
    const cash = parseAmount($('#cash').value);
    if (cash === null) return toast('Введите число');
    const delta = cash - balances().cash;
    closeSheet();
    if (!delta) return;
    commit(() => state.ops.push({
      id: uid(), type: 'transfer', amount: Math.abs(delta), acc: delta > 0 ? 'card' : 'cash', to: delta > 0 ? 'cash' : 'card', ref: '', note: 'Разделение счетов', ts: Date.now()
    }));
  };
}

function parseAmount(text) {
  const clean = String(text).replace(/\s/g, '').replace(',', '.').replace('−', '-');
  if (!clean) return 0;
  return /^-?\d{1,9}(\.\d{0,2})?$/.test(clean) ? Math.round(Number(clean) * 100) : null;
}

/* ---------- Первый запуск и пример ---------- */

function showWelcome() {
  const el = $('#welcome');
  el.hidden = false;
  el.innerHTML = `
    <img src="icon.webp" alt="">
    <h1>Монетка</h1>
    <p>Сколько денег у вас сейчас?</p>
    <input class="big-input" id="initial" inputmode="decimal" placeholder="0 ₽" autocomplete="off">
    <button class="primary wide" id="go">Начать</button>
    <button class="link" id="try">Посмотреть на примере</button>`;
  $('#go').onclick = () => {
    const value = parseAmount($('#initial').value);
    if (value === null) return toast('Введите число');
    state.onboarded = true;
    if (value) state.ops.push({ id: uid(), type: 'start', amount: value, acc: 'card', to: 'cash', ref: '', note: '', ts: Date.now() });
    save();
    el.hidden = true;
    render();
    if (pinValue() === null) offerPin();
  };
  $('#try').onclick = () => { fillDemo(); el.hidden = true; render(); if (pinValue() === null) offerPin(); };
}

function fillDemo() {
  const now = Date.now(), today = startOfDay(new Date());
  const ops = [];
  const add = (type, daysAgo, rub, ref, note = '') => {
    const ts = Math.min(now, addDays(today, -daysAgo).getTime() + (9 + (ops.length * 3) % 11) * 36e5);
    ops.push({ id: uid(), type, amount: rub * 100, acc: ops.length % 4 === 0 ? 'cash' : 'card', to: 'cash', ref, note, ts });
  };
  add('start', 75, 24000, '');
  [[62, 68000, 's-work'], [47, 5000, 's-gift'], [32, 68000, 's-work'], [18, 12500, 's-side', 'Ремонт у соседей'], [2, 68000, 's-work'], [0, 640, 's-cashback']]
    .forEach(([d, v, r, n]) => add('income', d, v, r, n));
  const spend = [['c-food', 2350], ['c-fuel', 3000], ['c-cafe', 620], ['c-bus', 180], ['c-food', 1490], ['c-fun', 1800], ['c-food', 3120], ['c-health', 940], ['c-phone', 650], ['c-wear', 4200], ['c-home', 7400], ['c-cafe', 450]];
  for (let d = 70, i = 0; d >= 0; d -= 2, i++) {
    const [ref, v] = spend[i % spend.length];
    add('expense', d, v + (i % 5) * 70, ref);
    if (i % 3 === 0) add('expense', d, 780 + (i % 4) * 240, 'c-food');
  }
  add('expense', 28, 25000, 'c-home', 'Аренда');
  add('expense', 1, 2500, 'c-fuel');
  state.ops = ops;
  state.accounts = [];
  state.loans = [];
  state.onboarded = true;
  save();
}

/* ---------- Запуск ---------- */

// Кнопка «Назад» на Android: true — обработано внутри приложения.
function handleBack() {
  if (!$('#gate').hidden) return false;
  if (!$('#lock').hidden) {
    if (!pinCancel) return false;
    pinCancel();
  } else if ($('#sheet').classList.contains('open')) closeSheet();
  else if (!$('#welcome').hidden) return false;
  else if (editMode) { editMode = false; render(); }
  else if (tab !== 'home') $('#tabs [data-tab="home"]').click();
  else return false;
  return true;
}

document.addEventListener('keydown', e => {
  if (!$('#gate').hidden) return;
  if (!$('#lock').hidden) { e.preventDefault(); pinKeys?.(e); }
  else if (e.key === 'Escape') closeSheet();
  else keyHandler?.(e);
});
$('#backdrop').onclick = closeSheet;

$('#trash').innerHTML = `${icon('trash')} Перетащите сюда, чтобы удалить`;
applyTheme();
initTabs();
render();
syncReminders();
// Браузерная версия: работает без интернета и просит браузер не стирать данные.
if (location.protocol.startsWith('http')) {
  navigator.serviceWorker?.register('sw.js').catch(() => {});
  navigator.storage?.persist?.().catch(() => {});
}

/* ---------- Ключ доступа: спрашивается один раз при первом запуске ---------- */

const ACCESS_KEY = 'monetka.access'; // как и пин-код, в резервную копию не попадает
const ACCESS_HASH = '1659976843619873';

// Простая свёртка, чтобы ключ не лежал в коде открытым текстом. Это защита от случайного пользователя, а не от взлома.
function fold(text) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return String(4294967296 * (2097151 & b) + (a >>> 0));
}

// Ключ нужен только в браузерной версии. В приложениях для Android и iPhone его нет.
// Тот, у кого уже есть записи, ключ не вводит: приложение было у него раньше.
function hasAccess() {
  if (window.AndroidApp || iosApp()) return true;
  if (localStorage.getItem(ACCESS_KEY) === ACCESS_HASH) return true;
  if (!state.onboarded) return false;
  localStorage.setItem(ACCESS_KEY, ACCESS_HASH);
  return true;
}

function askAccessKey(done) {
  const el = $('#gate');
  el.hidden = false;
  el.innerHTML = `
    <img src="icon.webp" alt="">
    <h2>Введите ключ доступа</h2>
    <p class="pin-text">Он нужен один раз, при первом запуске.</p>
    <input class="big-input" id="access" type="text" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="go" placeholder="Ключ">
    <p class="pin-error" id="access-error" role="alert"></p>
    <button class="primary wide" id="access-go">Продолжить</button>`;
  const input = $('#access');
  const submit = () => {
    if (fold(input.value.trim().toLowerCase()) === ACCESS_HASH) {
      localStorage.setItem(ACCESS_KEY, ACCESS_HASH);
      el.hidden = true;
      el.innerHTML = '';
      return done();
    }
    $('#access-error').textContent = 'Неверный ключ';
    input.classList.remove('wrong');
    void input.offsetWidth;
    input.classList.add('wrong');
    navigator.vibrate?.(120);
  };
  $('#access-go').onclick = submit;
  input.onkeydown = e => { if (e.key === 'Enter') submit(); };
  input.oninput = () => { $('#access-error').textContent = ''; };
  input.focus();
}

function start() {
  if (!state.onboarded) showWelcome();
  if (pinValue()) lockApp();
  else if (state.onboarded && pinValue() === null) offerPin();
}

if (hasAccess()) start();
else askAccessKey(start);
