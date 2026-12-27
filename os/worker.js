/* Віконце на os.itnauka.org — окремий Cloudflare Worker (див. ../wrangler.os.toml, OS-DEPLOYMENT.md).
   Віконце лежить у папці /os/, але на піддомені має відкриватися з кореня: os.itnauka.org/.
   Програми сайту (Друкарик, тренажери, ігри) Віконце відкриває у вікнах за адресами /tools/…,
   /services/…, /games/…, /kids/… — їх пропускаємо як є, щоб вони були на тому самому домені
   (X-Frame-Options: SAMEORIGIN дозволяє iframe лише зі свого домену). Усе інше — файли з /os/. */

const SITE_PREFIXES = [
  '/tools/', '/games/', '/kids/', '/_shell/', '/images/', '/fonts/',
  '/services/digital_literacy/', '/services/ai/pryvitshi/',
  '/services/security_and_safety/cybersecurity_for_kids/',
  '/services/security_and_safety/cryptography_for_kids/',
  '/services/security_and_safety/critical_thinking_for_kids/',
  '/services/security_and_safety/search_engine/',
];

const HOST = 'os.itnauka.org';
const LEGACY_HOST = 'itnauka.org';
const CSP = "script-src 'self' https://static.cloudflareinsights.com; object-src 'none'; base-uri 'none'; frame-src 'self' https://ravlyk.org https://blockly.games; frame-ancestors 'self'";
const LEGACY_ASSET = /^\/os\/(?:audio\/|css\/|js\/|(?:apple-touch-icon\.png|favicon\.(?:ico|svg)|icon-(?:192|512)\.png|site\.webmanifest)$)/;

function withHeaders(response, url, osPage = false) {
  const result = new Response(response.body, response);
  if (url.protocol === 'https:' && url.hostname === HOST) {
    result.headers.set('Strict-Transport-Security', 'max-age=86400');
  }
  if (osPage && result.headers.get('Content-Type')?.includes('text/html')) {
    result.headers.set('Content-Security-Policy', CSP);
  }
  return result;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (url.hostname === LEGACY_HOST && (path === '/os' || path.startsWith('/os/'))) {
      if (path === '/os/' && url.searchParams.get('recover') === '1') {
        const response = withHeaders(await env.ASSETS.fetch(request), url, true);
        response.headers.set('Cache-Control', 'no-store');
        return response;
      }
      if (LEGACY_ASSET.test(path)) return env.ASSETS.fetch(request);
      const to = new URL(url);
      to.protocol = 'https:';
      to.hostname = HOST;
      to.port = '';
      to.pathname = path === '/os/index.html' ? '/' : path.slice(3) || '/';
      return Response.redirect(to, 301);
    }

    if ((url.hostname === HOST && url.protocol === 'http:') || url.hostname === 'www.' + HOST) {
      const to = new URL(url);
      to.protocol = 'https:';
      to.hostname = HOST;
      to.port = '';
      return Response.redirect(to, 301);
    }

    // Старі або випадкові адреси з /os/ ведемо на корінь піддомену, щоб не було двох копій
    if (path === '/os' || path.startsWith('/os/')) {
      url.pathname = path.slice(3) || '/';
      return withHeaders(Response.redirect(url, 301), url);
    }
    if (path === '/index.html') {
      url.pathname = '/';
      return withHeaders(Response.redirect(url, 301), url);
    }

    const osPage = !SITE_PREFIXES.some((prefix) => path.startsWith(prefix));
    const target = new URL(url);
    if (osPage) target.pathname = '/os' + path;
    const res = await env.ASSETS.fetch(new Request(target, request));

    // Перенаправлення від сховища файлів (напр. /os/css → /os/css/) перекладаємо назад без /os
    const loc = res.headers.get('Location');
    if (osPage && [301, 302, 303, 307, 308].includes(res.status) && loc) {
      const to = new URL(loc, target);
      if (to.pathname.startsWith('/os/') || to.pathname === '/os') {
        const external = new URL(url);
        external.pathname = to.pathname.slice(3) || '/';
        external.search = to.search;
        return withHeaders(Response.redirect(external, res.status), url);
      }
    }
    if (res.status === 404 && ['GET', 'HEAD'].includes(request.method) && (request.headers.get('Accept')?.includes('text/html') || !/\.[^/]+$/.test(path))) {
      const page = await env.ASSETS.fetch(new Request(new URL('/os/404', url), { method: request.method }));
      if (page.ok) return withHeaders(new Response(page.body, { status: 404, headers: page.headers }), url, true);
    }
    return withHeaders(res, url, osPage);
  },
};
