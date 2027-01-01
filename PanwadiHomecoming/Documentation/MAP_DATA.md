# Map data: what is real and how to improve it

The village layout comes from open map data. The labelled plan is [panwadi_map.svg](panwadi_map.svg): open it in a browser, or print it. It is divided into squares of 128 m, from A1 to P16. The pause menu in the game shows the same square names.

## What is real, estimated and invented

| In the game | Where it comes from | How far to trust it |
|---|---|---|
| Course of NH 52 (AB Road), the railway and the roads to the west and north | OpenStreetMap | Real, as drawn by volunteers. The railway was moved 10 m to the south-east, where other satellite data shows it. |
| Course of the river | Middle of its bed in Copernicus Sentinel-2 pictures of 2024 to 2026, searched along the line in OpenStreetMap | Real, about 2 m off, in places 6 m. The line in OpenStreetMap lies up to 22 m beside it. |
| The field road from the old village over the river to the south (squares K10 to J16) and one in the west (B7 to B9) | Found by a computer in satellite images (Meta), and seen again in Sentinel-2 pictures | Real |
| The main village road ("Konta road": from the highway over the railway, through the village and over the river) and the road to Bagoda | PMGSY GeoSadak, the rural road survey of the Government of India | Real. Inside the village the road was moved into the gap between the houses, by up to 8.5 m. TomTom's line of the same road runs 1.4 m beside it (median). |
| **Lanes seen from space** (3.2 km): the ring lane around the old village, its main street, the three long lanes west of the highway and others. Also some field tracks. | Found by computers in satellite images: Meta, Microsoft and TomTom | Real, but 2 to 3 m off in places. Most of them (about three quarters of their length) were seen only in pictures of 2020 or earlier. |
| Outlines and positions of 1,473 houses | Google Open Buildings and, for 19 of them, Microsoft | Real, but found by a computer in satellite images. Nobody has checked them on the ground. 15 newer houses only have a rough rectangle. |
| Number of floors (1, 2 or 3) | Building heights of 2023, also from Google Open Buildings | Estimated. Often wrong by one floor. |
| **Seven large roofs of blue metal sheet** (squares E8, J8, G9, L9, L11 and F16, two of them in E8) and four grey ones | The colour of each roof in Copernicus Sentinel-2 pictures of 2023 to 2026 | The blue ones are almost certain, because nothing else in the village is as blue. The grey ones are likely. What stands below the roof is not known, so the game shows a plain shed. |
| **Heights of the land**, for example the mound of the old village and the deep bed of the river | Google GEM-15, worked out from satellite pictures of 2022 to 2024 | Real, one value every 15 m. The typical error was about 0.7 m in tests outside India, more in places. Small ditches and walls are missing. The slopes beside roads and the level ground under each house are worked out. |
| **The road under the railway** (square H9) | The same heights: the railway bank has a gap there, and the road lies about 3 m lower than the rails | Very likely real. **Not confirmed by anybody from the village.** What it looks like is invented. |
| **3,839 trees**: place, height and width | Canopy height maps of Meta and the World Resources Institute, from a picture of October 2018. Trees that satellite pictures of 2026 no longer show were left out. | Real, about 3 m off. Heights are off by about 3 m too. Trees planted after 2018 are missing. The kinds of trees are not known: the game picks one of three shapes by height and width. |
| **611 fields**, their borders and how green they are | Borders: Fields of The World. Green: Copernicus Sentinel-2 picture of 14 December 2026. | Predicted by a computer, not land records. Do not use them to settle who owns what. Which crop grows there is not known. |
| **Pond** between NH 52 and the railway (squares I6 to K5) | Copernicus Sentinel-2, 14 December 2026 | Real. It is 2 hectares in December, up to 3.5 after the monsoon, and dry in late April and May. The depth is a guess. |
| Dry stream in the south | Worked out from older height data (Copernicus GLO-30) and from the row of trees along it | Estimated. No map shows it. |
| Panchayat, school, haat, bank, Ramlal Chowk, well, petrol pump and restaurant: **names on the pause map of the phone preview only** | PMGSY GeoSadak, Wikidata, Reserve Bank of India, Central Ground Water Board, Overture Maps (the restaurant; its entries come from Facebook pages) | The places exist, their points are 15 to 60 m off. Which building it is, is not known, so no building carries a name. **Not confirmed by anybody from the village.** |
| **Panwadi Bus Stop** | A guess: the free spot on the village side of NH 52, where the main village road meets it (square G8). A bank kiosk with the address "Main Road, Bus Stand, Panwadi" is about 40 m away. | **Not confirmed** |
| **The other village lanes** (7.8 km) | Worked out by `Tools/map/lanes.mjs` from the gaps between the houses | **Estimated.** No open map shows them. Most gaps are probably lanes, but some will be courtyards or walled. |
| Where the front door is | Worked out: the wall that faces the nearest road or lane within 14 m and has free ground in front of it (1,154 houses). Otherwise the side with the most room (308). 11 houses have no free wall for a door. | Estimated. No data shows a real door. |
| Two level crossings (squares C13 and I8) and the places where roads pass the river | Where the lines cross | Real places. Whether the straight crossing at I8 is still open is not known. Where the village road (N10) and the field road (K10) pass the river, the heights show no raised bridge, so the game shows low causeways (rapta). |
| Road widths | Typical Indian road widths, such as 7.5 m for each side of NH 52 | Estimated |
| Width (5 m of water) of the river | Satellite pictures with 10 m detail show no open water in December, so it must be narrower than that | Estimated |
| Railway electrification | OpenStreetMap | Real. The positions of the masts are typical, not surveyed. |
| **Four temples** (squares H8, K8 and E8, and a small shrine in D7) | People from the village say that there are three or four. No open map shows one. The map tool looks for a free spot near a point that was chosen for each. | **Invented**, places and looks. None has a name in the game. |
| Mosque | No open data set has it | Missing |
| **Traffic**: 13 routes, 32 parked vehicles | The routes follow the real roads and keep to the left. Which vehicles drive where, how often, and which are parked is made up. | **Invented** |
| Lamps on power poles, bulbs above doors, lit windows | Chance | **Invented** |
| Shops | Two online shops from the list of the Reserve Bank of India were left out: not confirmed, and their licence is not certain | Not shown. The game does not invent others. |

