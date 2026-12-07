// Кредиты: выплаты за вещи в рассрочку. Платёж — это обычная трата со счёта, привязанная к кредиту.
'use strict';

const MONTHS_IN = ['январе', 'феврале', 'марте', 'апреле', 'мае', 'июне', 'июле', 'августе', 'сентябре', 'октябре', 'ноябре', 'декабре'];

function makeLoan(l) {
  const kop = v => (Number.isFinite(v) && v > 0 ? Math.round(v) : 0);
  const r = l.remind || {};
  return {
    id: String(l.id), name: String(l.name).slice(0, 30),
    total: kop(l.total), paid0: kop(l.paid0), monthly: kop(l.monthly),
    day: Number.isInteger(l.day) && l.day >= 1 && l.day <= 31 ? l.day : 1,
    remind: {
      on: !!r.on,
      before: Array.isArray(r.before) ? [3, 1, 0].filter(n => r.before.includes(n)) : [3, 0],
      time: /^([01]\d|2[0-3]):[0-5]\d$/.test(r.time) ? r.time : '12:00'
    }
  };
}

/* ---------- Расчёты ---------- */

const loanOps = l => state.ops.filter(o => o.loan === l.id && o.type === 'expense');
const loanPaid = l => l.paid0 + loanOps(l).reduce((s, o) => s + o.amount, 0);
const loanRemaining = l => Math.max(0, l.total - loanPaid(l));
const loanDues = l => new Set(loanOps(l).filter(o => o.due).map(o => o.due));
const loanDue = l => Math.min(l.monthly, loanRemaining(l)); // обычный платёж

// Ближайший ещё не оплаченный платёж.
function loanNext(l, now = new Date()) {
  const today = startOfDay(now), dues = loanDues(l);
  for (let i = 0; i < 14; i++) {
    const date = monthDay(today.getFullYear(), today.getMonth() + i, l.day);
    if (date >= today && !dues.has(dateValue(date.getTime()))) return date;
  }
  return null;
}

function loanEnd(l) {
  const next = loanNext(l);
  if (!next || !l.monthly) return null;
  const n = Math.max(1, Math.ceil(loanRemaining(l) / l.monthly));
  return monthDay(next.getFullYear(), next.getMonth() + n - 1, l.day);
}

const paymentsWord = n => `${n} ${plural(n, 'платёж', 'платежа', 'платежей')}`;

// Платёж по кредиту записывается в статистику как трата «Кредиты».
function ensureLoanCat() {
  if (!state.cats.some(c => c.id === 'c-loan')) state.cats.push({ id: 'c-loan', name: 'Кредиты', icon: 'receipt', hidden: true });
}

function payLoan(l, regular) {
  ensureLoanCat();
  const next = regular ? loanNext(l) : null;
  openOpSheet({ type: 'expense', ref: 'c-loan', loan: l.id, title: l.name, amount: regular ? loanDue(l) : 0, due: next ? dateValue(next.getTime()) : '' });
}

/* ---------- Вкладка ---------- */

