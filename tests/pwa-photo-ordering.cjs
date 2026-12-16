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
(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch({headless: true, ...(process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {})});
    const context = await browser.newContext({viewport: {width: 390, height: 844}, serviceWorkers: 'block'});
    await context.route('https://**', route => route.abort());
    const page = await context.newPage(); page.on('dialog', dialog => dialog.accept());
    await page.goto('http://127.0.0.1:' + server.address().port + '/');
    await page.waitForFunction(() => document.querySelector('#appVersion').textContent !== '—');
    await context.setOffline(true);
    const images = await page.evaluate(() => ['red', 'blue', 'green'].map(color => {
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = 2;
      const ctx = canvas.getContext('2d'); ctx.fillStyle = color; ctx.fillRect(0, 0, 2, 2);
      return canvas.toDataURL('image/png');
    }));
    if(await page.locator('#detailModal').isVisible()&&!(await page.locator('#entryModal').isVisible()))await page.locator('#detailModal [data-close]').last().click();await page.locator('#settingsBtn').click();
    await page.locator('#importInput').setInputFiles({name: 'synthetic.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({bottles: [
      {id: 'a', name: 'Synthetic A', category: 'wine', type: 'Red', photo: images[0]},
      {id: 'b', name: 'Synthetic B', category: 'wine', type: 'White', photo: images[2]}
    ]}))});
    await page.waitForFunction(() => document.querySelector('#toast').textContent.startsWith('Imported '));
    await page.locator('#settingsModal .sheet-header [data-close]').click();
    if(await page.locator('#detailModal').isVisible()&&!(await page.locator('#entryModal').isVisible()))await page.locator('#detailModal [data-close]').last().click();await page.locator('.card[data-id="a"] .card-main').click();if(await page.locator('#detailEditBtn').isVisible())await page.locator('#detailEditBtn').click();
    await page.waitForFunction(() => document.querySelector('#photoPreview img').src.startsWith('data:image/'));
    const original = await page.locator('#photoPreview img').getAttribute('src');
    const before = await page.evaluate(() => localStorage.getItem('cellar.bottles.v1'));
    // Hold only the Image decode callbacks used by the real processPhoto path.
    await page.evaluate(() => {
      const Image = window.Image; window.pendingDecodes = [];
      window.Image = function(...args) {
        const image = new Image(...args);
        for (const type of ['load', 'error']) Object.defineProperty(image, 'on' + type, {
          configurable: true, set(handler) {image.addEventListener(type, event => window.pendingDecodes.push({type, run: () => handler.call(image, event)}));}
        });
        return image;
      };
    });
    async function pick(color, count) {
      await page.locator('#photoLibraryInput').setInputFiles({name: color === 'bad' ? 'unreadable.png' : 'synthetic.png', mimeType: 'image/png', buffer: color === 'bad' ? Buffer.from('synthetic unreadable image') : Buffer.from(images[color].split(',')[1], 'base64')});
      await page.waitForFunction(count => window.pendingDecodes.length === count, count);
    }
    async function release(index) {await page.evaluate(index => {window.pendingDecodes[index].run(); return new Promise(resolve => setTimeout(resolve, 0));}, index);}
    const mode = process.argv[2] || '--latest';
    let edited = 'a', expected;
    if (mode === '--remove') {
      await pick(1, 1); await page.locator('#removePhotoBtn').click();
      assert.equal(await page.locator('#entryForm [type=submit]').isEnabled(), true, 'Remove cancels pending processing and allows saving removal');
      assert.equal(await page.locator('#photoPreview').isVisible(), false); expected = '';
    } else if (mode === '--switch') {
      await pick(1, 1); await page.keyboard.press('Escape');
      if(await page.locator('#detailModal').isVisible()&&!(await page.locator('#entryModal').isVisible()))await page.locator('#detailModal [data-close]').last().click();await page.locator('.card[data-id="b"] .card-main').click();if(await page.locator('#detailEditBtn').isVisible())await page.locator('#detailEditBtn').click();
      await page.waitForFunction(() => document.querySelector('#photoPreview img').src.startsWith('data:image/'));
      expected = await page.locator('#photoPreview img').getAttribute('src'); edited = 'b';
      assert.equal(await page.locator('#entryForm [type=submit]').isEnabled(), true, 'new editor is not blocked by abandoned processing');
      await release(0); assert.equal(await page.locator('#photoPreview img').getAttribute('src'), expected, 'abandoned A processing cannot replace B photo');
    } else if (mode === '--error') {
      await pick('bad', 1); await pick(1, 2); await release(0);
      assert.equal(await page.locator('#entryForm [type=submit]').isEnabled(), false, 'stale error cannot enable Save while newer processing is pending');
      assert.equal(await page.locator('#toast').textContent(), 'Optimizing picture…');
      await release(1); expected = await page.locator('#photoPreview img').getAttribute('src');
      await pick('bad', 3); await release(2);
      assert.match(await page.locator('#toast').textContent(), /Could not open picture/);
      assert.equal(await page.locator('#entryForm [type=submit]').isEnabled(), true);
      assert.equal(await page.locator('#photoPreview img').getAttribute('src'), expected, 'current failure retains last ready draft');
    } else if (mode === '--gate') {
      await pick(1, 1); await pick(2, 2); await release(0);
      assert.equal(await page.locator('#entryForm [type=submit]').isEnabled(), false, 'old success cannot enable Save before latest pick is ready');
      assert.equal(await page.locator('#photoPreview img').getAttribute('src'), original);
      await release(1); expected = await page.locator('#photoPreview img').getAttribute('src');
    } else {
      await pick(1, 1); await pick(2, 2); await release(1);
      expected = await page.locator('#photoPreview img').getAttribute('src');
      assert.notEqual(expected, original); await release(0);
      assert.equal(await page.locator('#photoPreview img').getAttribute('src'), expected, 'late old pick cannot undo latest ready pick');
    }
    assert.equal(await page.evaluate(() => localStorage.getItem('cellar.bottles.v1')), before, 'processing and cancellation do not write the collection');
    await page.locator('#entryForm [name=name]').fill('Synthetic ' + edited + ' edited');
    await page.locator('#entryForm [type=submit]').click();
    await page.waitForFunction(() => document.querySelector('#entryModal').getAttribute('aria-hidden') === 'true');
    if (mode === '--remove') {
      await release(0);
      assert.equal(await page.locator('#entryModal').getAttribute('aria-hidden'), 'true', 'abandoned processing stays cancelled after removal is saved');
    }
    const rows = await page.evaluate(() => CellarInboxCore.readCollection(localStorage).bottles);
    assert.equal(rows.length, 2);
    const saved = rows.find(row => row.id === edited), untouched = rows.find(row => row.id !== edited);
    assert.equal(untouched.name, edited === 'a' ? 'Synthetic B' : 'Synthetic A');
    if (!expected) assert.equal(saved.photoId, '');
    if(await page.locator('#detailModal').isVisible()&&!(await page.locator('#entryModal').isVisible()))await page.locator('#detailModal [data-close]').last().click();await page.locator('#settingsBtn').click();
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#exportPhotosBtn').click()]);
    const stream = await download.createReadStream(), chunks = []; for await (const chunk of stream) chunks.push(chunk);
    const pictures = JSON.parse(Buffer.concat(chunks).toString()).photos;
    if (expected) assert.equal(pictures[saved.photoId], expected, 'durable saved image matches the surviving choice');
    assert.equal(pictures[untouched.photoId], edited === 'a' ? images[2] : images[0]);
    console.log(JSON.stringify({passed: true, mode, actualDecodeAndUI: true, noPreSaveCollectionWrites: true, savedChoiceVerified: true, otherBottleAndPhotoKept: true}));
    await context.close();
  } finally {
    if (browser) await browser.close(); await new Promise(resolve => server.close(resolve));
  }
})().catch(error => {console.error(error); process.exitCode = 1;});
