// Builds Panwadi-Preview-<version>.apk. Needs Node 22, JDK 17 or newer and Google Chrome, but not Unity or the Android SDK.
// Usage: node build.mjs <work folder> [stage ...]      stages: tools, export, bake, sounds, page, apk (all of them if none is named)
// The work folder holds downloads and temporary files and can be deleted at any time.
import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const preview = path.dirname(here);
const project = path.join(preview, '../PanwadiHomecoming');
const [workFolder, ...stages] = process.argv.slice(2);
const work = path.resolve(workFolder);
const inWork = (...parts) => path.join(work, ...parts);
const java = process.env.JAVA_HOME || newestJdk();

const Google = 'https://dl.google.com/dl/android/maven2/com/android/tools';
const Downloads = {
  'aapt2.jar': [`${Google}/build/aapt2/9.5.3-16666295/aapt2-9.5.3-16666295-windows.jar`, 'bae5037fd082378ef76cdb29fa16068973bbce53'],
  'apksig.jar': [`${Google}/build/apksig/9.5.3/apksig-9.5.3.jar`, '4b5fb2950c949258167c18b868e66d7a6f49ec3a'],
  'r8.jar': [`${Google}/r8/9.6.3/r8-9.6.3.jar`, '09090b588cf8f8d2c7dcf3a785db3a9c40d62d5c'],
  // Android 14 classes and resources, built from the open source code by the Robolectric project.
  'android-all-14.jar': ['https://repo1.maven.org/maven2/org/robolectric/android-all/14-robolectric-10818077/android-all-14-robolectric-10818077.jar', '94b1490a891e9be559aa35c87cd8a0c163f32d83'],
  // The C# compiler for the export stage.
  'roslyn.zip': ['https://api.nuget.org/v3-flatcontainer/microsoft.net.compilers.toolset/4.14.0/microsoft.net.compilers.toolset.4.14.0.nupkg', 'aa732c2d3dd84389ea14368a4f5ffb044701179e'],
  'esbuild.tgz': ['https://registry.npmjs.org/@esbuild/win32-x64/-/win32-x64-0.28.2.tgz'],
  'three.tgz': ['https://registry.npmjs.org/three/-/three-0.188.0.tgz'],
  // Only for vehicles.mjs and people.mjs, which make the light models.
  'meshoptimizer.tgz': ['https://registry.npmjs.org/meshoptimizer/-/meshoptimizer-1.3.0.tgz']
};
const Icons = ['ui_ring.png', 'ui_run.png', 'ui_jump.png', 'ui_pause.png'];

const all = { tools, export: exportVillage, bake, sounds, page, apk };
for (const name of stages.length ? stages : Object.keys(all)) await all[name]();

async function tools() {
  fs.mkdirSync(inWork('dl'), { recursive: true });
  for (const [name, [url, sha1]] of Object.entries(Downloads)) {
    const file = inWork('dl', name);
    if (!fs.existsSync(file)) fs.writeFileSync(file, Buffer.from(await (await fetch(url)).arrayBuffer()));
    if (sha1 && createHash('sha1').update(fs.readFileSync(file)).digest('hex') !== sha1) throw new Error(`${name} is damaged. Delete it and try again.`);
  }

  for (const [archive, folder] of [['aapt2.jar', 'aapt2'], ['roslyn.zip', 'roslyn'], ['esbuild.tgz', 'esbuild'], ['three.tgz', 'node_modules/three'], ['meshoptimizer.tgz', 'node_modules/meshoptimizer']]) {
    if (fs.existsSync(inWork(folder))) continue;
    fs.mkdirSync(inWork(folder), { recursive: true });
    run('C:/Windows/System32/tar.exe', ['-xf', inWork('dl', archive), '-C', inWork(folder), ...(archive.endsWith('.tgz') ? ['--strip-components=1'] : [])]);
  }
}

