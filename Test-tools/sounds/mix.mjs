// Mixes the real recordings the way the Unity project plays them, and measures how loud everything is together behind the limiter. What is above 1 would be cut off.
// Usage: node mix.mjs <libraries folder> <PanwadiHomecoming folder> <temporary folder> [minutes for each scene] [seed] [part of the name of a scene]
import { compile, run } from './compile.mjs';

const [libraries, project, folder, minutes = 2, seed = 1, ...scene] = process.argv.slice(2);
process.exit(run(compile(libraries, project, folder), ['mix', project, seed, minutes, ...scene], true) ? 0 : 1);
