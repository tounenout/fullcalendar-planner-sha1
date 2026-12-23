import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';

const root = process.cwd();
const ignored = new Set(['node_modules', '.git', 'coverage', 'tests', 'test', '.next', 'dist']);
function walk(dir) {
  return fs.readdirSync(dir, {withFileTypes:true}).flatMap(entry => {
    if (entry.isDirectory()) return ignored.has(entry.name) ? [] : walk(path.join(dir, entry.name));
    return [path.join(dir, entry.name)];
  });
}
const files = walk(root);
const scripts = files.filter(f => /\.(js|mjs)$/.test(f) && !/\.test\.[cm]?js$/.test(f));
const htmlFiles = files.filter(f => /\.html$/.test(f));

test('Des scripts JavaScript applicatifs existent', () => {
  assert.ok(scripts.length > 0, 'Aucun script applicatif trouve');
});

test('Syntaxe des scripts applicatifs', async t => {
  for (const file of scripts) await t.test(path.relative(root,file), () => {
    const result = spawnSync(process.execPath, ['--check',file], {encoding:'utf8'});
    assert.equal(result.status, 0, result.stderr);
  });
});

test('Structure HTML minimale', async t => {
  assert.ok(htmlFiles.length > 0, 'Aucun HTML trouve');
  for (const file of htmlFiles) await t.test(path.relative(root,file), () => {
    const html = fs.readFileSync(file,'utf8');
    assert.match(html, /<html\b/i);
    assert.match(html, /<\/html\s*>/i);
  });
});

test('Ressources locales declarees en HTML', async t => {
  for (const file of htmlFiles) await t.test(path.relative(root,file), () => {
    const html = fs.readFileSync(file,'utf8');
    const matches = [...html.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)\s*=\s*["']([^"']+)["']/gi)];
    for (const [,raw] of matches) {
      if (/^(?:https?:|\/\/|data:|#)/i.test(raw)) continue;
      const resource = raw.split(/[?#]/)[0];
      if (!resource) continue;
      // URL /src/main.js is absolute for the web server, not for Linux.
      const candidate = resource.startsWith('/')
        ? path.resolve(root, '.' + resource)
        : path.resolve(path.dirname(file), resource);
      assert.ok(fs.existsSync(candidate), `${path.relative(root,file)} : ressource absente ${resource}`);
    }
  });
});
