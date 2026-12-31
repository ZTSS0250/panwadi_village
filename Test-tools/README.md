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

`node harness.mjs <libraries> ../../PanwadiHomecoming <temporary folder>` runs the map builder of the Unity project outside Unity and checks roads, roofs and terrain. **It does not compile at the moment.** Since 0.6 the map builder also needs `NightLightBuilder.cs` in the list of files in `harness.mjs`, and stand-ins for `NightLights` and `BirdPerches` in `Shim.cs`.
