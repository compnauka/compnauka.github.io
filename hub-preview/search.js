// Search and grade matching. Used by the pages and build.cjs.
const HubSearch = (() => {
  // Words of one group find each other. "=" means the whole word only.
  const groups = [
    ['миш', 'маус', 'mouse'],
    ['клавіатур', 'клавіш', 'keyboard'],
    ['ігр', 'ігор', '=гра', '=гри', '=гру', '=грою', '=game'],
    ['тест', 'вікторин', 'квіз', 'quiz'],
    ['python', 'пайтон', 'пітон'],
    ['=ші', '=ai', 'штучн'],
    ['кібербезпе', 'безпе'],
    ['малюва', 'малюн', 'малюй', 'графічн', 'графік'],
    ['таблиц', 'табличн', 'excel', 'ексел'],
    ['word', 'ворд', 'текстов'],
    ['компютер', '=пк'],
    ['офіс', 'office'],
    ['віконц', 'vikontse'],
    ['равлик', 'ravlyk']
  ];
  const endings = ['ями', 'ами', 'ові', 'еві', 'ого', 'ому', 'ими', 'ої', 'ий', 'ій', 'ою', 'ею', 'єю',
    'ах', 'ях', 'ам', 'ям', 'ів', 'їв', 'ом', 'ем', 'а', 'я', 'о', 'е', 'є', 'и', 'і', 'ї', 'у', 'ю', 'ь', 'й'];

  const words = value => value.toLowerCase().replace(/[’ʼ'`]/g, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  function stem(word) {
    const ending = endings.find(e => word.endsWith(e) && word.length - e.length >= 3);
    return ending ? word.slice(0, -ending.length) : word;
  }
  const fits = (word, pattern) => pattern[0] === '=' ? word === pattern.slice(1) : word.startsWith(pattern);
  function patterns(word) {
    // Keep the trainer's proper name intact: «клаві» also matches «клавіатура».
    if (word === 'клавіо' || /^\d+$/.test(word)) return ['=' + word];
    const group = groups.find(g => g.some(p => fits(word, p)));
    // "гра" must not find "графіка" or "грамотність".
    if (group?.includes('=' + word)) return group;
    return [stem(word), ...(group || [])];
  }
  // Every query word must be found. Words that only join others are skipped.
  function compile(query) {
    const all = words(query);
    const useful = all.filter(w => !['для', 'з', 'із', 'та', 'і', 'й', 'в', 'у', 'на', 'про', 'до'].includes(w));
    const wanted = (useful.length ? useful : all).map(patterns);
    return tokens => wanted.every(list => list.some(p => tokens.some(token => fits(token, p))));
  }

  // "4-7 класи" gives [4, 7]. Tags without a number are not grades.
  function range(tag) {
    const match = /^(\d+)[-–](\d+) клас/.exec(tag);
    return match && [Number(match[1]), Number(match[2])];
  }
  const hasGrade = tags => tags.some(tag => range(tag) || tag === 'Дошкілля');
  const inGrade = (tags, grade) => {
    const [from, to] = range(grade);
    return tags.some(tag => { const r = range(tag); return r && r[0] <= to && r[1] >= from; });
  };
  // Every single grade, so that "6 клас" finds "5–7 класи".
  const gradeWords = tags => tags.map(range).filter(Boolean)
    .flatMap(([from, to]) => Array.from({length: to - from + 1}, (_, i) => String(from + i)));

  return {words, compile, hasGrade, inGrade, gradeWords, grades: ['1-2 класи', '3-4 класи', '5-7 класи']};
})();
if (typeof module !== 'undefined') module.exports = HubSearch;
