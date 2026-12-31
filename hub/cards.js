// Same markup for static cards and global search, rendered by _hub/build.cjs and in the browser.
const HubCards = (() => {
const esc = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;');

const icon = (d, size = 18) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" aria-hidden="true"><path d="${d}"/></svg>`;
const copy = icon('M10 13a5 5 0 0 0 7 .5l3-3a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7-.5l-3 3a5 5 0 0 0 7 7l2-2');
const qr = icon('M3 3h6v6H3zM15 3h6v6h-6zM3 15h6v6H3zM14 14h3v3h-3zM21 14v3M14 21h3M21 21h-.1');

const label = tag => esc(tag.replace(/(\d)-(\d)/, '$1–$2'));
function card(s, root) {
  const url = link => esc(/^https?:/.test(link) ? link : root + link);
  const illustration = s.illustration;
  const image = illustration ? root + 'hub/assets/' + illustration + (/\.\w+$/.test(illustration) ? '' : '.webp') : url(s.image);
  const attrs = (link, target) => `href="${url(link)}" target="${target === '_self' ? '_self' : '_blank'}" rel="noopener"`;
  const name = esc(s.name);
  const primary = attrs(s.link, s.linkTarget);
  const tags = s.tags || [];
  return `<article class="card"${s.project ? ' data-project' : ''} data-aliases="${esc(s.aliases)}" data-tags="${esc(JSON.stringify(tags))}">
    <a class="card-link" ${primary}><img loading="lazy" src="${image}" alt=""><h3>${name}</h3></a>
    <p class="card-description">${esc(s.description || '')}</p>
    <div class="tags">${tags.map(t => `<button type="button" class="tag" data-tag="${esc(t)}">${label(t)}</button>`).join('')}</div>
    <div class="card-actions">
      <a class="open" ${primary} aria-label="Відкрити «${name}»">${esc(s.primaryLabel || 'Відкрити')}</a>
      ${s.secondLink ? `<a class="secondary" ${attrs(s.secondLink, s.secondLinkTarget)}>${esc(s.secondLabel || 'Докладніше')}</a>` : ''}
      <button type="button" data-action="copy" title="Копіювати посилання" aria-label="Копіювати посилання на «${name}»">${copy}</button>
      <button type="button" data-action="qr" title="Показати QR-код" aria-label="QR-код для «${name}»">${qr}</button>
    </div>
  </article>`;
}


return {card, label, icon, esc};
})();
if (typeof module !== 'undefined') module.exports = HubCards;