/** Runs the Unity project's own map builder outside Unity, so that the preview shows the same village. The Unity project is only read. */
function exportVillage() {
  const editor = path.join(project, 'Assets/Editor'), out = inWork('export'), program = path.join(out, 'export.exe');
  fs.mkdirSync(out, { recursive: true });
  const sources = [...filesIn(path.join(here, 'export')), ...filesIn(path.join(editor, 'Geometry')), ...['LandUse.cs', 'MapSource.cs', 'MapPrefabBuilder.cs', 'NightLightBuilder.cs'].map(name => path.join(editor, name)), path.join(project, 'Assets/Scripts/Map/MapDefinition.cs')];
  const libraries = ['mscorlib', 'System', 'System.Core', 'System.Web.Extensions'].map(name => `-r:C:/Windows/Microsoft.NET/Framework64/v4.0.30319/${name}.dll`);
  run(inWork('roslyn/tasks/net472/csc.exe'), ['-noconfig', '-nologo', '-nostdlib+', '-langversion:9.0', '-optimize+', '-nowarn:0649,0169,0414', `-out:${program}`, ...libraries, ...sources.filter(name => name.endsWith('.cs'))]);
  run(program, [project, out]);
}

function bake() {
  run(process.execPath, [path.join(here, 'pack.mjs'), inWork('export'), inWork('www')]);
  run(process.execPath, [path.join(here, 'bake.mjs'), project, inWork('node_modules/three'), inWork('www'), work]);
}

/** Cuts the recordings, for the preview and for Unity. */
function sounds() {
  run(process.execPath, [path.join(here, 'sounds.mjs'), project, work]);
}

function page() {
  for (const name of Icons) fs.copyFileSync(path.join(project, 'Assets/Textures/UI', name), inWork('www', name));
  fs.copyFileSync(path.join(preview, 'src/index.html'), inWork('www/index.html'));
  fs.copyFileSync(path.join(preview, 'LICENSES.txt'), inWork('www/LICENSES.txt'));
  for (const name of ['sounds.ogg', 'sounds.json']) fs.copyFileSync(inWork('sounds', name), inWork('www', name));
  for (const name of ['Settings/daylight.json', 'Settings/soundscape.json', 'Models/Village/birds.json']) fs.copyFileSync(path.join(project, 'Assets', name), inWork('www', path.basename(name)));
  fs.writeFileSync(inWork('www/traffic.json'), JSON.stringify(JSON.parse(fs.readFileSync(path.join(project, 'Assets/Maps/panwadi_map.json'), 'utf8')).traffic));
  // Vehicles and people. Their pictures come from the stage "bake".
  for (const [folder, list, prefix] of [['Vehicles', 'vehicles', 'vehicle'], ['People', 'people', 'person']]) {
    const models = path.join(project, 'Assets/Models', folder), names = fs.readdirSync(models).filter(name => name.endsWith('.bytes')).map(name => path.basename(name, '.bytes'));
    for (const name of names) fs.copyFileSync(path.join(models, `${name}.bytes`), inWork('www', name === 'movements' ? 'movements.bin' : `${prefix}_${name}.bin`));
    fs.writeFileSync(inWork(`www/${list}.json`), JSON.stringify(names.filter(name => name !== 'movements')));
  }
  // Old enough for phones whose WebView has not been updated for years.
  run(inWork('esbuild/esbuild.exe'), [path.join(preview, 'src/main.js'), '--bundle', '--minify', '--format=iife', '--target=chrome66', '--legal-comments=none', '--log-level=warning', `--outfile=${inWork('www/game.js')}`],
    { NODE_PATH: inWork('node_modules') });
}

