import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32, zipBlob } from '../js/exportar/zip.js';

test('crc32 conhecido', () => { assert.equal(crc32(new TextEncoder().encode('123456789')), 0xCBF43926); });
test('o zip abre sem erros e tem os ficheiros', async () => {
  const z = zipBlob([{ nome: 'pasta/LEIA-ME.txt', bytes: new TextEncoder().encode('olá') }, { nome: 'pasta/a.bin', bytes: new Uint8Array([1, 2, 3]) }]);
  const pasta = mkdtempSync(join(tmpdir(), 'zip-')), ZIP = join(pasta, 'teste.zip');
  writeFileSync(ZIP, Buffer.from(await z.arrayBuffer()));
  const r = execFileSync('python3', ['-c', 'import sys,zipfile;z=zipfile.ZipFile(sys.argv[1]);print(z.testzip(), z.namelist(), z.read("pasta/LEIA-ME.txt").decode())', ZIP]).toString(); rmSync(pasta, { recursive: true });
  assert.match(r, /None \['pasta\/LEIA-ME.txt', 'pasta\/a.bin'\] olá/);
});
