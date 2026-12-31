# Unity notes for version 0.6: day, night, weather, birds

These notes belong to the code that was written on 31 December 2026 for day and night, weather and birds. **Nothing of it has run in Unity yet.** The other documents still describe version 0.5.

## Files

| File | What it does |
|---|---|
| `Assets/Scripts/Environment/DaylightTable.cs` | Reads `Assets/Settings/daylight.json` and mixes the two entries around an hour |
| `Assets/Scripts/Environment/DayCycle.cs` | The clock, the sun or the moon as the only directional light, ambient light, haze and sky |
| `Assets/Scripts/Environment/WeatherController.cs` | Clouds, rain and lightning, and how they change by themselves. The event `LightningStruck` is meant for thunder |
| `Assets/Scripts/Environment/Rain.cs`, `Assets/Editor/RainBuilder.cs` | At most 700 drops around the camera. A drop ends on the first roof or ground below it |
| `Assets/Scripts/Environment/NightLights.cs`, `Assets/Editor/NightLightBuilder.cs` | Lamps, lit windows, and the four nearest lamps as real lights |
| `Assets/Scripts/Environment/BirdShapes.cs`, `Bird.cs`, `BirdManager.cs`, `BirdPerches.cs` | Seven kinds of birds. `BirdPerches` keeps the 951 places where they can sit |
| `Assets/Shaders/VillageSky`, `WindowLight`, `LampGlow`, `Rain`, `Bird` | The shaders for all this |
| `ArtAssets.cs`, `SceneBuilder.cs`, `HudPrefabBuilder.cs`, `UiFactory.cs`, `ProjectConfigurator.cs`, `MapPrefabBuilder.cs`, `UIManager.cs` | Changed: new materials, objects and buttons |

## Set it up

The set-up command in the **Panwadi** menu creates all objects and fills in all fields, as [SETUP.md](SETUP.md) describes. Use this table to check them.

| Script | Where it is | Fields |
|---|---|---|
| `DayCycle` | Object `DayCycle` in the scene PanwadiVillage | `table`: `Assets/Settings/daylight.json`. `sun`: the light on `Sun`. `sky`: `Assets/Materials/Sky.mat`. `weather`: `WeatherController` on `Weather` |
| `WeatherController` | Object `Weather` | None |
| `Rain` | Object `Rain` | `weather`: as above. `viewer`: `Main Camera`. `drops` and `splashes`: the particle systems on the children `Drops` and `Splashes` |
| `NightLights` | Object `NightLights` in the map prefab | The map builder fills in `positions`, `reaches`, `lampGlass` and `windows`. In the scene: `day`: `DayCycle`. `viewer`: `Main Camera`. `glowMaterial`: `Assets/Materials/LampGlow.mat` |
| `BirdManager` | Object `Birds` in the village scene | Player, `DayCycle`, `WeatherController`, the terrain `Ground`, `BirdPerches` on the map, `Assets/Models/Village/birds.json`, `Assets/Materials/Bird.mat`. `Solids` stays at its default: all layers except Ignore Raycast |
| `BirdPerches` | Object `PanwadiMap`, the root of the map prefab | `Spots`: filled in by the map builder |
| `UIManager` | Root of the prefab `ExplorationHud` | New: `timeButton`, `weatherButton`, `clockLabel`. In the scene also `day` and `weather` |

## Open faults

A review found these. None is repaired.

1. **Walls behind door bulbs turn white at night** (`NightLights.cs`, line 111). The real light hangs only 0.16 m in front of the wall, with a strength of 4.07, and HDR is off. Give the real light its own place: `out` = 1.2 m, or half of the free way in front of the door if that is less, measured from the wall, and a strength of 1.25 × `out` × `out`. The glass and the glow stay at the bulb. `SetUp` then needs these places and strengths, and so does its stand-in in `PhonePreview/tools/export/EngineStandIns.cs`.
2. **Shadows jump by 165 degrees** at 18:01 and 6:53 (`DayCycle.cs`, line 22, and `PhonePreview/src/daylight.js`, line 14). Sun and moon change places while the light is still strong. Set `MoonTakesOver` to -0.157 in both files. They then change places at 18:27 and 6:27, when it is almost dark.
3. **Hardly any rain for 0.4 seconds after a quick half turn** (`Rain.cs`, line 49). The drops cover a square that reaches only 2 m behind the camera, and new drops first have to fall. Put drops at every height into the part of the square that is new since the last frame. The particle system then needs room for about 850 drops. Use a separate constant for that, because `MostDrops` also sets how many fall each second.
4. **Texts are cut off on 4:3 screens** (`HudPrefabBuilder.cs`, lines 129 and 131, and `SceneBuilder.cs`, lines 74 and 76). The note about guesses and the credit for the map are 1700 units wide, but the screen is only 1440 units wide there. Stretch both from 2 % to 98 % of the width. The credit then needs four lines, which are 110 units high.
5. **`Offset -2, -4` is outside the range from -1 to 1** that Unity documents (`WindowLight.shader`, line 17). Use `Offset -1, -1`, and look at far windows at night on a phone.
6. **Lit windows glow by day in the editor** (`NightLightBuilder.cs`, line 50). The running game is not affected. After that line add `windows[group].enabled = false;`.

## What was checked, and how

- The C# compiler reports no errors and no warnings for all scripts. It used the engine libraries of Unity 6000.3.31f1. The editor library was only available for Unity 2021.1, so the names used from it were looked up in Unity's published source code.
- All shaders were compiled with Microsoft's compiler and the shader library of URP 17.3, for Direct3D, OpenGL ES 3 and Vulkan.
- Clock, light, sky, weather and lamps were run outside Unity and compared with the preview. The numbers agree at 480 hours of the day and in six kinds of weather.
- The birds were run outside Unity for four times 40 minutes. None jumped, flew below the ground or stood in a wall. They came as near and as often as in the preview.

## What nobody has checked

- Whether Unity opens the project, builds the scenes and prefabs, and shows them correctly
- The shaders in Unity's own compiler and on the graphics chip of a phone
- How the stretched raindrops really look
- Whether all four lights reach the ground at once
- Speed and battery use on a phone, above all four lights at night
- Birds against Unity's own terrain, trees and houses

## Differences from the preview

- No wet ground and no puddles
- Only the four nearest lamps light the ground. All others only glow. Lamp light also passes through walls.
- Haze grows evenly with the distance instead of along a soft curve.
- Fewer raindrops: 700 instead of 2,600. They end on roofs, while those of the preview fall through.
- Water mirrors a fixed picture of the sky that only gets darker.
- The pause menu has no **Village map**, **Go to the bus stop** and **Go to the houses**.
- Lamps do not light the birds.
- A place under a roof or on a bridge is no feeding place for birds.
- A bird lands and hops only where no wall is in between. In the preview it can hop into a wall.