### How the houses and lanes look

Apart from these eleven metal roofs, no open data shows the walls and roofs of Panwadi. The game therefore dresses the real outlines like other villages and small towns of this part of Madhya Pradesh. 669 of the 1,473 houses look old: walls of mud, whitewash, limewash or old brick under low roofs of clay tiles or metal sheet. The others look newer: brick, cement or paint, nearly all with a flat roof.

| Invented detail | What it follows |
|---|---|
| Wall materials and colours, doors, windows, slabs, railings, unfinished upper floors, water tanks | Openly licensed photos of the region, the nearest one taken about 10 km away |
| Which houses look old (669 of 1,473: mud, whitewash, limewash or old brick, low walls) | An order by likelihood, not a measurement. It uses the height of the house, its roof colour where a satellite can see it alone, whether it already stood there in 2016 (1,091 did, 188 first appear from 2017 to 2023), when the ground was first built up, and whether it stands in the old core on the mound. The last one is an assumption. The total was set to what the census of 2011 and the change in rural India since then ([India Housing Report](https://indiahousingreport.in/outputs/data-tales/deconstructing-the-pucca-house/)) suggest. **Many single houses will be wrong.** |
| Which houses have which roof: 52 % flat, 30 % clay tiles, 19 % metal sheet | The shares follow the census of 2011 for Panwadi: 37 % tiles, 24 % metal or asbestos sheet, 20 % concrete, 15 % stone slabs. The game has more flat roofs than that, on the assumption that Panwadi has changed like the rest of rural India since then. |
| Low platforms beside front doors (otla), open drains on one side of the paved lanes with stone slabs over them | The same photos |
| Which lanes are paved (29 % of their length) and which are earth | The Mission Antyodaya survey of 2020 (Government of India, read through the India Data Portal) calls the inner roads of the village partly paved, but does not say which. The game paves the busier ones. |
| 147 power poles and their wires, 6 round platforms under trees | Typical for the region. No map shows the real ones. |
| The look of bridges, causeways and the road under the railway | Simple shapes |

Photos that you take yourself can replace all of this, house by house. See the next chapter.

The [phone preview](../../PhonePreview/README.md) also colours the ground, lanes and village roads with a real satellite picture (Copernicus Sentinel-2, 14 December 2026, 10 m detail) and shows that picture behind its village map. The Unity project does not do this yet.

## How to correct a place

**The easy way:** open the map page (the private page "Panwadi ka naksha", only its owner has the link) on a phone, tap the place and say what is there: temple, mosque, bus stop, railway gate, shop. You can also draw a lane, say that a lane does not exist, set the colour and floors of a house, and add your own photos. The page shows the nine places from the lists as blue pins and asks whether they are right. It also asks five questions that no data can answer: what the largest building with a blue roof is, whether the road really runs under the railway, whether the straight crossing beside it is still open, whether there is a bridge or a causeway in the river, and what the tall object in square I10 is. The page is private to the owner of the project, and what is marked there is used for the next version of the map. Its source is in `MapPage/` next to this project.

**By hand:** find the position in one of these ways:

- Walk there in the game and pause. The pause menu shows the latitude, longitude and map square.
- Stand at the real place and read the position from your phone's GPS or compass app.
- Find it on the plan and note the square, for example "F8, near the top right corner".

Then edit `Tools/map/village.json`. This is the bus stop entry:

```json
{
  "id": "bus_stop",
  "label": "Panwadi Bus Stop",
  "lat": 23.5056095,
  "lon": 76.4029658,
  "headingDegrees": 319,
  "accuracy": 60,
  "verified": false,
  "note": "Free spot beside NH52 where the main village road meets it. ..."
}
```

`headingDegrees` is the direction the front faces: 0 is north, 90 east, 180 south, 270 west. `accuracy` says how many metres the real place can be away. Set `verified` to `true` once somebody from the village has confirmed the place, and write in `note` when that was. Leave out the name, because this text is published with the map.

To add a school or a shop, copy the entry, give it a new `id` and fill in its own position. It then appears on the plan and on the preview's village map. Only the bus stop and the temples have a 3D model so far.

Temples have a list of their own, `temples`. Once the real place of one is known, replace its entry with a line like this:

```json
{ "kind": "hall", "x": -403.97, "z": 91.65, "heading": 310 }
```

`x` is (longitude - 76.4075088) × 102,138 and `z` is (latitude - 23.5041816) × 110,751. `heading` is the direction that the door faces, counted as above. `kind` chooses the looks: `hall` has an open hall with a stepped roof, `dome` is the largest and has a dome over its hall, `porch` is the smallest and has a porch with a flat roof.

The list `traffic` holds the routes of the vehicles, and `parked` says near which points some of them are parked.

Finally rebuild:

1. Run `node Tools/map/build-map.mjs` in the project folder. It needs [Node.js](https://nodejs.org) 18 or newer.
2. In Unity choose **Panwadi > Rebuild Map From Data**.

## How to put the lanes on the public map

Drawing them in OpenStreetMap improves the map for everybody, and the game picks them up by itself.

1. Create an account on <https://www.openstreetmap.org> and open <https://www.openstreetmap.org/#map=17/23.50418/76.40751>.
2. Press **Edit** and draw each lane over the background image that the editor offers. Use only that image, your own knowledge and your own GPS. Copying from Google Maps is not allowed there.
3. Choose the road type. The game uses it to set the width:

   | Type in OpenStreetMap | Width in the game |
   |---|---|
   | Residential | 3.5 m |
   | Service | 3 m |
   | Track (field road) | 2.5 m |
   | Footway | 1.5 m |
   | Path | 1.2 m |

4. Save, wait a few minutes, then run `node Tools/map/build-map.mjs --refresh`. This downloads the newest data.
5. In Unity choose **Panwadi > Rebuild Map From Data**.

Lanes from other sources only fill the gaps that these roads leave. Draw the main village road (Konta road) and the road to Bagoda over their whole length, or take them out of `ruralRoads` in `village.json`. With only a part drawn, the game shows that part twice. A house whose centre lies on a road is left out, so check the plan for houses that disappeared.

## Why Google Maps is not used

Google's terms do not allow its maps, satellite images, Street View or photos to be copied, traced or turned into game assets. Nothing in this project comes from Google Maps, Google Earth or Street View. Google's own words:

- Street View: "You may not screenshot Street View imagery or remove it from embedded sources for any purpose." Listed as not allowed: "Creating data from Street View images, such as digitizing or tracing information from the imagery." ([Geo guidelines](https://about.google/brand-resource-center/products-and-services/geo-guidelines/))
- Maps: "Customer will not create content based on Google Maps Content." One of the examples is tracing roads and building outlines from the satellite map. ([Google Maps Platform terms](https://cloud.google.com/maps-platform/terms), 3.2.3)

**A link is allowed.** The pause menu has two buttons, **Real place: Street View** and **Real place: satellite**. They open Google Maps at the spot where he stands, so you can compare the game with reality. Such [links](https://developers.google.com/maps/documentation/urls/get-started) are free and need no key. Where Google has no pictures, its nearest one opens.

**Google Open Buildings is something else.** It is a data set that Google gives away under an open licence (CC BY 4.0). It contains only outlines and heights of buildings, no pictures.

Google's 3D tiles can be streamed into Unity through Cesium. That needs an API key, a constant internet connection and visible attribution, and the tiles may not be stored in the game. It also makes little sense here: [Google's own table](https://developers.google.com/maps/coverage) lists no 3D map for India (seen in December 2026).

## Technical details

- **Origin:** 23.5041816 N, 76.4075088 E. This is the point named Panwadi in OpenStreetMap (node 9566345669).
- **Scale:** one Unity unit is one metre. X points east and Z points north.
- **Area:** 2048 m by 2048 m, from 1324 m west to 724 m east and from 974 m south to 1074 m north of the origin.
- **Conversion:** one degree is about 110,751 m north and 102,138 m east here. `MapDefinition.cs` and `build-map.mjs` use the same formula. The difference from a full survey projection is far smaller than the accuracy of the data.
- **Houses:** `source/houses.geojson` holds 1,621. The game leaves out 125 that lie outside the area, and 23 small ones that no satellite data from 2016 to 2023 shows. Of the 1,621, 1,575 come from Google Open Buildings v3 (without 128 weak or misplaced detections), 22 from Microsoft (moved 2.8 m east and 1.9 m north to fit), and 24 are rectangles around new buildings in Google's height data of 2023. Overlaps were cut away.
- **Floors:** (height - 0.5 m) / 3.2 m, rounded, at least 1 and at most 3. Houses below 20 square metres and houses without a height have one floor. 78 were lowered because GEM-15 shows them lower. The heights have a stated mean error of 1.5 m, and that was not measured in India.
- **Age of the houses:** Google's yearly height data of 2016 to 2023 shows when a house appears. What stood there before 2016 cannot be told apart, only the ground: for 72% of the houses in the old core it was built up by about 1991 (DLR, World Settlement Footprint Evolution).
- **Fitting the sources together:** they lie a few metres beside each other. `alignment` in `village.json` moves the roads and the railway so that they fit the houses: metres east, metres north. In the source files some others have already been moved: the heights, the field borders and the pond 3 m to the east, the trees 7.5 m to the east and 4.5 m to the south. The satellite picture lies as it was published.
- **A gap that was too narrow:** on the main village road two houses stand 2.0 m apart in the data, less than the width of a trolley. The game moves their corners back until the gap is 2.9 m wide (`narrowGaps` in `village.json`). House outlines from satellite pictures are only right to about a metre.
- **Lanes seen from space:** the tool uses the lanes and tracks of `detected_roads.geojson`, and each road that no other source has. It lets them run through the nearest gap between the houses. 96% of their length has a lane or road within 5 m in the game.
- **Heights:** height 0 in the game is 434 m above sea level. The land runs from 9.1 m below to 6.7 m above that. `HeightGrid.cs` turns the 8 m grid, which was worked out from the 15 m data, into a smooth surface and fits roads, railway, river, pond and house plots into it.
- **Old village:** its mound rises to 436.4 m near its middle and drops 4 to 6 m at its southern and western edge. The older 30 m data showed only a soft hill. Houses at the edge stand on a higher foot, and in a few cases have taller floors, so that their roofs stay above the land behind them.
- **Trees:** 3,915 lie in the area. 270 were moved by up to 4 m because they stood in a house, on a road or before a door, and 76 were left out because there was no room.
- **Estimated lanes:** the tool sends an imaginary walker from every house to the main road and to other houses. Gaps that many of them use become lanes. Wider and busier gaps get wider lanes, from 1.3 m to 4.2 m.

| File | Purpose |
|---|---|
| `Tools/map/village.json` | Origin, area, parts of the village, survey roads to add, road names, roads under the railway, temples, traffic, parked vehicles and landmarks. Edit this one. |
| `Tools/map/source/osm.json` | Saved copy of the OpenStreetMap data. The river in it is not used any more. |
| `Tools/map/source/houses.geojson` | House outlines with their source, height, floors, the year in which a new house first appears (`firstYear`), how likely an old-looking house is (`oldLook`, 0 to 1), and the eleven metal roofs that satellite pictures show (`roof`) |
| `Tools/map/source/detected_roads.geojson` | Lanes, roads and field tracks that computers saw in satellite images, with the source of each |
| `Tools/map/source/rural_roads.geojson` | Rural roads from PMGSY GeoSadak |
| `Tools/map/source/ground.json` | Heights of the land, and of the bed of river and stream |
| `Tools/map/source/trees.geojson`, `fields.geojson`, `water.geojson` | Trees, fields, river, pond and southern stream |
| `Tools/map/source/places.geojson`, `facilities.geojson` | Public places from official and open lists, the first file with source and accuracy. The chosen ones were copied into `village.json` by hand. The "High school" with `habitationId` 1070853 in `facilities.geojson` belongs to Ukawta, so never place it here. |
| `Tools/map/source/satellite.png` | Satellite picture of the area, 4 m per pixel (real detail 10 m). The phone preview and the map page use it. |
| `Tools/map/build-map.mjs` | Turns them into the two files below, with the help of the other `.mjs` files beside it |
| `Assets/Maps/panwadi_map.json` | Map used by Unity. Generated, do not edit. |
| `Documentation/panwadi_map.svg` | Labelled plan. Generated, do not edit. |

[ASSET_LICENSES.md](ASSET_LICENSES.md) says what the licences of the sources ask of you when you publish the game.
