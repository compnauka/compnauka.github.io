(function (root, factory) {
  "use strict";

  const api = factory();

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }

  if (root) {
    root.KlavioInput = api;
  }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  const APOSTROPHES = /['ʼ’]/g;
  const UKRAINIAN_CHARACTER = /[а-яёіїєґА-ЯЁІЇЄҐ]/;
  // Цих літер немає в українській розкладці: отже, у системі ввімкнено російську.
  const RUSSIAN_ONLY_CHARACTER = /^[ыэъё]$/i;

  const MODIFIER_CODES = ["ShiftLeft", "ShiftRight", "ControlLeft", "ControlRight", "AltLeft", "AltRight"];

  // Модифікатор натиснуто окремо, якщо жодного іншого не утримують.
  const LONE_MODIFIER_FLAGS = {
    Control: ["altKey", "shiftKey", "metaKey"],
    Alt: ["ctrlKey", "shiftKey", "metaKey"],
    Shift: ["ctrlKey", "altKey", "metaKey"]
  };

  function normalizeCharacter(value) {
    return typeof value === "string" ? value.replace(APOSTROPHES, "'") : "";
  }

  function isModifierCode(code) {
    return MODIFIER_CODES.indexOf(code) !== -1;
  }

  // AltGr на Windows приходить як Ctrl+Alt. Це звичайне введення «ґ»,
  // а не системна комбінація, тому таку подію не можна відкидати.
  function isAltGraph(event) {
    return Boolean(event.ctrlKey && event.altKey);
  }

  // Ctrl, Alt і Shift самі бувають завданням у «Старті». Натиснуті поодинці,
  // вони ще нічого не запускають, тому подію треба пропустити далі.
  function isLoneModifier(event) {
    const flags = LONE_MODIFIER_FLAGS[event.key];
    if (!flags) return false;
    return flags.every(function (flag) { return !event[flag]; });
  }

  // На Mac «ґ» набирають як Option+Г: приходить лише altKey, а символ уже готовий.
  function isOptionGhe(event) {
    return Boolean(event.altKey && !event.ctrlKey && /^ґ$/i.test(event.key));
  }

  function isSystemCombination(event) {
    if (event.repeat || event.metaKey) return true;
    if (isOptionGhe(event)) return false;
    if (isLoneModifier(event)) return false;
    if (isAltGraph(event)) return false;
    return Boolean(event.ctrlKey || event.altKey);
  }

  // Пробіл має бути видимим у завданні, а не порожнім місцем.
  function displayCharacter(value) {
    if (value === " ") return "␣";
    return value;
  }

  function describeCharacter(value) {
    if (value === " ") return "пробіл";
    return value;
  }

  function isTextAttempt(event) {
    if (isSystemCombination(event)) return false;
    return typeof event.key === "string" && event.key.length === 1;
  }

  function matchesCharacter(expected, event) {
    if (expected === " ") return event.code === "Space";
    // Порівнюємо лише символ: «ґ» на Windows — Ctrl+Alt+Г, на Chromebook і Linux — AltGr+Г
    // без ознак ctrl/alt, на Mac — Option+Г, а в деяких розкладках це окрема клавіша.
    return normalizeCharacter(expected) === normalizeCharacter(event.key);
  }

  // language — мова друку ("uk" за замовчуванням або "en"): "layout" означає, що в системі
  // ввімкнено не ту розкладку (кирилиця замість латиниці й навпаки).
  function issue(expected, event, language) {
    const wanted = normalizeCharacter(expected);
    const actual = normalizeCharacter(event.key || "");

    if (language === "en") {
      if (UKRAINIAN_CHARACTER.test(actual) && !UKRAINIAN_CHARACTER.test(wanted)) return "layout";
    } else if (RUSSIAN_ONLY_CHARACTER.test(actual) ||
      (UKRAINIAN_CHARACTER.test(wanted) && /^[a-z]$/i.test(actual))) return "layout";
    if (wanted !== actual && wanted.toLocaleLowerCase("uk-UA") === actual.toLocaleLowerCase("uk-UA")) return "case";
    return "wrong";
  }

  function capsLockOn(event) {
    return typeof event.getModifierState === "function" && event.getModifierState("CapsLock") === true;
  }

  // Конкретна підказка після помилки. Повертає { kind, message }:
  // kind "layout" — не та розкладка (текст показує окреме попередження),
  // "case" — помилка регістру, "wrong" — інший символ.
  // layouts необов'язковий: з ним підказка називає потрібний Shift.
  function languageOf(layouts) {
    return layouts && typeof layouts.getLanguage === "function" ? layouts.getLanguage() : "uk";
  }

  function errorHint(expected, event, layouts) {
    const language = languageOf(layouts);
    const kind = issue(expected, event, language);
    if (kind === "layout") return { kind, message: "" };

    if (kind === "case") {
      const wanted = normalizeCharacter(expected);
      const needsUpper = wanted !== wanted.toLocaleLowerCase("uk-UA");
      const caps = capsLockOn(event);

      if (!needsUpper) {
        return {
          kind,
          message: caps
            ? "Увімкнено Caps Lock — натисни його, щоб друкувати малими літерами"
            : "Тут мала літера — без Shift"
        };
      }
      if (caps) return { kind, message: "Увімкнено Caps Lock — вимкни його й утримуй Shift" };

      const combo = layouts && typeof layouts.comboHintForCharacter === "function" ? layouts.comboHintForCharacter(wanted, language) : "";
      if (combo.indexOf("натисни Г") !== -1) return { kind, message: combo };

      const hints = layouts && typeof layouts.hintsForCharacter === "function" ? layouts.hintsForCharacter(wanted, language) : [];
      const shift = hints[1];
      const side = shift && shift.hand === "right" ? "правий" : shift && shift.hand === "left" ? "лівий" : "";
      return {
        kind,
        message: side
          ? "Тут велика літера: утримуй " + side + " Shift (мізинцем іншої руки)"
          : "Тут велика літера: утримуй Shift мізинцем іншої руки"
      };
    }

    return { kind, message: "Потрібно: " + describeCharacter(normalizeCharacter(expected)) };
  }

  function targetCodes(target, layouts) {
    if (!target) return [];
    if (Array.isArray(target.codes)) return target.codes;
    if (target.code) return [target.code];
    return layouts && typeof layouts.codesForTarget === "function" ? layouts.codesForTarget(target) : [];
  }

  function isTargetAttempt(target, event, layouts) {
    if (isSystemCombination(event)) return false;

    const codes = targetCodes(target, layouts);
    // Модифікатор рахуємо спробою лише тоді, коли його й просять натиснути.
    // Інакше Shift перед великою літерою чи Ctrl від AltGr стали б помилкою.
    if (isModifierCode(event.code)) return codes.includes(event.code);

    if (typeof event.key === "string" && event.key.length === 1) return true;
    return codes.includes(event.code);
  }

  function matchesTarget(target, event, layouts) {
    if (!target) return false;
    const codes = targetCodes(target, layouts);

    if (target.kind === "control" || isModifierCode(event.code)) {
      return codes.includes(event.code);
    }

    return normalizeCharacter(event.key).toLocaleLowerCase("uk-UA") ===
      normalizeCharacter(target.value).toLocaleLowerCase("uk-UA");
  }

  return {
    modifierCodes: MODIFIER_CODES,
    normalizeCharacter,
    displayCharacter,
    describeCharacter,
    isModifierCode,
    isAltGraph,
    isLoneModifier,
    isSystemCombination,
    isTextAttempt,
    matchesCharacter,
    issue,
    errorHint,
    isTargetAttempt,
    matchesTarget
  };
});
