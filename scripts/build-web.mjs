import { mkdir, writeFile } from 'node:fs/promises';
import { buildGameHtml } from './puzzle-catalog.mjs';

const output = new URL('../www/', import.meta.url);
const html = buildGameHtml();
await mkdir(output, { recursive: true });
await writeFile(new URL('index.html', output), html);
