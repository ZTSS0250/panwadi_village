# Handover note, 31 December 2026

Work stopped in the middle of version 0.7. This note says where things stand and how to go on.

## Where things stand

| Version | What it brings | State |
|---|---|---|
| 0.1 to 0.5 | The village from open map data, the businessman, camera and controls, houses in the style of the region, heights of the land | Finished |
| **0.6** | Day and night, clouds, rain and thunder, street lamps, birds | **Finished. This is the newest app: [Panwadi-Preview-0.6.apk](PhonePreview/Panwadi-Preview-0.6.apk)** |
| 0.7 | Temples, tractor, cars, buses, trucks, motorcycles, sounds | **Half done. There is no app of it yet** |
| 0.8 | Villagers, hand pump, cricket, school, cows, oxen, dogs, "Ram Ram" | Not started. Some material is in [For-0.8](For-0.8/CREDITS.md) |
| Later | Shops, then the flight, the airport and the car journey | Not started |

The project has two parts that show the same village:

- `PanwadiHomecoming` is the real game, a Unity project. **It has never been opened in Unity.** Only a C# compiler has checked the code.
- `PhonePreview` is a small app without Unity, to see the village on a phone now. It was tested on a PC with a simulated phone, never on a real one.

The files here are the unfinished 0.7. The finished files of 0.6 are kept under the Git tag `v0.6`.

## How to go on

Open this folder in VS Code, start Claude Code and write: **Read HANDOVER.md and continue with 0.7.**

To finish 0.7, in this order:

1. Repair the build stage `export` (fault 1 below).
2. Repair the bus at its stop (fault 2).
3. Repair the jumping shadows (fault 3). The app 0.6 has this fault too.
4. Play the sounds: write `PhonePreview/src/sounds.js`, let `build.mjs` copy the sound file into the app, and add "Sound: on/off" to the pause menu. The sounds are already cut.
5. Show the four temples on the village map as "Temple (place guessed)". Update the texts in the app and in the documents that still say "no temples, no vehicles, no sounds".
6. Let the app prepare vehicles and people while the main menu is open (`prepareEverything` in `src/main.js`). Otherwise the picture can stop for a moment when the first one appears.
7. Set version 0.7 (`versionCode` 7) in `android/AndroidManifest.xml`, run all build stages and all tests, and build the APK.

After that comes the Unity side: repair faults 4 to 8 and write the C# code for vehicles, riders, sounds and temple flags. Then 0.8 can start.

## What 0.7 has so far

| Part | State |
|---|---|
| Four temples | Built in the preview and in the Unity map builder. Their places and their looks are invented, because no open map shows a temple of Panwadi |
| 19 kinds of vehicles | They drive on NH 52 and on the village roads, stop when he stands in the way, and have lights at night. Logos and number plates were removed where they were found |
| Drivers, riders and passengers | They sit correctly in the pictures taken on the PC |
| Sounds | 40 short sounds cut from 18 recordings. Nothing plays them yet, and **nobody has listened to them** |
| Unity | Has the files of the models, pictures and sounds, but no code that uses them |

Checked on the unfinished state: the C# code compiles without errors or warnings, the Java part passes its 15 tests on simulated Android 8 and 14, and the traffic test fails (fault 2). All other tests ran last on 0.6 and passed there.

## Known faults

