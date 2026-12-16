// Exercise the real static entry point at an iPhone-sized viewport, using synthetic data.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const server=http.createServer((req,res)=>{
 const name=decodeURIComponent(new URL(req.url,'http://localhost').pathname).replace(/^\//,'')||'index.html';
 const file=path.resolve(root,name);
 if(!file.startsWith(root+path.sep)||name==='delivery-key.json'){res.writeHead(403);return res.end();}
 try{res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.css':'text/css','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png'})[path.extname(file)]||'application/octet-stream');res.end(fs.readFileSync(file));}catch{res.writeHead(404);res.end();}
});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
 try{
 browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
 for(const width of [320,390]){
 const context=await browser.newContext({viewport:{width,height:844}});
 const requests=[],errors=[];await context.route('https://**',r=>r.abort());
 const page=await context.newPage();page.on('dialog',d=>d.accept());page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>requests.push(r.url()));
 await page.goto('http://127.0.0.1:'+server.address().port+'/');
 await page.waitForFunction(()=>navigator.serviceWorker.controller);
 if(await page.locator('#detailModal').isVisible()&&!(await page.locator('#entryModal').isVisible()))await page.locator('#detailModal [data-close]').last().click();await page.locator('#addBtn').click();
 async function editor(){
  assert.equal(await page.locator('#voice-record, #voice-load, .tasting-panel, #voice-open, #voice-panel, #entryForm [name=yearBought], #entryForm [name=yearDrank]').count(),0);
  assert.equal(await page.locator('#entryModal .sheet-header [data-close]').count(),1);
  assert.equal(await page.locator('[name=notes]').isVisible(),true);
  assert.equal(await page.locator('.rating-field').isVisible(),true);
  assert.equal(await page.locator('[name=price]').isVisible(),true);assert.equal(await page.locator('[name=priceYear]').isVisible(),true);assert.equal(await page.locator('.photo-field').isVisible(),true);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 }
 await editor();await page.locator('[name=name]').fill('Synthetic preserved bottle');await page.locator('[name=rating]').fill('4.75');await page.locator('[name=notes]').fill('Saved personal note.');await page.locator('#entryForm [type=submit]').click();
 await page.waitForFunction(()=>document.querySelector('#entryModal').getAttribute('aria-hidden')==='true');
 // Attach a historical source as it would arrive from a prior backup.
 await page.evaluate(()=>{const records=JSON.parse(localStorage.getItem('cellar.bottles.v1'));records[0].yearBought=2021;records[0].yearDrank=2024;CellarVoiceMemory.remember({phrase:'saved phrase',name:'Saved name',type:'Red'});records[0].tastingSources=[{title:'Saved source',url:'https://example.test/source',summary:'Saved personal note.'}];localStorage.setItem('cellar.bottles.v1',JSON.stringify(records));});
 await page.reload();if(await page.locator('#detailModal').isVisible()&&!(await page.locator('#entryModal').isVisible()))await page.locator('#detailModal [data-close]').last().click();await page.locator('.card').first().click();if(await page.locator('#detailEditBtn').isVisible())await page.locator('#detailEditBtn').click();await editor();
 assert.equal(await page.locator('[name=notes]').inputValue(),'Saved personal note.');assert.equal(await page.locator('[name=rating]').inputValue(),'4.75');assert.equal(await page.locator('#tasting-saved-sources a').textContent(),'Notes source: Saved source');
 await page.locator('[name=name]').fill('Synthetic edited bottle');await page.locator('#entryForm [type=submit]').click();await page.waitForFunction(()=>document.querySelector('#entryModal').getAttribute('aria-hidden')==='true');
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('cellar.bottles.v1'))[0]);assert.equal(saved.notes,'Saved personal note.');assert.equal(saved.tastingSources.length,1);assert.equal(saved.rating,4.75);assert.equal(saved.yearBought,2021);assert.equal(saved.yearDrank,2024);
 if(await page.locator('#detailModal').isVisible())await page.locator('#detailModal [data-close]').last().click();if(await page.locator('#detailModal').isVisible()&&!(await page.locator('#entryModal').isVisible()))await page.locator('#detailModal [data-close]').last().click();await page.locator('#settingsBtn').click();const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#exportJsonBtn').click()]);const backup=JSON.parse(fs.readFileSync(await download.path(),'utf8'));assert.equal(backup.bottles[0].yearBought,2021);assert.equal(backup.bottles[0].yearDrank,2024);assert.equal(backup.voiceCorrections.entries[0].name,'Saved name');await page.locator('#settingsModal .sheet-header [data-close]').click();
 await context.setOffline(true);await page.reload();if(await page.locator('#detailModal').isVisible()&&!(await page.locator('#entryModal').isVisible()))await page.locator('#detailModal [data-close]').last().click();await page.locator('.card').first().click();if(await page.locator('#detailEditBtn').isVisible())await page.locator('#detailEditBtn').click();await editor();assert.equal(await page.locator('[name=notes]').inputValue(),'Saved personal note.');await page.locator('#entryModal .sheet-header [data-close]').click();assert.equal(await page.locator('#entryModal').getAttribute('aria-hidden'),'true');
 assert.deepEqual(errors,[]);assert.equal(requests.some(url=>/huggingface|r\.jina\.ai|voice-worker|transformers|tasting\.js/.test(url)),false);
 console.log('PASS: simplified Add/Edit, preserved dates/corrections in edits and export, notes/rating/source, close, offline, no integration requests at '+width+'x844.');
 await context.close();
 }
 }finally{if(browser)await browser.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
