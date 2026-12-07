// Кредиты: выплаты за вещи в рассрочку. Платёж — это обычная трата со счёта, привязанная к кредиту.
'use strict';

const MONTHS_NOM = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
const MONTHS_IN =['январе', 'феврале', 'марте', 'апреле', 'мае', 'июне', 'июле', 'августе', 'сентябре', 'октябре', 'ноябре', 'декабре'];

// Одинаковые платежи на сумму total; последний — остаток.
function evenSched(total, monthly) {
  if (!total || !monthly) return [];
  const n = Math.min(120, Math.ceil(total / monthly));
  return Array.from({ length: n }, (_, i) => (i < n - 1 ? monthly : Math.max(1, total - monthly * (n - 1))));
}

const ymValue = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

// График: sched[i] — платёж i-го месяца, начиная с месяца start ('ГГГГ-ММ'), в день day.
function makeLoan(l) {
  const kop = v => (Number.isFinite(v) && v > 0 ? Math.round(v) : 0);
  const r = l.remind || {};
  const day = Number.isInteger(l.day) && l.day >= 1 && l.day <= 31 ? l.day : 1;
  let sched = Array.isArray(l.sched) ? l.sched.map(kop).filter(Boolean).slice(0, 120) : [];
  let start = /^\d{4}-(0[1-9]|1[0-2])$/.test(l.start) ? l.start : '';
  if (!start) { // кредит старого формата: остаток делим на равные платежи
    const now = new Date();
    start = ymValue(new Date(now.getFullYear(), now.getMonth() + (now.getDate() > day ? 1 : 0), 1));
    sched = evenSched(Math.max(0, kop(l.total) - kop(l.paid0)), kop(l.monthly));
  }
  return {
    id: String(l.id), name: String(l.name).slice(0, 30),
    sched, start, day,
    remind: {
      on: !!r.on,
      before: Array.isArray(r.before) ? [3, 1, 0].filter(n => r.before.includes(n)) : [3, 0],
      time: /^([01]\d|2[0-3]):[0-5]\d$/.test(r.time) ? r.time : '12:00'
    }
  };
}

/* ---------- Расчёты ---------- */

const loanOps = l => state.ops.filter(o => o.loan === l.id && o.type === 'expense');
const loanTotal = l => l.sched.reduce((s, v) => s + v, 0);
const loanPaid = l => loanOps(l).reduce((s, o) => s + o.amount, 0);
const loanRemaining = l => Math.max(0, loanTotal(l) - loanPaid(l));
const loanDues = l => new Set(loanOps(l).filter(o => o.due).map(o => o.due));

// Все платежи графика: { date, amount, due }.
function loanPlan(l) {
  const [y, m] = l.start.split('-').map(Number);
  return l.sched.map((amount, i) => {
    const date = monthDay(y, m - 1 + i, l.day);
    return { date, amount, due: dateValue(date.getTime()) };
  });
}

// Платежи графика, которые ещё не оплачены (просроченные тоже).
const loanQueue = l => { const dues = loanDues(l); return loanPlan(l).filter(p => !dues.has(p.due)); };
const loanNext = l => loanQueue(l)[0] || null;
const loanDue = l => { const n = loanNext(l); return Math.min(n ? n.amount : Infinity, loanRemaining(l)); }; // обычный платёж
const loanEnd = l => { const q = loanQueue(l); return q.length ? q[q.length - 1].date : null; };
const whenText = date => (daysUntil(date) < 0 ? 'просрочен' : inDays(date));

const paymentsWord = n => `${n} ${plural(n, 'платёж', 'платежа', 'платежей')}`;

// Платёж по кредиту записывается в статистику как трата «Кредиты».
function ensureLoanCat() {
  if (!state.cats.some(c => c.id === 'c-loan')) state.cats.push({ id: 'c-loan', name: 'Кредиты', icon: 'receipt', hidden: true });
}

function payLoan(l, regular) {
  ensureLoanCat();
  const next = regular ? loanNext(l) : null;
  openOpSheet({ type: 'expense', ref: 'c-loan', loan: l.id, title: l.name, amount: regular ? loanDue(l) : 0, due: next ? next.due : '' });
}

/* ---------- Вкладка ---------- */

