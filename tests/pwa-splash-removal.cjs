// Ordinary native-import interleavings with synthetic held photo-open callbacks.
// Uses the optional Playwright/CHROMIUM_PATH setup documented in README.md.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(path.join(__dirname,'..'));
const server=http.createServer((request,response)=>{
 if(new URL(request.url,'http://localhost').pathname.endsWith('/delivery-key.json')){response.statusCode=403;return response.end();}
 const target=path.resolve(root,decodeURIComponent(new URL(request.url,'http://localhost').pathname.slice(1))||'index.html');
 if(!target.startsWith(root+path.sep)){response.statusCode=403;return response.end();}
 try{response.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png'})[path.extname(target)]||'application/octet-stream');response.end(fs.readFileSync(target));}catch{response.statusCode=404;response.end();}
});
const deny=http.createServer((req,res)=>{let target;try{target=new URL(req.url);}catch{}if(target&&target.protocol==='http:'&&['127.0.0.1','localhost'].includes(target.hostname)&&Number(target.port)===server.address()?.port&&['GET','HEAD'].includes(req.method)){const local=http.request({hostname:'127.0.0.1',port:server.address().port,path:target.pathname+target.search,method:req.method,headers:{...req.headers,host:'127.0.0.1:'+server.address().port}},up=>{res.writeHead(up.statusCode,up.headers);up.pipe(res);});local.on('error',()=>{res.writeHead(502);res.end();});req.pipe(local);return;}res.writeHead(403);res.end();});deny.on('connect',(req,socket)=>socket.end('HTTP/1.1 403 Forbidden\r\n\r\n'));
(async () => {
  await Promise.all([new Promise(resolve => server.listen(0, '127.0.0.1', resolve)),new Promise(resolve => deny.listen(0, '127.0.0.1', resolve))]);
  let browser;
  try {
    browser = await chromium.launch({headless: true, proxy: {server: 'http://127.0.0.1:'+deny.address().port,bypass:'127.0.0.1,localhost'}, ...(process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {})});
    const expectedVersion = require('../package.json').version, results = [];
    for (const installed of [true, false]) {
      const context = await browser.newContext({viewport: {width: 390, height: 844}, reducedMotion: 'reduce'});
      await context.route('https://**', route => route.abort());
      await context.addInitScript(installed => {
        Object.defineProperty(navigator, 'standalone', {configurable: true, value: installed});
        window.observedSeasonalSplash = false;
        new MutationObserver(records => {
          for (const record of records) for (const node of record.addedNodes) {
            if (node.nodeType === 1 && (node.id === 'seasonal-splash' || node.querySelector('#seasonal-splash'))) window.observedSeasonalSplash = true;
          }
        }).observe(document, {childList: true, subtree: true});
        if (!localStorage.getItem('cellar.bottles.v1')) localStorage.setItem('cellar.bottles.v1', JSON.stringify([{id: 'splash-fixture', name: 'Synthetic saved wine', category: 'wine', type: 'Red', createdAt: 1, updatedAt: 2}]));
        if (!localStorage.getItem('cellar.notes.v1')) localStorage.setItem('cellar.notes.v1', 'Synthetic saved notes');
      }, installed);
      const page = await context.newPage(), errors = []; page.on('pageerror', error => errors.push(error.message)); page.on('dialog', dialog => dialog.accept());
      await page.goto('http://127.0.0.1:' + server.address().port + '/');
      await page.waitForFunction(version => document.querySelector('#appVersion')?.textContent === version, expectedVersion);
      const noSplash = async () => {
        assert.equal(await page.evaluate(() => window.observedSeasonalSplash), false, 'no seasonal overlay even during initial document construction');
        assert.equal(await page.locator('#seasonal-splash,#seasonal-splash-script,#seasonal-splash-styles').count(), 0);
        assert.equal(await page.title(), 'Cellar'); assert.equal(await page.locator('.brand h1').textContent(), 'Cellar');
      };
      await noSplash(); await require('./helpers/keyboard.cjs')(page);
      if(await page.locator('#detailModal').isVisible()&&!(await page.locator('#entryModal').isVisible()))await page.locator('#detailModal [data-close]').last().click();await page.locator('#addBtn').click(); await page.locator('#entryForm [name=name]').fill('Synthetic immediate entry');
      await page.locator('#entryForm [type=submit]').click(); await page.waitForFunction(() => document.querySelector('#entryModal').getAttribute('aria-hidden') === 'true');
      const data = () => page.evaluate(() => ({collection: localStorage.getItem('cellar.bottles.v1'), notes: localStorage.getItem('cellar.notes.v1')}));
      const saved = await data(); assert.equal(JSON.parse(saved.collection).length, 2); assert.equal(saved.notes, 'Synthetic saved notes');
      async function workerReady() {
        const end = Date.now() + 15000; let ready = false;
        do {ready = await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.active?.state === 'activated'); if (ready === true) break; await new Promise(resolve => setTimeout(resolve, 100));} while (Date.now() < end);
        assert.equal(ready, true); assert.equal(await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.active?.state === 'activated'), true);
      }
      await workerReady(); await page.reload(); await noSplash(); assert.deepEqual(await data(), saved);
      await context.setOffline(true); await page.reload(); await noSplash(); assert.deepEqual(await data(), saved); await require('./helpers/keyboard.cjs')(page);
      assert.deepEqual(errors, []); results.push({installedSignal: installed, directStartup: true, noOverlayObserved: true, immediateSave: true, keyboard: true, workerActivated: true, offlineReload: true, savedDataPreserved: true});
      await context.close();
    }
    console.log(JSON.stringify({passed: true, app: 'Cellar', version: expectedVersion, simulatedInstalledSignalOnly: true, results}));
  } finally {if (browser) await browser.close(); await Promise.all([new Promise(resolve => server.close(resolve)),new Promise(resolve => deny.close(resolve))]);}
})().catch(error => {console.error(error); process.exitCode = 1;});
