/* =========================================================================
   site-shell.js — спільний хедер + футер для сервісів itnauka.org
   --------------------------------------------------------------------------
   Підключення в будь-якому сервісі (два рядки в <head> або перед </body>):
       <script src="/_shell/site-shell.js" defer></script>
   site-shell.css підвантажується автоматично.

   Налаштування через data-атрибути на тезі <script> (усі необов'язкові):
       data-back   — куди веде кнопка «Назад» (типово "/")
       data-brand  — підпис бренду (типово "Комп’ютерна наука")
       data-title  — назва сервісу (показується як хлібна крихта: Бренд › Назва)
       data-no-footer — наявність атрибута вимикає вставку футера (напр. для повноекранних ігор)
       data-light  — сторінка не має темної теми: шапка світла, без перемикача
   ========================================================================= */

/* Прибирання застарілих cookie Google Analytics.
   GA4 і Plausible прибрані з сайту, але кукі _ga / _ga_* лишилися в браузерах
   постійних відвідувачів і живуть до двох років. Вони вже мертві — читати їх
   нема кому, — та для дитячого сайту зайвих слідів Google краще не лишати.
   Кукі виставлені на весь домен, тож достатньо одного спрацювання на будь-якій
   сторінці. Той самий блок продубльовано в /hub/app.js (головна й каталог), бо спільного
   скрипта на всіх сторінках сайту немає. */
(function dropLegacyAnalyticsCookies() {
    'use strict';

    var stale = document.cookie.split(';')
        .map(function (pair) { return pair.split('=')[0].trim(); })
        .filter(function (name) { return /^_ga(_|$)/.test(name) || name === '_gid' || /^_gat/.test(name); });
    if (!stale.length) return;

    // GA пише кукі на батьківський домен, тому пробуємо всі варіанти Domain:
    // без атрибута, поточний хост і кожен його батьківський домен із крапкою.
    var host = location.hostname;
    var parts = host.split('.');
    var domains = [null, host];
    for (var i = 0; i < parts.length - 1; i++) domains.push('.' + parts.slice(i).join('.'));

    stale.forEach(function (name) {
        domains.forEach(function (domain) {
            document.cookie = name + '=; Max-Age=0; Path=/' + (domain ? '; Domain=' + domain : '');
        });
    });
})();

