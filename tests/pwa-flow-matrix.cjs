// Ordinary native-import interleavings with synthetic held photo-open callbacks.
// Uses the optional Playwright/CHROMIUM_PATH setup documented in README.md.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const root=path.resolve(path.join(__dirname,'..'));
const server=http.createServer((request,response)=>{
 if(new URL(request.url,'http://localhost').pathname.endsWith('/delivery-key.json')){response.statusCode=403;return response.end();}
 const target=path.resolve(root,decodeURIComponent(new URL(request.url,'http://localhost').pathname.slice(1))||'index.html');
 if(!target.startsWith(root+path.sep)){response.statusCode=403;return response.end();}
 try{response.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png'})[path.extname(target)]||'application/octet-stream');response.end(fs.readFileSync(target));}catch{response.statusCode=404;response.end();}
});
(async()=>{await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
 try{
 browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
 const results=[];
 for(const width of [280,320,390])for(const textScale of [1,2]){
 const context=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block'});await context.route('https://**',route=>route.abort());
 const page=await context.newPage();let rejectDelete=false;page.on('dialog',dialog=>rejectDelete?dialog.dismiss():dialog.accept());await page.goto('http://127.0.0.1:'+server.address().port+'/');await page.waitForFunction(()=>document.querySelector('#appVersion').textContent!=='—');await context.setOffline(true);
 const initialNameSize=await page.locator('#entryForm [name=name]').evaluate(el=>parseFloat(getComputedStyle(el).fontSize));
 if(textScale===2)await page.evaluate(()=>{function scale(rules){for(const rule of rules){if(rule.cssRules)scale(rule.cssRules);if(rule.style){const value=rule.style.getPropertyValue('font-size');if(/^\d+(?:\.\d+)?px$/.test(value))rule.style.setProperty('font-size',(parseFloat(value)*2)+'px',rule.style.getPropertyPriority('font-size'));}}}for(const sheet of document.styleSheets)scale(sheet.cssRules);});
 assert.equal(await page.locator('#entryForm [name=name]').evaluate(el=>parseFloat(getComputedStyle(el).fontSize)),initialNameSize*textScale,'controlled form text size');
 const layout=async label=>page.evaluate(label=>({label,width:innerWidth,scroll:document.documentElement.scrollWidth,overflow:[...document.querySelectorAll('button,input:not([type=hidden]),select,textarea')].filter(el=>el.getClientRects().length&&(!el.closest('.modal')||!el.closest('.modal').classList.contains('hidden'))).filter(el=>{const r=el.getBoundingClientRect();return r.left< -1||r.right>innerWidth+1;}).map(el=>el.id||el.name||el.textContent.trim()).slice(0,10)}),label);
 const layouts=[await layout('home')];await require('./helpers/keyboard.cjs')(page);
 await page.locator('#addBtn').click();await page.locator('#entryForm [name=name]').fill('Synthetic saved bottle');layouts.push(await layout('entry'));await page.locator('#entryForm [type=submit]').click();await page.waitForFunction(()=>document.querySelector('#entryModal').getAttribute('aria-hidden')==='true');
 await page.locator('#searchInput').fill('Synthetic saved');assert.equal(await page.locator('.card').count(),1);await page.locator('.card .card-main').click();await page.locator('#entryForm [name=name]').fill('Synthetic quota draft');
 await page.evaluate(()=>{window.failPrimary=true;const set=Storage.prototype.setItem;Storage.prototype.setItem=function(key,value){if(window.failPrimary&&key==='cellar.bottles.v1')throw Error('Synthetic quota');return set.call(this,key,value);};});await page.locator('#entryForm [type=submit]').click();await page.waitForFunction(()=>document.querySelector('#toast').textContent.includes('Could not save locally'));await page.waitForFunction(()=>!document.querySelector('#entryForm [type=submit]').disabled);assert.equal(await page.locator('#entryForm [name=name]').inputValue(),'Synthetic quota draft');assert.equal(await page.locator('#entryModal').getAttribute('aria-hidden'),'false');
 await page.evaluate(()=>window.failPrimary=false);await page.locator('#entryForm [type=submit]').click();await page.waitForFunction(()=>document.querySelector('#entryModal').getAttribute('aria-hidden')==='true');await page.locator('#searchInput').fill('');await page.locator('.card .card-main').click();rejectDelete=true;await page.locator('#deleteBtn').click();rejectDelete=false;assert.equal(await page.locator('#entryModal').getAttribute('aria-hidden'),'false');await page.locator('#entryForm [name=name]').fill('Synthetic unsaved discard');await page.keyboard.press('Escape');assert.equal(await page.evaluate(()=>CellarInboxCore.readCollection(localStorage).bottles[0].name),'Synthetic quota draft');
 await page.locator('#settingsBtn').click();layouts.push(await layout('settings'));await page.keyboard.press('Escape');await page.locator('#notesBtn').click();await page.locator('#notesArea').fill('Synthetic note');layouts.push(await layout('notes'));await page.keyboard.press('Escape');assert.equal(await page.evaluate(()=>localStorage.getItem('cellar.notes.v1')),'Synthetic note');
 for(const value of layouts){assert.ok(value.scroll<=width,value.label+' page overflow');assert.deepEqual(value.overflow,[],value.label+' control overflow');}
 results.push({width,textScale,primaryActions:true,quotaDraftRetry:true,deleteCancel:true,escapeLeavesSavedData:true,keyboard:true,layouts});await context.close();}
 console.log(JSON.stringify({passed:true,controlledTextFixture:true,osDynamicType:false,browserZoom:false,results}));
 }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});
