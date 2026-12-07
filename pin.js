// Пин-код. Хранится отдельно от записей и в резервную копию не попадает.
const PIN_KEY = 'monetka.pin';
// null — ещё не спрашивали, '' — пользователь отказался, четыре цифры — включён.
const pinValue = () => localStorage.getItem(PIN_KEY);

let pinBypass = false;
let pinKeys = null;
let pinCancel = null;
let pinTimer = 0; // отправка набранного кода
let pinHold = 0;  // удержание клавиши

function stopPinTimers() {
  clearTimeout(pinTimer);
  clearTimeout(pinHold);
}

function closePin() {
  stopPinTimers();
  pinKeys = pinCancel = null;
  const el = $('#lock');
  el.hidden = true;
  el.innerHTML = '';
}

function openPin({ title, error = '', cancel = null, onFull, onHidden = null }) {
  stopPinTimers();
  const el = $('#lock');
  el.hidden = false;
  el.innerHTML = `
    <img src="icon.webp" alt="">
    <h2>${title}</h2>
    <div class="pin-dots">${'<i></i>'.repeat(4)}</div>
    <p class="pin-error" role="alert">${error}</p>
    <div class="pin-pad">
      ${['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'].map(k => k === '' ? '<span></span>' : `<button data-pin="${k}" aria-label="${k === 'del' ? 'Стереть' : k}">${k === 'del' ? icon('erase') : k}</button>`).join('')}
    </div>
    <button class="link" id="pin-cancel" ${cancel ? '' : 'style="visibility:hidden"'}>Отмена</button>`;

  let code = '', busy = false, stage = 0, pressed = null;
  const paint = () => $$('.pin-dots i', el).forEach((d, i) => d.classList.toggle('on', i < code.length));

  const type = key => {
    if (busy) return;
    $('.pin-error', el).textContent = '';
    $('.pin-dots', el).classList.remove('wrong');
    if (key === 'del') code = code.slice(0, -1);
    else if (code.length < 4) code += key;
    paint();
    if (code.length < 4) return;
    busy = true;
    // Пауза, чтобы было видно четвёртую точку. Кнопка подтверждения не нужна.
    pinTimer = setTimeout(() => {
      const problem = onFull(code);
      if (!problem) return;
      busy = false;
      code = '';
      paint();
      $('.pin-error', el).textContent = problem;
      const dots = $('.pin-dots', el);
      void dots.offsetWidth;
      dots.classList.add('wrong');
      navigator.vibrate?.(120);
    }, 150);
  };

  $$('[data-pin]', el).forEach(button => {
    const key = button.dataset.pin;
    button.oncontextmenu = e => e.preventDefault();
    button.onpointerdown = () => {
      clearTimeout(pinHold);
      pressed = { key, at: Date.now() };
      if (onHidden && key === ['6', '7'][stage]) {
        pinHold = setTimeout(() => { if (++stage === 2) onHidden(); }, 5000);
      }
    };
    button.onpointerup = () => {
      if (!pressed || pressed.key !== key) return;
      const long = onHidden && Date.now() - pressed.at >= 1000;
      pressed = null;
      clearTimeout(pinHold);
      if (!long) { stage = 0; type(key); }
      else if (!(key === '6' && stage === 1)) stage = 0;
    };
    button.onpointercancel = () => { pressed = null; stage = 0; clearTimeout(pinHold); };
  });

  pinCancel = cancel;
  if (cancel) $('#pin-cancel', el).onclick = cancel;
  pinKeys = e => {
    if (/^\d$/.test(e.key)) type(e.key);
    else if (e.key === 'Backspace') type('del');
    else if (e.key === 'Escape') cancel?.();
  };
}

function lockApp() {
  if (!pinValue()) return;
  pinBypass = false;
  const enter = bypass => { pinBypass = bypass; closePin(); };
  openPin({
    title: 'Введите пин-код',
    onFull: code => (code === pinValue() ? enter(false) : 'Неверный пин-код'),
    onHidden: () => enter(true)
  });
}

// Новый пин-код вводится дважды.
function setupPin(done, cancel, error = '') {
  openPin({
    title: 'Придумайте пин-код',
    error,
    cancel,
    onFull: first => openPin({
      title: 'Повторите пин-код',
      cancel,
      onFull: second => {
        if (second !== first) return setupPin(done, cancel, 'Пин-коды не совпали, попробуйте ещё раз');
        localStorage.setItem(PIN_KEY, second);
        closePin();
        done();
      }
    })
  });
}

// Вопрос при первом входе.
function offerPin() {
  stopPinTimers();
  pinKeys = pinCancel = null;
  const el = $('#lock');
  el.hidden = false;
  el.innerHTML = `
    <img src="icon.webp" alt="">
    <h2>Поставить пин-код?</h2>
    <p class="pin-text">Приложение будет спрашивать его при входе. Включить можно и позже в настройках.</p>
    <button class="primary wide" id="pin-yes">Установить пин-код</button>
    <button class="secondary wide" id="pin-no">Не сейчас</button>`;
  $('#pin-yes').onclick = () => setupPin(() => toast('Пин-код установлен'), offerPin);
  $('#pin-no').onclick = () => { localStorage.setItem(PIN_KEY, ''); closePin(); };
}

// Перед изменением или отключением спрашиваем действующий пин-код.
function confirmPin(then) {
  if (!pinValue() || pinBypass) return then();
  openPin({
    title: 'Введите текущий пин-код',
    cancel: closePin,
    onFull: code => {
      if (code !== pinValue()) return 'Неверный пин-код';
      closePin();
      then();
    }
  });
}

// Блокируем снова, если приложение было свёрнуто дольше 30 секунд.
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) hiddenAt = Date.now();
  else if (pinValue() && hiddenAt && Date.now() - hiddenAt > 30000) {
    closeSheet();
    lockApp();
  }
});
