# Unity notes for version 0.7

Everything that came into the Unity project after version 0.5: day and night, weather and birds (0.6), then temples, traffic, people on the vehicles and sounds (0.7). [DEVELOPMENT.md](DEVELOPMENT.md) describes the rest. **Nothing of it has run in Unity yet.**

## Files

Scripts are in `Assets/Scripts`. Those that begin with `Editor` are in `Assets/Editor`.

### Day, night, weather and birds

| File | What it does |
|---|---|
| `Environment/DaylightTable.cs` | Reads `Assets/Settings/daylight.json` and mixes the two entries around an hour |
| `Environment/DayCycle.cs` | The clock, the sun or the moon as the only directional light, ambient light, haze and sky |
| `Environment/WeatherController.cs` | Clouds, rain and lightning, and how they change by themselves |
| `Environment/Rain.cs`, `Editor/RainBuilder.cs` | At most 700 drops around the camera, and up to 1,400 for a moment after a quick turn. A drop ends on the first roof or ground below it |
| `Environment/NightLights.cs`, `Editor/NightLightBuilder.cs` | Lamps, lit windows, and the four nearest lamps as real lights |
| `Environment/BirdShapes.cs`, `Bird.cs`, `BirdManager.cs`, `BirdPerches.cs` | Seven kinds of birds. `BirdPerches` keeps the 951 places where they can sit |

### Vehicles

| File | What it does |
|---|---|
| `Vehicle/TrafficPlan.cs`, `Editor/TrafficPlanBuilder.cs` | 13 routes, 45 narrow places and who gives way there, 32 parked vehicles. The builder makes the asset `Assets/Maps/PanwadiTraffic` from the map file |
| `Vehicle/TrafficRoute.cs`, `Vehicle.cs`, `Traffic.cs` | The rules of the road: keep a distance, give way, overtake, stop for people, sound the horn. At most 90 vehicles are under way. These scripts take nothing but vectors from Unity, so they can run without it |
| `Vehicle/VehicleModel.cs`, `VehicleShapes.cs` | Read the 19 files in `Assets/Models/Vehicles` |
| `Vehicle/VehicleManager.cs`, `VehicleBlock.cs` | Let the vehicles drive, put the parked ones in their places, and keep the player and the camera out of all of them. A vehicle that touches him pushes him aside |
| `Vehicle/VehicleRenderer.cs`, `VehicleFleet.cs`, `MeshCopies.cs` | Draw the same part of all vehicles of one model in one go |
| `Vehicle/VehicleLights.cs` | Dark spots below the vehicles, headlights on the road, and lamps that glow |
| `Vehicle/VehicleCrews.cs` | Who sits on which model, and how |

### People

| File | What it does |
|---|---|
| `Environment/FigureShapes.cs` | Reads the files in `Assets/Models/People`. Each figure has two bodies, with about 3,000 and 750 triangles, and a texture that says for every posture how each bone moves the skin |
| `Environment/Crowd.cs` | Draws everybody of one figure in two goes, nearby and in the distance |
| `Environment/PeopleManager.cs` | Collects in each frame who can be seen, and draws them at the end of it. So far these are the people on the vehicles |

### Sounds

| File | What it does |
|---|---|
| `Audio/Soundscape.cs` | Reads `Assets/Settings/soundscape.json` |
| `Audio/AudioManager.cs`, `SoundLoop.cs` | Rain, insects, sparrows, thunder, birds, dogs, bells and horns |
| `Audio/EngineVoice.cs` | Engine and tyres of one vehicle. The six loudest are heard |
| `Audio/Limiter.cs` | Makes everything louder and holds the loudest moments down. In the preview the browser does this |
| `Audio/Footsteps.cs` | A step sounds when one of the player's shoes comes down |
| `Audio/SoundSpots.cs` | The trees, houses and temples that animals and bells are heard from |
| `Editor/SoundAssets.cs`, `SoundBuilder.cs` | Import settings of the 40 recordings in `Assets/Audio`, and the object `Sounds` |

