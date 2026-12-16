// Compare sparse/full subgroup tracks through the real app with synthetic data.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),out=process.env.CELLAR_TRACK_SCREENSHOTS;
const server=http.createServer((req,res)=>{
 const name=decodeURIComponent(new URL(req.url,'http://localhost').pathname).slice(1)||'index.html',file=path.resolve(root,name);
 if(!file.startsWith(root+path.sep)||name==='delivery-key.json'){res.writeHead(403);return res.end();}
 try{res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.css':'text/css','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png'})[path.extname(file)]||'application/octet-stream');res.end(fs.readFileSync(file));}catch{res.writeHead(404);res.end();}
});
const records=[];
for(const [category,types] of [['wine',['Chablis','Sauvignon Blanc','Chardonnay']],['sake',['Junmai','Ginjo','Daiginjo']],['liquor',['Bourbon','Gin','Rum']]]){
 for(const [group,count] of [1,2,7].entries())for(let i=0;i<count;i++)records.push({id:category+'-'+group+'-'+i,category,type:category==='wine'?'White':types[group],subtype:category==='wine'?types[group]:'',name:'Synthetic bottle '+(i+1),notes:'Synthetic citrus and mineral note.',rating:4.75-i*.05,price:60,createdAt:i+1,updatedAt:i+1});
}
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
 try{
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
  const context=await browser.newContext({viewport:{width:626,height:890},isMobile:true,hasTouch:true});await context.route('https://**',r=>r.abort());
  await context.addInitScript(data=>{if(!localStorage.getItem('cellar.bottles.v1'))localStorage.setItem('cellar.bottles.v1',JSON.stringify(data));},records);
  const page=await context.newPage(),errors=[];page.on('dialog',d=>d.accept());page.on('pageerror',e=>errors.push(e.message));await page.goto('http://127.0.0.1:'+server.address().port+'/');await page.waitForFunction(()=>navigator.serviceWorker.controller);
  const original=await page.evaluate(()=>localStorage.getItem('cellar.bottles.v1')),results=[];if(out)fs.mkdirSync(out,{recursive:true});
  for(const [width,height,safe] of [[626,890,0],[890,626,0],[890,626,44],[390,844,0],[320,568,0]]){
   await page.setViewportSize({width,height});await page.evaluate(safe=>{document.documentElement.style.setProperty('--safe-left',safe+'px');document.documentElement.style.setProperty('--safe-right',safe+'px');},safe);
   for(const category of ['wine','sake','liquor']){
    await page.locator('.tab[data-cat='+category+']').click();
    const groups=await page.locator('.bottle-grid').evaluateAll(grids=>grids.map(grid=>({count:grid.children.length,columns:getComputedStyle(grid).gridTemplateColumns.split(' ').length,width:grid.firstElementChild.getBoundingClientRect().width,widths:Array.from(grid.children,c=>c.getBoundingClientRect().width),left:grid.firstElementChild.getBoundingClientRect().left,gridLeft:grid.getBoundingClientRect().left,fonts:[getComputedStyle(grid.firstElementChild.querySelector('.card-title')).fontSize,getComputedStyle(grid.firstElementChild.querySelector('.card-notes')).fontSize]})));
    assert.deepEqual(groups.map(g=>g.count).sort((a,b)=>a-b),[1,2,7]);
    for(const group of groups){assert.ok(Math.abs(group.width-groups[0].width)<1,'sparse/full card width '+JSON.stringify({width,height,safe,category,groups}));assert.ok(group.widths.every(w=>Math.abs(w-group.width)<1),'last-row tracks stay fixed');assert.equal(group.left,group.gridLeft,'sparse cards align left');assert.deepEqual(group.fonts,groups[0].fonts);assert.equal(group.columns,groups[0].columns);}
    assert.equal(groups[0].columns,width<608?1:width===626||safe?2:3);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    if(category==='wine'){
     const heading=await page.locator('.wine-type-heading').evaluate(el=>parseFloat(getComputedStyle(el).fontSize)),variety=await page.locator('.wine-style-heading').first().evaluate(el=>parseFloat(getComputedStyle(el).fontSize));assert.equal(heading,width<608?25:22);assert.equal(variety,width<608?13:12);
     results.push({width,height,safe,columns:groups[0].columns,cardWidth:Math.round(groups[0].width*100)/100,heading,variety});
     if(out&&width>=626&&!safe)await page.screenshot({path:path.join(out,width===626?'consistent-portrait.png':'consistent-landscape.png'),fullPage:true,animations:'disabled'});
    }
   }
  }
  await page.locator('.tab[data-cat=wine]').click();
  for(const [width,height] of [[626,890],[890,626],[390,844]]){
   await page.setViewportSize({width,height});await page.evaluate(()=>document.documentElement.style.fontSize='200%');const widths=await page.locator('.bottle-grid .card:first-child').evaluateAll(cards=>cards.map(c=>c.getBoundingClientRect().width));assert.ok(widths.every(w=>Math.abs(w-widths[0])<1));assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);if(await page.locator('#detailModal').isVisible()&&!(await page.locator('#entryModal').isVisible()))await page.locator('#detailModal [data-close]').last().click();await page.locator('.card').first().click();if(await page.locator('#detailEditBtn').isVisible())await page.locator('#detailEditBtn').click();await page.locator('[name=notes]').fill('Unsaved synthetic large-text note');await page.setViewportSize({width:390,height:844});assert.equal(await page.locator('[name=notes]').inputValue(),'Unsaved synthetic large-text note');await page.locator('#entryModal .sheet-header [data-close]').click();if(await page.locator('#detailModal').isVisible())await page.locator('#detailModal [data-close]').last().click();
  }
  assert.equal(await page.evaluate(()=>localStorage.getItem('cellar.bottles.v1')),original);await context.setOffline(true);await page.reload();assert.equal(await page.locator('#appVersion').textContent(),require('../package.json').version);assert.deepEqual(errors,[]);console.log(JSON.stringify({passed:true,results,categories:3,enlargedText:'200%',draftRetained:true,collectionUnchanged:true,offline:true,pageErrors:errors}));await context.close();
 }finally{if(browser)await browser.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
