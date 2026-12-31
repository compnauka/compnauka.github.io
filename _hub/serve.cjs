// Local copy of the hosting rules: node _hub/serve.cjs, then open the printed address.
// Cloudflare hides index.html and .html, so /a/index.html goes to /a/ and /b.html to /b.
const http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const base = path.join(__dirname, '..');
const types = {html:'text/html; charset=utf-8', js:'text/javascript', mjs:'text/javascript', css:'text/css', svg:'image/svg+xml',
  json:'application/json', webmanifest:'application/manifest+json', webp:'image/webp', png:'image/png', jpg:'image/jpeg',
  ico:'image/x-icon', ttf:'font/ttf', woff2:'font/woff2', xml:'application/xml', pdf:'application/pdf'};
const isFile = f => fs.existsSync(f) && fs.statSync(f).isFile();
// Returns {file}, {redirect} or {} for a missing page.
function resolve(pathname) {
  const name = decodeURIComponent(pathname);
  const at = p => path.join(base, p);
  if (!at(name).startsWith(base) || name.startsWith('/_hub/')) return {};
  if (name.endsWith('/index.html') && isFile(at(name))) return {redirect: name.slice(0, -10)};
  if (name.endsWith('.html') && isFile(at(name))) return {redirect: name.slice(0, -5)};
  if (name.endsWith('/')) return isFile(at(name + 'index.html')) ? {file: at(name + 'index.html')} : {};
  if (isFile(at(name))) return {file: at(name)};
  if (isFile(at(name + '.html'))) return {file: at(name + '.html')};
  if (isFile(at(name + '/index.html'))) return {redirect: name + '/'};
  return {};
}
function start(port = 0) {
  const server = http.createServer((request, response) => {
    const url = new URL(request.url, 'http://localhost');
    const {file, redirect} = resolve(url.pathname);
    if (redirect) return response.writeHead(307, {location: encodeURI(redirect) + url.search}).end();
    const found = file || path.join(base, '404.html');
    response.writeHead(file ? 200 : 404, {'content-type': types[path.extname(found).slice(1)] || 'application/octet-stream'});
    fs.createReadStream(found).pipe(response);
  });
  return new Promise(done => server.listen(port, '127.0.0.1', () =>
    done({server, url: `http://127.0.0.1:${server.address().port}/`})));
}
module.exports = {start, resolve};
if (require.main === module) start(Number(process.env.PORT) || 8754).then(({url}) => console.log(url));