function renderLoans(root) {
  const active = state.loans.filter(l => loanRemaining(l) > 0);
  const closed = state.loans.filter(l => loanRemaining(l) <= 0);
  const left = active.reduce((s, l) => s + loanRemaining(l), 0);
  const now = new Date();
  const month = active.reduce((s, l) => {
    const next = loanNext(l);
    return next && next.getFullYear() === now.getFullYear() && next.getMonth() === now.getMonth() ? s + loanDue(l) : s;
  }, 0);

  const card = l => {
    const paid = loanPaid(l), rest = loanRemaining(l), pct = l.total ? Math.min(100, paid / l.total * 100) : 0;
    const next = loanNext(l), soon = next && daysUntil(next) <= 7;
    return `<div class="card loan" data-id="${esc(l.id)}" role="button" tabindex="0">
      <div class="ln"><b>${esc(l.name)}</b><span class="mu">${rest ? `ещё ${paymentsWord(Math.ceil(rest / l.monthly))}` : 'выплачен'}</span></div>
      <div class="pbar"><i style="width:${pct}%"></i></div>
      <div class="ln mu"><span>Внесено <span class="num">${money(paid)}</span> из <span class="num">${money(l.total)}</span></span><span>${Math.floor(pct)}%</span></div>
      ${rest && next ? `<div class="ln pay-line"><span class="mu">${shortDate(next)} · <span class="num">${money(loanDue(l))}</span></span>
        ${soon ? `<button class="chip pay" data-pay="${esc(l.id)}">Оплатить</button>` : `<span class="mu">${inDays(next)}</span>`}</div>` : ''}
    </div>`;
  };

  root.innerHTML = `
    <h1>Кредиты</h1>
    <div id="loans-private" class="${state.loansBlurred ? 'blurred' : ''}">
      <div class="card loan-sum"><div class="mu">Осталось выплатить</div><div class="big num">${money(left)}</div>
        <div class="mu">${active.length ? `${active.length} ${plural(active.length, 'кредит', 'кредита', 'кредитов')} · в этом месяце <span class="num">${money(month)}</span>` : 'Активных кредитов нет'}</div></div>
      ${active.map(card).join('')}
      ${closed.length ? `<div class="section-head"><h2>Закрытые</h2></div>${closed.map(card).join('')}` : ''}
    </div>
    <button class="secondary wide" id="add-loan">${icon('plus')} Добавить кредит</button>`;

  holdToHide($('#loans-private'), () => { state.loansBlurred = !state.loansBlurred; save(); return state.loansBlurred; });
  $('#add-loan').onclick = () => openLoanEditor();
  $$('.loan', root).forEach(el => el.onclick = () => openLoanSheet(el.dataset.id));
  $$('[data-pay]', root).forEach(b => b.onclick = e => {
    e.stopPropagation();
    payLoan(state.loans.find(l => l.id === b.dataset.pay), true);
  });
}

/* ---------- Окно кредита ---------- */

function openLoanSheet(id) {
  const l = state.loans.find(x => x.id === id);
  if (!l) return;
  const paid = loanPaid(l), rest = loanRemaining(l), pct = l.total ? Math.min(100, paid / l.total * 100) : 0;
  const next = rest ? loanNext(l) : null, end = rest ? loanEnd(l) : null;
  const veil = state.loansBlurred ? 'blurred' : '';
  const history = loanOps(l).sort((a, b) => b.ts - a.ts).slice(0, 12);

  openSheet(`
    <div class="sheet-title"><i>${icon('loan')}</i><h3>${esc(l.name)}</h3></div>
    <div class="${veil}">
      <div class="menu-sum"><small>${rest ? 'Осталось выплатить' : 'Кредит выплачен'}</small><b class="num">${money(rest)}</b></div>
      <div class="pbar"><i style="width:${pct}%"></i></div>
      <div class="ln mu"><span>Внесено <span class="num">${money(paid)}</span></span><span>Всего <span class="num">${money(l.total)}</span></span></div>
      ${next ? `<div class="info"><span>${icon('bell')}<span>Платёж ${shortDate(next)}<small>${inDays(next)}</small></span></span><b class="num">${money(loanDue(l))}</b></div>` : ''}
      ${end ? `<div class="info"><span>${icon('check')}<span>Закроется<small>если платить по графику</small></span></span><b>в ${MONTHS_IN[end.getMonth()]} ${end.getFullYear()}</b></div>` : ''}
    </div>
    ${rest ? `<button class="primary wide" id="loan-pay">Оплатить <span class="num ${veil}">${money(loanDue(l))}</span></button>
      <button class="secondary wide" id="loan-other">Внести другую сумму</button>` : ''}
    <button class="secondary wide" id="loan-edit">${icon('pencil')} Редактировать</button>
    ${history.length ? `<p class="row-label" style="margin-top:14px">История платежей</p><div class="${veil}">${history.map(o => `<button class="hist" data-op="${esc(o.id)}"><span>${dayTitle(new Date(o.ts))}<small>${esc(accName(o.acc))}</small></span><b class="num">${money(o.amount)}</b></button>`).join('')}</div>` : ''}
  `);

  if ($('#loan-pay')) $('#loan-pay').onclick = () => payLoan(l, true);
  if ($('#loan-other')) $('#loan-other').onclick = () => payLoan(l, false);
  $('#loan-edit').onclick = () => openLoanEditor(id);
  $$('[data-op]').forEach(b => b.onclick = () => openOpSheet({ type: 'expense', op: state.ops.find(o => o.id === b.dataset.op) }));
}