### Shaders

They are in `Assets/Shaders`. The set-up makes a material for each in `Assets/Materials`.

| Shader | What it draws |
|---|---|
| `VillageSky` | Sky, sun, moon, stars and clouds |
| `Rain` | Drops, and the rings where they land |
| `WindowLight`, `LampGlow` | Light behind windows, and the glow of lamps |
| `Bird` | Birds. It bends their wings |
| `Flag` | The flags of the temples. They wave in the wind, and so do their shadows |
| `Person` | People. It puts the bodies into their postures and gives everybody clothes of their own colour |
| `Vehicle` | Vehicles, each in its own paint, which mirrors the sky a little |
| `VehicleShadow`, `HeadlightBeam`, `VehicleLamp` | What `VehicleLights` asks for |

The materials `Bird`, `Person`, `Vehicle`, `VehicleShadow`, `HeadlightBeam` and `VehicleLamp` need **Enable GPU Instancing**. Otherwise Unity refuses to draw them many at a time.

The material `PlayerShadow` uses the shader `Vehicle` too, but only for a shadow: that of the player.

### Changed

| File | New since 0.5 |
|---|---|
| `Editor/Geometry/TempleMesh.cs`, `TempleAtlas.cs`, `MapPrefabBuilder.cs` | The four temples. They belong to the map prefab |
| `Player/PlayerController.cs` | `PushAside`, for vehicles |
| `Editor/PlayerPrefabBuilder.cs`, `Camera/ThirdPersonCameraController.cs` | A second figure, `Shadow`, casts his shadow, and nobody sees it. With his own materials a seventh of the shadow would be missing, above all at his legs |
| `Core/GameManager.cs` | The screen stays on while he explores. When the phone puts the game away, the camera sensitivity is saved |
| `UI/UIManager.cs`, `Editor/HudPrefabBuilder.cs`, `UiFactory.cs` | The clock, and the buttons for time, weather and sounds |
| `Editor/SceneBuilder.cs`, `ArtAssets.cs`, `EditorAssets.cs`, `ProjectConfigurator.cs`, `PanwadiMenu.cs` | New objects, materials, import settings and version number. Shadows have soft edges. The picture turns with the phone even if the phone is told not to turn it. The shapes for the physics are made during the build |

## Objects and fields

The set-up creates all objects and fills in all fields, as [SETUP.md](SETUP.md) describes. Use this table to check them. Where a field takes an object, its name is given.

