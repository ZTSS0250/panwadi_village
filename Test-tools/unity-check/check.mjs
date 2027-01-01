// Compiles all scripts of the Unity project against Unity's own libraries: node check.mjs <libraries folder> <PanwadiHomecoming folder> [runtime | editor | all]
import fs from 'fs'; import path from 'path'; import { compile, walk, refs } from './libraries.mjs';
const project = process.argv[3], lib = n => path.join(refs, 'lib', n + '.dll');
const cs = d => walk(path.join(project, d)).filter(f => f.endsWith('.cs'));
const show = (r) => console.log([...new Set(r.lines)].slice(0, 40).map(l => l.replace(/^.*[\\/](?=[^\\/]+\.cs)/, '')).join('\n'));
const nowarn = ['-warn:4', '-nowarn:0169,0649,1701,1702'];
const only = process.argv[4] ?? 'all';
if (only !== 'editor') show(compile('Panwadi.Runtime', cs('Assets/Scripts'), [lib('UnityEngine.UI'), lib('Unity.InputSystem')], '', nowarn));
if (only === 'runtime') process.exit();
const stubs = path.join(import.meta.dirname, 'UrpStubs.cs'), changed = file => (fs.existsSync(file) ? fs.statSync(file).mtimeMs : 0);
if (changed(lib('UrpStubs')) < changed(stubs)) show(compile('UrpStubs', [stubs], [], '', nowarn));
// The only UnityEditor.dll published as a library is 2021.1. NamedBuildTarget and the rotation of the screen came later, so they are swapped or left out here and checked against Unity's 6000.3.31f1 source separately.
const tmp = path.join(refs, 'editor-copy'); fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp, { recursive: true });
const files = cs('Assets/Editor').map(f => { const o = path.join(tmp, path.basename(f)); fs.writeFileSync(o, fs.readFileSync(f, 'utf8').replaceAll('NamedBuildTarget.Android', 'BuildTargetGroup.Android').replace('PlayerSettings.Android.autoRotationBehavior = AndroidAutoRotationBehavior.Sensor;', '')); return o; });
const ed = compile('Panwadi.Editor', files, [lib('UnityEngine.UI'), lib('Unity.InputSystem'), lib('Panwadi.Runtime'), lib('UrpStubs'), path.join(refs, 'editor2021/x/lib/UnityEditor.dll'), path.join(refs, 'netstd/x/ref/netstandard2.1/mscorlib.dll')], 'UNITY_EDITOR', nowarn); show(ed);
