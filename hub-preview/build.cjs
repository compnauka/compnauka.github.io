// Build from the repository's existing catalog, without modifying the live site.
// Run with node hub-preview/build.cjs from any working directory.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const file = name => path.join(__dirname, name);
const read = name => fs.readFileSync(file(name), 'utf8');
const write = (name, text) => {
  fs.mkdirSync(path.dirname(file(name)), {recursive: true});
  fs.writeFileSync(file(name), text.replace(/[ \t]+$/gm, '').trimEnd() + '\n');
};
const {CATEGORIES, SUPPORT_PROJECT_CARD} = vm.runInNewContext(
  read('../data.js') + '\n;({CATEGORIES, SUPPORT_PROJECT_CARD})'
);
const {card, label, icon, esc} = require('./cards.js');
const HubSearch = require('./search.js');
const site = 'https://itnauka.org/';
const template = read('template.html');
const showcase = read('home.html');
const projectGroups = JSON.parse(read('projects.json'));
const home = projectGroups.map(({id,title,items}) => {
  const links = items.map(({name,url,image,description}) => {
    if (!fs.existsSync(file(image))) throw Error('Missing project image: ' + image);
    return `<a href="${esc(url)}" target="_blank" rel="noopener">
      <img loading="lazy" src="${esc(image)}" alt="">
      <h3>${esc(name)}</h3><p>${esc(description)}</p>
    </a>`;
  });
  return showcase.replaceAll('{{ID}}',esc(id))
    .replace('{{TITLE}}',esc(title)).replace('{{ITEMS}}',links.join('\n    '));
}).join('\n');
const hero = read('hero.html');
const pages = {
  'digital-literacy': {
    title: 'Цифрова грамотність — тренажери миші й клавіатури',
    intro: 'Вправи для роботи з мишею та клавіатурою, пошук в інтернеті, складання й налаштування комп’ютера.'
  },
  'digital-tools': {
    title: 'Онлайн-редактори для уроків інформатики',
    intro: 'Малюйте, набирайте текст, заповнюйте таблиці й будуйте блок-схеми у браузері.'
  },
  'offline-activities': {
    title: 'Інформатика без комп’ютера — завдання для друку',
    intro: 'Роздрукуйте паперові моделі ноутбука й планшета, завдання з алгоритмів або сітки для піксельних малюнків.'
  },
  'computational-thinking': {
    title: 'Обчислювальне мислення — вправи для 3–4 класів',
    intro: 'Потренуйтеся знаходити закономірності, ділити задачу на кроки й складати алгоритми. Наприкінці добірки є тест.'
  },
  programming: {
    title: 'Програмування для дітей — від Равлика до Python',
    intro: 'Перші алгоритми з Равликом, команди для «Фермер Бота», вправи зі змінними й типами даних та основи Python.'
  },
  'safety-info': {
    title: 'Кібербезпека й медіаграмотність для школярів',
    intro: 'Вправи з безпечного пошуку в інтернеті, перевірки інформації та роботи з шифром Цезаря.'
  },
  ai: {
    title: 'Штучний інтелект для дітей — чат-боти та вправи',
    intro: 'Поспілкуйтеся з чат-ботом ЕЛІЗА, відкрийте «Привіт, ШІ!» або виберіть завдання ШІ-марафону.'
  },
  games: {
    title: 'Логічні ігри та експерименти з інформатики',
    intro: 'Складіть танграм, розв’яжіть магічний квадрат або перевірте, як працює розпізнавання облич.'
  },
  'useful-links': {
    title: 'Корисні ресурси для вчителів інформатики',
    intro: 'Матеріали для занять із micro:bit, інструменти для роботи з екраном у класі та навчальні застосунки вчителів.'
  },
  quiz: {
    title: 'Тести й завдання з інформатики для школярів',
    intro: 'Перевірте навички сортування й обчислювального мислення або пройдіть місію «Порятунок сервера».'
  }
};

// Long categories are split into groups by tag. The group without a tag takes the rest.
const groups = {
  'digital-literacy': [
    {id:'mouse', name:'Мишка', tag:'Мишка'},
    {id:'keyboard', name:'Клавіатура', tag:'Клавіатура'},
    {id:'computer', name:'Комп’ютер та інтернет'}
  ]
};
function groupServices(id, services) {
  let rest = services;
  return (groups[id] || []).map(group => {
    const own = rest.filter(s => !group.tag || s.tags?.includes(group.tag));
    rest = rest.filter(s => !own.includes(s));
    if (!own.length) throw Error('Empty group: ' + group.name);
    return {...group, services: own};
  });
}

