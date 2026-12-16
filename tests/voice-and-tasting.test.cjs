const test=require('node:test'),assert=require('node:assert/strict');
require('../voice-parser.js');require('../voice-memory.js');
const P=global.CellarVoiceParser,M=global.CellarVoiceMemory;
const data=new Map();global.localStorage={getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v)};
test('typed bottle description fills current form fields and preserves vintage',()=>{
 const p=P.parse('William fever shablis 2022, rating four point seven five, price sixty dollars. Notes crisp and mineral.');
 assert.equal(p.fields.name,'William Fèvre Chablis 2022');assert.equal(p.fields.type,'White');assert.equal(p.fields.subtype,'Chablis');
 assert.equal(p.fields.rating,4.75);assert.equal(p.fields.price,60);assert.equal(p.fields.notes,'crisp and mineral.');
 assert.equal(p.fields.yearBought,undefined);
});
test('common number phrases do not corrupt bottle names',()=>{
 assert.equal(P.parse('Opus One 2018, $350, 4.5/5').fields.name,'Opus One 2018');
 for(const [spoken,n] of [['sixty',60],['six hundred and fifty',650],['one thousand two hundred',1200],['four point seven five',4.75],['four and a half',4.5],['four point seventy five',4.75]])assert.equal(P.numberValue(spoken),n);
 assert.equal(P.parse('Promontory Napa 2018 rating four and a half price one thousand dollars').fields.price,1000);
});
test('all common dictionary names and aliases resolve deterministically',()=>{
 for(const e of P.dictionary())for(const alias of e.aliases)assert.equal(P.normalize(alias).text,e.name,alias);
 assert.equal(P.normalize('Caymusette').text,'Caymusette');
 assert.equal(P.normalize('William Fèvre').text,'William Fèvre');
});
test('status, years, unknowns and conflicting styles require conservative review',()=>{
 assert.deepEqual(P.parse('Promontory 2018 in cellar bought in 2024').fields,{yearBought:2024,cellar:true,wantToTry:false,name:'Promontory 2018',type:'Red',subtype:'Red Blend'});
 assert.equal(P.parse('Chablis 2021 want to try rating five').fields.rating,undefined);
 assert.equal(P.parse('New unknown wine 2022').fields.type,undefined);
 assert.equal(P.parse('Chablis Chardonnay 2022').fields.subtype,'Chablis');
 assert.ok(P.parse('Chablis Pinot Noir').warnings.some(x=>x.includes('Several')));
 assert.equal(P.parse('Chardonnay 2022 price year 2025 price 60').fields.priceYear,2025);
});
test('teaching persists, overrides built-ins, merges safely and can be forgotten',()=>{
 M.clear();M.remember({phrase:'William fever',name:'William Fèvre',type:'White',subtype:'Chablis'});
 assert.equal(P.parse('William fever 2021',M.list()).fields.subtype,'Chablis');
 M.remember({phrase:'house bottle',name:'Promontory',type:'Red',subtype:'Red Blend'});
 assert.equal(P.parse('house bottle 2018',M.list()).fields.name,'Promontory 2018');
 const backup=JSON.parse(JSON.stringify(M.exportData()));M.clear();M.write(M.mergePlan(backup));assert.equal(M.list().length,2);
 const plan=M.mergePlan({version:1,entries:[{phrase:'house bottle',name:'Different',type:''}]});assert.equal(plan.find(e=>e.phrase==='house bottle').name,'Promontory');
 M.remember({phrase:'my red',name:'Promontory',type:'Red'},'house bottle');assert.equal(M.list().some(e=>e.phrase==='house bottle'),false);
 assert.throws(()=>M.validate({version:1,entries:[{phrase:'bad',name:'x',type:'Invalid'}]}));
 assert.throws(()=>M.validate({version:1,entries:[{phrase:'bad\nphrase',name:'x'}]}));
 const set=localStorage.setItem;localStorage.setItem=()=>{throw Error('quota')};assert.throws(()=>M.remember({phrase:'another',name:'Bottle'}),/storage/);localStorage.setItem=set;
 M.forget('my red');assert.equal(M.list().length,1);M.clear();
});
