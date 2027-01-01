// Compiles the traffic of the Unity project into a console program, for drive.mjs and compare.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const Framework = 'C:/Windows/Microsoft.NET/Framework64/v4.0.30319';
const Scripts = ['TrafficPlan', 'VehicleModel', 'TrafficRoute', 'Vehicle', 'Traffic'];

/**
 * @param libraries the folder of unity-check, for the C# compiler
 * @param isExact   counts with "double" instead of "float", as JavaScript does
 * @returns the path of the program
 */
export function compile(libraries, project, folder, isExact = false) {
  const work = path.resolve(folder, isExact ? 'exact' : 'shipped'), program = path.join(work, 'traffic.exe');
  fs.mkdirSync(work, { recursive: true });
  const own = ['StandIns.cs', 'Program.cs', 'DriveTest.cs'].map(name => path.join(import.meta.dirname, name)), scripts = Scripts.map(name => path.resolve(project, 'Assets/Scripts/Vehicle', `${name}.cs`));
  const sources = [...own, ...scripts].map(file => {
    if (!isExact) return file;
    const copy = path.join(work, path.basename(file));
    fs.writeFileSync(copy, fs.readFileSync(file, 'utf8').replace(/\bfloat\b/g, 'double').replace(/\b(\d[\d.]*(?:e-?\d+)?)f\b/g, '$1d'));
    return copy;
  });
  const references = ['mscorlib', 'System', 'System.Core', 'System.Web.Extensions'].map(name => `-r:${Framework}/${name}.dll`);
  run(path.join(libraries, 'roslyn/x/tasks/net472/csc.exe'), ['-noconfig', '-nologo', '-nostdlib+', '-langversion:9.0', '-optimize+', '-platform:x64', `-out:${program}`, ...references, ...sources]);
  return program;
}

/** Shows what the program writes. Returns whether it ended well. */
export function run(program, args, isTest = false) {
  const { status, error } = spawnSync(program, args.map(String), { stdio: 'inherit' });
  if (error || (status !== 0 && !isTest)) throw new Error(`${path.basename(program)} failed${error ? `: ${error.message}` : ''}`);
  return status === 0;
}
