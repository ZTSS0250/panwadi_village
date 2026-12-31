# Panwadi phone preview

A small Android app that shows what the game contains so far: the village map, the businessman, and the touch controls. It was made because the game itself needs Unity, which is not installed on the development PC yet.

**It is not a build of the Unity project.** It uses the project's own map, textures, character and control values, but draws them with three.js in Android's built-in browser. How fast it runs says little about the final game.

## Install it

The phone needs Android 8.0 or newer.

1. Copy `Panwadi-Preview-0.6.apk` to the phone's **Download** folder with a USB cable. Gmail does not work, because it blocks APK files.
2. Open the file in the phone's file manager. Allow installing from this source when Android asks.
3. If Play Protect offers **Scan app**, tap it, wait, then install. It asks because it has never seen this app.

A newer version installs over an older one and keeps the settings.

## New in 0.6

- Morning, day, evening and night: one hour of the game takes one minute, at night half a minute. The sun and the moon follow their real path for this place in December.
- Clouds, rain with puddles and lightning, and dry weather, changing by themselves
- Street lamps, bulbs above doors and lit windows at night. Which poles and houses have light is invented.
- Birds: flocks of parakeets and egrets, pigeons, kites, crows, mynas and sparrows that fly up when he comes near
- Two buttons in the pause menu choose the time and the weather.

The source files in this folder are newer than the app: they belong to the unfinished version 0.7. [HANDOVER.md](../HANDOVER.md) says what works and what does not. The files of 0.6 are kept under the Git tag `v0.6`.

| You see | Do this |
|---|---|
| "There was a problem parsing the package" | The file was cut off on the way. Compare its size with the one on the PC and copy it again. |
| "App not installed as package conflicts with an existing package" | The installed preview was signed with another key. Uninstall it first. |
| A Samsung phone refuses without offering to allow the source | Turn off **Settings > Security and privacy > Auto Blocker**, install, turn it on again. |
| "This phone could not start WebGL 2" | Update **Android System WebView** and **Chrome** in the Play Store. |

## What it shows

- 2 × 2 km around Panwadi with NH 52, the village roads, the railway, the river, the pond, 1,473 houses, 3,840 trees and 611 fields in their real places
- The real heights of the land: the old village stands on a mound with a steep edge, the river lies deep in its bed, and one road runs under the railway
- Houses that look like those of the region: bare brick, cement, painted plaster and mud, flat roofs, metal sheets and clay tiles, platforms beside the door, unfinished upper floors, power poles and wires
- Seven large sheds with the blue metal roofs that satellite pictures show in these places
- The ground in the colours of a satellite picture of 14 December 2026
- The village lanes: 3.2 km that were seen in satellite images, and 7.8 km worked out from the gaps between the houses
- Walking, running, jumping and a free camera, with the same numbers as the Unity project
- The pause menu tells the latitude, longitude and map square of the spot he is standing on. Use them to report where the bus stop, a temple or a lane really is.
- **Village map** in the pause menu: the whole village on a real satellite picture or as a plan, with the panchayat, the school, the haat and other places from official and open lists. Tap a place, then **Go here**.
- **Real place: Street View** and **Real place: satellite** in the pause menu: they open Google Maps at the spot where he stands. This needs the internet, everything else works offline.
- **Sources and licences** in the main menu: where all the data comes from.

**Estimated:** most of the smaller lanes and the number of floors. The names on the village map can be 15 to 60 m off. **Guessed, not real:** the place of the bus stop, the walls and colours of the houses, all but eleven of their roofs, the place of their doors, which lanes are paved, the power poles, the platforms under trees and the kinds of trees. **Missing:** temples, mosque, shops, people, vehicles, sounds, and the journey from the airport. [MAP_DATA.md](../PanwadiHomecoming/Documentation/MAP_DATA.md) lists everything.

## Build it

You need Windows, Node 22, JDK 17 or newer, and Google Chrome.

```
node tools/build.mjs <work folder>
```

The work folder can be anywhere outside the project. It holds about 350 MB of downloads and temporary files, and can be deleted at any time. The stages also run one by one: `node tools/build.mjs <work folder> page apk`.

| Stage | What it does |
|---|---|
| `tools` | Downloads the build tools and checks them |
| `export` | Runs the Unity project's own `MapPrefabBuilder` outside Unity and saves the village it builds |
| `bake` | Packs village, textures and character into small files |
| `page` | Bundles `src/` |
| `apk` | Builds and signs `Panwadi-Preview-<version>.apk` |

Before you hand out a new APK, raise `versionCode` and `versionName` in `android/AndroidManifest.xml`.

The first build creates the key `signing/preview.p12` and its password `signing/password.txt`. Keep a private copy and do not share the folder: it is not in the Git repository. Without that key a newer preview cannot be installed over an older one.

## Keep it in step with Unity

After a change to the map, run all stages again. The code is written twice, so change both sides:

| Preview | Unity project |
|---|---|
| `src/place.js` | `MapDefinition`, `MapManager` |
| `src/main.js` (how long the title shows) | `VillageArrival` |
| `src/player.js` | `PlayerController`, `PlayerMovementSettings` |
| `src/followCamera.js` | `ThirdPersonCameraController`, `ThirdPersonCameraSettings` |
| `src/input.js`, `src/index.html` | `MobileInputManager`, `VirtualJoystick`, `TouchLookArea`, `HudPrefabBuilder` |
| `src/hero.js` | `PlayerPrefabBuilder`, `PlayerAnimationController`, `CarriedBag` |
| `src/world.js`, `src/trees.js` | `SceneBuilder` (light and haze), `ArtAssets` (materials), `MapPrefabBuilder` (trees) |

Only the preview has the village map (`src/villageMap.js`) and the short cuts in the pause menu, the automatic picture quality (`src/picture.js`), the ground, lanes and village roads coloured by the satellite picture, the simpler ground far away, the shining water, leaves that vanish right in front of the camera, the grain on walls close to the camera, the soft dark spots under his shoes (`src/footShadows.js`), and the mirrored ground and trees beyond the edge of the map.

## Test it

Both need the finished `page` stage.

```
node tests/controls.mjs <work folder>
node tests/walk.mjs <work folder>
```

`controls.mjs` plays with several fingers at once in headless Chrome and takes about two minutes. Add `walking`, `menus`, `map` or `trouble` to run only that part. `walk.mjs` sends him on random walks and looks for places where he or the camera gets into a wall or under the ground.

Version 0.5 passed both. Its Android part passed 15 tests each on simulated Android 8, 11, 14 and 16. **It has not run on a real phone or an emulator yet.**

## Known limits

- Phones with a PowerVR graphics chip, such as the Helio G35, may lose the preview with a browser update planned for February 2027, because [Chromium switches WebGL off for them](https://chromium.googlesource.com/chromium/src/+/7a23c4f93a6b2b20b0deac98f2a3d699260a42ed). The Unity game is not affected.
- From January 2027 Google [gradually requires registered developers](https://developer.android.com/blog/posts/android-developer-verification-2027) for apps installed outside the Play Store. Until that reaches a phone, the steps above work.

Licences are listed in [LICENSES.txt](LICENSES.txt), which is also inside the APK.
