// Builds the home page, catalog/, teachers/, hub/search-data.js and sitemap.xml from data.js.
// Run with node _hub/build.cjs from any working directory.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
// Sources are next to this script, everything else is relative to the site root.
const file = name => path.join(__dirname, '..', name);
const read = name => fs.readFileSync(path.join(__dirname, name), 'utf8');
const write = (name, text) => {
  fs.mkdirSync(path.dirname(file(name)), {recursive: true});
  fs.writeFileSync(file(name), text.replace(/[ \t]+$/gm, '').trimEnd() + '\n');
};
const {CATEGORIES, SUPPORT_PROJECT_CARD} = vm.runInNewContext(
  read('../data.js') + '\n;({CATEGORIES, SUPPORT_PROJECT_CARD})'
);
const {card, label, icon, esc} = require('../hub/cards.js');
const HubSearch = require('../hub/search.js');
const site = 'https://itnauka.org/';
const template = read('template.html');
const showcase = read('home.html');
// Other teachers and their projects. The first project of an author is the main one.
// The number in home is the position on the home page.
const teacherSections = JSON.parse(read('teachers.json'));
const teacherProjects = teacherSections.flatMap(s => s.authors.map(a => ({author: s.author, ...a}))).flatMap(t => t.projects.map(p => ({...p, image: p.image || t.projects[0].image, author: t.author})));
for (const {name, image} of teacherProjects) {
  if (!image || !fs.existsSync(file('hub/' + image))) throw Error('Missing project image: ' + name);
}
const projectGroups = JSON.parse(read('projects.json'));
projectGroups.find(g => g.id === 'teachers').items = teacherProjects.filter(p => p.home).sort((a, b) => a.home - b.home);
const home = projectGroups.map(({id,title,items,more}) => {
  const links = items.map(({name,url,image,description}) => {
    if (!fs.existsSync(file('hub/' + image))) throw Error('Missing project image: ' + image);
    return `<a href="${esc(url)}" target="_blank" rel="noopener">
      <img loading="lazy" src="hub/${esc(image)}" alt="">
      <h3>${esc(name)}</h3><p>${esc(description)}</p>
    </a>`;
  });
  return showcase.replaceAll('{{ID}}',esc(id))
    .replace('{{TITLE}}',esc(title)).replace('{{ITEMS}}',links.join('\n    '))
    .replace('{{MORE}}',more ? `<a class="show-all" href="${esc(more.url)}">${esc(more.label)} →</a>` : '');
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
  ['Швидка мишача допомога','Клацай мишкою, щоб допомогти мишеняті в дорозі.'],
  ['Мишачі перегони','Клацай по кольорових квадратах якомога швидше й точніше.'],
  ['Спіймай світлячка','Затисни кнопку миші й перетягни світлячка.'],
  ['Полювання на медуз','Лови медуз і перетягуй їх у скляну посудину.'],
  ['Клавіатурний пазл','Знайди місце кожної клавіші й перетягни її туди.'],
  ['Перші букви','Складай слова з літер. Натискай на них або перетягуй у рядок.'],
  ['Тиць! Перші клавіші','Знайди на клавіатурі клавішу, яку бачиш на екрані, і натисни її.'],
  ['Рятівники Світла','Клацай на темні вікна, щоб у квартирах знову засяяло світло.'],
  ['Захисники Неба','Набирай слова на ракетах, щоб захистити місто.'],
  ['Клавіо','Вчися друкувати наосліп і перевір свою швидкість у спринті.'],
  ['Клавіатурний спринт','Знаходь потрібні клавіші та тренуй швидкість друку.'],
  ['Справжній Друк','Проходь уроки друку й набирай текст без помилок.'],
  ['Швидкісні вікна','Згортай, розгортай і закривай вікна за підказками.'],
  ['Права чи Ліва?','Натискай ліву чи праву кнопку миші за підказкою.'],
  ['Чарівний лабіринт','Веди кульку лабіринтом, збирай зірки й дістанься кубка.'],
  ['Гарячі клавіші','Спробуй скопіювати й вставити текст за допомогою клавіш.'],
  ['Веселі адреси','Набирай адреси сайтів за зразком. Стеж за крапками й рисками.'],
  ['Володар комбінацій','Знайди й натисни комбінацію клавіш для кожної дії у Windows.'],
  ['Дані та інформація','Дізнайся, як ухвалювати рішення на основі даних.'],
  ['Шукаємо в Інтернеті','Добери ключові слова для запиту й переглянь результати пошуку.'],
  ['Симулятор збірки ПК','Збери комп’ютер із деталей і дізнайся, де кожну встановити.'],
  ['Симулятор налаштування ПК','Спробуй установити операційну систему, драйвери й програми.'],

  ['Онлайн-дошка','Малюйте на дошці, запускайте таймер і створюйте QR-коди.'],
  ['Друкарик','Набери текст, зміни колір літер і додай смайлики.'],
  ['Піксель','Зафарбовуй клітинки й створюй малюнки з пікселів.'],
  ['Пензлик','Обери колір і намалюй картинку пензликом.'],
  ['Пензлик Плюс','Поєднуй мазки пензля, фігури й штампи в одному малюнку.'],
  ['Друпензлик','Напиши історію й намалюй до неї ілюстрацію.'],
  ['Комірник','Введи числа в таблицю й обчисли їхню суму за формулою.'],
  ['Блок-схемчик','Склади блок-схему крок за кроком за підказками.'],
  ['Редактор блок-схем','Розмісти блоки й з’єднай їх стрілками, щоб показати хід алгоритму.'],
  ['Бітовий конвертер','Перемикай біти й дивись, як змінюється десяткове число.'],

  ['Паперові алгоритми: Залізниця','Виріж частини колії й проклади потягу шлях до станції.'],
  ['Паперові алгоритми: Автомобіль','Склади з паперових карток дорогу від машинки до будинку.'],
  ['Паперові алгоритми: Равлик','Проклади Равлику шлях до яблука з паперових карток.'],
  ['services/offline_activities/pdfs/Cesar_Cipher_Disk_UA.pdf','Виріж два круги й з’єднай їх у шифрувальний диск.'],
  ['Піксель Арт','Відтвори малюнок з екрана на папері в клітинку.'],
  ['Обчислювальне мислення','Дізнайся, як ділити задачу на частини й шукати закономірності.'],
  ['Алгоритми для дітей','Склади команди для робота, щоб він зібрав яблука.'],
  ['Абстракція для дітей','Намалюй будинок і крок за кроком прибери зайві деталі.'],
  ['Виявлення шаблонів','Знайди закономірність і продовж ряд фігур або чисел.'],
  ['Декомпозиція для дітей','Розділи складне завдання на кілька простих кроків.'],
  ['services/quizes/ct_quiz/index.html','Перевір, як ти знаходиш закономірності й складаєш алгоритми.'],

  ['Перші алгоритми з Равликом','Обери стрілки, щоб показати Равлику шлях до полуниці.'],
  ['Програмування з Равликом','Пиши команди українською й малюй за допомогою коду.'],
  ['Посібник з програмування Равлика','Дізнайся, які команди розуміє Равлик і як їх записувати.'],
  ['Фермер Бот','Склади програму з блоків, щоб робот зібрав усі яблука на полі.'],
  ['Фермер Бот Плюс','Напиши команди для робота, щоб зібрати врожай.'],
  ['Що таке змінні','Дай змінній ім’я, запиши в неї значення та зміни його.'],
  ['Що таке типи даних','Навчися розрізняти числа, текст і логічні значення.'],
  ['Основи Python','Пиши й запускай свої перші програми мовою Python.'],
  ['Шукай правильно!','Вчися безпечно шукати інформацію й перевіряти відповіді ШІ.'],
  ['Криптографія для дітей','Дізнайся, як працюють різні шифри та як приховати зміст листа.'],
  ['services/security_and_safety/caesar_cipher/caesar_encrypt.html','Введи повідомлення й вибери, на скільки літер зсунути абетку.'],
  ['Розшифрування шифру Цезаря','Прочитай приховане повідомлення, змістивши літери назад.'],
  ['Перевіряй інформацію!','Навчися розпізнавати фейки та маніпуляції в повідомленнях.'],
  ['ЕЛІЗА. Перший чат-бот','Поговори з чат-ботом 1966 року й дізнайся, як він добирає відповіді.'],
  ['Штучний інтелект','Дізнайся, як навчається ШІ та де ти зустрічаєш його щодня.'],
  ['Привіт, ШІ!','Прочитай історію Тимка й разом із ним перевір відповіді ШІ.'],
  ['ШІ-марафон 2026','Роботи учнів початкової школи, опитування й висновки вчителів.'],

  ['Магічний квадрат','Зрівняй суми чисел у рядках, стовпцях і на діагоналях.'],
  ['Математичні головоломки','Знаходь закономірності й обчислюй невідомі числа.'],
  ['Танграм','Склади фігуру із семи деталей без проміжків і накладань.'],
  ['Факт чи думка','Визнач, де факт, а де особиста думка.'],
  ['Змійка','Збирай їжу, щоб змійка росла. Оминай власний хвіст.'],
  ['Теніс','Рухай ракетку вгору й униз, щоб відбити м’яч у грі на двох.'],
  ['Морський бій','Обирай клітинки на полі, щоб знайти всі кораблі суперника.'],
  ['Космічні загарбники','Рухай мишею, щоб керувати кораблем і влучати в прибульців.'],
  ['Руйнівник блоків','Відбивай м’яч платформою, щоб розбити всі блоки.'],
  ['Неонова хвиля','Проведи корабель між шипами й побий свій рекорд.'],
  ['Пікселізатор','Змінюй розмір пікселів і спостерігай, які деталі зникають.'],
  ['Розпізнавач облич','Увімкни камеру й подивись, як програма знаходить обличчя в кадрі.'],
  ['Фейс ту смайл','Обери смайлик і приміряй його перед камерою.'],

  ['School Screen Tools — розширення для браузера','Малюйте й виділяйте важливе на вебсторінці під час уроку.'],
  ['Авторські інновації від вчителів','Освітні інструменти, які створили й випробували українські вчителі.'],
  ['micro:bit для вчителів та учнів','Розгляньте плату micro:bit і дізнайтеся, як працюють її компоненти.'],
  ['Інструменти для вчителя інформатики','Доберіть програми й онлайн-сервіси для уроку інформатики.'],
  ['Освітні застосунки для дітей','Виберіть дитячі застосунки для малювання, дослідів і програмування.'],
  ['Освітні сервіси Ed-Info (Григорій Громко)','Перегляньте неофіційну добірку вправ та інструментів з Ed-Info.'],
  ['Колекція завдань із сортування','Розподіли об’єкти на групи за однією або кількома ознаками.']
]);
// Topics that a service covers but its description does not mention.
const keywords = new Map([
  ['Кібербезпека для дітей', 'паролі віруси фішинг']
]);
// data.js has straight apostrophes in places. The pages use the typographic one.
const apostrophe = text => text?.replace(/(?<=\p{L})'(?=\p{L})/gu, '’');
const byLink = new Map();
const categories = CATEGORIES.map(c => ({
  ...c, name: apostrophe(c.name), services: c.services.filter(s => s.link !== SUPPORT_PROJECT_CARD.link).map(s => {
    const name = apostrophe(names.get(s.name) || s.name);
    const prior = byLink.get(s.link);
    const card = {...s, name, description: descriptions.get(s.link) ?? descriptions.get(name) ?? apostrophe(s.description),
      aliases: [s.name, s.description, c.name, keywords.get(name), prior?.aliases].filter(Boolean).join(' ')};
    byLink.set(s.link, {...card, tags:[...new Set([...(prior?.tags || []), ...(s.tags || [])])]});
    return card;
  })
}));
const all = [...byLink.values()];
const picks = [
  ['Швидка мишача допомога','mouse103'], ['Клавіатурний спринт','key-sprint'], ['Симулятор збірки ПК','hardware'],
  ['Спіймай світлячка','fireflies'], ['Фермер Бот Плюс','farmbot-plus'], ['Основи Python','python'],
  ['Клавіатурний пазл','keyboard-numbers'], ['Перші букви','first-letters']
];
const illustrations = new Map([
  ...picks, ['Мишачі перегони','mouse-race'], ['Полювання на медуз','jellyfish-net'],
  ['Тиць! Перші клавіші','tyts'], ['Рятівники Світла','svitlo'],
  ['Захисники Неба','key-ppo'], ['Клавіо','klavio'],
  ['Швидкісні вікна','windows'], ['Права чи Ліва?','mouse-buttons'],
  ['Чарівний лабіринт','maze'], ['Справжній Друк','truetyper'],
  ['Гарячі клавіші','hotkeys'], ['Веселі адреси','urls'],
  ['Володар комбінацій','keymaster'], ['Дані та інформація','data-info'],
  ['Шукаємо в Інтернеті','search-engine'], ['Симулятор налаштування ПК','software'],
  ['Онлайн-дошка','doshka'], ['Друкарик','drukaryk'],
  ['Піксель','pixel'], ['Пензлик','penslyk'],
  ['Пензлик Плюс','penslyk-plus'], ['Друпензлик','drupenslyk'],
  ['Комірник','komirnyk'], ['Блок-схемчик','flowchart-wizard'],
  ['Редактор блок-схем','flowchart-designer'], ['Бітовий конвертер','bit-converter'],
  ['Паперові алгоритми: Залізниця','paper-train'], ['Паперові алгоритми: Автомобіль','paper-car'],
  ['Паперові алгоритми: Равлик','paper-snail'], ['Паперовий Планшет','paper-tablet'],
  ['Паперовий Ноутбук','paper-laptop'], ['Піксель Арт','paper-pixel'],
  ['services/offline_activities/pdfs/Cesar_Cipher_Disk_UA.pdf','cipher-disk'],
  ['Обчислювальне мислення','ct-intro'], ['Алгоритми для дітей','ct-algorithm'],
  ['Абстракція для дітей','ct-abstraction'], ['Виявлення шаблонів','ct-patterns'],
  ['Декомпозиція для дітей','ct-decomposition'], ['services/quizes/ct_quiz/index.html','ct-quiz'],
  ['Перші алгоритми з Равликом','ravlyk-go'], ['Програмування з Равликом','ravlyk-code'],
  ['Посібник з програмування Равлика','ravlyk-manual'], ['Фермер Бот','farmbot'],
  ['Що таке змінні','variables'], ['Що таке типи даних','data-types'],
  ['Шукай правильно!','safe-search'],
  ['Кібербезпека для дітей','cyber-kids'],
  ['Криптографія для дітей','crypto-kids'],
  ['services/security_and_safety/caesar_cipher/caesar_encrypt.html','caesar-lock'],
  ['Розшифрування шифру Цезаря','caesar-open'],
  ['Перевіряй інформацію!','fact-check'],
  ['ЕЛІЗА. Перший чат-бот','eliza'],
  ['Штучний інтелект','ai-kids'],
  ['Привіт, ШІ!','hello-ai'],
  ['ШІ-марафон 2026','ai-marathon'],
  ['Гра з Равликом','ravlyk-game'],
  ['Диво-Пазл','photo-puzzle'],
  ['Магічний квадрат','magic-square'],
  ['Математичні головоломки','math-quiz'],
  ['Танграм','tangram'],
  ['Факт чи думка','fact-opinion'],
  ['Змійка','snake'],
  ['Теніс','tennis'],
  ['Морський бій','sea-battle'],
  ['Космічні загарбники','space-invaders'],
  ['Руйнівник блоків','bricks'],
  ['Неонова хвиля','neon-wave'],
  ['Місія: Порятунок сервера','server'],
  ['Пікселізатор','pixelate'],
  ['Розпізнавач облич','face-detect'],
  ['Фейс ту смайл','face-smile'],
  ['School Screen Tools — розширення для браузера','screen-tools'],
  ['Авторські інновації від вчителів','edexpo'],
  ['micro:bit для вчителів та учнів','microbit'],
  ['Інструменти для вчителя інформатики','teacher-tools'],
  ['Освітні застосунки для дітей','kids-apps'],
  ['Освітні сервіси Ed-Info (Григорій Громко)','ed-info'],
  ['Колекція завдань із сортування','sorting']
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
  service.illustration = illustrations.get(service.link) ?? illustrations.get(service.name);
  const image = service.illustration ? 'hub/assets/' + service.illustration + '.webp' : service.image;
  if (!fs.existsSync(file(image))) throw Error('Missing service image: ' + image);
}
// Found by search only. The catalog and its counters do not include them.
const projects = [
  {name:'ОС «Віконце»', link:'https://os.itnauka.org/', illustration:'hero',
    aliases:'операційна система',
    description:'Навчальний робочий стіл у браузері. Малюй, набирай текст і працюй із файлами.'},
  ...projectGroups.flatMap(g => (g.id === 'teachers' ? teacherProjects : g.items).map(p => ({name:p.name, link:p.url,
    illustration:p.image.replace(/^assets\//, ''), description:p.description, aliases:[g.title, p.author].filter(Boolean).join(' ')})))
].map(p => ({...p, aliases:p.aliases || '', project:true}));
write('hub/search-data.js', 'const hubServices = ' + JSON.stringify(all) +
  ';\nconst hubProjects = ' + JSON.stringify(projects) + ';\n');
const urls = [];
// Old bookmarks and the «Назад» links of the services use /#category. The redirect
// runs before the page is drawn. Without a match the page opens as usual.
const homeHead = `<script>
(() => {
  const id = location.hash.slice(1);
  if (${JSON.stringify(categories.map(c => c.id))}.includes(id)) location.replace('catalog/' + id + '/');
})();
</script>
<script type="application/ld+json">
${JSON.stringify({
    '@context': 'https://schema.org', '@type': 'WebSite', name: 'Комп’ютерна наука з паном Артемом', url: site,
    description: 'Інтерактивні освітні сервіси з інформатики, програмування, кібербезпеки та цифрової грамотності для дітей та школярів.',
    inLanguage: 'uk-UA',
    publisher: {'@type': 'Organization', name: 'Комп’ютерна наука з паном Артемом',
      logo: {'@type': 'ImageObject', url: site + 'images/4.webp'}}
  }, null, 2)}
</script>`;
const catalog = {id:'all',name:'Усі сервіси',services:all};
// Not a category: it has its own list and an empty grid for search results.
const teachersPage = {id:'teachers', name:'Проєкти інших учителів', services:[]};
pages.teachers = {
  title: 'Проєкти інших учителів інформатики',
  intro: 'Ці сайти й програми зробили українські вчителі. Багато з них придумано для власних уроків, але користуватися може кожен.'
};
const external = (url, content, attrs = '') => `<a${attrs} href="${esc(url)}" target="_blank" rel="noopener">${content}</a>`;
const teacherCard = ({author, label: topic, projects: [main, ...others]}) => `<article class="teacher${others.length ? ' has-more' : ''}">
    ${external(main.url, `<img loading="lazy" src="../hub/${esc(main.image)}" alt=""><h3>${esc(main.name)}</h3>`, ' class="teacher-main"')}
    <div class="teacher-about">${author || topic ? `<p class="teacher-author">${esc(topic || author)}</p>` : ''}<p>${esc(main.description)}</p></div>
    ${others.length ? `<ul>${others.map(p => `<li>${external(p.url, esc(p.name))}<p>${esc(p.description)}</p></li>`).join('\n    ')}</ul>` : ''}
  </article>`;
const teacherNav = `<nav class="group-nav teacher-nav" data-default-only aria-label="Розділи сторінки">${teacherSections.map(s => `<a href="#${s.id}">${esc(s.title)}</a>`).join('')}</nav>`;
const suggest = `<article class="teacher teacher-suggest" data-default-only><h3>Теж зробили щось для уроків?</h3><p>Надішліть посилання, щоб ми могли додати ваш проєкт сюди.</p>
    ${external('https://docs.google.com/forms/d/e/1FAIpQLSeZNsozzdWUrndISWPtDpGBMYDOIDfIR7AEPrWRyFmQCohU8w/viewform', 'Запропонувати проєкт', ' class="show-all"')}</article>`;
const teacherList = teacherSections.map(s => `<section id="${s.id}" class="teacher-section" data-default-only aria-labelledby="${s.id}-title">
  <h2 id="${s.id}-title">${esc(s.title)}</h2><p class="intro">${esc(s.intro)}</p>
  <div class="teacher-list">${s.authors.map(teacherCard).join('\n')}</div>
</section>`).join('\n') + suggest;
for (const category of [null, catalog, teachersPage, ...categories]) {
  const id = category?.id || '';
  const listing = category === catalog;
  const isTeachers = category === teachersPage;
  const root = listing || isTeachers ? '../' : category ? '../../' : './';
  const dir = listing ? 'catalog/' : isTeachers ? 'teachers/' : category ? 'catalog/' + id + '/' : '';
  const heading = category ? 'h1' : 'h2';
  const services = category ? category.services : featured;
  const intro = listing ? `У каталозі ${all.length} сервісів. Знайдіть вправу за назвою, класом або темою.` : category ? pages[id].intro : 'Інтерактивні освітні сервіси з інформатики, програмування, кібербезпеки та цифрової грамотності для дітей та школярів від пана Артема.';
  const nav = item => `<a href="${root}catalog/${item.id}/" data-category="${item.id}"${item.id === id ? ' aria-current="page"' : ''}>${categoryIcons[item.id]}${esc(item.name)}<small>${item.services.length}</small></a>`;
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
  ${isTeachers ? teacherNav + teacherList : ''}
  ${category ? '' : `<a href="catalog/" data-default-only class="show-all">Переглянути всі сервіси (${all.length}) →</a>`}
  <p id="empty" role="status" hidden>Нічого не знайдено. Спробуйте іншу назву або виберіть усі класи.</p>`;
  const values = {
    ROOT: root, ID: id, BRAND: category ? 'span' : 'h1', SUPPORT: esc(SUPPORT_PROJECT_CARD.link), CANONICAL: site + dir, DESCRIPTION: esc(intro),
    TITLE: category ? esc(pages[id]?.title || category.name) + ' | Пан Артем' : 'Комп’ютерна наука з паном Артемом | Освітні ІТ-сервіси для дітей',
    HEAD: category ? '' : homeHead,
    TEACHERS: isTeachers ? 'aria-current="page"' : '',
    CURRENT: listing ? 'aria-current="page"' : '',
    SEARCH: `<script defer src="${root}hub/search.js"></script>\n<script defer src="${root}hub/cards.js"></script>\n<script defer src="${root}hub/search-data.js"></script>`,
    SIDEBAR: categories.map(nav).join('\n'), CONTENT: content,
    HERO: category ? '' : hero.replace('{{COUNT}}', all.length),
    HOME: category ? '' : home
  };
  urls.push(values.CANONICAL);
  write(dir + 'index.html', template.replace(/{{(\w+)}}/g, (full, key) => values[key] ?? full));
}
// Pages outside the catalog that search engines already know.
const otherPages = [
  'support',
  'vartovi/',
  'games/river_crossing',
  'games/river_crossing_pro',
  'games/goroh',
  'games/neon_wave/',
  'services/digital_literacy/typing_skills/key_start/',
  'services/quizes/abc_sort',
  'services/quizes/infosort',
  'services/quizes/sort'
];
// The hosting redirects index.html and .html, so the map lists the final addresses.
const finalUrl = link => site + link.replace(/(^|\/)index\.html$/, '$1').replace(/\.html$/, '');
for (const page of otherPages) {
  if (![page + 'index.html', page + '.html'].some(name => fs.existsSync(file(name)))) throw Error('Missing page: ' + page);
}
urls.push(...new Set([...all.map(s => s.link).filter(link => !/^https?:/.test(link)), ...otherPages].map(finalUrl)));
write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(url => '  <url><loc>' + url + '</loc></url>').join('\n')}
</urlset>\n`);
console.log(`${categories.length + 3} pages, ${urls.length} sitemap addresses, ${all.length} distinct services`);
