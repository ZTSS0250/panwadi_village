// Runs the map builder of the Unity project outside Unity and checks the shapes it makes: node harness.mjs <libraries folder> <PanwadiHomecoming folder> <temporary folder>
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const [refs, project, scratch] = process.argv.slice(2), here = import.meta.dirname, editor = path.join(project, 'Assets/Editor');
// The stand-ins for Unity are those of the phone preview, which runs the same builder.
const sources = [path.join(here, 'Program.cs'), path.join(here, '../../PhonePreview/tools/export/EngineStandIns.cs'),
  ...fs.readdirSync(path.join(editor, 'Geometry')).filter(name => name.endsWith('.cs')).map(name => path.join(editor, 'Geometry', name)),
  ...['LandUse.cs', 'MapSource.cs', 'MapPrefabBuilder.cs', 'NightLightBuilder.cs'].map(name => path.join(editor, name)), path.join(project, 'Assets/Scripts/Map/MapDefinition.cs')];
const libraries = ['mscorlib', 'System', 'System.Core', 'System.Web.Extensions'].map(name => `-r:C:/Windows/Microsoft.NET/Framework64/v4.0.30319/${name}.dll`);
const program = path.join(scratch, 'geometry.exe');
fs.mkdirSync(scratch, { recursive: true });
run(path.join(refs, 'roslyn/x/tasks/net472/csc.exe'), ['-noconfig', '-nologo', '-nostdlib+', '-langversion:9.0', '-optimize+', '-nowarn:0649,0169,0414', `-out:${program}`, ...libraries, ...sources]);
run(program, [project]);

function run(file, args) {
  const { status, stdout, stderr, error } = spawnSync(file, args, { encoding: 'utf8' });
  const text = `${stdout || ''}${stderr || ''}`.trim();
  if (text) console.log(text);
  if (error || status !== 0) process.exit(1);
}