/* ---------- Редактор ---------- */

function openLoanEditor(id = null) {
  const loan = state.loans.find(l => l.id === id);
  const old = loan || makeLoan({ id: '', name: '' });
  const inApp = loan ? loanPaid(loan) - loan.paid0 : 0;
  let remindOn = old.remind.on;
  const before = new Set(old.remind.before);
  const notify = window.AndroidApp?.setReminders || iosApp();
  const field = (label, html) => `<div class="row-label">${label}</div>${html}`;
  const num = (name, kop) => `<input class="wide-input" id="${name}" inputmode="decimal" placeholder="0" value="${sumText(kop)}" autocomplete="off">`;

  const sheet = openSheet(`
    <div class="sheet-title"><i>${icon('loan')}</i><h3>${loan ? 'Кредит' : 'Новый кредит'}</h3></div>
    <input class="big-input" id="l-name" maxlength="30" placeholder="Название, например «Телефон»" value="${esc(old.name)}" autocomplete="off">
    ${field('Сколько всего нужно отдать, ₽', num('l-total', old.total))}
    ${field('Уже внесено, ₽', num('l-paid', loan ? loanPaid(loan) : 0))}
    ${field('Платёж в месяц, ₽', num('l-monthly', old.monthly))}
    ${field('День платежа каждого месяца', `<input class="wide-input" id="l-day" inputmode="numeric" maxlength="2" placeholder="Число от 1 до 31" value="${loan ? old.day : ''}" autocomplete="off">`)}
    <button class="switch-row include" id="l-remind" role="switch" aria-checked="${remindOn}">
      <span><b>Напоминать о платеже</b>${notify ? '' : '<small>В браузерной версии уведомления не приходят</small>'}</span><i class="switch"></i>
    </button>
    <div id="l-remind-fields">
      <div class="row-label">Когда напомнить</div>
      <div class="chips">${BEFORE.map(([n, label]) => `<button class="chip ${before.has(n) ? 'on' : ''}" data-before="${n}">${label}</button>`).join('')}</div>
      <div class="row-label">Время</div>
      <input class="wide-input" id="l-time" type="time" value="${old.remind.time}">
    </div>
    <button class="primary wide" id="l-save">${loan ? 'Сохранить' : 'Добавить кредит'}</button>
    ${loan ? '<button class="danger wide" id="l-remove">Удалить кредит</button><p class="hint">Платежи останутся в статистике.</p>' : ''}
  `);

  const showRemind = () => {
    $('#l-remind').setAttribute('aria-checked', remindOn);
    $('#l-remind-fields').hidden = !remindOn;
  };
  showRemind();
  $('#l-remind').onclick = () => { remindOn = !remindOn; showRemind(); };
  $$('[data-before]', sheet).forEach(b => b.onclick = () => {
    const n = Number(b.dataset.before);
    if (!before.delete(n)) before.add(n);
    b.classList.toggle('on', before.has(n));
  });

  $('#l-save').onclick = () => {
    const name = $('#l-name').value.trim();
    const total = parseAmount($('#l-total').value), paid = parseAmount($('#l-paid').value), monthly = parseAmount($('#l-monthly').value);
    const day = Number($('#l-day').value);
    if (!name) return toast('Введите название');
    if (!total || total < 0 || paid === null || paid < 0 || !monthly || monthly < 0) return toast('Проверьте суммы');
    if (!(Number.isInteger(day) && day >= 1 && day <= 31)) return toast('Укажите день платежа: от 1 до 31');
    if (remindOn && !before.size) return toast('Выберите, когда напомнить');
    const data = {
      name, total, monthly, day,
      paid0: Math.max(0, paid - inApp), // платежи из приложения считаются отдельно
      remind: { on: remindOn, before: [3, 1, 0].filter(n => before.has(n)), time: $('#l-time').value || '12:00' }
    };
    if (loan) Object.assign(loan, data);
    else state.loans.push({ id: 'l-' + uid(), ...data });
    if (remindOn) askNotifications();
    save();
    closeSheet();
    rerender();
  };
  if (loan) confirmTap($('#l-remove'), 'Нажмите ещё раз для подтверждения', () => {
    state.loans = state.loans.filter(l => l.id !== id);
    save();
    closeSheet();
    rerender();
    toast('Кредит удалён');
  });
}
