/* Головна: рядок для проби й клавіатура, що показує потрібну клавішу.
   Працює на тих самих модулях, що й тренажери. */
(function () {
  "use strict";

  const layouts = window.KlavioLayouts;
  const input = window.KlavioInput;
  const metricsApi = window.KlavioMetrics;
  const label = document.getElementById("try-label");
  const text = document.getElementById("try-text");
  const status = document.getElementById("try-status");
  const keyboard = window.KlavioKeyboard.create(document.getElementById("hub-keyboard"), layouts);

  const phrases = {
    uk: ["мій кіт спить на клавіатурі", "після уроків підемо гуляти", "завтра перший день канікул"],
    en: ["my cat is asleep on the keyboard", "we are going out after school", "tomorrow is a school holiday"]
  };

  let turn = 0;
  let phrase = "";
  let position = 0;
  let finished = false;
  let metrics = metricsApi.create();

  function render(mistake) {
    const done = document.createElement("span");
    const current = document.createElement("span");
    done.className = "try__done";
    done.textContent = phrase.slice(0, position);
    current.className = "try__current" + (mistake ? " is-mistake" : "");
    current.textContent = phrase.charAt(position);
    text.replaceChildren(done, current, phrase.slice(position + 1));
    keyboard.setHint(phrase.charAt(position) || null, true);
  }

  function reset() {
    const language = layouts.getLanguage();
    phrase = phrases[language][turn % phrases[language].length];
    position = 0;
    finished = false;
    metrics = metricsApi.create();
    text.lang = language;
    label.textContent = "Спробуй надрукувати:";
    render(false);
  }

  function finish() {
    metricsApi.finish(metrics);
    finished = true;
    turn += 1;
    label.textContent = "Готово!";
    status.textContent = "Швидкість — " + metricsApi.cpm(metrics) + " симв./хв, точність — " +
      metricsApi.accuracy(metrics) + "%. Натисни Enter, щоб спробувати ще, або обери тренажер нижче.";
  }

  document.getElementById("theme-toggle").addEventListener("click", function (event) {
    // Після кліку можна одразу друкувати. Для Enter і пробілу зберігаємо фокус.
    if (event.detail > 0) this.blur();
  });

  document.addEventListener("keydown", function (event) {
    if (event.defaultPrevented) return;
    const active = document.activeElement;
    if (active && active.closest("a, button, input, select")) return;

    if (finished) {
      if (event.key === "Enter") {
        status.textContent = "";
        reset();
      }
      return;
    }
    if (!input.isTextAttempt(event)) return;

    // До початку проби пробіл, як завжди, гортає сторінку.
    if (event.code === "Space") {
      if (position === 0) return;
      event.preventDefault();
    }
    if (!metrics.startedAt) metricsApi.start(metrics);

    const expected = phrase.charAt(position);
    if (input.matchesCharacter(expected, event)) {
      metricsApi.recordCorrect(metrics);
      position += 1;
      status.textContent = "";
      keyboard.flash(event.code, "is-pressed-correct", 220);
      render(false);
      if (position >= phrase.length) finish();
      return;
    }

    metricsApi.recordError(metrics);
    keyboard.flash(event.code, "is-pressed-error", 220);
    render(true);
    const problem = input.errorHint(expected, event, layouts);
    status.textContent = problem.kind === "layout" ? layouts.layoutWarningText() : problem.message;
  });

  window.addEventListener("klavio:lang-change", function () {
    keyboard.setLanguage();
    status.textContent = "";
    reset();
    // Фокус на перемикачі не дав би одразу почати друкувати.
    if (document.activeElement) document.activeElement.blur();
  });

  reset();
})();
