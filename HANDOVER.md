# Handover note, 31 December 2026, evening

The app is finished up to 0.7.1. The Unity side of 0.7 is being written: until this note says otherwise, its new code is neither complete nor checked. This note says where things stand and how to go on.

## Where things stand

| Version | What it brings | State |
|---|---|---|
| 0.1 to 0.5 | The village from open map data, the businessman, camera and controls, houses in the style of the region, heights of the land | Finished |
| 0.6 | Day and night, clouds, rain and thunder, street lamps, birds | Finished, kept under the Git tag `v0.6` |
| **0.7** | Temples, tractor, cars, buses, trucks, motorcycles, sounds | **App finished: [Panwadi-Preview-0.7.1.apk](PhonePreview/Panwadi-Preview-0.7.1.apk).** The code for the Unity project is being written |
| 0.8, first app | He drives a car or a motorcycle, rides in an auto-rickshaw, and the police come when he steals a vehicle | Not started |
| 0.8, second app | Villagers, hand pump, cricket, school, cows, oxen, dogs, "Ram Ram" | Not started. Some material is in [For-0.8](For-0.8/CREDITS.md) |
| Later | Shops, then the flight, the airport and the car journey | Not started |

The project has two parts that show the same village:

- `PanwadiHomecoming` is the real game, a Unity project. **It has never been opened in Unity.** Only a C# compiler has checked the code.
- `PhonePreview` is a small app without Unity, to see the village on a phone now. It was tested on a PC with a simulated phone, never on a real one.

## How to go on

Open this folder in VS Code, start Claude Code and write: **Read HANDOVER.md and continue with the Unity side of 0.7.** Or, if the app matters more: **continue with 0.8.**

The Unity side of 0.7 needs:

1. C# code for traffic, vehicles, drivers and riders, sounds and the flags of the temples. The preview is the pattern: `traffic.js`, `vehicles.js`, `people.js` and `sounds.js` in `PhonePreview/src`. Both parts read the same files: `Assets/Maps/panwadi_map.json`, `Assets/Models/Vehicles`, `Assets/Settings/soundscape.json`.
2. The five repairs below.
3. New texts for the documents in `PanwadiHomecoming/Documentation`. Apart from the licence list and the Unity notes they still describe version 0.5.

## What 0.7 has

| Part | What to know |
|---|---|
| Four temples | Their places and their looks are invented, because no open map shows a temple of Panwadi. The village map calls them "Temple (place guessed)" |
| 19 kinds of vehicles | They drive on NH 52 and on the village roads. Which vehicles drive where is invented. Logos and number plates were removed where they were found |
| Drivers, riders and passengers | They were checked in pictures taken on the PC |
| Sounds | 40 short sounds cut from 18 recordings, and engines made by the program. Their loudness was measured, but **nobody has listened to them** |

## What 0.7.1 repairs

- At the start point the camera stood in the lane and jumped with every passing vehicle. The bus stop now stands 1.8 m further from the road.
- Trucks and buses drove through the camera, because every vehicle counted as 1.7 m high.
- The bus braked much too hard at its stop.
- Trolleys brushed the walls of some houses in narrow bends. The driving lines keep more distance there. Two houses that stood only 2.0 m apart on the main village road now leave 2.9 m.
- After some minutes with the sound switched off, all birds called at once when it came back.
- Seven small faults: among them the time of day after a restart, sounds behind the error page, and the symbol of a temple hidden under names on the village map.

## Known faults

All of them are in the Unity project.

| # | Where | What happens | Repair |
|---|---|---|---|
| 1 | `NightLights.cs`, line 111 | At night the walls behind door bulbs turn white | See [Unity notes](PanwadiHomecoming/Documentation/UNITY_NOTES_0.6.md) |
| 2 | `Rain.cs`, line 49 | Hardly any rain for 0.4 seconds after a quick half turn | See Unity notes |
| 3 | `HudPrefabBuilder.cs`, lines 129 and 131, `SceneBuilder.cs`, lines 74 and 76 | Two long texts are cut off on 4:3 screens | See Unity notes |
| 4 | `WindowLight.shader`, line 17 | A number is outside the range that Unity allows | `Offset -1, -1` |
| 5 | `NightLightBuilder.cs`, line 50 | Lit windows glow by day in the editor, not in the game | After that line add `windows[group].enabled = false;` |

## What is needed from the owner

1. **How 0.7 runs on the phone:** the model of the phone, the number behind "frames per second" in the pause menu, what looks wrong, and which sounds are too loud, too quiet or odd.
2. **Real places:** temples, mosque, bus stop, school and important houses, marked on the private map page "Panwadi ka naksha". Until then these places stay guessed.
3. **Room for Unity:** about 30 GB of free disk space on this PC, or another PC. Without Unity the real game cannot be started or tested.
4. **Three places with an unclear licence:** bus stand, Ramlal Chowk and well. If their positions are confirmed from own knowledge, the question is settled. See [ASSET_LICENSES.md](PanwadiHomecoming/Documentation/ASSET_LICENSES.md).

## Not in this repository

- **The signing key**, `PhonePreview/signing` with `preview.p12` and `password.txt`. It exists only on the owner's PC. Keep a private copy: without it a new version cannot be installed over the old one. Never upload it.
- The older apps 0.1 to 0.7, which are in `PhonePreview/older` on the same PC.
- Two recordings of playing children, because nobody has checked what they say.

## Plan for 0.8

The owner asked for all of this. It comes in two apps, so that the first can be tried early.

**First app: driving, auto-rickshaw, police**

- One car and one motorcycle belong to him. He walks up to a parked vehicle, taps a button and drives: the joystick steers, two buttons are for speed and brake.
- He stops an auto-rickshaw at the roadside, rides along and gets off where he likes.
- Taking a vehicle that belongs to somebody else is theft. The owner shouts, and after a while a police jeep comes after him. If he brings the vehicle back in time, he gets off with a warning. If he is caught, he pays a fine and loses some hours, and the vehicle goes back to its owner.
- No weapons and no fighting. That was the first rule of this game.
- No police station on the map: nobody has told us whether Panwadi has one, or where.

**Second app: the people and animals of the village**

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
node tests/sounds.mjs <work folder>                   whether every sound plays at the right time and is not too loud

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
