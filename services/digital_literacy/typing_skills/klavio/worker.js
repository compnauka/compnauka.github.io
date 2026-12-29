/* Перенаправляє стару адресу Клавіо на itnauka.org на klavio.itnauka.org (див. wrangler.klavio.toml).
   Самі сторінки піддомену Cloudflare віддає як статичні файли, без цього скрипту. */
const HOST = "klavio.itnauka.org";
const LEGACY_PATH = "/services/digital_literacy/typing_skills/klavio";

export default {
  fetch(request, env) {
    const url = new URL(request.url);
    const { pathname } = url;
    if (url.hostname !== HOST && (pathname === LEGACY_PATH || pathname.startsWith(LEGACY_PATH + "/"))) {
      const path = pathname.slice(LEGACY_PATH.length).replace(/\/index\.html$/, "/") || "/";
      return Response.redirect("https://" + HOST + path + url.search, 301);
    }
    return env.ASSETS.fetch(request);
  }
};
