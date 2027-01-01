// Lets the vehicles of the Unity project drive outside Unity: no contacts, nobody hangs, everybody stops for a person and drives on afterwards.
// The same checks as PhonePreview/tests/traffic.mjs, and also a long jam, somebody below a bridge, and the memory.
// Usage: node drive.mjs <libraries folder> <PanwadiHomecoming folder> <temporary folder> [seeds] [minutes] [steps for each second] [first seed]
import { compile, run } from './compile.mjs';

const [libraries, project, folder, seeds = 6, minutes = 4, rate = 30, first = 1] = process.argv.slice(2);
process.exit(run(compile(libraries, project, folder), ['drive', project, first, seeds, minutes, rate], true) ? 0 : 1);