| Script | Where it is | Fields |
|---|---|---|
| `DayCycle` | `DayCycle` in the village scene | `table`: `Assets/Settings/daylight.json`. `sun`: `Sun`. `sky`: `Assets/Materials/Sky`. `weather`: `Weather` |
| `WeatherController` | `Weather` | None |
| `Rain` | `Rain` | `weather`: `Weather`. `viewer`: `Main Camera`. `drops`, `splashes`: its children `Drops` and `Splashes` |
| `NightLights` | `NightLights` in the map prefab | The map builder fills in `positions`, `reaches`, `lightPositions`, `strengths`, `lampGlass` and `windows`. In the scene `day`: `DayCycle`. `viewer`: `Main Camera`. `glowMaterial`: `LampGlow` |
| `BirdManager` | `Birds` | `player`: `Businessman`. `day`: `DayCycle`. `weather`: `Weather`. `ground`: the terrain `Ground`. `perches`: `PanwadiMap`. `shapes`: `Assets/Models/Village/birds.json`. `material`: `Bird`. `solids` stays at its default, all layers except Ignore Raycast |
| `BirdPerches`, `SoundSpots` | `PanwadiMap`, the root of the map prefab | The map builder fills them in |
| `VehicleManager` | `Vehicles` | `models`: the 19 files in `Assets/Models/Vehicles`, in the order of their names. `plan`: `Assets/Maps/PanwadiTraffic`. `player`: `Businessman`. `day`: `DayCycle`. `ground`: the terrain `Ground`. `roads`, `railway`: the children `Roads` and `Railway` of `PanwadiMap` |
| `VehicleRenderer` | `Vehicles` | `vehicles`: `Vehicles`. `people`: `People`. `day`: `DayCycle`. `weather`: `Weather`. `viewer`: `Main Camera`. `pictures`: the 19 pictures in `Assets/Textures/Vehicles`, in the same order as the models. `paintMaterial`: `Vehicle`. `shadowMaterial`: `VehicleShadow`. `beamMaterial`: `HeadlightBeam`. `lampMaterial`: `VehicleLamp` |
| `PeopleManager` | `People` | `figures`: the seven files `man_*` and `woman_*` in `Assets/Models/People`. `pictures`: the pictures with the same names in `Assets/Textures/People`, in the same order. `movements`: `movements.bytes`. `movementNames`: empty until somebody walks. `material`: `Person`. `viewer`: `Main Camera` |
| `AudioManager` | `Sounds` | `settings`: `Assets/Settings/soundscape.json`. `recordings`: the files of `Assets/Audio`, sorted into 15 sounds by their names. `spots`: `PanwadiMap`. `player`: `Businessman`. `cameraTransform`: `Main Camera`. `day`: `DayCycle`. `weather`: `Weather`. `vehicles`: `Vehicles` |
| `Limiter` | `Main Camera`, beside the `AudioListener` | None |
| `Footsteps` | `Businessman` | `player`: `Businessman`. `sounds`: `Sounds`. `leftAnkle`, `leftToes`: the bones `Bip01 L Foot` and `Bip01 L Toe0`. `rightAnkle`, `rightToes`: the same with `R` |
| `UIManager` | `ExplorationHud` | New in the prefab: `timeButton`, `weatherButton`, `soundButton`, `clockLabel`. New in the scene: `day`, `weather`, `sounds` |

## Who comes first in a frame

| Order | Script | Why |
|---|---|---|
| -10 | `VehicleManager` | Vehicles move before the player, so he never sees them where they were |
| 0 | `PlayerController`, then the camera in `LateUpdate` | |
| 50 | `VehicleRenderer` in `LateUpdate` | It draws what the camera sees now, and names the riders |
| 100 | `PeopleManager` in `LateUpdate` | It draws everybody who was named in this frame, and forgets them |

## What was checked, and how

All of this happened outside Unity. [Test-tools](../../Test-tools/README.md) has the programs for the compiler, the shapes, the traffic and the sounds.

| What | Result |
|---|---|
| C# compiler | No errors and no warnings in any script. It used the engine libraries of Unity 6000.3.31f1. The editor library was only available for Unity 2021.1, so the names used from it were looked up in Unity's published source code and documentation |
| Shaders | Microsoft's compiler accepts all of them with the shader library of URP 17.3, for Direct3D, OpenGL ES 3 and Vulkan |
| Clock, light, sky and weather | They agree with the preview at 480 hours of the day in six kinds of weather |
| Lamps | On a walk along every road and lane at most four were lit, and none went on or off suddenly. No bulb above a door or in a temple turns a wall or a ceiling white |
| Rain | The camera sees 91 drops, and right after half a turn in 0.2 seconds it sees 88. In version 0.6 there were hardly any for a moment |
| Birds | 20 minutes in the present village, and four times 40 minutes in that of 0.6. None jumped, flew below the ground or stood in a wall |
| Traffic | Six times four minutes without a contact. Driving beside `traffic.js` for eight minutes, no vehicle was more than 0.35 m from its place there, and half of them were within 2 mm |
| Vehicles | Shapes, paint, wheels, riders, shadows, headlights and lamps agree with `vehicles.js` in 124 views. In 400 cases up to three vehicles stood in the player, and he found room in 374 of them, in the preview in 361. Where there is no room he stays, and they drive through him |
| People | Every corner of all ten figures is within 0.003 mm of its place in `people.js` |
| Sounds | They come at the same time, as loud and from the same side as in `sounds.js`, and all 1,887 steps of a walk in the same frame. The limiter makes a steady sound as loud as a browser does. The highest peaks behind it are about 1.1, in heavy rain. What is above 1 is cut off, but that is only about one sample in a million |
| Memory | Traffic, vehicles, people, birds and sounds take no new memory in a frame, except when a new vehicle appears |