// Keep the preview's copy independent of the live catalog.
const names = new Map([
  ['Клавіатурний Пазл', 'Клавіатурний пазл'], ['Гарячі клавіши', 'Гарячі клавіші'],
  ['Космічні заарбники', 'Космічні загарбники']
]);
const descriptions = new Map([
  ['Швидка мишача допомога','Допоможи мишеняті в дорозі. Тренуйся натискати кнопки миші.'],
  ['Мишачі перегони','Клацай по кольорових квадратах якомога швидше й точніше.'],
  ['Спіймай світлячка','Затисни кнопку миші й перетягни світлячка.'],
  ['Полювання на медуз','Лови медуз і перетягуй їх у скляну посудину.'],
  ['Клавіатурний пазл','Знайди місце кожної клавіші й перетягни її туди.'],
  ['Перші букви','Складай слова з літер. Натискай на них або перетягуй у рядок.'],
  ['Клавіатурний спринт','Знаходь потрібні клавіші та тренуй швидкість друку.'],
  ['Симулятор збірки ПК','Збери комп’ютер із деталей і дізнайся, де кожну встановити.'],
  ['Фермер Бот Плюс','Напиши команди для робота, щоб зібрати врожай.'],
  ['Основи Python','Пиши й запускай свої перші програми мовою Python.']
]);
// Topics that a service covers but its description does not mention.
const keywords = new Map([
  ['Кібербезпека для дітей', 'паролі віруси фішинг']
]);
const byLink = new Map();
const categories = CATEGORIES.map(c => ({
  ...c, services: c.services.filter(s => s.link !== SUPPORT_PROJECT_CARD.link).map(s => {
    const name = names.get(s.name) || s.name;
    const prior = byLink.get(s.link);
    const card = {...s, name, description: descriptions.get(name) || s.description,
      aliases: [s.name, s.description, c.name, keywords.get(name), prior?.aliases].filter(Boolean).join(' ')};
    byLink.set(s.link, {...card, tags:[...new Set([...(prior?.tags || []), ...(s.tags || [])])]});
    return card;
  })
}));
const all = [...byLink.values()];
const picks = [
  ['Швидка мишача допомога', 1], ['Клавіатурний спринт', 3], ['Симулятор збірки ПК', 5],
  ['Спіймай світлячка', 2], ['Фермер Бот Плюс', 4], ['Основи Python', 6],
  ['Клавіатурний пазл','key-puzzle'], ['Перші букви','letters']
];
const illustrations = new Map([
  ...picks, ['Мишачі перегони','race'], ['Полювання на медуз','jellyfish']
]);
const featured = picks.map(([name]) => {
  const service = all.find(s => s.name === name);
  if (!service) throw Error('Missing featured service: ' + name);
  return service;
});
const {grades} = HubSearch;
const categoryIcons = {
  'digital-literacy': icon('M5 16V6q0-1 1-1h12q1 0 1 1v10M2 16h20l-1 3H3z', 20),
  'digital-tools': icon('M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM17.5 14v7M14 17.5h7', 20),
  'offline-activities': icon('M5 3h10l4 4v14H5zM14 3v5h5M9 12h6m-6 4h4', 20),
  'computational-thinking': icon('M9 3h6v5H9zM3 16h6v5H3zM15 16h6v5h-6zM12 8v4M6 16v-4h12v4', 20),
  programming: icon('M7 7l-5 5 5 5M17 7l5 5-5 5M14 4l-4 16', 20),
  'safety-info': icon('M12 2l8 3v6q0 6-8 11-8-5-8-11V5zM8.5 11.5l2.5 2.5 4.5-5', 20),
  ai: icon('M12 3v4M11 3h2M7 7h10q3 0 3 3v7q0 3-3 3H7q-3 0-3-3v-7q0-3 3-3zM9 12v3M15 12v3M2 12v3M22 12v3', 20),
  games: icon('M7 6h10q3 0 4 5l1 6q-1 5-6-1H8q-5 6-6 1l1-6q1-5 4-5zM6 11h4M8 9v4M15 12h.2M18 10h.2', 20),
  'useful-links': icon('M9 15l6-6M8 9l-4 4a5 5 0 0 0 7 7l4-4M9 8l4-4a5 5 0 0 1 7 7l-4 4', 20),
  quiz: icon('M8 5H5v16h14V5h-3M9 3h6v4H9zM8.5 13.5l2.5 2.5 4.5-5', 20)
};
// Search data is shared by all pages. No duplicated hidden HTML.
for (const service of [...all, ...categories.flatMap(c => c.services)]) {
  service.illustration = illustrations.get(service.name);
  const image = service.illustration ? 'assets/' + service.illustration + '.webp' : '../' + service.image;
  if (!fs.existsSync(file(image))) throw Error('Missing service image: ' + image);
}
// Found by search only. The catalog and its counters do not include them.
const projects = [
  {name:'ОС «Віконце»', link:'https://os.itnauka.org/', illustration:'hero',
    aliases:'операційна система',
    description:'Навчальний робочий стіл у браузері. Малюй, набирай текст і працюй із файлами.'},
  ...projectGroups.flatMap(g => g.items.map(p => ({name:p.name, link:p.url,
    illustration:p.image.replace(/^assets\//, ''), description:p.description, aliases:g.title})))
].map(p => ({...p, aliases:p.aliases || '', project:true}));
write('search-data.js', 'const hubServices = ' + JSON.stringify(all) +
  ';\nconst hubProjects = ' + JSON.stringify(projects) + ';\n');
const urls = [];
const catalog = {id:'all',name:'Усі сервіси',services:all};
for (const category of [null, catalog, ...categories]) {
  const id = category?.id || '';
  const listing = category === catalog;
  const root = listing ? '../' : category ? '../../' : './';
  const dir = listing ? 'catalog/' : category ? 'catalog/' + id + '/' : '';
  const heading = category ? 'h1' : 'h2';
  const services = category ? category.services : featured;
  const intro = listing ? `У каталозі ${all.length} сервісів. Знайдіть вправу за назвою, класом або темою.` : category ? pages[id].intro : 'Освітні сервіси з інформатики для вчителів та учнів. Тренажери, ігри й інструменти для уроків.';
  const nav = item => `<a href="${root}catalog/${item.id}/index.html" data-category="${item.id}"${item.id === id ? ' aria-current="page"' : ''}>${categoryIcons[item.id]}${esc(item.name)}<small>${item.services.length}</small></a>`;
  const grouped = groupServices(id, services);
  const cards = list => list.map(s => card(s, root)).join('\n');
  const groupNav = grouped.length ? `<nav class="group-nav" data-default-only aria-label="Групи сервісів">${grouped.map(g => `<a href="#${g.id}">${esc(g.name)}<small>${g.services.length}</small></a>`).join('')}</nav>` : '';
  const buttons = ['', ...grades].map(grade => {
    const local = !category || !grade || services.some(s => HubSearch.inGrade(s.tags || [], grade));
    return `<button type="button" class="grade" data-grade="${esc(grade)}" aria-pressed="${!grade}" data-local="${+local}"${local ? '' : ' hidden'}>${label(grade || 'Усі класи')}</button>`;
  });
  const content = `<div class="catalog-head">
    <${heading} id="catalogTitle">${esc(category?.name || 'Добірка сервісів')}</${heading}>
    <div class="grades" id="grades" role="group" aria-label="Фільтр за класами">${buttons.join('')}</div>
  </div>
  ${category ? `<p class="intro" data-default-only id="catalogIntro">${esc(intro)}</p>` : ''}
  ${groupNav}
  <div class="grid" id="grid">${grouped.length ? grouped.map(g => `<h2 class="group-title" id="${g.id}">${esc(g.name)}</h2>\n${cards(g.services)}`).join('\n') : cards(services)}</div>
  ${category ? '' : `<a href="catalog/index.html" data-default-only class="show-all">Переглянути всі сервіси (${all.length}) →</a>`}
  <p id="empty" role="status" hidden>Нічого не знайдено. Спробуйте іншу назву або виберіть усі класи.</p>`;
  const values = {
    ROOT: root, ID: id, BRAND: category ? 'span' : 'h1', SUPPORT: esc(SUPPORT_PROJECT_CARD.link), CANONICAL: site + dir, DESCRIPTION: esc(intro),
    TITLE: category ? esc(pages[id]?.title || category.name) + ' | Пан Артем' : 'Комп’ютерна наука з паном Артемом',
    CURRENT: listing ? 'aria-current="page"' : '',
    SEARCH: `<script defer src="${root}search.js"></script>\n<script defer src="${root}cards.js"></script>\n<script defer src="${root}search-data.js"></script>`,
    SIDEBAR: categories.map(nav).join('\n'), CONTENT: content,
    HERO: category ? '' : hero.replaceAll('{{ROOT}}', root),
    HOME: category ? '' : home
  };
  urls.push(values.CANONICAL);
  write(dir + 'index.html', template.replace(/{{(\w+)}}/g, (full, key) => values[key] ?? full));
}
write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(url => '  <url><loc>' + url + '</loc></url>').join('\n')}
</urlset>\n`);
console.log(`${urls.length} pages, ${all.length} distinct services`);
