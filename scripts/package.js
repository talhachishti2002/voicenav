import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT_ZIP = path.join(ROOT, 'voicenav-v1.0.0.zip');

if (fs.existsSync(OUT_ZIP)) {
  fs.unlinkSync(OUT_ZIP);
}

// Package only runtime extension files (exclude node_modules, tests, eval, scripts, docs, .git)
const pyScript = `
import os, zipfile

root = r'${ROOT.replace(/\\/g, '\\\\')}'
out_zip = r'${OUT_ZIP.replace(/\\/g, '\\\\')}'
include_files = ['manifest.json', 'LICENSE', os.path.join('data', 'model.json')]
include_dirs = ['assets', 'src']

with zipfile.ZipFile(out_zip, 'w', zipfile.ZIP_DEFLATED) as zf:
    for rel in include_files:
        full = os.path.join(root, rel)
        if os.path.exists(full):
            zf.write(full, rel.replace('\\\\', '/'))
    for d in include_dirs:
        base = os.path.join(root, d)
        for dirpath, _, filenames in os.walk(base):
            for fn in filenames:
                full = os.path.join(dirpath, fn)
                rel = os.path.relpath(full, root).replace('\\\\', '/')
                zf.write(full, rel)

print(f'Created {out_zip} ({os.path.getsize(out_zip) / (1024*1024):.2f} MB)')
`;

const pythonExe = fs.existsSync('C:\\Users\\Dell\\anaconda3\\python.exe')
  ? 'C:\\Users\\Dell\\anaconda3\\python.exe'
  : 'python';

execFileSync(pythonExe, ['-c', pyScript], { stdio: 'inherit' });
