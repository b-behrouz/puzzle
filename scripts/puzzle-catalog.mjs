import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const assets = new URL('../assets/puzzles/', import.meta.url);
const template = new URL('../puzzle-fantasy-mobile.html', import.meta.url);
const logoFile = new URL('../assets/branding/puzzlekhone-logo-512.png', import.meta.url);
const musicFile = new URL('../assets/audio/tikechin-ambient-loop.mp3', import.meta.url);
const catalogBlock = /\/\* puzzle-catalog:start \*\/[\s\S]*?\/\* puzzle-catalog:end \*\//;
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

function readWebp(artwork, expectedPath, id, directory=assets) {
  if (artwork.file !== expectedPath) throw new Error(`Invalid image path: ${id}`);
  const bytes = readFileSync(new URL(artwork.file, directory));
  if (bytes.length !== artwork.bytes || sha256(bytes) !== artwork.sha256) {
    throw new Error(`Image does not match the catalog: ${id}`);
  }
  return `data:image/webp;base64,${bytes.toString('base64')}`;
}

function premiumCard(entry, categoryId, directory) {
  const {id,title,price,access,enabled,playImage} = entry;
  if (!id.startsWith('premium-'+categoryId+'-') || !/^[a-z0-9-]+$/.test(id) ||
      access !== 'premium' || !Number.isSafeInteger(price) || price < 1 ||
      typeof enabled !== 'boolean' || !title) throw Error('Invalid premium card '+id);
  const card = {id,title,categoryId,price,access,enabled,source:'bundled'};
  for (const [art,folder,key,scale] of [[entry,'images','image',1],[playImage,'play','playImage',3]]) {
    const path = folder+'/'+categoryId+'/'+id+'.webp';
    if (art?.file !== path || art.width !== 504*scale || art.height !== 336*scale)
      throw Error('Invalid artwork metadata '+id);
    if (!enabled) continue;
    const data = readWebp(art,path,id,directory);
    const bytes = Buffer.from(data.split(',')[1],'base64');
    if (bytes.toString('ascii',0,4)!=='RIFF' || bytes.toString('ascii',8,16)!=='WEBPVP8 ' ||
        bytes.readUInt32LE(4)+8!==bytes.length || bytes.readUInt16LE(26)!==art.width ||
        bytes.readUInt16LE(28)!==art.height) throw Error('Invalid premium WebP '+id);
    card[key]=data;
  }
  return card;
}

export function buildGameHtml({premiumDirectory=assets, catalog=JSON.parse(readFileSync(new URL('puzzle-catalog.json', assets), 'utf8'))}={}) {
  const html = readFileSync(template, 'utf8');
  const block = html.match(catalogBlock)?.[0];
  const baseline = block?.match(/const puzzles = (\[[\s\S]*\]);/)?.[1];
  if (!baseline) throw new Error('Original puzzle image block is missing');
  const originals = new Map(JSON.parse(baseline).map(puzzle => [puzzle.id, puzzle]));

  const categories = catalog.categories.map(({ id, title }) => ({ id, title }));
  const puzzles = catalog.categories.flatMap(category => category.puzzles.map(entry => {
    const { id, title, source } = entry;
    const puzzle = { id, title, categoryId: category.id, source };
    if (source === 'existing') {
      const original = originals.get(id);
      if (original?.categoryId !== category.id) throw new Error(`Missing original puzzle: ${id}`);
      return { ...puzzle, image: original.image };
    }
    if (source !== 'bundled' || !entry.playImage) throw new Error(`Missing artwork: ${id}`);
    return {
      ...puzzle,
      image: readWebp(entry, `images/${category.id}/${id}.webp`, id),
      playImage: readWebp(entry.playImage, `play/${category.id}/${id}.webp`, id)
    };
  }));
  for (const category of catalog.categories) {
    for (const entry of category.premium) puzzles.push(premiumCard(entry,category.id,premiumDirectory));
  }
  if (new Set(puzzles.map(item=>item.id)).size!==puzzles.length) throw Error('Duplicate puzzle ID');
  // Escape markup delimiters inside the inline script, including any title from the catalog.
  const inline = value => JSON.stringify(value).replaceAll('<', '\\u003c');
  const generated = `const puzzleCategories = ${inline(categories)};\nconst puzzles = ${inline(puzzles)};`;
  const music = readFileSync(musicFile).toString('base64');
  const logo = readFileSync(logoFile).toString('base64');
  return html.replace(catalogBlock, () => generated)
    .replace("logo:'data:image/png;base64,'", `logo:'data:image/png;base64,${logo}'`)
    .replace('src="data:audio/mpeg;base64,"', `src="data:audio/mpeg;base64,${music}"`);
}
