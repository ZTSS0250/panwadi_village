# Handover note, 2 January 2027

This repository has the app up to 0.7.1, and the Unity project now has the same content. It is checked as far as that is possible without Unity, but it has never run in Unity. Two newer apps, 0.8 and 0.9, are finished on the owner's PC, and their sources will follow. This note says where things stand and how to go on.

## Where things stand

| Version | What it brings | State |
|---|---|---|
| 0.1 to 0.5 | The village from open map data, the businessman, camera and controls, houses in the style of the region, heights of the land | Finished |
| 0.6 | Day and night, clouds, rain and thunder, street lamps, birds | Finished, kept under the Git tag `v0.6` |
| **0.7** | Temples, tractor, cars, buses, trucks, motorcycles, sounds | **App finished: [Panwadi-Preview-0.7.1.apk](PhonePreview/Panwadi-Preview-0.7.1.apk).** The code for the Unity project is finished too, but nobody has started it yet: [Unity notes](PanwadiHomecoming/Documentation/UNITY_NOTES_0.7.md) |
| 0.8 | He drives a car or a motorcycle, rides in an auto-rickshaw, and the police come when he steals a vehicle | App finished on 1 January 2027. Not in this repository yet, and not in the Unity project |
| 0.9 | Villagers, hand pump, cricket, school, cows, oxen, dogs, "Ram Ram" | App finished on 2 January 2027. Not in this repository yet, and not in the Unity project |
| 1.0 | The flight to Indore, the airport and the car journey, as a film before the game | In work |
| Later | Shops, and everything since 0.8 in the Unity project | Not started |

The project has two parts that show the same village:

- `PanwadiHomecoming` is the real game, a Unity project. **It has never been opened in Unity.** Compilers and tests outside Unity have checked it: see [what was checked, and how](PanwadiHomecoming/Documentation/UNITY_NOTES_0.7.md#what-was-checked-and-how).
- `PhonePreview` is a small app without Unity, to see the village on a phone now. It was tested on a PC with a simulated phone, never on a real one.

## How to go on

Open this folder in VS Code, start Claude Code and write: **Read HANDOVER.md and go on.** The preview comes first, and then its rules go into the Unity project, as in 0.7. What 0.8 and 0.9 bring stands at the end of this note: the Unity project still needs all of it.

As soon as there is room for Unity, its first start matters more than anything new. [SETUP.md](PanwadiHomecoming/Documentation/SETUP.md) has the steps and a list of tests. The Unity notes say [what nobody has checked](PanwadiHomecoming/Documentation/UNITY_NOTES_0.7.md#what-nobody-has-checked), so look at that first.

## What 0.7 has

All of this is in the app and in the Unity project.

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

The five faults of the Unity project that stood here are repaired. Three small ones are left. The [Unity notes](PanwadiHomecoming/Documentation/UNITY_NOTES_0.7.md#known-faults) say where they come from.

| Where | What happens |
|---|---|
| Unity project | 18 of the 88 lamps on poles hang so close to a house that a part of its wall turns white at night |
| App and Unity project | A vehicle that stands across the road can be touched at a corner by another one |
| App and Unity project | Seen from close by, the ends of the sleeves of two men and the hem of the sari look like the teeth of a saw |

## What is needed from the owner

1. **How 0.7 runs on the phone:** the model of the phone, the number behind "frames per second" in the pause menu, what looks wrong, and which sounds are too loud, too quiet or odd.
2. **Real places:** temples, mosque, bus stop, school and important houses, marked on the private map page "Panwadi ka naksha". Until then these places stay guessed.
3. **Room for Unity:** about 30 GB of free disk space on this PC, or another PC. Without Unity the real game cannot be started or tested.
4. **Three places with an unclear licence:** bus stand, Ramlal Chowk and well. If their positions are confirmed from own knowledge, the question is settled. See [ASSET_LICENSES.md](PanwadiHomecoming/Documentation/ASSET_LICENSES.md).

## Not in this repository

- **The signing key**, `PhonePreview/signing` with `preview.p12` and `password.txt`. It exists only on the owner's PC. Keep a private copy: without it a new version cannot be installed over the old one. Never upload it.
- The older apps 0.1 to 0.7, which are in `PhonePreview/older` on the same PC.
- Two recordings of playing children, because nobody has checked what they say.

## What 0.8 and 0.9 bring

The owner asked for all of this. Both apps do it, and the Unity project has to do the same.

**0.8: driving, auto-rickshaw, police**

- One car and one motorcycle belong to him. He walks up to a parked vehicle, taps a button and drives: the joystick steers, two buttons are for speed and brake.
- He stops an auto-rickshaw at the roadside, rides along and gets off where he likes.
- Taking a vehicle that belongs to somebody else is theft. The owner shouts, and after a while a police jeep comes after him. If he brings the vehicle back in time, he gets off with a warning. If he is caught, he pays a fine and loses some hours, and the vehicle goes back to its owner.
- No weapons and no fighting. That was the first rule of this game.
- No police station on the map: nobody has told us whether Panwadi has one, or where.

**0.9: the people and animals of the village**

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