(function () {
    'use strict';

    var script = document.currentScript;
    var cfg = {
        back: (script && script.dataset.back) || '/',
        brand: (script && script.dataset.brand) || 'Комп’ютерна наука',
        title: (script && script.dataset.title) || '',
        noFooter: !!(script && script.hasAttribute('data-no-footer')),
        light: !!(script && script.hasAttribute('data-light'))
    };

    // Базовий шлях до папки _shell (щоб коректно знайти CSS незалежно від глибини).
    var base = '/_shell/';
    if (script && script.src) {
        base = script.src.replace(/site-shell\.js.*$/, '');
    }

    // --- Підключити стилі shell-а (один раз) ---
    if (!document.querySelector('link[data-ss-css]')) {
        var link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = base + 'site-shell.css';
        link.setAttribute('data-ss-css', '');
        document.head.appendChild(link);
    }

    // Іконки вбудовані, тож сторонніх бібліотек і запитів обгортка не потребує.
    function svg(cls, body, box) {
        return '<svg class="' + cls + '" viewBox="0 0 ' + (box || '24 24') + '" aria-hidden="true">' + body + '</svg>';
    }

    var SOCIALS = [
        { href: 'https://www.facebook.com/panaptem', label: 'Facebook', icon: '<path d="M14 22v-9h3.1l.5-3.6H14V7c0-1.1.4-1.9 2-1.9h1.9V2a23 23 0 0 0-3-.2c-3.2 0-5.1 1.9-5.1 5.3v2.3H6.5V13h3.3v9Z"/>' },
        { href: 'https://instagram.com/pan_aptem', label: 'Instagram', icon: '<g stroke="currentColor" stroke-width="2" fill="none"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4.25"/></g><circle cx="17.5" cy="6.6" r="1.2"/>' },
        { href: 'https://www.tiktok.com/@pan_aptem', label: 'TikTok', icon: '<path d="M13 2h3.5a5 5 0 0 0 5 5v3.6a8.6 8.6 0 0 1-5-1.6v6.5A6.6 6.6 0 1 1 11 9v3.7a3 3 0 1 0 2 2.8Z"/>' },
        { href: 'https://www.linkedin.com/in/artemkysliakov/', label: 'LinkedIn', icon: '<circle cx="4.7" cy="4.7" r="2.2"/><path d="M2.8 8.6h3.8V21H2.8zm6.4 0h3.7v1.7a4.2 4.2 0 0 1 3.9-2c3.8 0 4.6 2.5 4.6 5.8V21h-3.9v-6.2c0-1.5 0-3.3-2.1-3.3S13 13.1 13 14.7V21H9.2Z"/>' }
    ];

    // Екранування значень конфігу (data-back/brand/title) перед вставкою в innerHTML
    function esc(s) {
        return String(s).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    function buildHeader() {
        var header = document.createElement('header');
        header.className = 'ss-header' + (cfg.light ? ' ss-light' : '');
        header.innerHTML =
            '<div class="ss-header-left">' +
                '<a class="ss-back" href="' + esc(cfg.back) + '" aria-label="Назад до сервісів">' +
                    svg('', '<path d="M19 12H5M11 6l-6 6 6 6"/>') + '<span>Назад</span>' +
                '</a>' +
                '<a class="ss-brand" href="/" aria-label="Комп’ютерна наука — на головну">' +
                    svg('ss-brand-icon', '<rect x="1" y="1" width="46" height="46" rx="14" fill="#245fd4"/>' +
                        '<path d="M12 14l10 10-10 10M25 34h11" stroke="white" stroke-width="4"/>', '48 48') +
                    '<span class="ss-brand-text">' + esc(cfg.brand) + '</span>' +
                '</a>' +
                (cfg.title
                    ? '<span class="ss-sep" aria-hidden="true">›</span>' +
                      '<span class="ss-title">' + esc(cfg.title) + '</span>'
                    : '') +
            '</div>' +
            (cfg.light ? '' :
                '<button class="ss-theme-toggle" type="button" title="Темна тема" aria-label="Темна тема" aria-pressed="false">' +
                    svg('ss-moon', '<path d="M21 13A9 9 0 0 1 11 3a9 9 0 1 0 10 10Z"/>') +
                    svg('ss-sun', '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1"/>') +
                '</button>');
        return header;
    }

    function buildFooter() {
        var footer = document.createElement('footer');
        footer.className = 'ss-footer' + (cfg.light ? ' ss-light' : '');
        var socials = SOCIALS.map(function (s) {
            return '<a class="ss-social" href="' + s.href + '" target="_blank" rel="noopener" ' +
                'title="' + s.label + '" aria-label="' + s.label + '">' + svg('', s.icon) + '</a>';
        }).join('');
        footer.innerHTML =
            '<div><strong class="ss-footer-name">Комп’ютерна наука з паном Артемом</strong>' +
            '<p class="ss-footer-copy">Створюю ігри й інструменти для уроків інформатики.</p></div>' +
            '<div class="ss-footer-links"><div class="ss-footer-socials">' + socials + '</div>' +
            '<a class="ss-support" href="/support.html">Підтримати</a></div>';
        return footer;
    }

    // Сховище може бути недоступне (приватний режим, заборонені кукі).
    function savedTheme() {
        try { return localStorage.getItem('theme'); } catch (e) { return null; }
    }

    function initTheme(toggleBtn) {
        function apply(dark) {
            document.body.classList.toggle('dark-mode', dark);
            toggleBtn.setAttribute('aria-pressed', String(dark));
        }
        apply(savedTheme() === 'dark');
        toggleBtn.addEventListener('click', function () {
            var dark = !document.body.classList.contains('dark-mode');
            apply(dark);
            try { localStorage.setItem('theme', dark ? 'dark' : 'light'); } catch (e) { /* тема діє до перезавантаження */ }
        });
    }

    function mount() {
        if (document.querySelector('.ss-header')) return; // вже змонтовано
        var header = buildHeader();
        document.body.insertBefore(header, document.body.firstChild);
        if (!cfg.noFooter) {
            document.body.appendChild(buildFooter());
        }
        if (!cfg.light) initTheme(header.querySelector('.ss-theme-toggle'));
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', mount);
    } else {
        mount();
    }
})();
