// Runs the map builder of the Unity project outside Unity and checks the shapes it makes: node harness.mjs <libraries folder> <PanwadiHomecoming folder> <temporary folder>
import fs from 'fs'; import path from 'path'; import { spawnSync } from 'child_process';
const [refs, project, scratch] = process.argv.slice(2); const fw = 'C:/Windows/Microsoft.NET/Framework64/v4.0.30319/'; const E = project + '/Assets/Editor/';
const src = ['Shim.cs', 'Program.cs'].map(f => path.join(import.meta.dirname, f)).concat(fs.readdirSync(E + 'Geometry').filter(f => f.endsWith('.cs')).map(f => E + 'Geometry/' + f), ['LandUse.cs', 'MapSource.cs', 'MapPrefabBuilder.cs'].map(f => E + f), project + '/Assets/Scripts/Map/MapDefinition.cs');
for (const d of ['harness', 'view/dump']) fs.mkdirSync(`${scratch}/${d}`, { recursive: true });
const exe = scratch + '/harness/harness.exe', rsp = scratch + '/harness/h.rsp';
fs.writeFileSync(rsp, ['-nostdlib+ -nologo -langversion:9.0 -target:exe -optimize+ -nowarn:0649,0169,0414', '-out:"' + exe + '"', ...['mscorlib', 'System', 'System.Core', 'System.Web.Extensions'].map(n => '-r:"' + fw + n + '.dll"'), ...src.map(s => '"' + s + '"')].join('\n'));
let r = spawnSync(refs + '/roslyn/x/tasks/net472/csc.exe', ['-noconfig', '@' + rsp], { encoding: 'utf8' }); console.log(r.stdout.replace(/^.*[\\/](?=[^\\/]+\.cs)/gm, '')); if (r.status) process.exit(1);
r = spawnSync(exe, [project, scratch + '/view/dump'], { encoding: 'utf8', timeout: 60000 }); console.log(r.stdout, r.stderr);