| # | Where | What happens | Repair |
|---|---|---|---|
| 1 | `PhonePreview/tools/export/EngineStandIns.cs` | The build stage `export` does not compile, so no new APK can be built from scratch | In `namespace Panwadi` add `class BirdPerches : UnityEngine.Component { public void SetUp(UnityEngine.Vector3[] spots) { } }` |
| 2 | `PhonePreview/src/traffic.js` | A bus that leaves its stop on NH 52 and a long truck from behind touch each other | The bus must wait longer for long vehicles. To see it: `node tests/traffic.mjs ../PanwadiHomecoming 6 3` |
| 3 | `PhonePreview/src/daylight.js`, line 14, and `DayCycle.cs`, line 22 | At 18:01 and at 6:53 the shadows jump to the other side, because sun and moon change places too early | Set the number to -0.157 in both files |
| 4 | `NightLights.cs`, line 111 (Unity) | At night the walls behind door bulbs turn white | See [Unity notes](PanwadiHomecoming/Documentation/UNITY_NOTES_0.6.md) |
| 5 | `Rain.cs`, line 49 (Unity) | Hardly any rain for 0.4 seconds after a quick half turn | See Unity notes |
| 6 | `HudPrefabBuilder.cs`, lines 129 and 131, `SceneBuilder.cs`, lines 74 and 76 (Unity) | Two long texts are cut off on 4:3 screens | See Unity notes |
| 7 | `WindowLight.shader`, line 17 (Unity) | A number is outside the range that Unity allows | `Offset -1, -1` |
| 8 | `NightLightBuilder.cs`, line 50 (Unity) | Lit windows glow by day in the editor, not in the game | After that line add `windows[group].enabled = false;` |

The documents in `PanwadiHomecoming/Documentation` still describe version 0.5, apart from the licence list and the Unity notes.

## What is needed from the owner

1. **How 0.6 runs on the phone:** the model of the phone, the number behind "frames per second" in the pause menu, and what looks wrong.
2. **Real places:** temples, mosque, bus stop, school and important houses, marked on the private map page "Panwadi ka naksha". Until then these places stay guessed.
3. **Room for Unity:** about 30 GB of free disk space on this PC, or another PC. Without Unity the real game cannot be started or tested.
4. **Three places with an unclear licence:** bus stand, Ramlal Chowk and well. If their positions are confirmed from own knowledge, the question is settled. See [ASSET_LICENSES.md](PanwadiHomecoming/Documentation/ASSET_LICENSES.md).

## Not in this repository

- **The signing key**, `PhonePreview/signing` with `preview.p12` and `password.txt`. It exists only on the owner's PC. Keep a private copy: without it a new version cannot be installed over the old one. Never upload it.
- The older apps 0.1 to 0.5, which are in `PhonePreview/older` on the same PC.
- Two recordings of playing children, because nobody has checked what they say.

## Plan for 0.8

- Villagers walk, sit and talk in groups. When he comes near, they turn to him, fold their hands and say "Ram Ram", as a voice and as text.
- Women fetch water at the hand pump, children play cricket, others walk to school.
- Cows and oxen stand and walk, some oxen pull a cart, dogs lie about or follow somebody.
- Vehicles stop for villagers too: `walkers` in `src/traffic.js` is already a list.
- Movements that no library has (pumping, batting, bowling, a pot on the head, folded hands, animals walking) are made by code with `PhonePreview/tools/skeleton.js`.

## Commands

You need Windows, Node 22, JDK 17 or newer, and Google Chrome. The work folder can be any folder outside the project. It fills with about 350 MB of downloads.

```
cd PhonePreview
node tools/build.mjs <work folder>                    all stages, ends with the APK
node tests/traffic.mjs ../PanwadiHomecoming 8 1       8 minutes of traffic, random seed 1
node tests/controls.mjs <work folder> walking         other parts: menus, map, trouble
node tests/walk.mjs <work folder> 1 20                random walks through the village
node tests/birds.mjs <work folder> 40                 40 minutes of bird life

cd ../PanwadiHomecoming
node Tools/map/build-map.mjs                          makes the map from the open data
```

More tools for pictures and for tests without a phone and without Unity are in [Test-tools](Test-tools/README.md).

[SETUP.md](PanwadiHomecoming/Documentation/SETUP.md) explains how to open the game in Unity 6000.3.31f1. On the first start Unity writes a `.meta` file next to every file. Add those files to Git as well.

## Rules that always apply

- Nothing from Google Maps, its satellite view or Street View goes into the game, not even traced.
- What is invented is called guessed. No invented place gets a real name.
- Every model, picture and sound gets its line in the licence list before it is used.
- No keys, passwords or private data in the project: this repository can be public.
