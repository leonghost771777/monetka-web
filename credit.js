// Дополнительные счета: меню, кредитные карты, скрытие сумм и напоминания о платеже.
'use strict';

/* ---------- Скрытие сумм долгим нажатием ---------- */

const HOLD_MS = 1500;

function holdToHide(el, toggle) {
  let fired = false;
  el.classList.add('holdable');
  el.oncontextmenu = e => e.preventDefault();
  // Нажатие, которым скрыли сумму, не должно ничего открывать.
  el.addEventListener('click', e => {
    if (!fired) return;
    fired = false;
    e.stopImmediatePropagation();
    e.preventDefault();
  }, true);
  el.addEventListener('pointerdown', down => {
    fired = false;
    if (down.button !== 0) return;
    el.classList.add('holding');
    const timer = setTimeout(() => {
      fired = true;
      el.classList.remove('holding');
      el.classList.toggle('blurred', toggle());
      navigator.vibrate?.(30);
    }, HOLD_MS);
    const stop = () => {
      clearTimeout(timer);
      el.classList.remove('holding');
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
    };
    // Палец поехал: это свайп или прокрутка.
    const move = e => { if (Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) > 15) stop(); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
  });
}

/* ---------- Даты платежа ---------- */

const BEFORE = [[3, 'За 3 дня'], [1, 'За 1 день'], [0, 'В день платежа']];

// День платежа в нужном месяце; если такого числа нет, берётся последний день.
function monthDay(year, month, day) {
  return new Date(year, month, Math.min(day, new Date(year, month + 1, 0).getDate()));
}

// Ближайший ещё не оплаченный платёж.
function nextPayment(a, now = new Date()) {
  const today = startOfDay(now);
  for (let i = 0; i < 14; i++) {
    const date = monthDay(today.getFullYear(), today.getMonth() + i, a.remind.day);
    if (date >= today && dateValue(date) > a.paid) return date;
  }
  return null;
}

const daysUntil = date => Math.round((startOfDay(date) - startOfDay(new Date())) / 864e5);

function plural(n, one, few, many) {
  const d = n % 10, h = n % 100;
  return d === 1 && h !== 11 ? one : d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many;
}

function inDays(date) {
  const n = daysUntil(date);
  return n === 0 ? 'сегодня' : n === 1 ? 'завтра' : `через ${n} ${plural(n, 'день', 'дня', 'дней')}`;
}

function shortDate(date) {
  const opts = { day: 'numeric', month: 'long' };
  if (date.getFullYear() !== new Date().getFullYear()) opts.year = 'numeric';
  return date.toLocaleDateString('ru-RU', opts).replace(' г.', '');
}

/* ---------- Напоминания ---------- */

// Все будущие уведомления. Только по кредиткам с долгом и включённым напоминанием; сумм в тексте нет.
function reminderList(now = new Date()) {
  const b = balances(), list = [];
  for (const a of extras()) {
    if (!a.credit || !a.remind.on || b[a.id] >= 0) continue;
    const [hours, minutes] = a.remind.time.split(':').map(Number);
    const add = (date, before, text) => {
      const at = new Date(date.getFullYear(), date.getMonth(), date.getDate() - before, hours, minutes).getTime();
      if (at > now.getTime()) list.push({ at, title: 'Монетка', text: `${a.name}: ${text}` });
    };
    const when = { 3: 'через 3 дня', 1: 'завтра', 0: 'сегодня' };
    for (let i = 0; i < 7; i++) {
      const date = monthDay(now.getFullYear(), now.getMonth() + i, a.remind.day);
      if (dateValue(date) <= a.paid) continue;
      for (const n of a.remind.before) add(date, n, `${when[n]} платёж`);
    }
    if (a.grace) {
      for (const n of a.remind.before) add(parseDate(a.grace), n, n ? `${when[n]} закончится льготный период` : 'сегодня заканчивается льготный период');
    }
  }
  // Кредиты: платежи, которые ещё предстоит внести. Последний платёж — тот, что закроет кредит.
  if (state.loansOn) {
    const when = { 3: 'через 3 дня', 1: 'завтра', 0: 'сегодня' };
    for (const l of state.loans) {
      if (!l.remind.on || !l.monthly || loanRemaining(l) <= 0) continue;
      const [hours, minutes] = l.remind.time.split(':').map(Number);
      const dues = loanDues(l);
      let left = Math.ceil(loanRemaining(l) / l.monthly);
      for (let i = 0; i < 14 && left > 0; i++) {
        const date = monthDay(now.getFullYear(), now.getMonth() + i, l.day);
        if (date < startOfDay(now) || dues.has(dateValue(date.getTime()))) continue;
        left--;
        for (const n of l.remind.before) {
          const at = new Date(date.getFullYear(), date.getMonth(), date.getDate() - n, hours, minutes).getTime();
          if (at > now.getTime()) list.push({ at, title: 'Монетка', text: `${l.name}: ${when[n]} платёж по кредиту` });
        }
      }
    }
  }
  // iPhone хранит не больше 64 запланированных уведомлений.
  return list.sort((x, y) => x.at - y.at).slice(0, 60);
}

