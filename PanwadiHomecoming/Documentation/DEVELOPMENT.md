# Development guide

Unity 6000.3.31f1 LTS, Universal Render Pipeline, C#, Android. New here? Start with [SETUP.md](SETUP.md).

## Where the project stands

| Phase | State |
|---|---|
| 1. Project setup | Written |
| 2. Character, animation, camera, walking and running | Written. Jumping has no animation yet. |
| 3. Joystick and camera controls | Written |
| 4. Village prototype | Houses with 1 to 3 floors and the looks of the region, roads, paved and earth lanes, power poles, railway with one road below it, river, pond, bridges, fields, trees and a bus shelter, all on hilly ground. Still to come: temples, shops, tractors, cars and people. |
| 5. Real map data | Houses, roads, a third of the lanes, the heights of the land, trees, fields and the pond are real. The other lanes are estimated, and the looks of the houses are invented. Temples, mosque and the exact bus stop are missing, see [MAP_DATA.md](MAP_DATA.md). |
| 6. Flight, airport and car journey | Not started. The three scenes exist but contain only a camera and a light. |
| 7. From the bus stop to exploring | Only the welcome title and the starting position |
| 8. Graphics, audio, optimisation | Only basic settings for mid-range phones. No sound. |
| 9. Android test and APK | The build menu is written. No APK has been made. |

**The project has not been opened in Unity yet.** Up to 31 December 2026 it was checked in other ways:

- All scripts compile without errors or warnings: the game scripts against the engine libraries of 6000.3.31, the editor scripts against an older editor library.
- Every editor call was then looked up in Unity's published source code for 6000.3.31f1.
- The map builder ran outside Unity with small stand-ins for the engine. All 54 checks passed. For example, no wall faces inwards, no ground pokes through a road, no tree stands on one, every bridge clears the water, there are 3 m of air below the railway, and the player can reach 99.95% of the open ground and 1,438 of the 1,473 houses from the bus stop. The others stand wall to wall behind their neighbours.
- The pictures in [previews](previews) were drawn by the [phone preview](../../PhonePreview/README.md) from that same geometry.

What only Unity can show: the import of the animations, the exact look of light and materials, how the controls feel, and the frame rate. The test list in SETUP.md covers these.

## Folders

| Folder | Contents |
|---|---|
| `Assets/Scripts` | Game code that runs on the phone (assembly `Panwadi.Runtime`) |
| `Assets/Editor` | Tools that build the project inside Unity (assembly `Panwadi.Editor`). They are not part of the game. |
| `Assets/Maps` | Map data. `Generated` is replaced on every map rebuild. |
| `Assets/Models`, `Assets/Textures` | Source art |
| `Assets/Scenes`, `Assets/Prefabs`, `Assets/Materials`, `Assets/Animations`, `Assets/Settings` | Filled by **Panwadi > Set Up Project** |
| `Tools/map` | Turns open data into the game map |
| `Tools/art` | Draws the textures |
| `Documentation` | These guides, the labelled plan and the previews |

`Scripts/Vehicle`, `Scripts/Environment`, `Scripts/Audio`, `Prefabs/Vehicles`, `Prefabs/Buildings` and `Audio` are empty until their phases.

## The Panwadi menu

| Command | What it does | What it replaces |
|---|---|---|
| Set Up Project | Settings, materials, map, prefabs, scenes | The same as the next command. Existing scenes, materials and all other prefabs stay as they are. |
| Rebuild Map From Data | Reads `Assets/Maps/panwadi_map.json` again | `Assets/Maps/Generated`, `Assets/Maps/PanwadiMap.asset`, the prefab `PanwadiMap` and the three tree prefabs |
| Build Android APK | Makes a test build in `Builds` | The previous APK |

Put your own houses, trees and props into the **scene**, not into the `PanwadiMap` prefab. The next rebuild would delete them there.

## Scripts and where they belong

The set-up attaches all of these and fills in the fields. Use the table to check a scene, or to build one by hand: select the object, press **Add Component**, type the script name, then drag the listed objects into the fields.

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
| `UI/UIManager` | `ExplorationHud` | Input: `ExplorationHud`. The panels, buttons, slider and two labels inside the HUD, plus Map: `MapManager`, Player: `Businessman` and Camera Transform: `Main Camera` |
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

No code is needed. Select the asset and change the numbers. Changes made to these assets during Play are kept.

| Asset in `Assets/Settings` | What you can change |
|---|---|
| `PlayerMovementSettings` | Walking speed (1.6 m/s), running speed (4 m/s), acceleration, turning, jump height, gravity |
| `ThirdPersonCameraSettings` | Distance (3.6 m), height, shoulder offset, limits for looking up and down, how close the camera may come before he is hidden |
| `PanwadiURP` | Render scale, shadows, anti-aliasing |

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
- There are no temples, shops, people, animals, traffic or sounds.
- Bridges, causeways and the road under the railway are simple shapes, and roads climb over the railway on simple ramps. The real ones may look different.
- He wades through the river and the pond as if there were no water.
- The phone preview colours the ground, lanes and village roads with a satellite picture, lets the water shine and shows trees beyond the edge of the map. The Unity project does not do this yet.
- The village map with **Go here** exists only in the phone preview so far.
- At the edge of the map the ground ends in a straight cut. The [phone preview](../../PhonePreview/README.md) already hides this with a mirror image of the ground; Unity still needs it.
- The game does not save the player's position. It only remembers the camera sensitivity.

## What the next phases need

| Phase | Needed from you |
|---|---|
| 4 and 5 | The position of the real bus stop, the temples and other important places, corrections to the lanes, and photos you are allowed to use |
| 6 | A licensed aircraft cabin, a car and an airport interior. The airport will be a generic one and will not be presented as the real Indore airport. |
| 8 | Village sounds, either recorded there or licensed |
| 9 | An Android phone for testing |

## Conventions

- Distances are in metres, X is east and Z is north.
- `MobileInputManager` is the only script that reads input for walking and looking. Everything else asks it. `UIManager` reads the back button.
- Other scripts change the game state only through `GameManager.SetState`.
- Private fields with `[SerializeField]` hold the links to other objects. If you rename one, also change its name in `Assets/Editor`. The set-up stops with a clear error if they do not match.
- New assets get a row in [ASSET_LICENSES.md](ASSET_LICENSES.md) before they are used.
