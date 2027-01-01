// Compiles the sounds and the traffic of the Unity project into a console program, for compare.mjs, steps.mjs and mix.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { run } from '../traffic/compile.mjs';

export { run };

const Framework = 'C:/Windows/Microsoft.NET/Framework64/v4.0.30319';
const Scripts = { Vehicle: ['TrafficPlan', 'VehicleModel', 'TrafficRoute', 'Vehicle', 'Traffic'], Audio: ['Soundscape', 'SoundSpots', 'SoundLoop', 'EngineVoice', 'AudioManager', 'Limiter', 'Footsteps'] };

/**
 * @param libraries the folder of unity-check, for the C# compiler
 * @param isExact   counts with "double" instead of "float", as JavaScript does
 * @returns the path of the program
 */
export function compile(libraries, project, folder, isExact = false) {
  const work = path.resolve(folder, isExact ? 'exact' : 'shipped'), program = path.join(work, 'sounds.exe');
  fs.mkdirSync(work, { recursive: true });
  const own = ['StandIns.cs', 'Village.cs', 'Program.cs', 'MixTest.cs'].map(name => path.join(import.meta.dirname, name));
  const scripts = Object.entries(Scripts).flatMap(([part, names]) => names.map(name => path.resolve(project, 'Assets/Scripts', part, `${name}.cs`)));
  const sources = [...own, ...scripts].map(file => {
    if (!isExact) return file;
    const copy = path.join(work, path.basename(file));
    fs.writeFileSync(copy, fs.readFileSync(file, 'utf8').replace(/\bfloat\b/g, 'double').replace(/\b(\d[\d.]*(?:e-?\d+)?)f\b/g, '$1d'));
    return copy;
  });
  // 0649: Unity fills the fields that seem to be empty.
  const references = ['mscorlib', 'System', 'System.Core', 'System.Web.Extensions'].map(name => `-r:${Framework}/${name}.dll`);
  run(path.join(libraries, 'roslyn/x/tasks/net472/csc.exe'), ['-noconfig', '-nologo', '-nostdlib+', '-langversion:9.0', '-optimize+', '-platform:x64', '-nowarn:0649', `-out:${program}`, ...references, ...sources]);
  return program;
}
