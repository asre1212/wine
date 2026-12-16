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
 const context=await browser.newContext({viewport:{width:390,height:844}});
 const requests=[],errors=[];await context.route('https://**',r=>r.abort());
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>requests.push(r.url()));
 await page.goto('http://127.0.0.1:'+server.address().port+'/');
 await page.waitForFunction(()=>navigator.serviceWorker.controller);
 await page.locator('#addBtn').click();
 async function editor(){
  assert.equal(await page.locator('#voice-record, #voice-load, .tasting-panel').count(),0);
  assert.equal(await page.locator('#entryModal .sheet-header [data-close]').count(),1);
  assert.equal(await page.locator('[name=notes]').isVisible(),true);
  assert.equal(await page.locator('.rating-field').isVisible(),true);
 }
 await editor();await page.locator('[name=name]').fill('Synthetic preserved bottle');await page.locator('[name=rating]').fill('4.75');await page.locator('[name=notes]').fill('Saved personal note.');await page.locator('#entryForm [type=submit]').click();
 await page.waitForFunction(()=>document.querySelector('#entryModal').getAttribute('aria-hidden')==='true');
 // Attach a historical source as it would arrive from a prior backup.
 await page.evaluate(()=>{const records=JSON.parse(localStorage.getItem('cellar.bottles.v1'));records[0].tastingSources=[{title:'Saved source',url:'https://example.test/source',summary:'Saved personal note.'}];localStorage.setItem('cellar.bottles.v1',JSON.stringify(records));});
 await page.reload();await page.locator('.card').first().click();await editor();
 assert.equal(await page.locator('[name=notes]').inputValue(),'Saved personal note.');assert.equal(await page.locator('[name=rating]').inputValue(),'4.75');assert.equal(await page.locator('#tasting-saved-sources a').textContent(),'Notes source: Saved source');
 await page.locator('[name=name]').fill('Synthetic edited bottle');await page.locator('#entryForm [type=submit]').click();await page.waitForFunction(()=>document.querySelector('#entryModal').getAttribute('aria-hidden')==='true');
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('cellar.bottles.v1'))[0]);assert.equal(saved.notes,'Saved personal note.');assert.equal(saved.tastingSources.length,1);assert.equal(saved.rating,4.75);
 await context.setOffline(true);await page.reload();await page.locator('.card').first().click();await editor();assert.equal(await page.locator('[name=notes]').inputValue(),'Saved personal note.');await page.locator('#entryModal .sheet-header [data-close]').click();assert.equal(await page.locator('#entryModal').getAttribute('aria-hidden'),'true');
 assert.deepEqual(errors,[]);assert.equal(requests.some(url=>/huggingface|r\.jina\.ai|voice-worker|transformers|tasting\.js/.test(url)),false);
 console.log('PASS: real Add/Edit entry point, saved notes/rating/source, close control, offline reload, no removed integration requests (390x844).');
 await context.close();
 }finally{if(browser)await browser.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