function syncReminders() {
  const json = JSON.stringify(reminderList());
  window.AndroidApp?.setReminders?.(json);
  iosApp()?.postMessage({ action: 'reminders', json });
}

function askNotifications() {
  window.AndroidApp?.requestNotifications?.();
  iosApp()?.postMessage({ action: 'askNotify' });
}

// Вызывается оболочкой, если пользователь не разрешил уведомления.
function notificationsDenied() {
  toast('Уведомления для «Монетки» выключены в настройках телефона');
}

document.addEventListener('visibilitychange', () => { if (!document.hidden) syncReminders(); });

/* ---------- Меню счёта ---------- */

function openAccountMenu(id) {
  const a = state.accounts.find(x => x.id === id);
  if (!a) return;
  const balance = balances()[id];
  const debt = Math.max(0, -balance);
  const veil = a.blurred ? 'veil' : '';
  let body;

  if (a.credit) {
    const free = a.limit + balance;
    const used = a.limit ? Math.min(100, debt / a.limit * 100) : 0;
    const rows = [];
    if (a.remind.on && debt) {
      const today = dateValue(Date.now());
      const next = nextPayment(a);
      if (a.paid >= today) {
        rows.push(`<div class="info"><span>${icon('check')}<span>${shortDate(parseDate(a.paid))} оплачено<small>Следующий платёж ${shortDate(next)}</small></span></span><button class="link" id="unpaid">Отменить</button></div>`);
      } else {
        rows.push(`<div class="info"><span>${icon('bell')}<span>Платёж ${shortDate(next)}<small>${inDays(next)}</small></span></span><button class="chip" id="paid">Оплачено</button></div>`);
      }
    }
    if (a.grace && debt) {
      const end = parseDate(a.grace);
      rows.push(`<div class="info"><span>${icon('percent')}<span>Льготный период до ${shortDate(end)}<small class="${daysUntil(end) < 0 ? 'negative' : ''}">${daysUntil(end) < 0 ? 'закончился' : inDays(end)}</small></span></span></div>`);
    }
    // С лимитом крупно показываем доступный остаток, а долг — под полоской. Без лимита остаётся долг.
    const [bigName, bigValue, bigRed] = a.limit ? ['Доступно', free, free < 0]
      : [balance > 0 ? 'Своих денег на карте' : 'Долг', Math.abs(balance), debt > 0];
    body = `
      <div class="menu-sum ${veil}"><small>${bigName}</small><b class="${bigRed ? 'negative' : ''}">${money(bigValue)}</b></div>
      ${a.limit ? `<div class="limit-bar ${veil}"><i style="width:${used}%"></i></div>
        <div class="limit-line"><span>Лимит <b class="${veil}">${money(a.limit)}</b></span><span>Долг <b class="${veil} ${debt ? 'negative' : ''}">${money(debt)}</b></span></div>`
        : '<p class="hint">Лимит не задан. Указать его можно в редакторе.</p>'}
      ${rows.join('')}
      ${debt ? '<button class="primary wide" id="pay">Погасить долг</button>' : ''}
      <button class="secondary wide" id="spend">Потратить с карты</button>`;
  } else {
    body = `
      <div class="menu-sum ${veil}"><small>Сейчас на счёте</small><b class="${balance < 0 ? 'negative' : ''}">${money(balance)}</b></div>
      <button class="primary wide" id="pay">Перевести</button>`;
  }

  openSheet(`
    <div class="sheet-title"><i>${icon(a.credit ? 'card' : 'wallet')}</i><h3>${esc(a.name)}</h3></div>
    ${body}
    <button class="secondary wide" id="edit-acc">${icon('pencil')} Редактировать</button>
  `);

  if ($('#pay')) $('#pay').onclick = () => openOpSheet({ type: 'transfer', to: id });
  if ($('#spend')) $('#spend').onclick = () => openOpSheet({ type: 'expense', from: id });
  $('#edit-acc').onclick = () => openAccountSheet(id);
  const mark = value => { a.paid = value; save(); openAccountMenu(id); };
  if ($('#paid')) $('#paid').onclick = () => mark(dateValue(nextPayment(a).getTime()));
  if ($('#unpaid')) $('#unpaid').onclick = () => mark('');
}
