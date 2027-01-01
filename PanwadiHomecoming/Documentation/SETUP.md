# Set up the game and walk around Panwadi

Follow this once on a Windows PC. At the end you can walk around the village inside the Unity editor. To put the game on a phone afterwards, see [ANDROID_BUILD.md](ANDROID_BUILD.md).

To see what to expect first, open the pictures in [previews](previews). They show version 0.5, still without temples, traffic and night.

## 1. Make space

| Part | Download | On disk |
|---|---|---|
| Unity Editor 6000.3.31f1 | 3.9 GB | 8.1 GB |
| Android Build Support | 1.6 GB | 6.9 GB |
| Android NDK | 0.8 GB | 2.4 GB |
| OpenJDK and the smaller Android tools | 0.6 GB | 1.0 GB |
| **Everything** | **about 6.8 GB** | **about 18.4 GB** |

Unity also needs room for its downloads while installing, and for a working copy of the project (the `Library` folder). Keep at least **30 GB free** for everything.

Short of space? Install only the editor first. That is enough to walk around on the PC, and 18 GB free is a safe amount. Android support can be added later from the Hub.

## 2. Install Unity

1. Install Unity Hub. The quick way is to run `winget install --id Unity.UnityHub -e` in a terminal. You can also download it from <https://unity.com/download>, where Unity asks you to sign in or create a free account first.
2. Open the Hub and sign in. When it asks for a licence, choose **Personal**. It is free up to a yearly income limit set by Unity.
3. Open <https://unity.com/releases/editor/whats-new/6000.3.31f1> and press **Install**. The Hub opens with the right version selected.
4. In the module list tick **Android Build Support**, including **OpenJDK** and **Android SDK & NDK Tools** below it. Skip this if you are installing the editor only.

Use exactly version **6000.3.31f1**. The packages in this project were chosen for it.

## 3. Open the project

