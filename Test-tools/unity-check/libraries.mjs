// Compiles uGUI and the Input System once, as libraries for check.mjs: node libraries.mjs <libraries folder>
import fs from 'fs'; import path from 'path'; import { spawnSync } from 'child_process';
const refs = path.resolve(process.argv[2]); const csc = path.join(refs, 'roslyn/x/tasks/net472/csc.exe');
const defs = fs.readFileSync(path.join(import.meta.dirname, 'defines.txt'), 'utf8').trim();
const engineDir = path.join(refs, 'engine/x/lib/netstandard2.0');
export const engine = fs.readdirSync(engineDir).filter(f => /^UnityEngine/.test(f)).map(f => path.join(engineDir, f));
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
export function compile(name, sources, extraRefs = [], extraDefs = '', opts = []) {
  const out = path.join(refs, 'lib', name + '.dll'), rsp = path.join(refs, 'rsp', name + '.rsp');
  const q = s => '"' + s + '"';
  fs.writeFileSync(rsp, ['-nostdlib+ -nologo -langversion:9.0 -target:library -unsafe+ -deterministic+', ...opts, '-define:' + defs + (extraDefs ? ';' + extraDefs : ''), '-out:' + q(out), '-r:' + q(path.join(refs, 'netstd/x/ref/netstandard2.1/netstandard.dll')), ...engine.map(e => '-r:' + q(e)), ...extraRefs.map(e => '-r:' + q(e)), ...sources.map(q)].join('\n'));
  const t = Date.now(), r = spawnSync(csc, ['-noconfig', '@' + rsp], { encoding: 'utf8', maxBuffer: 1e8 }); const lines = (r.stdout + r.stderr).split(/\r?\n/).filter(l => /error|warning/.test(l));
  console.log(name, 'exit', r.status, ((Date.now() - t) / 1000).toFixed(1) + 's', 'errors', lines.filter(l => /error/.test(l)).length, 'warnings', lines.filter(l => /warning/.test(l)).length); return { ok: r.status === 0, lines, out };
}
export { walk, refs };
if (process.argv[1].endsWith('libraries.mjs')) {
  const show = r => { if (!r.ok) console.log(r.lines.filter(l => /error/.test(l)).slice(0, 14).map(l => l.replace(/^.*[\\/](?=[^\\/]+\.cs)/, '')).join('\n')); return r; };
  const ui = show(compile('UnityEngine.UI', walk(path.join(refs, 'ugui/x/uGUI-6000.3/com.unity.ugui/Runtime/UGUI')).filter(f => f.endsWith('.cs')), [], 'PACKAGE_PHYSICS;PACKAGE_PHYSICS2D;PACKAGE_ANIMATION;PACKAGE_UITOOLKIT;PACKAGE_INPUTSYSTEM', ['-warn:0']));
  if (ui.ok) show(compile('Unity.InputSystem', walk(path.join(refs, 'input/x/package/InputSystem')).filter(f => f.endsWith('.cs') && !/[\\/]Editor[\\/]|InputForUI/.test(f)), [ui.out], 'UNITY_INPUT_SYSTEM_ENABLE_UI;UNITY_INPUT_SYSTEM_ENABLE_PHYSICS;UNITY_INPUT_SYSTEM_PLATFORM_SCROLL_DELTA;UNITY_INPUT_SYSTEM_INPUT_MODULE_SCROLL_DELTA;UNITY_INPUT_SYSTEM_SENDPOINTERHOVERTOPARENT;UNITY_INPUT_SYSTEM_PLATFORM_POLLING_FREQUENCY;UNITY_ANDROID', ['-warn:0']));
}
