# Development guide

Unity 6000.3.31f1 LTS, Universal Render Pipeline, C#, Android. Version 0.7. New here? Start with [SETUP.md](SETUP.md).

Everything that came after version 0.5 has its own page: day and night, weather, birds, temples, traffic, people and sounds are in the [Unity notes for version 0.7](UNITY_NOTES_0.7.md).

## Where the project stands

| Phase | State |
|---|---|
| 1. Project setup | Written |
| 2. Character, animation, camera, walking and running | Written. Jumping has no animation yet. |
| 3. Joystick and camera controls | Written |
| 4. Village prototype | Houses with 1 to 3 floors and the looks of the region, roads, paved and earth lanes, power poles, railway with one road below it, river, pond, bridges, fields, trees, a bus shelter and four temples, all on hilly ground. Day and night, clouds and rain, lamps, birds, and traffic with drivers and passengers. Still to come: shops, villagers on foot and animals. |
| 5. Real map data | Houses, roads, a third of the lanes, the heights of the land, trees, fields and the pond are real. The other lanes are estimated. The looks of the houses, the temples and the traffic are invented. The mosque is missing, and nobody has confirmed the place of the bus stop, see [MAP_DATA.md](MAP_DATA.md). |
| 6. Flight, airport and car journey | Not started. The three scenes exist but contain only a camera and a light. |
| 7. From the bus stop to exploring | Only the welcome title and the starting position |
| 8. Graphics, audio, optimisation | Sounds are written. Apart from the settings for mid-range phones nothing has been done for speed on a real phone, because none has been measured. |
| 9. Android test and APK | The build menu is written. No APK has been made. |

**The project has not been opened in Unity yet.** Up to 2 January 2027 it was checked in other ways:

- All scripts compile without errors or warnings: the game scripts against the engine libraries of 6000.3.31, the editor scripts against an older editor library.
- Every editor call was then looked up in Unity's published source code or documentation for 6000.3.
- The map builder ran outside Unity with small stand-ins for the engine. All 61 checks passed. For example, no wall faces inwards, no ground pokes through a road, no tree stands on one, every bridge clears the water, there are 3 m of air below the railway, and the player can reach 99.95% of the open ground and 1,438 of the 1,473 houses from the bus stop. The others stand wall to wall behind their neighbours.
- The code for weather, lamps, birds, traffic, vehicles, people and sounds ran outside Unity too, next to the code of the [phone preview](../../PhonePreview/README.md). The [notes](UNITY_NOTES_0.7.md#what-was-checked-and-how) say what was compared.
- The pictures in [previews](previews) were drawn by version 0.5 of the preview, which takes its shapes from the same map builder.

The programs for these checks are in [Test-tools](../../Test-tools/README.md). What only Unity can show: the import of the animations, the exact look of light and materials, how the controls feel, how it sounds, and the frame rate. The test list in SETUP.md covers these.

## Folders

| Folder | Contents |
|---|---|
| `Assets/Scripts` | Game code that runs on the phone (assembly `Panwadi.Runtime`) |
| `Assets/Editor` | Tools that build the project inside Unity (assembly `Panwadi.Editor`). They are not part of the game. |
| `Assets/Maps` | Map data. `Generated` is replaced on every map rebuild. |
| `Assets/Models`, `Assets/Textures`, `Assets/Audio` | Source art |
| `Assets/Shaders` | Shaders for the sky, the rain, lamps, birds, flags, people and vehicles |
| `Assets/Scenes`, `Assets/Prefabs`, `Assets/Materials`, `Assets/Animations`, `Assets/Settings` | Filled by **Panwadi > Set Up Project**. `Assets/Settings` also holds the two tables `daylight.json` and `soundscape.json`. |
| `Tools/map` | Turns open data into the game map |
| `Tools/art` | Draws the textures |
| `Tools/life` | What birds, people, vehicles and sounds are made from. `birds.mjs` makes the birds, and `people.mjs`, `vehicles.mjs` and `sounds.mjs` in `PhonePreview/tools` make the rest. |
| `Documentation` | These guides, the labelled plan and the previews |

`Prefabs/Vehicles` and `Prefabs/Buildings` stay empty. Houses are part of the map prefab, and scripts draw the vehicles, the people and the birds.

## The Panwadi menu

| Command | What it does | What it replaces |
|---|---|---|
| Set Up Project | Settings, import of pictures and sounds, materials, map, traffic, prefabs, scenes | The same as the next command. Existing scenes, materials and all other prefabs stay as they are. |
| Rebuild Map From Data | Makes the village and the traffic from `Assets/Maps/panwadi_map.json` again | `Assets/Maps/Generated`, `PanwadiMap.asset` and `PanwadiTraffic.asset` in `Assets/Maps`, the prefab `PanwadiMap` and the three tree prefabs |
| Build Android APK | Makes a test build in `Builds` | The previous APK |

Put your own houses, trees and props into the **scene**, not into the `PanwadiMap` prefab. The next rebuild would delete them there.

## Scripts and where they belong

The set-up attaches all of these and fills in the fields. Use the table to check a scene, or to build one by hand: select the object, press **Add Component**, type the script name, then drag the listed objects into the fields. The scripts that are newer than version 0.5 have the same kind of table in the [notes](UNITY_NOTES_0.7.md#objects-and-fields).

### Village scene

| Script (in `Assets/Scripts`) | Attached to | Inspector fields |
|---|---|---|
| `Player/PlayerController` | `Businessman`, with a Character Controller | Settings: `PlayerMovementSettings`. Input: `ExplorationHud`. Camera Transform: `Main Camera`. |
| `Player/PlayerAnimationController` | `Businessman` | Player: `Businessman`. Settings: `PlayerMovementSettings`. Animator: its child `Model`. |
| `Player/CarriedBag` | `TravelBag`, child of `Businessman` | Grip: bone `Bip01 R Finger2`. Carrier: `Businessman`. |
| `Camera/ThirdPersonCameraController` | `Main Camera` | Settings: `ThirdPersonCameraSettings`. Input: `ExplorationHud`. Target: `Businessman`. Obstacles: every layer except Ignore Raycast. |
| `Map/MapManager` | `MapManager` | Definition: `Assets/Maps/PanwadiMap` |
| `Story/VillageArrival` | `VillageArrival` | Map, Player, Follow Camera, and Title Card: `ExplorationHud/TitleCard` |
| `UI/MobileInputManager` | `ExplorationHud` | Joystick, Look Area, Run Button, Jump Button |
| `UI/UIManager` | `ExplorationHud` | Input: `ExplorationHud`. The panels, buttons, slider and three labels inside the HUD, plus Map: `MapManager`, Player: `Businessman`, Camera Transform: `Main Camera`, Day: `DayCycle`, Weather: `Weather` and Sounds: `Sounds` |
| `UI/VirtualJoystick` | `JoystickZone` in the HUD | Background, Handle |
| `UI/TouchLookArea` | `LookArea` in the HUD | None |
| `UI/TouchButton` | `RunButton` and `JumpButton` in the HUD | Background: its own image |
| `UI/SafeAreaFitter` | `SafeArea` in the HUD and in the main menu | None |

The Character Controller uses height 1.8, radius 0.3, centre Y 0.93, slope limit 50, step offset 0.35 and skin width 0.03. `Businessman` and all its children are on the layer **Ignore Raycast**, so that the camera does not collide with him.

### Other scripts

| Script | Use |
|---|---|
| `UI/MainMenuController` | On `MainMenuCanvas` in the main menu scene. Fields: Play Button, Quit Button, Attribution Label, and Map: `Assets/Maps/PanwadiMap`. |
| `Core/GameManager` | Do not add it to a scene. It creates itself when the game starts and holds the state: main menu, cinematic, exploring or paused. |
| `Core/SceneFlow` | Not a component. It holds the scene names and loads scenes. |
| `Player/PlayerMovementSettings`, `Camera/ThirdPersonCameraSettings`, `Map/MapDefinition` | Data assets, not components |

## Change how it feels

No code is needed. Select the asset and change the numbers. Changes made to the first three during Play are kept.

| Asset in `Assets/Settings` | What you can change |
|---|---|
| `PlayerMovementSettings` | Walking speed (1.6 m/s), running speed (4 m/s), acceleration, turning, jump height, gravity |
| `ThirdPersonCameraSettings` | Distance (3.6 m), height, shoulder offset, limits for looking up and down, how close the camera may come before he is hidden |
| `PanwadiURP` | Render scale, shadows, anti-aliasing |
| `daylight.json` | Brightness and colours of sun, sky and haze for the hours of the day, and how fast time goes by. Open it in a text editor. The game reads it at the start, and so does the phone preview. |
| `soundscape.json` | How loud everything is, how often animals, bells and horns can be heard, and the gears of the engines. The same applies here. |

If you change the walking or running speed a lot, also open `Assets/Animations/Businessman`, double-click the **Moving** state, and set the threshold of that clip to the new speed. Set its playback speed to the new speed divided by 1.40 for walking or 3.07 for running. Otherwise his feet slide.

## Packages

Set in `Packages/manifest.json`. Unity installs them by itself.

| Package | Version | Used for |
|---|---|---|
| Universal RP | 17.3.0 | Rendering |
| Input System | 1.20.2 | Touch, keyboard, mouse, gamepad |
| Unity UI (uGUI) | 2.0.0 | Menus and on-screen controls |
| Visual Studio Editor | 2.0.31 | Opening scripts in a code editor |

Cinemachine and Timeline are added in phase 6, when the cinematics need them.

## Known limitations

- While he jumps, he keeps the pose of standing, walking or running. The character library has no jump animation.
- The travel bag is a simple box shape, and it swings with his arm when he runs. The model has no wristwatch.
- Houses cannot be entered. Their walls, doors and windows and all but eleven of their roofs are invented, and the number of floors is often wrong by one.
- There are no shops, no villagers on foot and no animals except birds. People can only be seen on vehicles.
- Bridges, causeways and the road under the railway are simple shapes, and roads climb over the railway on simple ramps. The real ones may look different.
- He wades through the river and the pond as if there were no water.
- The phone preview colours the ground, lanes and village roads with a satellite picture, lets the water shine and shows trees beyond the edge of the map. The Unity project does not do this yet. The notes list [more differences](UNITY_NOTES_0.7.md#differences-from-the-preview).
- The village map with **Go here** exists only in the phone preview so far.
- At the edge of the map the ground ends in a straight cut. The [phone preview](../../PhonePreview/README.md) already hides this with a mirror image of the ground; Unity still needs it.
- The game does not save the player's position or the hour. It only remembers the camera sensitivity and the choices of time, weather and sounds.

## What the next phases need

| Phase | Needed from you |
|---|---|
| 4 and 5 | The position of the real bus stop, the temples and other important places, corrections to the lanes, and photos you are allowed to use |
| 6 | A licensed aircraft cabin, a car and an airport interior. The airport will be a generic one and will not be presented as the real Indore airport. |
| 8 | Somebody who listens to the sounds. Recordings from the village itself would be better still. |
| 9 | An Android phone for testing |

## Conventions

- Distances are in metres, X is east and Z is north.
- `MobileInputManager` is the only script that reads input for walking and looking. Everything else asks it. `UIManager` reads the back button.
- Other scripts change the game state only through `GameManager.SetState`.
- Layer 8 belongs to the boxes around the vehicles. A ray that looks for the ground or for a roof leaves it out with `VehicleManager.AllButVehicles`.
- Scripts and shaders that name a file of the phone preview in their first comment follow the same rules as that file. Change both, and run the comparisons in [Test-tools](../../Test-tools/README.md).
- Private fields with `[SerializeField]` hold the links to other objects. If you rename one, also change its name in `Assets/Editor`. The set-up stops with a clear error if they do not match.
- New assets get a row in [ASSET_LICENSES.md](ASSET_LICENSES.md) before they are used.
