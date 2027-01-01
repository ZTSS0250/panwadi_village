# Test tools

Helper scripts for tests and pictures. The game does not need them. They were used on Windows with Node 22, JDK 21 and Google Chrome.

`<work>` is the work folder of [PhonePreview/tools/build.mjs](../PhonePreview/tools/build.mjs), after its stages have run once. The normal tests are in `PhonePreview/tests`.

## `pictures`: look at the preview without a phone

Set the variable `WORK0` to `<work>` first. The pictures go to `<work>/shots`. All places are metres on the map: x to the east, north to the north.

| Script | What it does |
|---|---|
| `hours.mjs` | The player's view from one place at given hours and weather, for example `node hours.mjs -458 172 0 "morning 7.5 clear \| night 21 rain"` |
| `spots.mjs` | The player's view from several places |
| `play.mjs` | The same, and `road` as heading looks along the nearest road |
| `look.mjs` | A free camera |
| `garage.mjs` | Every vehicle alone, in three colours |
| `riders.mjs` | A vehicle with its people, as if it were moving |
| `birdwatch.mjs` | Follows the birds |
| `what.mjs` | No picture: counts triangles and draw calls by kind |
| `pics.mjs`, `crop.mjs` | Put several pictures on one sheet |

`phone.mjs` is the shared part: Chrome as a phone with a touch screen.

## `android`: test the Java part on simulated Android versions

1. `node get.mjs <folder>` downloads Robolectric and four Android versions, about 760 MB. The path of the folder must have no blank.
2. Build the APK.
3. `node robo.mjs <folder> <work> compile`
4. `node robo.mjs <folder> <work> 34`, then also 26, 30 and 36

## `unity-check`: compile the Unity scripts without Unity

`node check.mjs <libraries> ../../PanwadiHomecoming`

This finds errors in the C# code. It is not a test in Unity. The libraries belong to Unity and are not in this repository. `<libraries>` needs these folders:

| Folder | Content |
|---|---|
| `engine/x` | NuGet package `UnityEngine.Modules` 6000.3.31, unpacked |
| `editor2021/x` | NuGet package `Unity3D.SDK` 2021.1.14.1, unpacked |
| `netstd/x` | NuGet package `NETStandard.Library.Ref` 2.1.0, unpacked |
| `roslyn/x` | NuGet package `Microsoft.Net.Compilers.Toolset` 4.14.0, unpacked |
| `ugui/x`, `input/x` | Unity's published source code of uGUI 2.0.0 and of the Input System 1.20.2. `node libraries.mjs <libraries>` compiles both into `lib` |

## `geometry`: check the shapes of the map builder

`node harness.mjs <libraries> ../../PanwadiHomecoming <temporary folder>`

This runs the map builder of the Unity project outside Unity. It checks the roads, the roofs, the heights of the land, the lamps, the temples, and the places for birds and sounds. That takes about a minute. The stand-ins for Unity are those of the phone preview, `PhonePreview/tools/export/EngineStandIns.cs`.

This test and the two below use only the compiler `roslyn/x` from `<libraries>`.

## `traffic`: let the vehicles of the Unity project drive

Both scripts run `Assets/Scripts/Vehicle` of the Unity project outside Unity.

| Command | What it does |
|---|---|
| `node drive.mjs <libraries> ../../PanwadiHomecoming <temporary folder> [seeds] [minutes] [steps for each second] [first seed]` | Six seeds of four minutes, if nothing else is said. Looks for vehicles that touch each other or hang somewhere. Then somebody steps in front of a vehicle on every route, stands below a bridge, and blocks the highway for ten minutes. Also checks that no memory is taken while no new vehicle comes |
| `node compare.mjs <libraries> ../../PanwadiHomecoming <temporary folder> [exact \| shipped \| both] [seed ...]` | Lets `PhonePreview/src/traffic.js` and the C# code drive with the same dice and the same player, and compares all routes, speeds and vehicles. `exact` counts with 64 bits on both sides, so that only a slip in the rules can make a difference. `shipped` counts as Unity does |

## `sounds`: compare the sounds by numbers

These scripts run `Assets/Scripts/Audio` of the Unity project outside Unity. Nothing can be heard.

| Command | What it does |
|---|---|
| `node compare.mjs <libraries> ../../PanwadiHomecoming <temporary folder> [exact \| shipped \| both] [seed ...]` | Compares every sound with `PhonePreview/src/sounds.js`: when it plays, how loud, how high and from which side. Then the limiter with the one of a browser |
| `node steps.mjs <libraries> ../../PanwadiHomecoming <temporary folder>` | Compares when his steps sound with `PhonePreview/src/footShadows.js` |
| `node mix.mjs <libraries> ../../PanwadiHomecoming <temporary folder> [minutes] [seed] [scene]` | Adds up the real recordings in 2 minutes of each scene and measures how loud everything is together behind the limiter. What is above 1 would be cut off |

Run the two `compare.mjs` whenever the rules change on one of the two sides.