function renderLoans(root) {
  const active = state.loans.filter(l => loanRemaining(l) > 0);
  const closed = state.loans.filter(l => loanRemaining(l) <= 0);
  const left = active.reduce((s, l) => s + loanRemaining(l), 0);
  const now = new Date();
  const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const month = active.reduce((s, l) => s + Math.min(loanRemaining(l), loanQueue(l).filter(p => p.date < monthEnd).reduce((t, p) => t + p.amount, 0)), 0);

  const card = l => {
    const total = loanTotal(l), paid = loanPaid(l), rest = loanRemaining(l), pct = total ? Math.min(100, paid / total * 100) : 0;
    const next = loanNext(l), soon = next && daysUntil(next.date) <= 7;
    return `<div class="card loan" data-id="${esc(l.id)}" role="button" tabindex="0">
      <div class="ln"><b>${esc(l.name)}</b><span class="mu">${rest ? `ещё ${paymentsWord(Math.max(1, loanQueue(l).length))}` : 'выплачен'}</span></div>
      <div class="pbar"><i style="width:${pct}%"></i></div>
      <div class="ln mu"><span>Осталось <span class="num">${money(rest)}</span></span><span>${Math.floor(pct)}%</span></div>
      ${rest && next ? `<div class="ln pay-line"><span class="mu">${shortDate(next.date)} · <span class="num">${money(loanDue(l))}</span></span>
        ${soon ? `<button class="chip pay" data-pay="${esc(l.id)}">Оплатить</button>` : `<span class="mu">${inDays(next.date)}</span>`}</div>` : ''}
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
  const total = loanTotal(l), paid = loanPaid(l), rest = loanRemaining(l), pct = total ? Math.min(100, paid / total * 100) : 0;
  const queue = rest ? loanQueue(l) : [], next = queue[0] || null, end = queue.length ? loanEnd(l) : null;
  const veil = state.loansBlurred ? 'blurred' : '';
  const history = loanOps(l).sort((a, b) => b.ts - a.ts).slice(0, 12);

  openSheet(`
    <div class="sheet-title"><i>${icon('loan')}</i><h3>${esc(l.name)}</h3></div>
    <div class="${veil}">
      <div class="menu-sum"><small>${rest ? 'Осталось выплатить' : 'Кредит выплачен'}</small><b class="num">${money(rest)}</b></div>
      <div class="pbar"><i style="width:${pct}%"></i></div>
      <div class="ln mu"><span>Внесено <span class="num">${money(paid)}</span></span><span>Всего <span class="num">${money(total)}</span></span></div>
      ${next ? `<div class="info"><span>${icon('bell')}<span>Платёж ${shortDate(next.date)}<small>${whenText(next.date)}</small></span></span><b class="num">${money(loanDue(l))}</b></div>` : ''}
      ${end ? `<div class="info"><span>${icon('check')}<span>Закроется<small>если платить по графику</small></span></span><b>в ${MONTHS_IN[end.getMonth()]} ${end.getFullYear()}</b></div>` : ''}
    </div>
    ${queue.length > 1 ? `<p class="row-label" style="margin-top:14px">График платежей</p><div class="${veil}">${queue.slice(0, 12).map(p => `<div class="hist"><span>${shortDate(p.date)}</span><b class="num">${money(p.amount)}</b></div>`).join('')}${queue.length > 12 ? `<p class="hint">и ещё ${queue.length - 12}</p>` : ''}</div>` : ''}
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
  const [sy, sm] = (loan ? old.start : ymValue(new Date(new Date().getFullYear(), new Date().getMonth() + 1, 1))).split('-').map(Number);
  const isEven = s => s.length > 0 && s.slice(0, -1).every(v => v === s[0]) && s[s.length - 1] <= s[0];
  let mode = !loan || isEven(old.sched) ? 'even' : 'custom';
  let rows = loan ? old.sched.map(sumText) : [];
  let remindOn = old.remind.on;
  const before = new Set(old.remind.before);
  const notify = window.AndroidApp?.setReminders || iosApp();
  const field = (label, html) => `<div class="row-label">${label}</div>${html}`;
  const num = (name, kop) => `<input class="wide-input" id="${name}" inputmode="decimal" placeholder="0" value="${sumText(kop)}" autocomplete="off">`;

  const sheet = openSheet(`
    <div class="sheet-title"><i>${icon('loan')}</i><h3>${loan ? 'Кредит' : 'Новый кредит'}</h3></div>
    <input class="big-input" id="l-name" maxlength="30" placeholder="Название, например «Телефон»" value="${esc(old.name)}" autocomplete="off">
    <div class="row-label">Платежи</div>
    <div class="chips"><button class="chip" data-mode="even">Одна сумма каждый месяц</button><button class="chip" data-mode="custom">По месяцам</button></div>
    <div id="l-even">
      ${field('Сколько всего нужно отдать, ₽', num('l-total', loan ? loanTotal(old) : 0))}
      ${field('Платёж в месяц, ₽', num('l-monthly', loan ? old.sched[0] : 0))}
    </div>
    ${field('Первый платёж', `<div class="chips"><select class="wide-input" id="l-sm">${MONTHS_NOM.map((n, i) => `<option value="${i + 1}" ${i + 1 === sm ? 'selected' : ''}>${n}</option>`).join('')}</select><select class="wide-input" id="l-sy">${Array.from({ length: 12 }, (_, i) => new Date().getFullYear() - 1 + i).concat(sy).filter((v, i, a) => a.indexOf(v) === i).sort().map(y => `<option ${y === sy ? 'selected' : ''}>${y}</option>`).join('')}</select></div>`)}
    ${field('День платежа каждого месяца', `<input class="wide-input" id="l-day" inputmode="numeric" maxlength="2" placeholder="Число от 1 до 31" value="${loan ? old.day : ''}" autocomplete="off">`)}
    <div id="l-custom">
      <div class="row-label">Сколько платить в каждом месяце, ₽</div>
      <div id="l-rows"></div>
      <div class="chips"><button class="chip" id="l-add">+ Месяц</button><button class="chip" id="l-del">− Последний</button></div>
      <p class="hint" id="l-sum"></p>
    </div>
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

  const readRows = () => { if ($('#l-rows')) rows = $$('.l-row input', sheet).map(i => i.value); };
  const monthName = i => `${MONTHS_NOM[(Number($('#l-sm').value) - 1 + i) % 12]} ${Number($('#l-sy').value) + Math.floor((Number($('#l-sm').value) - 1 + i) / 12)}`;
  const sumHint = () => {
    const t = rows.reduce((s, v) => s + (parseAmount(v) || 0), 0);
    $('#l-sum').textContent = `Всего: ${money(t)} · ${paymentsWord(rows.length)}`;
  };
  const drawRows = () => {
    $('#l-rows').innerHTML = rows.map((v, i) => `<div class="l-row"><span>${monthName(i)}</span><input class="wide-input" inputmode="decimal" placeholder="0" value="${esc(v)}" autocomplete="off"></div>`).join('');
    $$('.l-row input', sheet).forEach(i => i.oninput = () => { readRows(); sumHint(); });
    sumHint();
  };
  const showMode = () => {
    $$('[data-mode]', sheet).forEach(b => b.classList.toggle('on', b.dataset.mode === mode));
    $('#l-even').hidden = mode !== 'even';
    $('#l-custom').hidden = mode !== 'custom';
    if (mode === 'custom') drawRows();
  };
  $$('[data-mode]', sheet).forEach(b => b.onclick = () => {
    if (b.dataset.mode === mode) return;
    if (mode === 'even') { // заготовка по месяцам из суммы и платежа
      const s = evenSched(parseAmount($('#l-total').value) || 0, parseAmount($('#l-monthly').value) || 0);
      rows = s.length ? s.slice(0, 120).map(sumText) : ['', '', ''];
    } else {
      readRows();
      const v = rows.map(parseAmount).filter(Boolean);
      $('#l-total').value = sumText(v.reduce((s, x) => s + x, 0));
      $('#l-monthly').value = sumText(v[0] || 0);
    }
    mode = b.dataset.mode;
    showMode();
  });
  $('#l-add').onclick = () => { readRows(); if (rows.length < 120) rows.push(rows[rows.length - 1] || ''); drawRows(); };
  $('#l-del').onclick = () => { readRows(); if (rows.length > 1) rows.pop(); drawRows(); };
  $('#l-sm').onchange = $('#l-sy').onchange = () => { if (mode === 'custom') { readRows(); drawRows(); } };
  showMode();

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
    const day = Number($('#l-day').value);
    if (!name) return toast('Введите название');
    let sched;
    if (mode === 'even') {
      const total = parseAmount($('#l-total').value), monthly = parseAmount($('#l-monthly').value);
      if (!total || total < 0 || !monthly || monthly < 0) return toast('Проверьте суммы');
      if (Math.ceil(total / monthly) > 120) return toast('Слишком много платежей — увеличьте платёж');
      sched = evenSched(total, monthly);
    } else {
      readRows();
      sched = rows.map(parseAmount);
      if (!sched.length || sched.some(v => !v || v < 0)) return toast('Укажите сумму для каждого месяца');
    }
    if (!(Number.isInteger(day) && day >= 1 && day <= 31)) return toast('Укажите день платежа: от 1 до 31');
    if (remindOn && !before.size) return toast('Выберите, когда напомнить');
    const data = {
      name, sched, day, start: `${$('#l-sy').value}-${String($('#l-sm').value).padStart(2, '0')}`,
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
