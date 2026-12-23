// Packs one built page into a single HTML file that opens without a server.
// Usage: node scripts/single-file.mjs <page.html> <output.html>
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [page, output] = process.argv.slice(2);
const read = (path) => readFileSync(join('dist', path), 'utf8');
let scripts = 0;
const html = read(page)
  .replace(/<link rel="modulepreload"[^>]*>/g, '')
  .replace(/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g, (_, href) => `<style>${read(href)}</style>`)
  .replace(/<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/g, (_, src) => {
    scripts++;
    const code = read(src).replaceAll('</script', '<\\/script');
    if (/\bfrom\s*["']\.\/|\bimport\s*["']\.\//.test(code)) throw new Error('page is split into chunks; cannot pack');
    return `<script type="module">${code}</script>`;
  });
if (scripts !== 1) throw new Error(`expected one script, found ${scripts}`);
writeFileSync(output, html);
