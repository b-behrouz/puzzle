import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { buildGameHtml } from './puzzle-catalog.mjs';

const root = new URL('../', import.meta.url);
const html = buildGameHtml();
const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(match => match[1]);
const coreSource = scripts.find(source => source.includes('const PuzzleCore ='));
const core = vm.runInNewContext(coreSource + '\nPuzzleCore;');
const copy = value => JSON.parse(JSON.stringify(value));
const catalog = JSON.parse(readFileSync(new URL('assets/puzzles/puzzle-catalog.json', root), 'utf8'));
const id = 'nature-lake';
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} ≠ ${expected}`);

test('all shipped JavaScript parses', () => {
  assert.equal(scripts.length, 4);
  for (const source of scripts) new vm.Script(source);
});

test('the 60 unique images follow the exact catalog and keep all seven originals', () => {
  const { puzzles: all, categories } = copy(vm.runInNewContext(scripts[0] + '\n({puzzles,categories:puzzleCategories});'));
  const puzzles = all.filter(item => !item.access);
  assert.deepEqual(categories.map(item => item.id), ['nature','animals','travel','food','flowers','architecture']);
  assert.deepEqual(categories, catalog.categories.map(({id,title}) => ({id,title})));
  assert.equal(puzzles.length, 60);
  assert.equal(new Set(puzzles.map(item => item.id)).size, 60);
  const hashes = new Set();
  for (const category of catalog.categories) {
    const cards = puzzles.filter(item => item.categoryId === category.id);
    assert.equal(cards.length, 10);
    assert.deepEqual(cards.map(({id,title,source}) => ({id,title,source})),
      category.puzzles.map(({id,title,source}) => ({id,title,source})));
    for (const [index, card] of cards.entries()) {
      const expected = category.puzzles[index];
      const data = /^data:image\/([\w+-]+);base64,([A-Za-z0-9+/]+=*)$/.exec(card.image);
      assert.ok(data, card.id);
      const bytes = Buffer.from(data[2], 'base64');
      assert.equal(bytes.toString('base64'), data[2], card.id);
      const hash = createHash('sha256').update(bytes).digest('hex');
      assert.equal(hash, expected.sha256 ?? expected.baselineImage.sha256, card.id);
      hashes.add(hash);
      if (card.source === 'bundled') {
        assert.equal(data[1], 'webp');
        assert.equal(bytes.toString('ascii', 0, 4), 'RIFF');
        assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
        assert.equal(bytes.length, expected.bytes);
        assert.match(card.playImage, /^data:image\/webp;base64,/);
        const play = Buffer.from(card.playImage.split(',')[1], 'base64');
        assert.equal(play.length, expected.playImage.bytes);
        assert.equal(createHash('sha256').update(play).digest('hex'), expected.playImage.sha256);
        assert.equal(play.toString('ascii', 12, 16), 'VP8 ');
        const width = play.readUInt16LE(26) & 0x3fff;
        const height = play.readUInt16LE(28) & 0x3fff;
        assert.equal(width, expected.playImage.width);
        assert.equal(height, expected.playImage.height);
        assert.ok(width >= 1400 && width * expected.height === height * expected.width, card.id);
      } else {
        assert.equal(card.playImage, undefined);
      }
    }
  }
  assert.equal(hashes.size, 60);
  assert.deepEqual(puzzles.filter(item => item.source === 'existing').map(item => item.id),
    ['nature-lake','animals-wildlife','animals-cat','travel-coast','food-plate','flowers-field','architecture-building']);
});

function pieceEdges(col, row, g) {
  const commands = core.path(col, row, g).match(/[MLC][^MLCZ]+/g).slice(1);
  const tabbed = [row > 0, col < g.cols - 1, row < g.rows - 1, col > 0];
  let last = [col * g.cw, row * g.ch];
  return tabbed.map(tab => commands.splice(0, tab ? 4 : 3).map(command => {
    const coordinates = command.slice(1).trim().split(/\s+/).map(Number);
    const points = [last];
    for (let i = 0; i < coordinates.length; i += 2) {
      points.push([coordinates[i] + col * g.cw, coordinates[i + 1] + row * g.ch]);
    }
    last = points.at(-1);
    return points;
  }));
}

for (const { pieceCount, columns, rows } of catalog.modes) {
  test(`${pieceCount} pieces use full-precision rectangular geometry and a unique deck`, () => {
    const g = core.geometry(1.5, pieceCount);
    assert.equal(g.cols, columns);
    assert.equal(g.rows, rows);
    assert.equal(g.width, 800);
    close(g.height, 1600 / 3);
    close(g.cw, 800 / columns);
    close(g.ch, 1600 / 3 / rows);
    close(g.tab, .17 * Math.min(g.cw, g.ch));
    close(g.snapRadius, .22 * Math.min(g.cw, g.ch));
    for (const [id,col,row] of [[0,0,0],[columns-1,columns-1,0],[columns,0,1],[pieceCount-1,columns-1,rows-1]]) {
      assert.deepEqual(copy(core.cell(id,g)), {col,row});
      assert.deepEqual(copy(core.target({id},g)), {x:col*g.cw,y:row*g.ch});
    }
    if (pieceCount === 30) {
      const target = core.target({id:14}, g);
      close(target.x, 800/3);
      close(target.y, 640/3);
    }
    const state = core.create(id, g);
    assert.equal(state.pieces.length, pieceCount);
    assert.deepEqual([...state.order].sort((a,b) => a-b), Array.from({length:pieceCount}, (_, index) => index));
    assert.ok(state.pieces.every(piece => piece.zone === 'tray'));
  });

  test(`all shared edges reverse to the same curve and perimeter is flat in mode ${pieceCount}`, () => {
    const g = core.geometry(1.5, pieceCount);
    function compare(left, right) {
      assert.equal(left.length,right.length);
      for (const [i, segment] of left.entries()) {
        const reversed = right.at(-1-i).slice().reverse();
        assert.equal(segment.length,reversed.length);
        for (const [j, [x,y]] of segment.entries()) {
          close(x,reversed[j][0]);
          close(y,reversed[j][1]);
        }
      }
    }
    for (let row=0; row<rows; row++) for (let col=0; col<columns; col++) {
      const [top,right,bottom,left] = pieceEdges(col,row,g);
      if (col+1<columns) compare(right,pieceEdges(col+1,row,g)[3]);
      else right.flat().forEach(([x])=>close(x,g.width));
      if (row+1<rows) compare(bottom,pieceEdges(col,row+1,g)[0]);
      else bottom.flat().forEach(([,y])=>close(y,g.height));
      if (!row) top.flat().forEach(([,y])=>close(y,0));
      if (!col) left.flat().forEach(([x])=>close(x,0));
    }
  });

  test(`every piece snaps within its radius in mode ${pieceCount}`, () => {
    const g = core.geometry(1.5, pieceCount);
    for (const piece of core.create(id,g).pieces) {
      const correct = core.target(piece,g);
      Object.assign(piece, {x:correct.x+g.snapRadius*.99,y:correct.y,zone:'free'});
      assert.equal(core.settle(piece,g),true);
      assert.deepEqual(copy(piece), {id:piece.id,zone:'placed',...correct});
    }
    const wrong = {id:0,zone:'free',x:g.snapRadius*1.01,y:0};
    assert.equal(core.settle(wrong,g),false);
    assert.equal(wrong.zone,'free');
  });
}

function putFree(state,g,ids,x,y) {
  for (const id of ids) {
    const home = core.target({id},g);
    Object.assign(state.pieces[id], {zone:'free',x:home.x+x,y:home.y+y});
  }
}

function expectFreeGroup(state,g,ids,x,y) {
  assert.ok(state.groups.some(group => JSON.stringify(group)===JSON.stringify(ids)));
  for (const id of ids) {
    const piece = state.pieces[id], home = core.target(piece,g);
    assert.equal(piece.zone,'free');
    close(piece.x,home.x+x);
    close(piece.y,home.y+y);
  }
}

for (const { pieceCount, columns } of catalog.modes) {
  test(`free groups join, move from another member and lock together in mode ${pieceCount}`, () => {
    const g=core.geometry(1.5,pieceCount), state=core.create(id,g);
    putFree(state,g,[0],52,g.ch);
    putFree(state,g,[1],56,g.ch+4);
    assert.equal(core.drop(state,1,g),'joined');
    expectFreeGroup(state,g,[0,1],52,g.ch);
    assert.equal(state.pieces.filter(piece=>piece.zone==='placed').length,0);

    const moving=core.members(state,1);
    core.translate(moving,9,-12);
    expectFreeGroup(state,g,[0,1],61,g.ch-12);
    putFree(state,g,[columns],63,g.ch-9);
    assert.equal(core.drop(state,columns,g),'joined');
    expectFreeGroup(state,g,[0,1,columns],61,g.ch-12);
    assert.equal(state.pieces.filter(piece=>piece.zone==='placed').length,0);

    core.translate(core.members(state,columns),-57,16-g.ch);
    assert.equal(core.drop(state,columns,g),'placed');
    assert.equal(state.groups,undefined);
    assert.equal(state.pieces.filter(piece=>piece.zone==='placed').length,3);
    for(const id of [0,1,columns]){
      assert.deepEqual(copy(state.pieces[id]),{id,zone:'placed',...core.target({id},g)});
    }
  });

  test(`groups merge without moving the destination and an anchored edge takes priority in mode ${pieceCount}`, () => {
    const g=core.geometry(1.5,pieceCount), state=core.create(id,g);
    putFree(state,g,[0,1],0,123);
    putFree(state,g,[2,3],0,129);
    state.groups=[[0,1],[2,3]];
    assert.equal(core.drop(state,3,g),'joined');
    expectFreeGroup(state,g,[0,1,2,3],0,123);

    Object.assign(state.pieces[columns],core.target({id:columns},g),{zone:'placed'});
    putFree(state,g,[columns+1],0,12);
    core.translate(core.members(state,2),0,-112);
    assert.equal(core.drop(state,2,g),'placed');
    assert.equal(state.groups,undefined);
    assert.deepEqual(copy(state.pieces.slice(0,4).map(piece=>piece.zone)),['placed','placed','placed','placed']);
    assert.equal(state.pieces[columns+1].zone,'free');
  });

  test(`rows, diagonals and backwards edges do not join in mode ${pieceCount}`, () => {
    const g=core.geometry(1.5,pieceCount);
    for(const [a,b,x,y] of [[columns-1,columns,0,g.ch*.8],[0,columns+1,57,g.ch],[0,1,g.cw+25,g.ch]]){
      const state=core.create(id,g);
      putFree(state,g,[a],x,y);
      putFree(state,g,[b],x===g.cw+25?-g.cw+25:x,y);
      assert.equal(core.drop(state,a,g),'free');
      assert.equal(state.groups,undefined);
    }
  });

  test(`release rejects out-of-bounds joins and clamps an entire group by one vector in mode ${pieceCount}`, () => {
    const g=core.geometry(1.5,pieceCount), state=core.create(id,g);
    putFree(state,g,[0],3,g.ch);
    putFree(state,g,[1],-5,g.ch);
    assert.equal(core.drop(state,0,g),'free');
    assert.equal(state.groups,undefined);
    putFree(state,g,[0,1],-50,-45);
    state.groups=[[0,1]];
    core.clampFree(state,g);
    expectFreeGroup(state,g,[0,1],0,0);
    core.translate(core.members(state,1),50,g.height*2);
    core.clampGroup(core.members(state,1),g);
    expectFreeGroup(state,g,[0,1],50,g.height-g.ch);
  });
}

test('free joins choose the closest edge, break a tie by piece ID and avoid other pieces', () => {
  const g=core.geometry(1.5,30);
  function fixture(rightDistance) {
    const state=core.create(id,g);
    putFree(state,g,[0],40,100);
    putFree(state,g,[1],40,104);
    putFree(state,g,[2],40,104+rightDistance);
    return state;
  }
  const tied=fixture(4);
  assert.equal(core.drop(tied,1,g),'joined');
  expectFreeGroup(tied,g,[0,1],40,100);
  const closest=fixture(1);
  assert.equal(core.drop(closest,1,g),'joined');
  expectFreeGroup(closest,g,[1,2],40,105);
  const covered=core.create(id,g);
  putFree(covered,g,[0],50,100);
  putFree(covered,g,[1],40,100);
  Object.assign(covered.pieces[15],{zone:'free',x:40,y:100});
  assert.equal(core.drop(covered,0,g),'free');
  assert.equal(covered.groups,undefined);
});

test('restore rebuilds accurate groups and discards invalid links without losing progress', () => {
  const g=core.geometry(1.5,30), state=core.create(id,g);
  putFree(state,g,[0,1,2,5,6,12,13,14],40,110);
  state.pieces[1].x+=6;
  state.pieces[27].zone='placed';
  state.elapsedMs=12345;
  state.groups=[[0,0],[5,6],[1,19],['2',13],[14,14],[0,1],[1,2],[12,13]];
  const loaded=core.restore(copy(state),id,g);
  assert.deepEqual(copy(loaded.groups),[[0,1],[12,13]]);
  expectFreeGroup(loaded,g,[0,1],40,110);
  assert.equal(core.members(loaded,2).length,1);
  assert.equal(loaded.elapsedMs,12345);
  assert.equal(loaded.pieces[27].zone,'placed');
  assert.deepEqual(copy(loaded.order),copy(state.order));
  const recovered=core.restore(copy(loaded),id,g);
  assert.deepEqual(copy(recovered),copy(loaded));
  delete state.groups;
  assert.equal(core.restore(state,id,g).groups,undefined);
});

test('legacy saves preserve placed pieces, free positions, order and time without new fields', () => {
  const state = {
    version:1,puzzleId:id,
    pieces:Array.from({length:16},(_,id)=>({id,zone:'tray',x:0,y:0})),
    order:Array.from({length:16},(_,id)=>15-id),
    elapsedMs:12400,complete:false,finalElapsedMs:null
  };
  state.pieces[3].zone = 'placed';
  Object.assign(state.pieces[7], {zone:'free',x:150,y:200});
  const restored = core.restore(state,id,core.geometry(.75));
  assert.equal(restored.pieces[3].zone,'placed');
  assert.equal(restored.pieces[3].x,600);
  assert.deepEqual(copy(restored.pieces[7]),state.pieces[7]);
  assert.deepEqual(copy(restored.order),state.order);
  assert.equal(restored.elapsedMs,12400);
  assert.equal(Object.hasOwn(restored,'pieceCount'),false);
});

test('mode-specific keys and schemas keep progress apart', () => {
  const g16 = core.geometry(1.5), g30 = core.geometry(1.5,30);
  const small = core.create(id,g16), large = core.create(id,g30);
  small.pieces[3].zone = 'placed';
  large.pieces[27].zone = 'placed';
  assert.equal(core.storageKey(id,16),'puzzle-ui:v1:nature-lake');
  assert.equal(core.storageKey(id,30),'puzzle-ui:v2:nature-lake:30');
  assert.equal(large.version,2);
  assert.equal(large.pieceCount,30);
  assert.equal(core.restore(large,id,g30).pieces[27].zone,'placed');
  assert.equal(core.restore(small,id,g16).pieces[3].zone,'placed');
  assert.ok(core.restore(small,id,g30).pieces.every(piece => piece.zone === 'tray'));
  assert.ok(core.restore(large,id,g16).pieces.every(piece => piece.zone === 'tray'));
});

test('invalid pieces, version, mode, image and tray order reset safely', () => {
  const g=core.geometry(1.5,30);
  const source=core.create(id,g);
  source.pieces[0].zone='placed';
  for (const damage of [
    state=>state.pieces[1]=null,
    state=>state.pieces[1].id=0,
    state=>state.pieces[1].id=30,
    state=>state.pieces[1].x=Infinity,
    state=>state.pieces[1].zone='other',
    state=>state.order[0]=state.order[1],
    state=>state.order[0]=30,
    state=>state.order.pop(),
    state=>state.puzzleId='unrelated',
    state=>state.pieceCount=16,
    state=>state.version=1
  ]) {
    const raw=copy(source);
    damage(raw);
    assert.ok(core.restore(raw,id,g).pieces.every(piece => piece.zone === 'tray'));
  }
  assert.equal(core.restore(source,id,g).pieces[0].zone,'placed');
});

test('completed saved puzzle preserves its final time', () => {
  const g=core.geometry(1,30);
  const state = copy(core.create(id,g));
  for (const piece of state.pieces) piece.zone = 'placed';
  state.elapsedMs = 42000;
  state.finalElapsedMs = 40000;
  const restored = core.restore(state,id,g);
  assert.equal(restored.complete,true);
  assert.equal(restored.finalElapsedMs,40000);
});

test('no remote script, stylesheet, tracking or network API is shipped', () => {
  assert.doesNotMatch(html, /<script\b[^>]*\bsrc\s*=/i);
  assert.doesNotMatch(html, /<link\b[^>]*\bhref\s*=/i);
  assert.doesNotMatch(html, /\b(?:fetch|XMLHttpRequest|WebSocket|sendBeacon)\s*\(/);
});

test('approved identity is consistent in web, Capacitor and Android', () => {
  const config = JSON.parse(readFileSync(new URL('capacitor.config.json',root),'utf8'));
  const gradle = readFileSync(new URL('android/app/build.gradle',root),'utf8');
  const strings = readFileSync(new URL('android/app/src/main/res/values/strings.xml',root),'utf8');
  assert.equal(config.appId,'ir.bbehrouz.tikechin');
  assert.equal(config.appName,'پازل خونه');
  assert.ok(html.includes(`<title>${config.appName}</title>`));
  assert.ok(html.includes(`CONFIG={name:'${config.appName}'`));
  assert.ok(gradle.includes(`applicationId "${config.appId}"`));
  assert.ok(gradle.includes(`namespace = "${config.appId}"`));
  assert.ok(strings.includes(`<string name="app_name">${config.appName}</string>`));
  assert.ok(html.includes(`data-brand>${config.appName}</h1>`));
  const logo = readFileSync(new URL('assets/branding/puzzlekhone-logo-512.png',root));
  assert.ok(html.includes(`logo:'data:image/png;base64,${logo.toString('base64')}'`));
  assert.equal((html.match(/<img[^>]+data-brand-mark/g)??[]).length,2);
  assert.ok(html.includes("document.getElementById('brand-icon').href=CONFIG.logo"));
  assert.ok(strings.includes(`<string name="title_activity_main">${config.appName}</string>`));
  assert.ok(strings.includes(`<string name="package_name">${config.appId}</string>`));
  assert.ok(strings.includes(`<string name="custom_url_scheme">${config.appId}</string>`));
});

const economy=vm.runInNewContext(coreSource+'\nEconomy;');
function solved(id,count,round){
  const state=core.create(id,core.geometry(1.5,count));
  state.round=round;
  state.complete=true;
  for(const p of state.pieces)p.zone='placed';
  return economy.solve(state,count);
}
const purchase=(id,price)=>({kind:'buy',key:'buy:'+id,id,price});

test('independent modes, repeats, and replay after reopening',()=>{
  let wallet;
  for(const [i,count] of [16,30,16,30].entries()){
    const op=solved(id,count,'round-'+i);
    wallet=economy.update(wallet,op);
    assert.deepEqual(copy(economy.update(copy(wallet),op)),copy(wallet));
  }
  assert.equal(wallet.balance,36);
  assert.equal(wallet.first.length,2);
  assert.deepEqual(copy(wallet.receipts.map(r=>r.amount)),[10,20,2,4]);
});

test('three solves, exact purchase, duplicate purchase and insufficient funds',()=>{
  let wallet=economy.update();
  for(const puzzle of ['a','b','c'])wallet=economy.update(wallet,solved(puzzle,16,puzzle));
  assert.equal(wallet.balance,30);
  const item=catalog.categories[0].premium[0];
  wallet=economy.update(wallet,purchase(item.id,item.price));
  assert.equal(wallet.balance,0);
  wallet=economy.update(wallet,solved(item.id,30,'premium-round'));
  wallet=economy.update(wallet,purchase(item.id,10));
  assert.equal(wallet.balance,20);
  for(const [name,price] of [['x',12],['y',8],['z',1]])wallet=economy.update(wallet,purchase(name,price));
  assert.deepEqual(copy(wallet.owned),[item.id,'x','y']);
  assert.equal(wallet.balance,0);
});

test('only complete, identified rounds qualify and restore keeps their identity',()=>{
  const g=core.geometry(1.5,16),s=core.create(id,g);
  s.complete=true;
  s.round='pending-1';
  assert.equal(economy.solve(s,16),null);
  for(const piece of s.pieces)piece.zone='placed';
  const restored=core.restore(copy(s),id,g);
  assert.equal(economy.solve(restored,16).key,'solve:pending-1');
  delete s.round;
  assert.equal(economy.solve(core.restore(s,id,g),16),null);
});

test('recover projections from receipts and reject a damaged ledger',()=>{
  const w=economy.update(undefined,solved(id,16,'r'));
  w.balance=-10;
  assert.equal(economy.update(w).balance,10);
  w.receipts[0].amount=500;
  assert.throws(()=>economy.update(w));
  assert.throws(()=>economy.update({version:1}));
  assert.throws(()=>economy.update(null));
});

test('premium cards follow the free games and require valid prices and matching assets',()=>{
  const cards=vm.runInNewContext(scripts[0]+'\npuzzles.slice(60)');
  assert.deepEqual(copy(cards.map(c=>c.price)),[30,45,60,75,90,120]);
  assert.ok(cards.every(c=>c.access==='premium'&&(c.enabled?c.image&&c.playImage:!c.image&&!c.playImage)));
  const invalid=copy(catalog),entry=invalid.categories[0].premium[0];
  entry.price=-1;
  assert.throws(()=>buildGameHtml({catalog:invalid}),/Invalid premium/);
  entry.price=30;entry.enabled=true;entry.sha256='bad';
  assert.throws(()=>buildGameHtml({catalog:invalid}),/ENOENT|does not match/);
});
