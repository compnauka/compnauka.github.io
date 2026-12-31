/* Run after build.cjs with Playwright installed. Optional SCREENSHOTS directory. */
const {chromium}=require('playwright');
const {start,resolve}=require('./serve.cjs');
const fs=require('node:fs'),assert=require('node:assert/strict');
const out=process.env.SCREENSHOTS;
const {CATEGORIES,SUPPORT_PROJECT_CARD}=require('node:vm').runInNewContext(
 fs.readFileSync(__dirname+'/../data.js','utf8')+'\n;({CATEGORIES,SUPPORT_PROJECT_CARD})'
);
(async()=>{
 const {url}=await start();
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try{
  const page=await browser.newPage();
  page.setDefaultTimeout(4500);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  for(const width of [1920,1440,1360,1359,390,320,1080,768]){
   await page.setViewportSize({width,height:width>1000?940:844});
   await page.goto(url);
   await page.evaluate(()=>document.fonts.ready);
   assert.equal(await page.evaluate(()=>document.body.scrollWidth),width);
   const launch=page.getByRole('button',{name:'Запустити «Віконце»'});
   assert.equal(await launch.count(),1);
   assert.ok(await launch.evaluate(button=>button.offsetHeight>=44 &&
     button.form.action==='https://os.itnauka.org/' && button.form.target==='_blank'));
   assert.equal(await page.locator('.side-os').isVisible(),width>1060);
   const colors=await page.locator('#grid .card:visible').first().evaluate(card=>
    ['.open','.tag'].map(s=>getComputedStyle(card.querySelector(s)).backgroundColor));
   assert.notEqual(colors[0],colors[1]);
   assert.doesNotMatch(await page.locator('body').innerText(),/\p{L}'\p{L}/u);
   assert.equal(await page.locator('.hero').evaluate(el=>getComputedStyle(el).backgroundImage),'none');
   assert.equal(await page.locator('.home-link').evaluate(el=>getComputedStyle(el).boxShadow),'none');
   assert.equal(await page.locator('#support > svg').count(),1);
   assert.ok(await page.locator('.grade:visible').evaluateAll(items=>items.every(item=>item.offsetHeight>=44)));
   assert.ok(await page.locator('#grid .card:visible h3').evaluateAll(items=>
    items.every(item=>parseFloat(getComputedStyle(item).fontSize)>=18)));
   assert.equal(await page.locator('#grid .card:visible').count(),width>=1360?8:6);
   const columns=await page.locator('#grid').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length);
   assert.equal(columns,width>=1360?4:width>800?3:width>540?2:1);
   for(const name of ['Facebook','Instagram','TikTok','LinkedIn']){
    assert.ok(await page.getByRole('link',{name,exact:true}).locator('svg').isVisible());
   }
   const issues=await page.evaluate(async()=>{
    const errors=[];
    const images=[...document.querySelectorAll('.hero img,.grid img')];
    await Promise.all(images.map(async img=>{
     img.loading='eager';
     await img.decode();
     if(img.src.includes('/assets/') && getComputedStyle(img).objectFit!=='contain')errors.push(img.src);
    }));
    const bounds=document.querySelector('main').getBoundingClientRect();
    for(const section of document.querySelectorAll('#projects,#teachers,#support')){
     if(Math.abs(section.offsetWidth-document.querySelector('.layout').offsetWidth)>1 ||
        section.getBoundingClientRect().right>bounds.right+1)errors.push(section.id);
    }
    return errors;
   });
   assert.deepEqual(issues,[]);
   if(out)await page.screenshot({path:out+'/'+width+'.png',fullPage:width===1440});
  }
  for (const height of [940,768,540]) {
   await page.setViewportSize({width:1366,height});
   await page.goto(new URL('catalog/',url).href);
   await page.evaluate(()=>document.fonts.ready);
   assert.deepEqual(await page.locator('#grid .card').evaluateAll(cards=>cards.filter(card=>{
    const actions=card.querySelector('.card-actions');
    return card.scrollWidth>card.clientWidth || actions.scrollHeight>44;
   }).map(card=>card.querySelector('h3').textContent)),[]);
   await page.waitForFunction(()=>{
    const menu=document.querySelector('#sidebar');
    return (getComputedStyle(menu).position==='sticky') ===
      (menu.offsetHeight+document.querySelector('header').offsetHeight+32<=innerHeight);
   });
   assert.equal(await page.locator('#sidebar').evaluate(el=>getComputedStyle(el).overflowY),'visible');
   await page.locator('#sidebar .support').scrollIntoViewIfNeeded();
   assert.ok(await page.locator('#sidebar .support').evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight));
  }
  for(const width of [320,390,540]){
   await page.setViewportSize({width,height:844});
   await page.goto(url);
   await page.evaluate(()=>document.fonts.ready);
   assert.ok(await page.locator('#grid .card-link img').first().evaluate(img=>img.offsetWidth>240));
   await page.click('.hero .launch');
   await page.waitForURL('**/catalog/');
   await page.evaluate(()=>document.fonts.ready);
   assert.deepEqual(await page.locator('#grid .card').evaluateAll(cards=>cards.filter(card=>{
    const img=card.querySelector('img'), actions=card.querySelector('.card-actions');
    return img.offsetWidth>140 || card.scrollWidth>card.clientWidth ||
      img.getBoundingClientRect().bottom>actions.getBoundingClientRect().top ||
      actions.querySelector('button').offsetWidth<44 || actions.querySelector('.open').offsetHeight<44 ||
      [...card.querySelectorAll('.tag')].some(tag=>tag.offsetHeight<32);
   }).map(card=>card.querySelector('h3').textContent)),[]);
  }
  await page.setViewportSize({width:390,height:844});
  await page.goto(url);
  // Find a beginner's exercise using only the class filter, then return to the selection.
  await page.locator('.grade[data-grade]:not([data-grade=""])').first().click();
  const exercise=page.locator('#grid .card:visible').filter({hasText:'Перші букви'});
  await page.waitForSelector('body.searching');
  assert.equal(await exercise.count(),1);
  assert.equal(await exercise.locator('.open').getAttribute('href'),await exercise.locator('.card-link').getAttribute('href'));
  await page.locator('.grade[data-grade=""]').click();
  await page.waitForSelector('.hero:visible');
  await page.click('#menuToggle');
  assert.equal(await page.locator('#sidebar').evaluate(el=>getComputedStyle(el).overflowY),'auto');
  await page.click('[data-category=programming]');
  await page.waitForURL('**/catalog/programming/');
  await page.fill('#search','мишка');
  assert.ok(await page.locator('#grid .card:visible').count());
  await page.locator('[data-action=qr]:visible').first().click();
  await page.waitForSelector('#qrPreview img:visible');
  assert.match(await page.textContent('#qrText'),/^https:\/\/itnauka.org\//);
  await page.click('#qrPreview');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.click('#themeToggle');
  const unique=new Set();
  const categoryImages=new Map();
  for(const category of CATEGORIES){
   await page.goto(url+'#'+category.id);
   await page.waitForURL('**/catalog/'+category.id+'/');
   const expected=Array.from(category.services).filter(s=>s.link!==SUPPORT_PROJECT_CARD.link)
    .map(s=>new URL(s.link,url).href);
   expected.forEach(x=>unique.add(x));
   // Groups may change the order of the cards, but never the set.
   assert.deepEqual((await page.locator('#grid .card-link').evaluateAll(nodes=>nodes.map(a=>a.href))).sort(),[...expected].sort());
   assert.equal(await page.locator('h1').count(),1);
   assert.ok(await page.locator('#sidebar [aria-current]').evaluate(link=>{
    const style=getComputedStyle(link);
    return style.boxShadow==='none' && style.backgroundImage==='none' &&
     style.borderInlineStartWidth==='0px' && getComputedStyle(link.querySelector('svg')).color===style.color;
   }));
   const cards=await page.locator('#grid .card-link').evaluateAll(links=>links.map(link=>{
    const img=link.querySelector('img');
    return [link.href,img.src,img.getBoundingClientRect().width];
   }));
   for(const [href,src,width] of cards){
    assert.ok(width>0,href);
    if(categoryImages.has(href))assert.equal(src,categoryImages.get(href),href);
    categoryImages.set(href,src);
   }
   assert.equal(await page.evaluate(()=>document.body.scrollWidth),390);
   if(out && category.id==='ai')await page.screenshot({path:out+'/ai.png'});
  }
  await page.goto(url+'?all=1');
  await page.waitForURL('**/catalog/');
  assert.equal(await page.locator('#sidebar [aria-current]').textContent(),'Усі сервіси');
  assert.equal(await page.locator('#grid .card:visible').count(),unique.size);
  assert.deepEqual(await page.locator('#grid .card-link').evaluateAll(nodes=>nodes.map(a=>a.href)),[...unique]);
  const illustrations=await page.locator('#grid .card-link img').evaluateAll(images=>Promise.all(images.map(async img=>{
   img.loading='eager';
   await img.decode();
   return [img.closest('a').href,img.src,img.naturalWidth,img.naturalHeight,getComputedStyle(img).objectFit];
  })));
  for(const [href,src,width,height,fit] of illustrations){
   assert.equal(src,categoryImages.get(href),href);
   assert.equal(width*9,height*16,src);
   assert.equal(fit,'contain',src);
  }
  const teachers=JSON.parse(fs.readFileSync(__dirname+'/teachers.json','utf8')).flatMap(s=>s.authors);
  for(const width of [320,390,768,1080,1440]){
   await page.setViewportSize({width,height:844});
   await page.goto(url);
   await page.locator('#teachers .show-all').click();
   await page.waitForURL('**/teachers/');
   await page.evaluate(()=>document.fonts.ready);
   assert.equal(await page.evaluate(()=>document.body.scrollWidth),width);
   assert.equal(await page.locator('h1').count(),1);
   assert.equal(await page.locator('.teacher-main,.teacher li a').count(),teachers.flatMap(t=>t.projects).length);
   assert.equal(await page.locator('#empty').isVisible(),false);
   assert.equal(await page.locator('.teacher-nav a:visible').count(),3);
   await page.locator('.teacher-main img').evaluateAll(images=>Promise.all(images.map(img=>{img.loading='eager';return img.decode();})));
   if(out)await page.screenshot({path:out+'/teachers-'+width+'.png',fullPage:true});
  }
  await page.fill('#search','Мізюк');
  assert.equal(await page.locator('#grid .card:visible').count(),teachers.find(t=>t.author==='Олександр Мізюк').projects.length);
  assert.equal(await page.locator('.teacher-section:visible').count(),0);
  await page.fill('#search','');
  assert.equal(await page.locator('.teacher-section:visible').count(),3);
  assert.equal(await page.locator('#empty').isVisible(),false);
  await page.setViewportSize({width:390,height:844});
  await page.goto(new URL('catalog/',url).href);
  const hits=page.locator('#grid .card:visible h3');
  await page.fill('#search','Клавіо');
  assert.deepEqual(await hits.allTextContents(),['Клавіо']);
  await page.fill('#search','операційна система');
  assert.equal(await hits.first().textContent(),'ОС «Віконце»');
  await page.fill('#search','Python');
  assert.ok(await page.locator('#grid .card:visible').count());
  await page.fill('#search','');
  assert.equal(await page.locator('#grid .card:visible').count(),unique.size);
  const files=await page.evaluate(()=>[...document.querySelectorAll('a,img')].map(x=>x.href||x.src).filter(u=>u?.startsWith(location.origin)));
  assert.deepEqual(files.filter(x=>{const r=resolve(new URL(x).pathname);return !r.file&&!r.redirect}),[]);
  await page.goto(new URL('services/digital_literacy/typing_skills/klavio/index.html',url).href);
  await page.click('#theme-toggle');
  await page.evaluate(()=>document.activeElement.dispatchEvent(
   new KeyboardEvent('keydown',{key:'м',code:'KeyV',bubbles:true})));
  assert.equal(await page.locator('.try__done').textContent(),'м');
  await page.focus('#theme-toggle');
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'theme-toggle');
  assert.deepEqual(errors,[]);
  console.log('OK: '+CATEGORIES.length+' categories, '+unique.size+' unique services');
 }finally{await browser.close();}
 process.exit();
})().catch(error=>{console.error(error);process.exit(1)});
