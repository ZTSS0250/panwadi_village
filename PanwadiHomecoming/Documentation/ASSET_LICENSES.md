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
| Ground, road, wall, roof, leaf, sign and button images (`Assets/Textures/Environment`, `Assets/Textures/UI`) | Drawn by `Tools/art/make-textures.mjs` and `building-atlas.mjs` in this project. Openly licensed photos were looked at for colours and building methods. No part of a photo is in the images. | Belongs to the project | Nothing |
| Houses, roads, trees, power poles, bus shelter and travel bag shapes | Generated by the scripts in `Assets/Editor` | Belongs to the project | Nothing |
| Text font | Unity's built-in font | Supplied with Unity | Nothing |
| Unity packages (Universal Render Pipeline, Input System, uGUI) | Unity | Unity Companion License | Use them only with Unity |

There is no audio in the project yet. Nothing was taken from Google Maps, Google Earth or Street View. Google Open Buildings and GEM-15 are separate data sets that Google gives away under an open licence.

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
