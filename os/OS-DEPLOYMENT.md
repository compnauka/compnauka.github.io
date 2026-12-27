# Публікація os.itnauka.org

Віконце розгортається як окремий Cloudflare Worker `itnauka-os` (конфігурація — `wrangler.os.toml`
у корені репозиторію). `wrangler.toml` основного сайту не використовується для цього розгортання.

## Повторне розгортання

Із кореня репозиторію:

```powershell
npx wrangler deploy --config wrangler.os.toml --strict
```

Вхід у Cloudflare — `npx wrangler login`, якщо сесія завершилася. Секретів у репозиторії немає.
DNS і сертифікати для `os.itnauka.org` та `www.os.itnauka.org` керуються Cloudflare Custom Domains.
Маршрути `itnauka.org/os` і `itnauka.org/os/*` потребують проксійованого в Cloudflare запису `itnauka.org`.

Важливо: завжди вказуйте `--config wrangler.os.toml`. Без цього параметра команда розгорне основний сайт.

## Як це влаштовано

- Файли Worker'а — увесь репозиторій (з урахуванням кореневого `.assetsignore`), бо Віконце відкриває
  у вікнах програми сайту: `/tools/…`, `/services/digital_literacy/…`, `/games/…`, `/kids/…`.
  Вони мають бути на тому самому домені: заголовок `X-Frame-Options: SAMEORIGIN` не дозволяє
  вбудовувати сторінки з itnauka.org в інший піддомен.
- `os/worker.js` пропускає ці папки, `/_shell/`, `/images/`, `/fonts/`, книгу «Привіт, ШІ!» та окремі уроки й тренажери з `/services/security_and_safety/`. Усі інші адреси віддає з `/os/`, зокрема ІТ Енциклопедію за адресою `/wiki/`.
  Тому Віконце відкривається з кореня `os.itnauka.org/`, а решта сайту через цей домен недоступна
  (`/data.js`, `/index.html` основного сайту → 404 або перенаправлення на Віконце).
- Посилання на старі сторінки `https://itnauka.org/os/…` перенаправляються на відповідний шлях піддомену (301). Виняток `https://itnauka.org/os/?recover=1` відкриває робоче місце старої адреси для експорту ZIP. Файли сценаріїв, стилів, озвучення та значків, потрібні для експорту, лишаються доступними зі старого домену.
- Worker переводить `http://os.itnauka.org` і `www.os.itnauka.org` на HTTPS піддомену. HTTPS-відповіді канонічного хоста містять `Strict-Transport-Security: max-age=86400`. Для довшого HSTS спочатку перевірте маршрути та сертифікати. Налаштування Cloudflare Always Use HTTPS діє на всю зону. Для «Віконця» достатньо перенаправлення його хоста або аналогічного правила з умовою за хостом.
- Розгортається поточний стан робочої папки, зокрема незакомічені зміни в програмах сайту.

## Перевірка після публікації

- `http://os.itnauka.org/` і `https://www.os.itnauka.org/` повертають 301 на `https://os.itnauka.org/`.
- `https://itnauka.org/os/wiki/?lang=en` повертає 301 на `https://os.itnauka.org/wiki/?lang=en`. `https://itnauka.org/os/?recover=1` відкривається зі старого домену. Перевірте завантаження ZIP зі старого профілю та відновлення на піддомені.
- `https://os.itnauka.org/wiki/` показує статті напряму і з Браузера. `https://os.itnauka.org/tools/drukaryk/` відкриває програму з основного сайту на тому самому домені.
- `https://os.itnauka.org/does-not-exist` повертає зрозумілу сторінку зі статусом 404. `https://os.itnauka.org/data.js` повертає 404.

Розгорнута версія (03.12.2026): `e3c18eb0-71a8-477b-a07c-ad577bcbec26`.
