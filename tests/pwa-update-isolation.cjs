// Isolated synthetic same-origin browser regression; no production requests or data.
// PLAYWRIGHT_MODULE=/path/to/playwright CHROMIUM_PATH=/path/to/chromium node tests/pwa-update-isolation.cjs
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.join(__dirname,'..');let revision=1,failUpdate=false;
const siblingWorker=`self.addEventListener('install',e=>e.waitUntil(caches.open('sibling-v1').then(c=>c.addAll(['./','./index.html'])).then(()=>self.skipWaiting())));self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));self.addEventListener('fetch',e=>e.respondWith(caches.match(e.request).then(c=>c||fetch(e.request))));`;
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost');res.setHeader('Cache-Control','no-store');
 if(url.pathname.startsWith('/sibling/')){res.setHeader('Content-Type',url.pathname.endsWith('sw.js')?'text/javascript':'text/html');return res.end(url.pathname.endsWith('sw.js')?siblingWorker:'<!doctype html><title>Sibling</title><h1>Sibling offline shell</h1><script>navigator.serviceWorker.register("sw.js")</script>');}
 if(!url.pathname.startsWith('/wine/')){res.statusCode=404;return res.end();}
 const relative=decodeURIComponent(url.pathname.slice(6))||'index.html';
 const target=path.resolve(root,relative);if(!target.startsWith(root+path.sep)){res.statusCode=403;return res.end();}
 if(relative==='sw.js'&&failUpdate){res.statusCode=503;return res.end('synthetic update outage');}
 try{let content=fs.readFileSync(target);const ext=path.extname(target);res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png'})[ext]||'application/octet-stream');if(relative==='sw.js'&&revision===1)content=content.toString().replace('cellar-v24','cellar-v23');res.end(content);}catch{res.statusCode=404;res.end();}
});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
 try{const context=await browser.newContext({viewport:{width:390,height:844}});await context.route('https://**',r=>r.abort());const sibling=await context.newPage(),wine=await context.newPage();
 for(const [page,name] of [[sibling,'sibling'],[wine,'wine']]){console.log('opening',name);page.on('console',m=>console.log(name,m.type(),m.text()));page.on('pageerror',e=>console.log(name,'pageerror',e.message));await page.goto(origin+'/'+name+'/',{timeout:15000,polling:100});console.log('loaded',name);await page.waitForFunction(async()=>{const r=await navigator.serviceWorker.getRegistration();return r?.active?.state==='activated';},null,{timeout:15000,polling:100});await page.reload();await page.waitForFunction(()=>!!navigator.serviceWorker.controller,null,{timeout:15000,polling:100});}
 await wine.evaluate(()=>{localStorage.setItem('cellar.notes.v1','synthetic note');});
 const snapshot=()=>wine.evaluate(async()=>({scopes:(await navigator.serviceWorker.getRegistrations()).map(r=>r.scope).sort(),caches:(await caches.keys()).sort(),note:localStorage.getItem('cellar.notes.v1')}));
 const before=await snapshot();assert.equal(before.scopes.length,2);assert.ok(before.caches.includes('cellar-v23'));assert.ok(before.caches.includes('sibling-v1'));
 assert.ok(await wine.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
 failUpdate=true;await context.setOffline(true);await wine.reload();await sibling.reload();assert.equal(await sibling.locator('h1').textContent(),'Sibling offline shell');
 wine.on('dialog',d=>d.accept());await wine.locator('#settingsBtn').click();await wine.locator('#updateBtn').click();await wine.waitForFunction(()=>document.querySelector('#toast').textContent.includes('Update failed'));
 const failed=await snapshot();assert.deepEqual(failed,before);await sibling.reload();assert.equal(await sibling.locator('h1').textContent(),'Sibling offline shell');
 await context.setOffline(false);failUpdate=false;revision=2;await Promise.all([wine.waitForURL(/_v=/),wine.locator('#updateBtn').click()]);await wine.waitForFunction(async()=>!!(await caches.keys()).includes('cellar-v24'));
 const updated=await snapshot();assert.deepEqual(updated.scopes,before.scopes);assert.ok(updated.caches.includes('sibling-v1'));assert.equal(updated.note,'synthetic note');
 await context.setOffline(true);await wine.reload();await sibling.reload();assert.equal(await sibling.locator('h1').textContent(),'Sibling offline shell');assert.equal(await wine.evaluate(()=>localStorage.getItem('cellar.notes.v1')),'synthetic note');assert.equal(await wine.locator('#settingsBtn').count(),1);
 console.log(JSON.stringify({passed:true,viewport:'390x844',before,failed,updated,offlineBeforeAndAfter:true}));await context.close();
 }finally{await browser.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