function apk() {
  const android = path.join(preview, 'android'), framework = inWork('dl/android-all-14.jar'), aapt2 = inWork('aapt2/aapt2.exe');
  const out = inWork('build');
  fs.rmSync(out, { recursive: true, force: true });
  for (const folder of ['java', 'classes', 'dex']) fs.mkdirSync(path.join(out, folder), { recursive: true });
  // No folders inside assets: aapt2 on Windows writes them with backslashes, and Android would not find the files.
  fs.cpSync(inWork('www'), path.join(out, 'assets'), { recursive: true });

  run(aapt2, ['compile', '--dir', path.join(android, 'res'), '-o', path.join(out, 'resources.zip')]);
  run(aapt2, ['link', '-I', framework, '--manifest', path.join(android, 'AndroidManifest.xml'), '-A', path.join(out, 'assets'), '--java', path.join(out, 'java'), '-o', path.join(out, 'unsigned.apk'), path.join(out, 'resources.zip')]);

  const sources = [...filesIn(path.join(android, 'java')), ...filesIn(path.join(out, 'java'))];
  run(path.join(java, 'bin/javac.exe'), ['--release', '8', '-Xlint:-options', '-classpath', framework, '-d', path.join(out, 'classes'), ...sources]);
  run(path.join(java, 'bin/java.exe'), ['-cp', inWork('dl/r8.jar'), 'com.android.tools.r8.D8', '--release', '--min-api', '26', '--lib', framework, '--lib', java, '--output', path.join(out, 'dex'), ...filesIn(path.join(out, 'classes'))]);
  run(path.join(java, 'bin/jar.exe'), ['--update', '--file', path.join(out, 'unsigned.apk'), '-C', path.join(out, 'dex'), 'classes.dex']);

  // The key and its password stay on the developer's computer: .gitignore leaves the folder out. Only the same key lets a newer preview be installed over an older one.
  const keystore = path.join(preview, 'signing/preview.p12'), passwordFile = path.join(preview, 'signing/password.txt'), isNew = !fs.existsSync(keystore);
  if (isNew) {
    fs.mkdirSync(path.dirname(keystore), { recursive: true });
    fs.writeFileSync(passwordFile, randomUUID());
  }

  const password = fs.readFileSync(passwordFile, 'utf8').trim();
  if (isNew) run(path.join(java, 'bin/keytool.exe'), ['-genkeypair', '-keystore', keystore, '-storetype', 'PKCS12', '-storepass', password, '-alias', 'preview', '-keyalg', 'RSA', '-keysize', '2048', '-validity', '10000', '-dname', 'CN=Panwadi Preview']);

  const version = fs.readFileSync(path.join(android, 'AndroidManifest.xml'), 'utf8').match(/android:versionName="([^"]+)"/)[1];
  const signed = path.join(out, 'signed.apk'), result = path.join(preview, `Panwadi-Preview-${version}.apk`);
  run(path.join(java, 'bin/java.exe'), ['-cp', inWork('dl/apksig.jar'), path.join(here, 'Sign.java'), path.join(out, 'unsigned.apk'), signed, keystore, password, 'preview']);
  checkContents(signed, path.join(out, 'assets'));
  fs.copyFileSync(signed, result);
  console.log(`${result}: ${(fs.statSync(result).size / 1048576).toFixed(1)} MB`);
}

/** Every file of the page must be in the APK under the name that MainActivity asks for. */
function checkContents(file, assets) {
  const { stdout } = spawnSync(path.join(java, 'bin/jar.exe'), ['--list', '--file', file], { encoding: 'utf8' });
  const names = new Set(stdout.split(/\r?\n/));
  const missing = ['AndroidManifest.xml', 'classes.dex', 'resources.arsc', ...fs.readdirSync(assets).map(name => `assets/${name}`)].filter(name => !names.has(name));
  if (missing.length) throw new Error(`The APK is incomplete: ${missing.join(', ')}`);
}

function run(program, args, env = {}) {
  const { status, stdout, stderr, error } = spawnSync(program, args, { encoding: 'utf8', env: { ...process.env, ...env } });
  const text = `${stdout || ''}${stderr || ''}`.trim();
  if (text) console.log(text);
  if (error || status !== 0) throw new Error(`${path.basename(program)} failed${error ? `: ${error.message}` : ''}`);
}

function filesIn(folder) {
  return fs.readdirSync(folder, { recursive: true, withFileTypes: true }).filter(entry => entry.isFile()).map(entry => path.join(entry.parentPath, entry.name));
}

function newestJdk() {
  const root = 'C:/Program Files/Java';
  const name = fs.existsSync(root) && fs.readdirSync(root).filter(folder => folder.startsWith('jdk')).sort().pop();
  if (!name) throw new Error('No JDK found. Install one or set JAVA_HOME.');
  return path.join(root, name);
}
