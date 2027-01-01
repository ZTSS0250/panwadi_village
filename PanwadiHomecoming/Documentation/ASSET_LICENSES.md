# Asset licences

Every third-party item in the project, with its source and what its licence asks for. Add a row whenever something new comes in, before it is used.

| Item | Source | Licence | What you must do |
|---|---|---|---|
| Businessman model and textures (`Assets/Models/Characters/Businessman`, `Assets/Textures/Characters/Businessman`) | [Microsoft Rocketbox Avatar Library](https://github.com/microsoft/Microsoft-Rocketbox), avatar `Business_Male_05` | MIT | Keep the licence text with the game. It is in `Assets/Models/Characters/Businessman/LICENSE.md`. |
| Idle, walk and run animations (same model folder) | Same library: `m_idle_neutral_01`, `m_walk_neutral`, `m_run_neutral` | MIT | Same as above |
| Highway, railway and some roads (`Tools/map/source/osm.json`) | [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors | ODbL 1.0 | Show the credit. Share the map data under the same licence. This also covers `houses.geojson`, `fields.geojson`, `trees.geojson`, the river in `water.geojson` and its bed in `ground.json`, because they were made with the help of this data. |
| Lanes and roads seen in satellite images (`Tools/map/source/detected_roads.geojson`; `source` names the origin of each line) | TomTom through [Overture Maps](https://docs.overturemaps.org/attribution/), [Microsoft RoadDetections](https://github.com/microsoft/RoadDetections) | ODbL 1.0 | Same as above |
| The same file, lines with the source `meta` | [Meta AI detected roads](https://github.com/facebookmicrosites/Open-Mapping-At-Facebook) | MIT | Keep the notice "Copyright (c) 2019 Facebook, Inc. and its affiliates" and the MIT text with the game |
| Konta road, Bagoda road and the names of the other roads (`Tools/map/source/rural_roads.geojson`); panchayat, school, haat and petrol pump (`places.geojson`, `facilities.geojson`) | [PMGSY GeoSadak](https://geosadak-pmgsy.nic.in/opendata/), Ministry of Rural Development, taken from the [DataMeet copy](https://github.com/datameet/pmgsy-geosadak) | [Government Open Data License - India](https://data.gov.in/government-open-data-license-india) | Show the credit: "Ministry of Rural Development, 2022. PMGSY Rural Connectivity Datasets" with both links and the [text of the licence](https://www.data.gov.in/Godl) |
| House outlines and heights (`Tools/map/source/houses.geojson`) | [Google Open Buildings](https://sites.research.google/gr/open-buildings/) v3 and 2.5D Temporal | CC BY 4.0 | Show the credit, link the licence, say that the data was changed |
| Age of the houses (`firstYear` and `oldLook` in the same file) | Worked out from Google Open Buildings 2.5D Temporal, [World Settlement Footprint Evolution](https://download.geoservice.dlr.de/WSF_EVO/) of the DLR, Copernicus Sentinel-2 and the trees below | CC BY 4.0, Copernicus: free use | Show the credits from `PhonePreview/LICENSES.txt` |
| Shares of old houses and of the kinds of roofs (a few single figures in the scripts) | [Census of India 2011](https://censusindia.gov.in/nada/index.php/catalog/9734), table HL-14, Panwadi | The census office allows copies after a mail to it. No table was copied. | Name the source, as in `PhonePreview/LICENSES.txt` |
| 22 of those outlines | [Microsoft Global ML Building Footprints](https://github.com/microsoft/GlobalMLBuildingFootprints), release of 12 November 2026 | CDLA Permissive 2.0 | Link the [licence text](https://cdla.dev/permissive-2-0/) wherever the data is shared |
| State Bank of India (`Tools/map/village.json`) | [Wikidata](https://www.wikidata.org/wiki/Q65989563) | CC0 | Nothing |
| Bus stand, Ramlal Chowk and well (`village.json`, `source/places.geojson`) | Reserve Bank of India and Central Ground Water Board, taken from the [India Data Portal](https://indiadataportal.com) | **Not certain.** The portal names the [ODC Attribution License](https://opendatacommons.org/licenses/by/1-0/), but its own rules also forbid changes. | Before you publish, confirm these three places from your own knowledge, or delete them. One more fact comes from this portal: that some lanes are paved (Mission Antyodaya survey of 2020). The entry `bus_stop` has to stay, because the game starts there: set its position and note yourself. Until then show the credit from `PhonePreview/LICENSES.txt`. |
| Kismat Restaurant (same files) | [Overture Maps](https://docs.overturemaps.org/attribution/) places, data from Meta | CDLA Permissive 2.0 | Link the [licence text](https://cdla.dev/permissive-2-0/) wherever the data is shared |
| Trees (`Tools/map/source/trees.geojson`) | [Canopy height maps](https://registry.opendata.aws/dataforgood-fb-forestsv2/) of Meta and the World Resources Institute, versions 1 and 2 | CC BY 4.0 | Show the two credit lines from `PhonePreview/LICENSES.txt`, link the licence, say that the data was changed |
| Field borders (`Tools/map/source/fields.geojson`) | [Fields of The World](https://source.coop/ftw), global predictions by Taylor Geospatial and Microsoft AI for Good Research Lab | CC BY 4.0 | Same as above |
| Heights of the land (`Tools/map/source/ground.json`) | [Google GEM-15 v1.1](https://developers.google.com/earth-engine/datasets/catalog/projects_climate-and-sustainability_assets_gem-15_v1_1) | CC BY 4.0 | Show the credit "This dataset is produced by Google", link the licence, say that the data was changed |
| Course of the dry stream in the south (`water.geojson`) | Worked out from [Copernicus GLO-30](https://registry.opendata.aws/copernicus-dem/) | Free licence of the Copernicus programme | Show both sentences from `PhonePreview/LICENSES.txt` ("produced using Copernicus WorldDEM-30 ..." and "The organisations in charge ...") |
| River, pond, greenness of the fields, eleven metal roofs, satellite picture (`water.geojson`, `fields.geojson`, `houses.geojson`, `satellite.png`) | [Copernicus Sentinel-2](https://sentinels.copernicus.eu/documents/247904/690755/Sentinel_Data_Legal_Notice) | Free use, also commercial | Show the credit: "Contains modified Copernicus Sentinel data 2016-2026" |
| Ground, road, wall, roof, leaf, cloud, temple, sign and button images (`Assets/Textures/Environment`, `Assets/Textures/UI`) | Drawn by `make-textures.mjs`, `building-atlas.mjs` and `temple-atlas.mjs` in `Tools/art` of this project. Openly licensed photos were looked at for colours and building methods. No part of a photo is in the images. | Belongs to the project | Nothing |
| Houses, roads, trees, power poles, bus shelter and travel bag shapes | Generated by the scripts in `Assets/Editor` | Belongs to the project | Nothing |
| Birds (`Assets/Models/Village/birds.json`) | Generated by `Tools/life/birds.mjs` in this project | Belongs to the project | Nothing |
| Vehicles (`Tools/life/models`, `Assets/Models/Vehicles`, `Assets/Textures/Vehicles`), new in 0.7 | 15 models by 12 authors on Sketchfab, see [Vehicles](#vehicles) | CC BY 4.0 | Show title, author, link and licence of every model, and say that it was changed |
| Villagers and their movements (`Assets/Models/People`, `Assets/Textures/People`), new in 0.7 | [Microsoft Rocketbox Avatar Library](https://github.com/microsoft/Microsoft-Rocketbox) | MIT | Keep the licence text with the game, as for the businessman |
| Sounds (`Tools/life/sounds`, `Assets/Audio`), new in 0.7 | 18 recordings from Freesound and iNaturalist, see [Sounds](#sounds) | CC BY 4.0 (4), CC0 (14) | For the four: show title, author, link and licence, and say that they were changed |
| Trolley behind the tractor, temples | Made by `PhonePreview/tools/trolley.js` and `Assets/Editor` in this project | Belongs to the project | Nothing |
| Text font | Unity's built-in font | Supplied with Unity | Nothing |
| Unity packages (Universal Render Pipeline, Input System, uGUI) | Unity | Unity Companion License | Use them only with Unity |

Nothing was taken from Google Maps, Google Earth or Street View. Google Open Buildings and GEM-15 are separate data sets that Google gives away under an open licence.

### Vehicles

All of them are under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changes made to all: taken out of the original file, turned, scaled, wheels separated, simplified, pictures joined into one, paint made changeable. Lettering, badges and number plates were removed or painted over where they were found. Look for them again before you publish the game.

| In the game | Title and page | Author | Further changes |
|---|---|---|---|
| tractor | [Tractor](https://sketchfab.com/3d-models/tractor-278fc1e0516c401eba358d3aa2e55635) | le0tard | roof left out, made narrower |
| hatchback, compact, jeep | [Generic passenger car pack](https://sketchfab.com/3d-models/generic-passenger-car-pack-20f9af9b8a404d5cb022ac6fe87f21f5) | Comrade1280 | three cars taken out of the pack, mirrored to right-hand drive, lettering painted over |
| ambassador | [Hindustan Ambassador](https://sketchfab.com/3d-models/hindustan-ambassador-a84ef7126b2b43adb7b4b28a4d42e5fb) | rSquare |  |
| suv | [Urban '10 - Low poly model](https://sketchfab.com/3d-models/urban-10-low-poly-model-2866efdfa943484391ef8313768e074d) | Daniel Zhabotinsky | mirrored to right-hand drive |
| muv | [Bolero](https://sketchfab.com/3d-models/bolero-9f1e594c45e24012b50992bbfeeecda0) | Waseem Kadri | badge and lettering removed |
| rickshaw | [Autorikshaw - Indian Tuk Tuk](https://sketchfab.com/3d-models/autorikshaw-indian-tuk-tuk-5775d012693741008acff9dad410e92d) | bhagathartworks |  |
| autolpg | [Auto Rickshaw](https://sketchfab.com/3d-models/auto-rickshaw-44776bcb34e04c1a8b9c18a70376304e) | rSquare | name and number plate painted over |
| bus | [Karosa C734](https://sketchfab.com/3d-models/karosa-c734-21262813724e401b88333d381c4626f7) | Jan Bláha (swifterik) | mirrored, seats left out, lettering and number plates painted over |
| truck | [Chevrolet Jumbo Truck](https://sketchfab.com/3d-models/chevrolet-jumbo-truck-27a0aaa34e7d4ea7877393178d82b01c) | Medhatelo | some parts and the lettering removed |
| lorry, lorryblue | [Indian Truck](https://sketchfab.com/3d-models/indian-truck-8c7650b96d6846de8cc54391ab16cf20) | AFJAL ANSARI | badge and maker's lettering removed, number plates painted over, a second version painted blue |
| container | [LCT 3000 '07- Low poly model](https://sketchfab.com/3d-models/lct-3000-07-low-poly-model-3be03b6a43aa41898c9ca806b8787052) | Daniel Zhabotinsky |  |
| pickup | [Kei Truck](https://sketchfab.com/3d-models/kei-truck-13dc5e2aad2e4d00af57e8d99d7095e9) | grs (sgrosjean) | mirrored, door closed |
| motorcycle | [RX115](https://sketchfab.com/3d-models/rx115-c05d91c775e947c5afa27197db08687a) | e-restrepo1114 |  |
| bike | [pulsar 135 ls](https://sketchfab.com/3d-models/pulsar-135-ls-36d04d99171e4d59b540c25d8650dbd5) | e-restrepo1114 | lettering and badges painted over |
| scooter | [Low Poly Vespa](https://sketchfab.com/3d-models/low-poly-vespa-6be668d69aac458bbc5aa87f5c146d8b) | Benji (benjaminghysDAE) | lettering and number plate painted over |

### Sounds

Changes made to all: cut, filtered, made equally loud, some joined into loops. Nobody has listened to the recordings yet.

| File in `Tools/life/sounds` | Title and page | Author | Licence |
|---|---|---|---|
| sparrows_1_fs30338.mp3 | [sparrows.wav](https://freesound.org/people/ERH/sounds/30338/) | ERH | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| myna_2_inat969993.wav | [Common Myna (Acridotheres tristis), sound 969993](https://www.inaturalist.org/observations/207563143) | ginko14 | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| bus_horn_2_fs403981.mp3 | [Bus horn long.wav](https://freesound.org/people/arundasstp/sounds/403981/) | arundasstp | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| night_village_2_fs186698.mp3 | [Night Sounds in Orissa Village](https://freesound.org/people/Calcuttan/sounds/186698/) | Calcuttan | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| parakeet_1_inat1812772.wav | [Rose-ringed Parakeet (Psittacula krameri), sound 1812772](https://www.inaturalist.org/observations/343787229) | Richard Ashwell | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| parakeet_2_inat168157.mp3 | [Rose-ringed Parakeet (Psittacula krameri), sound 168157](https://www.inaturalist.org/observations/70436963) | Pranav Chandra Bose | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| crow_1_fs136259.mp3 | [kaak.wav](https://freesound.org/people/Calcuttan/sounds/136259/) | Calcuttan | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| dogs_1_fs166489.mp3 | [Some dogs barking close to a road in Anatolia (Turkey)](https://freesound.org/people/felix.blume/sounds/166489/) | felix.blume | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| rooster_1_fs233160.mp3 | [Rooster - Crow 2 - 96kHz.wav](https://freesound.org/people/JarredGibb/sounds/233160/) | JarredGibb | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| rooster_2_fs200339.mp3 | [Rooster crow](https://freesound.org/people/jsbarrett/sounds/200339/) | jsbarrett | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| tractor_idle_2_fs637883.mp3 | [tractor idle engine motor close1.flac](https://freesound.org/people/kyles/sounds/637883/) | kyles | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| motorcycle_idle_1_fs499236.mp3 | [05_motorbike_125_idle](https://freesound.org/people/16HPanskaFantys_Tomas/sounds/499236/) | 16HPanskaFantys_Tomas | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| horn_1_fs451320.mp3 | [auto horn honk real nice and throaty motorcycle pass medium speed deep India.flac](https://freesound.org/people/kyles/sounds/451320/) | kyles | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| rain_2_fs21189.mp3 | [Louisiana Rain 1.wav](https://freesound.org/people/uberhuberman/sounds/21189/) | uberhuberman | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| thunder_close_1_fs191992.mp3 | [thunder.mp3](https://freesound.org/people/pyer75/sounds/191992/) | pyer75 | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| thunder_rolling_2_fs194849.mp3 | [NM-Mejor-Lado-Thunder-01.wav](https://freesound.org/people/aaronstar/sounds/194849/) | aaronstar | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| temple_bell_single_1_fs876447.mp3 | [Bells at a Hindu temple 1](https://freesound.org/people/barryshamir/sounds/876447/) | barryshamir | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| steps_gravel_dirt_1_fs637557.mp3 | [footsteps sneakers gravel dirt walk gritty bright.flac](https://freesound.org/people/kyles/sounds/637557/) | kyles | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |

### Tools

three.js (MIT) is part of the phone preview. esbuild, meshoptimizer, Microsoft's C# compiler (all MIT), apksig and aapt2 (Apache 2.0) and R8 (BSD) only help to build it. The build script fetches them when they are needed.

**Changes made to the originals:** the character files were renamed, and the textures were converted from TGA to PNG. The model and the animations are unchanged. [MAP_DATA.md](MAP_DATA.md) says how the map data was changed.

## Before you publish the game

- **Credit for the map.** The licences require a visible credit. The main menu and the pause menu already show a short one, so do not remove it. The full text with all links is in `PhonePreview/LICENSES.txt`. The phone preview shows it under **Sources and licences** in its main menu. The Unity game needs the same screen before it is published.
- **Map data stays open.** Whoever gets the published game must also be able to get the map database behind it, free of charge. Put `Assets/Maps/panwadi_map.json` together with `PhonePreview/LICENSES.txt` on a public download page and name its address in the credits. The map file already says that it is under ODbL 1.0, but the notices and links that the other licences ask for are only in `LICENSES.txt`. Your code, models and story are not affected.
- **One contradiction to know about.** Meta publishes its detected roads under the MIT licence, which allows commercial use. A copy of the same data on the Indian portal AIKosh is also marked MIT, but its description asks not to use it commercially. The project uses Meta's own MIT release. If you want to be extra careful before selling the game, delete the lines with the source `meta` and rebuild the map.
- **MIT text.** Include the MIT licence text for Rocketbox and Meta on that screen. It is in the same file.

## Rules for new assets

- Use only assets whose licence allows use in a game that you publish, and write down the page you got them from.
- Pictures from Google Maps, its satellite view, Street View and the photos that people upload there may not go into the game, not even traced. The pause menu links to them instead, which Google allows. See [MAP_DATA.md](MAP_DATA.md).
- Do not use "ripped" models, or models of real cars, shops or aircraft with their logos, unless you have permission.
- Use village photos only when the photographer agrees. Ask before showing recognisable people, private house interiors or number plates.
- Do not put API keys, passwords or signing keys into the project. `.gitignore` already leaves out `.keystore`, `.jks` and `.env` files.
