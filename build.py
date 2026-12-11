#!/usr/bin/env python3
"""Package the extension for Chrome (unpacked zip) and Firefox (xpi). Usage: python3 build.py https://host"""
import json, os, shutil, sys, zipfile

SERVER = (sys.argv[1] if len(sys.argv) > 1 else os.environ.get('OPENTRACK_SERVER', '')).rstrip('/')
if not SERVER.startswith('http'):
    sys.exit('pass the deployed server URL, e.g. python3 build.py https://opentrack.onrender.com')

SRC = 'extension'
BUILD = 'build'
shutil.rmtree(BUILD, ignore_errors=True)
os.makedirs(BUILD, exist_ok=True)

def stage(dest, firefox=False):
    shutil.copytree(SRC, dest)
    with open(os.path.join(dest, 'config.js'), 'w') as f:
        f.write('// Set at build time to the deployed OpenTrack service.\n')
        f.write(f'const OPENTRACK_SERVER = "{SERVER}";\n')
    mpath = os.path.join(dest, 'manifest.json')
    m = json.load(open(mpath))
    m['host_permissions'] = [h.replace('__SERVER__', SERVER) for h in m['host_permissions']]
    if firefox:
        m['browser_specific_settings'] = {
            'gecko': {'id': 'opentrack@instinct-build.local', 'strict_min_version': '121.0'}
        }
    json.dump(m, open(mpath, 'w'), indent=2)

def zipdir(src, out):
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
        for root, _, files in os.walk(src):
            for f in sorted(files):
                p = os.path.join(root, f)
                z.write(p, os.path.relpath(p, src))

stage('build/chrome')
stage('build/firefox', firefox=True)
zipdir('build/chrome', 'build/opentrack-chrome.zip')
zipdir('build/firefox', 'build/opentrack-firefox.xpi')
print('built for', SERVER)
for f in ('build/opentrack-chrome.zip', 'build/opentrack-firefox.xpi'):
    print(f, os.path.getsize(f), 'bytes')