## What nobody has checked

- Whether Unity opens the project, builds the scenes and prefabs, and shows them correctly
- The shaders in Unity's own compiler and on the graphics chip of a phone
- Whether Unity's `JsonUtility` reads the traffic, the vehicles, the people and the sounds as expected. The tests used another reader. All names and kinds of values in the files fit the C# classes.
- How it sounds. Nobody has listened to the recordings, the engines or the limiter, and on some phones sounds may come late.
- Whether all four lights reach the ground at once, and whether they reach people and vehicles that are drawn many at a time. If these stay dark below a lamp at night, that is the reason.
- How the stretched raindrops really look
- Far windows at night. They may flicker on a phone, because `Offset -1, -1` in `WindowLight.shader` is the most that Unity allows. The preview uses more.
- How the pictures of the clothes look after compression
- Birds and vehicles against Unity's own terrain, roads, trees and houses, and the player when a vehicle pushes him against a wall
- How long the village takes to start. `VehicleManager` measures the height of the roads with about 94,000 rays.
- Whether the picture stops for a moment when something appears for the first time, such as rain or lamps. Look at this right after the installation, because later the phone may have kept what it prepared.
- Speed and battery use on a phone, above all at night, in the rain and beside the highway

## Known faults

| Where | What happens |
|---|---|
| `NightLightBuilder.cs`, `AppendStreetLamps` | 18 of the 88 lamps on poles hang so close to a house that a part of its wall turns white at night. The bulbs above doors and in temples no longer do this, because their light stands away from them. A lamp on a pole has no place to go. |
| `Traffic.cs`, line 509 | Drivers see each other as rows of circles. A vehicle that stands across the road can be touched at a corner: 0.14 m was seen once. The preview has the same fault, `traffic.js`, line 563. |
| `PhonePreview/tools/people.html`, line 38 | Seen from close by, the ends of the sleeves of two men and the hem of the sari look like the teeth of a saw. The preview has the same fault. Only the tool that makes the figures can repair it. |

## Differences from the preview

The [readme of the preview](../../PhonePreview/README.md#keep-it-in-step-with-unity) lists what Unity does not have at all. What both have, but not in the same way:

- **Weather:** no wet ground and no puddles, and wet walls, vehicles and clothes do not get darker. There are 700 raindrops instead of 2,600, but they end on roofs, while those of the preview fall through.
- **Light:** only the four nearest lamps light the ground. All others only glow. Lamp light also passes through walls, and it does not reach the birds. The halls of the temples are darker, above all their ceilings, because the light of the bulb stands inside the roof or in front of it. Below the ceiling it would turn the ceiling white, or whoever walks past.
- **Haze** grows evenly with the distance instead of along a soft curve.
- **Water** mirrors a fixed picture of the sky that only gets darker.
- **Birds** do not look for food under a roof or on a bridge. They land and hop only where no wall is in between. In the preview they can hop into a wall.
- **Vehicles:** the dark spots and the light of the headlights fade out at 90 and 170 m instead of vanishing. A vehicle that finds no room at its start waits for it. In the preview another one is chosen.
- **Shadows:** people and vehicles in the distance stand in the shadow of houses too. In the preview only those nearby do.
- **Sounds:** a vehicle that comes into hearing begins softly. At most 16 short sounds play at the same time. Unity has no limiter like the browser, so the project has its own. For a moment something loud can differ by up to 2 decibels. When he switches the sounds off, they stop at once.
- **Start:** the game always begins at the bus stop at the same hour. The preview goes on where it was when the phone had closed it. The preview also draws everything once while the menu is shown. Unity prepares a surface only when it first appears.
