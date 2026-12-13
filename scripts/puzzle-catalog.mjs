import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const assets = new URL('../assets/puzzles/', import.meta.url);
const template = new URL('../puzzle-fantasy-mobile.html', import.meta.url);
const logoFile = new URL('../assets/branding/puzzlekhone-logo-512.png', import.meta.url);
const musicFile = new URL('../assets/audio/tikechin-ambient-loop.mp3', import.meta.url);
const catalogBlock = /\/\* puzzle-catalog:start \*\/[\s\S]*?\/\* puzzle-catalog:end \*\//;
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

function readWebp(artwork, expectedPath, id) {
  if (artwork.file !== expectedPath) throw new Error(`Invalid image path: ${id}`);
  const bytes = readFileSync(new URL(artwork.file, assets));
  if (bytes.length !== artwork.bytes || sha256(bytes) !== artwork.sha256) {
    throw new Error(`Image does not match the catalog: ${id}`);
  }
  return `data:image/webp;base64,${bytes.toString('base64')}`;
}

export function buildGameHtml() {
  const html = readFileSync(template, 'utf8');
  const block = html.match(catalogBlock)?.[0];
  const baseline = block?.match(/const puzzles = (\[[\s\S]*\]);/)?.[1];
  if (!baseline) throw new Error('Original puzzle image block is missing');
  const originals = new Map(JSON.parse(baseline).map(puzzle => [puzzle.id, puzzle]));
  const catalog = JSON.parse(readFileSync(new URL('puzzle-catalog.json', assets), 'utf8'));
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
  // Escape markup delimiters inside the inline script, including any title from the catalog.
  const inline = value => JSON.stringify(value).replaceAll('<', '\\u003c');
  const generated = `const puzzleCategories = ${inline(categories)};\nconst puzzles = ${inline(puzzles)};`;
  const music = readFileSync(musicFile).toString('base64');
  const logo = readFileSync(logoFile).toString('base64');
  return html.replace(catalogBlock, () => generated)
    .replace("logo:'data:image/png;base64,'", `logo:'data:image/png;base64,${logo}'`)
    .replace('src="data:audio/mpeg;base64,"', `src="data:audio/mpeg;base64,${music}"`);
}
