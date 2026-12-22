"""Build the single-file x64 Windows release using a fresh runtime and locked npm packages."""
from pathlib import Path
import os, hashlib, shutil, subprocess, zipfile, urllib.request, tempfile
root=Path(__file__).resolve().parent
out=root/'dist'
out.mkdir(exist_ok=True)
def digest(file):
    with file.open('rb') as f: return hashlib.file_digest(f,'sha256').hexdigest()
expected, name=(root/'electron.sha256').read_text().split()
archive=out/name
if not archive.exists():
    urllib.request.urlretrieve('https://github.com/electron/electron/releases/download/v45.7.0/'+name,archive)
if digest(archive)!=expected: raise ValueError('Electron checksum mismatch')
browser_expected, browser_name=(root/'chrome.sha256').read_text().split()
browser_archive=out/browser_name
if not browser_archive.exists():
    urllib.request.urlretrieve('https://storage.googleapis.com/chrome-for-testing-public/159.0.8154.59/win64/chrome-win64.zip',browser_archive)
if digest(browser_archive)!=browser_expected: raise ValueError('Chrome checksum mismatch')
with tempfile.TemporaryDirectory(dir=out) as tmp:
    work=Path(tmp)
    app=work/'resources/app'
    app.mkdir(parents=True)
    for pattern in ['*.cjs','*.html','package*.json','ui/*.js','ui/*.css','ui/*.html','ui/*.webp','ui/*.ico','ui/*.png','ui/*.svg','ui/fonts/*.woff2','ui/fonts/*LICENSE.txt']:
        for file in (root/'app').glob(pattern):
            dest=app/file.relative_to(root/'app')
            dest.parent.mkdir(parents=True,exist_ok=True)
            shutil.copyfile(file,dest)
    subprocess.run(['npm.cmd','ci','--ignore-scripts','--no-fund','--no-audit','--cpu=x64'],cwd=app,check=True)
    native=app/'node_modules/@koromix/koffi-win32-x64/win32_x64/koffi.node'
    if not native.exists(): raise ValueError('Install 64-bit Node.js')
    payload=out/'runtime.zip'
    with zipfile.ZipFile(archive) as electron, zipfile.ZipFile(payload,'w',zipfile.ZIP_DEFLATED,compresslevel=5) as z:
        for info in electron.infolist():
            if not info.is_dir() and info.filename!='resources/default_app.asar':
                z.writestr(info.filename,electron.read(info))
        with zipfile.ZipFile(browser_archive) as browser:
            for info in browser.infolist():
                if not info.is_dir(): z.writestr('resources/'+info.filename,browser.read(info))
        for file in sorted(app.rglob('*')):
            if not file.is_file(): continue
            key=file.relative_to(work).as_posix()
            if '/@koromix/koffi-' in key and '/koffi-win32-x64/' not in key: continue
            if '/node_modules/koffi/' in key and file.suffix not in ('.js','.cjs','.mjs','.json','.txt','.md'):continue
            if file.suffix in ('.map','.lib','.ts'):continue
            z.write(file,key)
        z.writestr('manifest.tsv',''.join(f'{i.filename}\t{i.file_size}\n' for i in z.infolist()))
    # Load only packaged files in a clean directory, with no source node_modules nearby.
    with tempfile.TemporaryDirectory() as test, zipfile.ZipFile(payload) as z:
        for member in z.namelist():
            if '/node_modules/' not in member or member.startswith(('resources/app/node_modules/koffi/','resources/app/node_modules/@koromix/')):
                z.extract(member,test)
        env=dict(os.environ,ELECTRON_RUN_AS_NODE='1')
        for key in ('NODE_PATH','NODE_OPTIONS'): env.pop(key,None)
        subprocess.run([str(Path(test)/'electron.exe'),'-e',
            "require('./screenshot-native.cjs').nativeCapture();require('koffi').load('user32.dll');console.log('Packaged native bridge OK')"],
            cwd=Path(test)/'resources/app',env=env,check=True,timeout=45)
    cs=work/'launcher.cs'
    cs.write_text((root/'launcher.cs').read_text().replace('PAYLOAD_SHA256',digest(payload)))
    exe=out/'Dumble.exe'
    subprocess.run([r'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe','/nologo','/target:winexe','/platform:x64','/optimize+','/win32icon:'+str(root/'app/ui/dumble.ico'),'/reference:System.IO.Compression.dll','/reference:System.Windows.Forms.dll','/out:'+str(exe),'/resource:'+str(payload)+',runtime.zip',str(cs)],check=True)
    (out/'Dumble.exe.sha256').write_text(digest(exe)+'  Dumble.exe\n')
    print(exe,exe.stat().st_size)