1. In the Hub open **Projects**, choose **Add** and then the option to add a project from disk, and select the `PanwadiHomecoming` folder.
2. Open it. The first time, Unity downloads its packages and imports every file, so it needs the internet and takes a while. Later it opens much faster.
3. If a window called **"Input System native platform backend not enabled"** appears, choose **Don't Enable**. Step 4 switches this setting for you, with one restart instead of two.
4. Open **Window > General > Console**. If there are red errors, stop here and see [If something goes wrong](#if-something-goes-wrong).

## 4. Build the scenes

1. In the menu bar choose **Panwadi > Set Up Project** and wait for the message "Set-up finished".
2. Press **Restart now**. Unity closes and opens again.
3. The scene `PanwadiVillage` should be open. If not, double-click `Assets/Scenes/Panwadi/PanwadiVillage` in the Project window.

This step applies the Android and graphics settings, imports the pictures, the sounds and the character, builds the village and its traffic from the map data, and creates the prefabs and the five scenes. All scripts are attached and all Inspector fields are filled in. You can run it again at any time: it only creates what is missing, apart from the generated village, `PanwadiMap.asset` and `PanwadiTraffic.asset` in `Assets/Maps`, and the three tree prefabs, which it makes again each time.

## 5. Play

1. In the **Game** tab, open the size list and choose **1920x1080** or another landscape size.
2. Press the **Play** triangle at the top. Press it again to stop.

| Action | On the phone | On the PC |
|---|---|---|
| Walk | Drag on the left part of the screen. The stick appears under your thumb. | W A S D |
| Look around | Drag on the right part of the screen | Hold the right mouse button and move the mouse |
| Run | Tap the run button. It stays on until you let go of the stick. | Hold left Shift |
| Jump | Tap the jump button | Space |
| Pause | Round button at the top right, or the back button | Esc |

A gamepad works too: left stick to walk, right stick to look, right trigger to run, bottom button to jump.

Three buttons in the pause menu choose the time of day, the weather, and whether there are sounds. The game remembers them.

To try the touch controls on the PC, change **Game** to **Simulator** in the drop-down at the top left of the Game tab and pick a phone. The mouse then acts as one finger.

## 6. Test it

| # | Do this | You should see |
|---|---|---|
| 1 | Press Play and wait | The view is dimmed behind "Welcome Home — Panwadi", then clears after about 4 seconds. The businessman stands in front of the bus stop board, bag in his right hand. |
| 2 | Touch nothing | He breathes and shifts slightly. He does not slide. |
| 3 | Walk, also with the stick pushed only halfway | His steps match the ground and the camera follows. |
| 4 | Run, then stop | He runs, then slows down and stops within a step. |
| 5 | Turn the camera while walking | He walks in the direction you are looking. |
| 6 | Walk into a house wall | He stops and so do his legs. |
| 7 | Stand with your back close to a wall and turn the camera | The camera moves closer. It never shows the inside of a wall. When it is very close he disappears, but his shadow stays. |
| 8 | Cross NH52 and the railway. Then take the road that loops south of the straight crossing (map square H9). | He steps up and down without getting stuck. The other road leads him below the rails. |
| 9 | Walk down into the river and out again | He can always climb the bank. |
| 10 | Walk from the bus stop along the village road to the old village | The road crosses the railway and climbs to the old village on its mound. Houses show brick, cement, paint or mud, wires hang above the street. Trees and houses far away are simpler. He cannot walk through a trunk or a pole. |
| 11 | Press Esc | The pause menu shows your latitude, longitude and map square. The sensitivity slider changes the camera speed. **Resume** continues. |
| 12 | Stand beside the village road (G8) and wait, then step in front of a vehicle | Vehicles keep to the left, with people on them. The vehicle stops before it reaches him, sounds its horn after a while, and drives on when he leaves. |
| 13 | Walk against a parked vehicle, then stand where a moving one brushes him | He cannot walk through the first. The second pushes him aside. The camera goes through neither. |
| 14 | Look at a temple (H8, K8, E8, or the small shrine in D7) | Its flag waves in the wind. |
| 15 | Walk towards birds on the ground | They fly up before he reaches them. |
| 16 | Listen while he walks, beside the highway and in the fields | Each step sounds when a shoe comes down. You hear an engine from the side where its vehicle is. Birds call in the trees. Nothing crackles. |
| 17 | Press Esc and tap **Time** until it says "night" | The moon shines. Windows are lit, lamps glow, and the four nearest ones light up the ground and the walls. Vehicles have their headlights on. Crickets replace the birds. |
| 18 | Tap **Weather** until it says "rain", then turn the camera round quickly | It rains on all sides at once. No drop falls through a roof. Now and then there is lightning, and thunder after it. |
| 19 | Tap **Sounds** | It says "off" and nothing is heard any more. |
| 20 | Open `Assets/Scenes/MainMenu/MainMenu` and press Play | The title screen appears. **Explore the village** loads the village. |

## If something goes wrong

| Problem | What to do |
|---|---|
| There is no **Panwadi** menu | A script did not compile. Open the Console and look at the first red error. |
| Set-up stops with a red error | Copy the first red message from the Console. It names the file that caused it. Fix that and run the set-up again. |
| Everything is pink | Run **Panwadi > Set Up Project** again. Then check that **Edit > Project Settings > Graphics > Default Render Pipeline** is `PanwadiURP`. |
| You hear nothing | Look at the button **Mute Audio** at the top of the Game tab, and at **Sounds** in the pause menu. |
| The controls do nothing | Set **Edit > Project Settings > Player > Active Input Handling** to **Input System Package (New)** and restart Unity. |
| He drifts away from the camera while walking | Select the `Model` object under `Businessman` and check that **Apply Root Motion** is off. Then select `Businessman_Walk` in `Assets/Models/Characters/Businessman` and check that **Rig > Root node** is `Bip01`. |
| You want a fresh start for one part | Delete its scene, and its prefab too if that is what you want to make again. Then run **Panwadi > Set Up Project**. Never delete a prefab alone, because the scenes lose their link to it. |
| You set up an older version of this project before | Delete the folders `Assets/Materials`, `Assets/Prefabs` and `Assets/Scenes`, and `PanwadiURP.asset` and `PanwadiURP_Renderer.asset` in `Assets/Settings`. Then run **Panwadi > Set Up Project** again. Move your own objects out of the folders first. |
