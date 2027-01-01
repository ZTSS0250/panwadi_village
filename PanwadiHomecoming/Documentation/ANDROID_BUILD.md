# Put the game on an Android phone

Without Unity you can already look at the village on a phone: see the [phone preview](../../PhonePreview/README.md). It shows the same village with its traffic, sounds and weather, but it is a separate small app and not a build of this project. Both can be installed side by side.

Do [SETUP.md](SETUP.md) first, including **Android Build Support**. Make sure the game runs in the editor.

## 1. Prepare the phone

The phone needs Android 8.0 or newer and a 64-bit processor. Nearly every phone sold in recent years has both.

1. Open **Settings > About phone** and tap **Build number** seven times. This turns on the developer options.
2. In **Developer options** switch on **USB debugging**.
3. Connect the phone by USB and accept the question it shows.

## 2. Build the APK

1. In Unity open **File > Build Profiles**, select **Android** and press **Switch Platform**. The first time, Unity converts all textures, which takes a while.
2. Choose **Panwadi > Build Android APK**. The first build is slow, because Unity translates all code for the phone. Later builds are faster.
3. A message shows the path and size of the finished file: `Builds/Panwadi.apk`.

This is a test build. It shows "Development Build" in a corner and runs slightly slower than a final one.

## 3. Install it

**With a file manager:** copy `Panwadi.apk` to the phone, tap it, and allow installing from this source when Android asks.

**With USB:** run this in the project folder. `adb.exe` comes with Unity's Android support, in `Editor/Data/PlaybackEngines/AndroidPlayer/SDK/platform-tools` inside the Unity installation folder.

```
adb install -r Builds/Panwadi.apk
```

From January 2027 Google [gradually requires registered developers](https://developer.android.com/blog/posts/android-developer-verification-2027) for apps installed outside the Play Store. Installing over USB keeps working. Plan the registration before you share the game with many people.

## 4. Test it on the phone

| # | Do this | You should see |
|---|---|---|
| 1 | Start the game | The title screen, in landscape |
| 2 | Turn the phone round to the other landscape side | The picture turns too, and no button is under the camera hole |
| 3 | Walk with the left thumb and look with the right thumb at the same time | Both work together |
| 4 | Tap run while walking | He runs until you let go of the stick |
| 5 | Walk through the crowded centre for five minutes | Movement stays smooth and the phone does not get very hot |
| 6 | Choose night and rain in the pause menu and stand below a street lamp beside the highway for a minute | The picture still moves smoothly. Nothing in the game asks more of the phone. |
| 7 | Listen to that once with the phone's speaker and once with headphones | Nothing crackles or drowns everything else. Steps and engines are not late. |
| 8 | Press the home button, then return | The game is paused. Nothing was heard in between. |
| 9 | Let him stand for a few minutes and touch nothing | The screen stays on |

To measure the frame rate, open **Window > Analysis > Profiler** in Unity while the game runs on the connected phone, and pick the phone in the list at the top. The goal is 30 to 60 frames per second.

A screen with 90 Hz shows at most 45, and one with 144 Hz at most 48. The game asks for 60 (`TargetFrameRate` in `Assets/Scripts/Core/GameManager.cs`), and Unity goes down to the next number that divides the one of the screen. If you see exactly this number, the phone is fast enough.

## 5. If it is slow

Change one thing at a time in `Assets/Settings/PanwadiURP`, in this order, then build again:

| Setting | Now | Try |
|---|---|---|
| Render Scale | 0.9 | 0.75 |
| Shadows > Soft Shadows | on | off. The edges of the shadows get jagged. |
| Shadows > Max Distance | 45 | 25 |
| Lighting > Main Light > Shadow Resolution | 2048 | 1024. This also saves about 6 MB of memory, but the shadows of arms and wheels get blocky. |
| Anti Aliasing (MSAA) | 2x | Disabled |

Then these numbers in the scripts. Each is a constant at the top of its file:

| Where | Now | Try |
|---|---|---|
| `DetailDistance` in `Scripts/Vehicle/VehicleRenderer.cs`: up to where vehicles have all their triangles | 38 m | 25 |
| `DetailDistance` in `Scripts/Environment/PeopleManager.cs`: the same for people | 17 m | 10 |
| `MostDrops` in `Scripts/Environment/Rain.cs`, if it is only slow in the rain | 700 | 400 |
| `LightCount` in `Scripts/Environment/NightLights.cs`, if it is only slow at night. Give **Additional Lights > Per Object Limit** in `PanwadiURP` the same number. | 4 | 2 |

After that, open the prefab `Assets/Prefabs/Environment/PanwadiMap`, select `Ground`, open the gear tab of its Terrain component and raise **Pixel Error** from 5 to 8. With higher values the ground covers distant roads. Rebuilding the map resets this value. To keep it, change `heightmapPixelError` in `Assets/Editor/MapPrefabBuilder.cs`.

## 6. Build errors

| Message | What to do |
|---|---|
| Android Build Support is not installed | In Unity Hub open **Installs**, then the menu next to 6000.3.31f1, and choose **Add modules** |
| SDK, NDK or JDK not found | **Edit > Preferences > External Tools**: tick the boxes that use the versions installed with Unity |
| The build stops without a clear reason | Check the free disk space. A first Android build needs several GB. |
| `INSTALL_FAILED_UPDATE_INCOMPATIBLE` | An older copy signed with another key is on the phone. Uninstall it first. |

## 7. A version for other people

Do this only when the game is ready to share.

1. In **Edit > Project Settings > Player > Publishing Settings** create a keystore and a key. Keep the file and its password outside the project and make a backup. If you lose them, you may not be able to update the published game.
2. Raise `bundleVersion` and `bundleVersionCode` in `Assets/Editor/ProjectConfigurator.cs` for each release. Numbers that you type into the Player settings are lost at the next **Panwadi > Set Up Project**.
3. In **File > Build Profiles** untick **Development Build**. For the Play Store tick **Build App Bundle**.
4. Build from that window. The **Panwadi** menu always makes a test build.
5. Check the last part of [ASSET_LICENSES.md](ASSET_LICENSES.md).
