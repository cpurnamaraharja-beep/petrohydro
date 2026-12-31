#!/usr/bin/env node
/**
 * Bundles PetroHydro v3.0 into a single 100% self-contained offline HTML file:
 *   dist/petrohydro-offline.html
 * Can be opened directly via file:// on any laptop/tablet without internet or server.
 */
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
const jsHyd = fs.readFileSync(path.join(root, 'js/hydraulics.js'), 'utf8');
const jsDiag = fs.readFileSync(path.join(root, 'js/diagram-2d.js'), 'utf8');
const jsXls = fs.readFileSync(path.join(root, 'js/excel-export.js'), 'utf8');
const jsApp = fs.readFileSync(path.join(root, 'js/app.js'), 'utf8');

let standalone = html
  .replace('<link rel="manifest" href="./manifest.webmanifest" />', '<!-- Standalone Offline Bundle -->')
  .replace('<link rel="icon" type="image/svg+xml" href="./icons/icon.svg" />', '')
  .replace('<link rel="stylesheet" href="./styles.css" />', `<style>\n${css}\n</style>`)
  .replace('<script src="./js/hydraulics.js"></script>', `<script>\n${jsHyd}\n</script>`)
  .replace('<script src="./js/diagram-2d.js"></script>', `<script>\n${jsDiag}\n</script>`)
  .replace('<script src="./js/excel-export.js"></script>', `<script>\n${jsXls}\n</script>`)
  .replace('<script src="./js/app.js"></script>', `<script>\n${jsApp}\n</script>`);

fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
const outFile = path.join(root, 'dist', 'petrohydro-offline.html');
fs.writeFileSync(outFile, standalone, 'utf8');
console.log(`Built standalone offline bundle: ${outFile} (${(Buffer.byteLength(standalone) / 1024).toFixed(1)} KB)`);
