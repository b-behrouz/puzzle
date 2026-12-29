// Optional integration test: Playwright, Chromium and ImageMagick. No fixture ships.
import {createRequire} from 'node:module';
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {buildGameHtml} from './puzzle-catalog.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const temp=mkdtempSync(join(tmpdir(),'coins-'));
const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'});
try{
  const catalog=JSON.parse(readFileSync('assets/puzzles/puzzle-catalog.json'));
  const card=catalog.categories[0].premium[0];
  card.enabled=true;
  for(const art of [card,card.playImage]){
    const file=join(temp,art.file);
    mkdirSync(dirname(file),{recursive:true});
    execFileSync('convert',['-size',art.width+'x'+art.height,'gradient:orange-teal',file]);
    const bytes=readFileSync(file);
    art.bytes=bytes.length;
    art.sha256=createHash('sha256').update(bytes).digest('hex');
  }
  const fixture=join(temp,'fixture.html');
  writeFileSync(fixture,buildGameHtml({catalog,premiumDirectory:pathToFileURL(temp+'/')}));
  const context=await browser.newContext({hasTouch:true,viewport:{width:390,height:844},offline:true,reducedMotion:'reduce'});
  await context.route('http://localhost/**',route=>route.fulfill({path:route.request().url().endsWith('fixture.html')?fixture:'www/index.html',contentType:'text/html'}));
  const page=await context.newPage();
  page.setDefaultTimeout(5000);
  page.on('pageerror',e=>console.error(e));
  async function gallery(file){
    await page.goto('http://localhost/'+(file===fixture?'fixture.html':'index.html'));
    await page.tap('#start');
    await page.tap('[data-category-id=nature]');
  }
  const premium='[data-puzzle-id="'+card.id+'"]';
  await gallery('www/index.html');
  assert.equal(await page.isDisabled(premium),true);
  await gallery(fixture);
  await page.tap(premium);
  await page.waitForSelector('#shop-note:text("۳۰ سکه کم داری")');
  await page.tap('#cancel-buy');
  async function finish(id,count,action,fail=false){
    await page.evaluate(({id,count})=>{
      const g=PuzzleCore.geometry(1.5,count),s=PuzzleCore.create(id,g);
      for(const piece of s.pieces)Object.assign(piece,PuzzleCore.target(piece,g),{zone:piece.id<2?'free':'placed'});
      s.groups=[[0,1]];
      localStorage.setItem(PuzzleCore.storageKey(id,count),JSON.stringify(s));
    },{id,count});
    await page.tap(action);
    const piece=page.locator('#game-board [data-piece-id="0"]');
    await page.waitForSelector("#game");
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    if(count===16)await piece.locator('.piece-hit').tap();
    else{
      await piece.focus();
      await page.keyboard.press('Enter');
      await page.keyboard.press('Enter');
    }
    await page.waitForSelector('#result');
    if(fail==='next'){
      await page.tap('#result-next');
      return;
    }
    if(fail){
      await page.waitForSelector('#retry');
      return;
    }
    await page.waitForSelector('#earn:text("موجودی")');
    console.log(await page.innerText('#earn'));
    await page.tap('#result-back');
  }
  for(const {id} of catalog.categories[0].puzzles.slice(0,3))await finish(id,16,'[data-puzzle-id="'+id+'"]');
  await page.tap(premium);
  await page.waitForSelector("#shop[open]");
  await page.evaluate(()=>Economy.transact());
  await page.evaluate(()=>{puzzles.find(p=>p.access).price=31});
  await page.tap('#buy');
  await page.waitForSelector('#shop-note:text("۱ سکه کم داری")');
  await page.tap('#cancel-buy');
  await page.evaluate(()=>{
    const p=puzzles.find(p=>p.access);
    p.price=30;window.original=p.playImage;p.playImage='data:image/webp;base64,AAAA';
  });
  await page.tap(premium);
  await page.tap('#buy');
  await page.waitForSelector('#shop-note:text("تصویر باز نشد")');
  assert.equal(await page.innerText('#shop .balance'),'۳۰');
  await page.evaluate(()=>{puzzles.find(p=>p.access).playImage=window.original});
  await page.tap('#buy');
  await page.waitForSelector('#buy:text("بازی کردن")');
  assert.equal(await page.innerText('#shop .balance'),'۰');
  await finish(card.id,16,'#buy');
  await gallery(fixture);
  await page.tap('[data-piece-count="30"]');
  await finish(card.id,30,premium);
  const other=await context.newPage();
  await other.goto('http://localhost/fixture.html');
  const transact=(tab,op)=>tab.evaluate(o=>Economy.transact(o),op);
  const solve=round=>({kind:'solve',key:'solve:'+round,round,id:'race',count:16});
  await Promise.all([transact(page,solve('one')),transact(other,solve('one')),transact(page,solve('two'))]);
  assert.equal((await transact(page)).balance,42);
  const buy=id=>({kind:'buy',id,key:'buy:'+id,price:32});
  await Promise.all([transact(page,buy('a')),transact(other,buy('a')),transact(other,buy('b'))]);
  assert.equal((await transact(page)).balance,10);
  // Abort after the write request, then restart with the pending snapshot.
  await page.evaluate(()=>{
    const put=IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put=function(...args){
      const request=put.apply(this,args);
      this.transaction.abort();
      return request;
    };
  });
  const last=catalog.categories[0].puzzles.at(-1).id;
  await finish(last,30,'[data-puzzle-id="'+last+'"]',true);
  assert.equal((await transact(other)).balance,10);
  const pending=await page.evaluate(()=>Object.entries(localStorage).find(([k])=>k.startsWith('puzzle-pending:')));
  assert.ok(pending);
  await gallery(fixture);
  await page.waitForFunction(()=>!Object.keys(localStorage).some(k=>k.startsWith('puzzle-pending:')));
  assert.equal((await transact(page)).balance,30);
  await page.evaluate(([key,value])=>localStorage.setItem(key,value),pending);
  await gallery(fixture);
  await page.waitForFunction(()=>!Object.keys(localStorage).some(k=>k.startsWith('puzzle-pending:')));
  assert.equal((await transact(page)).balance,30);
  await page.tap('[data-piece-count="30"]');
  await finish(last,30,'[data-puzzle-id="'+last+'"]','next');
  await page.waitForSelector('#game [data-piece-id="29"]',{state:'attached'});
  await page.waitForFunction(id=>appState.selectedPuzzleId===id&&appState.pieceCount===30,card.id);
  console.log('Price change, broken image, abort and recovery passed');
  console.log('Offline gallery, touch purchase, grouped finishes, reload and two-tab races passed');
}finally{
  await browser.close();
  rmSync(temp,{recursive:true,force:true});
}
