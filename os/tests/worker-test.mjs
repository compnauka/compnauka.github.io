import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../worker.js';

const html = { 'Content-Type': 'text/html; charset=utf-8' };
const env = { ASSETS: {
  async fetch(request) {
    const url = new URL(request.url);
    const body = request.method === 'HEAD' ? null : url.pathname;
    if (url.pathname === '/os/wiki') return Response.redirect(new URL('/os/wiki/' + url.search, url), 308);
    if (url.pathname === '/os/missing' || url.pathname === '/tools/missing') return new Response(null, { status: 404 });
    if (url.pathname.endsWith('.js')) return new Response(body, { headers: { 'Content-Type': 'text/javascript' } });
    return new Response(body, { headers: html });
  },
} };

const visit = (url, init) => worker.fetch(new Request(url, init), env);

test('redirects HTTP, www and legacy pages to the canonical HTTPS address', async () => {
  for (const address of ['http://os.itnauka.org/wiki/?lang=en', 'https://www.os.itnauka.org/wiki/?lang=en', 'https://itnauka.org/os/wiki/?lang=en']) {
    const response = await visit(address);
    assert.equal(response.status, 301);
    assert.equal(response.headers.get('Location'), 'https://os.itnauka.org/wiki/?lang=en');
  }
});

test('legacy recovery can load the old workspace and its script assets', async () => {
  const response = await visit('https://itnauka.org/os/?recover=1');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.equal(await response.text(), '/os/');
  const script = await visit('https://itnauka.org/os/js/main.js?v=1');
  assert.equal(script.status, 200);
  assert.equal(await script.text(), '/os/js/main.js');
});

test('sets HTTPS and CSP headers on desktop and encyclopedia documents', async () => {
  for (const path of ['/', '/wiki/']) {
    const response = await visit('https://os.itnauka.org' + path);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Strict-Transport-Security'), 'max-age=86400');
    assert.match(response.headers.get('Content-Security-Policy'), /script-src 'self'.*object-src 'none'/);
  }
  const tool = await visit('https://os.itnauka.org/tools/drukaryk/');
  assert.equal(await tool.text(), '/tools/drukaryk/');
  assert.equal(tool.headers.get('Content-Security-Policy'), null);
});

test('keeps asset redirects on the canonical hostname and preserves the query', async () => {
  const response = await visit('https://os.itnauka.org/wiki?lang=en');
  assert.equal(response.status, 308);
  assert.equal(response.headers.get('Location'), 'https://os.itnauka.org/wiki/?lang=en');
});

test('serves the 404 page without changing the status or writing a HEAD body', async () => {
  for (const path of ['/missing', '/tools/missing']) {
    for (const method of ['GET', 'HEAD']) {
      const response = await visit('https://os.itnauka.org' + path, { method });
      assert.equal(response.status, 404);
      assert.equal(response.headers.get('Content-Type'), html['Content-Type']);
      assert.equal(await response.text(), method === 'GET' ? '/os/404' : '');
    }
  }
});
