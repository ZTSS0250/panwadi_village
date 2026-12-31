// Builds the Panwadi game map from open geographic data. Documentation/MAP_DATA.md says where each part comes from.
//
//   node Tools/map/build-map.mjs             rebuild from the saved source files (takes under a minute)
//   node Tools/map/build-map.mjs --refresh   download the newest OpenStreetMap data first (needs internet)
//
// Reads:  village.json (origin, area, roads and places to add) and source/ (raw data)
// Writes: Assets/Maps/panwadi_map.json   used by the Unity menu "Panwadi > Rebuild Map From Data"
//         Documentation/panwadi_map.svg  labelled plan for checking the layout
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { areaOf, boxAround, centreOf, clipLine, clockwise, contains, crossingsOf, distance, distanceToLine, firstMetres, isInside, lengthOf, nearestOnLine, nearestOnSegment, partAround, runsAlong, subdivide, withoutFolds } from './geometry.mjs';
import { flowing, Land } from './land.mjs';
import { findLanes, fitRoad } from './lanes.mjs';
import { placeTemples, placeWaysideShrines, templeOutline } from './life.mjs';
import { drawPlan } from './plan.mjs';
import { joinPoles, placePoles, placeTreePlatforms, Surroundings, yardsOf } from './street.mjs';
import { along, drivingLine, meetings, parkVehicles, RoadNetwork, roomToTheLeft } from './traffic.mjs';
import { keepOff, placeTrees, trunkRadius } from './trees.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const project = path.resolve(here, '../..');
const read = file => JSON.parse(fs.readFileSync(path.join(here, file), 'utf8'));
const village = read('village.json');
const { origin, bounds, settlements } = village;

// OSM does not record these widths here. They are typical Indian road widths, not measurements.
const roadWidths = { trunk: 7.5, primary: 7, secondary: 7, tertiary: 5.5, unclassified: 3.75, residential: 3.5, living_street: 3, service: 3, track: 2.5, footway: 1.5, path: 1.2 };
// Satellite pictures with 10 m pixels show no open water in the river, so it must be narrower than that.
const riverWidth = 5, streamWidth = 2;
// So far from the middle of a river, on top of half its width, the land is as high as it would be without the river. See LandUse.cs.
const riverBank = 4.5;
// Highway and railway lie on banks and have heights of their own, one at least every so many metres.
const heightStep = 20;
const smallestHouse = 5; // square metres
const busyLane = 150; // people who pass, see countWays in lanes.mjs

// ---------------------------------------------------------------- projection (keep in step with MapDefinition.cs)

const phi = origin.lat * Math.PI / 180;
const metresPerDegreeLat = 111132.92 - 559.82 * Math.cos(2 * phi) + 1.175 * Math.cos(4 * phi);
const metresPerDegreeLon = 111412.84 * Math.cos(phi) - 93.5 * Math.cos(3 * phi) + 0.118 * Math.cos(5 * phi);
const toLocal = (lat, lon) => [(lon - origin.lon) * metresPerDegreeLon, (lat - origin.lat) * metresPerDegreeLat];
const fromGeoJson = ([lon, lat]) => toLocal(lat, lon);

/** The data sets lie a few metres beside each other. village.json says how far to move each one so that it fits the houses. */
const align = (points, kind) => points.map(([x, z]) => [x + village.alignment[kind][0], z + village.alignment[kind][1]]);

const round = v => Math.round(v * 100) / 100;
const flat = points => points.flatMap(p => p.map(round));

if (process.argv.includes('--refresh')) await refresh();

// ---------------------------------------------------------------- OpenStreetMap: roads and railway

const roads = [], railways = [];
for (const way of read('source/osm.json').elements.filter(e => e.type === 'way' && e.tags && e.geometry)) {
  const { highway, railway, name = village.roadNames[way.id] ?? '', ref = '' } = way.tags, osmId = String(way.id);
  const line = way.geometry.map(p => toLocal(p.lat, p.lon));
  for (const points of clipLine(align(line, highway === 'trunk' ? 'highway' : highway ? 'road' : 'railway'), bounds)) {
    if (roadWidths[highway]) roads.push({ osmId, source: 'osm', type: highway, reference: ref, name, oneWay: way.tags.oneway === 'yes', width: roadWidths[highway], points: highway === 'trunk' ? subdivide(points, heightStep) : points });
    if (railway === 'rail') railways.push({ osmId, gauge: Number(way.tags.gauge ?? 1676) / 1000, electrified: way.tags.electrified === 'contact_line', points: subdivide(points, heightStep) });
  }
}

const highway = roads.filter(road => road.type === 'trunk');

// ---------------------------------------------------------------- heights, river bed, stream and pond

const ground = read('source/ground.json'), land = new Land(ground, village.zero), water = read('source/water.geojson').features;
const waterways = [['river', riverWidth, ground.riverBed], ['stream', streamWidth, ground.streamBed]].flatMap(([type, width, bed]) =>
  water.filter(({ properties }) => properties.kind === type).flatMap(({ geometry }) => clipLine(geometry.coordinates.map(fromGeoJson), bounds)).map(line => {
    const points = flowing(line, 8);
    return { osmId: '', type, width, points, bed: land.bedAlong(points, bed) };
  }));

const [pondNow, pondFull] = ['extent on', 'largest'].map(start => clockwise(water.find(({ properties: { kind, state } }) => kind === 'pond' && state.startsWith(start)).geometry.coordinates[0].slice(0, -1).map(fromGeoJson)));
const ponds = [{ points: pondNow, shore: pondFull, level: land.waterLevel(pondNow) }];

// ---------------------------------------------------------------- houses

const skipped = { outside: 0, tooSmall: 0, doubtful: 0, onRoad: 0, onRail: 0, inRiver: 0 };
const houses = [];
for (const { geometry, properties } of read('source/houses.geojson').features) {
  const ring = clockwise(geometry.coordinates[0].slice(0, -1).map(fromGeoJson)), centre = centreOf(ring);
  const isOn = (list, reach) => list.some(line => distanceToLine(centre, line.points) < reach(line));
  if (!ring.every(p => isInside(p, bounds, -5))) skipped.outside++;
  else if (areaOf(ring) < smallestHouse) skipped.tooSmall++;
  else if (properties.doubtful) skipped.doubtful++; // small things that no yearly satellite data from 2016 to 2023 shows
  else if (isOn(roads, road => road.width / 2 + 1)) skipped.onRoad++;
  else if (isOn(railways, () => 5)) skipped.onRail++;
  else if (isOn(waterways, flow => flow.width / 2 + 2)) skipped.inRiver++;
  else houses.push({ ring, centre, floors: properties.floors ?? 0, oldLook: properties.oldLook ?? 0, roof: properties.roof, door: null });
}

// Two houses that the data puts so close to each other that no tractor could pass on the road between them. The outlines are only right to about a metre.
for (const { near, width } of village.narrowGaps ?? []) {
  const [first, second] = houses.map(house => ({ house, at: nearestOnLine(near, [...house.ring, house.ring[0]]) })).sort((a, b) => distance(a.at, near) - distance(b.at, near)), gap = distance(first.at, second.at);
  if (gap > width) throw new Error(`The gap near ${near} is already ${gap.toFixed(1)} m wide. Remove it from "narrowGaps" in village.json.`);
  for (const [{ house, at }, other] of [[first, second], [second, first]]) {
    const back = [0, 1].map(axis => ((at[axis] - other.at[axis]) / gap) * (width - gap) / 2);
    house.ring = house.ring.map(p => p.map((v, axis) => v + back[axis] * Math.max(0, 1 - distance(p, at) / 8)));
  }
  console.log(`Gap between two houses near ${near}: ${gap.toFixed(2)} m, made ${width} m wide.`);
}

// ---------------------------------------------------------------- village roads of the rural road survey

const survey = read('source/rural_roads.geojson').features;
for (const { roadId, name, width } of village.ruralRoads) {
  const { coordinates } = survey.find(feature => feature.properties.roadId === roadId).geometry;
  for (const points of clipLine(startAtHighway(align(coordinates.map(fromGeoJson), 'ruralRoad')), bounds)) {
    // Somebody may have drawn this road in OpenStreetMap by now.
    if (runsAlong(points, roads.map(road => road.points), 8, 0.7)) continue;
    roads.push({ osmId: '', source: 'geosadak', type: 'unclassified', reference: roadId, name, oneWay: false, width, points: endAtHighway(betweenHouses(points, name)) });
  }
}

/** The survey sometimes runs a few metres past the highway, at the start or at the end of a road. */
function startAtHighway(points) {
  const meets = meetsHighway(points).at(-1);
  return meets && meets.from < points.length / 2 ? [meets.at, ...points.slice(meets.from)] : points;
}

function endAtHighway(points) {
  const meets = meetsHighway(points).find(({ from }) => from > points.length / 2);
  return meets ? [...points.slice(0, meets.from), meets.at] : points;
}

function meetsHighway(points) {
  return highway.flatMap(road => crossingsOf(points, road.points)).sort((a, b) => a.from - b.from || a.s - b.s);
}

/** Moves the part of a surveyed road that runs through the village into the gap between the houses. */
function betweenHouses(points, name) {
  const inVillage = points.map(p => settlements.some(box => isInside(p, box)));
  const first = inVillage.indexOf(true), last = inVillage.lastIndexOf(true);
  if (last - first < 1) return points;

  const part = points.slice(first, last + 1), area = boxAround(part, 30);
  const fitted = fitRoad({ area, houses: ringsIn(area), points: part });
  console.log(`${name}: moved by up to ${fitted.farthest.toFixed(1)} m to pass between the houses; mostly ${fitted.room.toFixed(1)} m or more between the walls.`);
  return [...points.slice(0, first), ...fitted.points, ...points.slice(last + 1)];
}

function ringsIn(area) {
  return houses.filter(house => house.ring.some(p => isInside(p, area))).map(house => house.ring);
}

// ---------------------------------------------------------------- roads and lanes that computers saw in satellite images

const detected = read('source/detected_roads.geojson').features.flatMap(({ properties: { kind }, geometry }) => clipLine(geometry.coordinates.map(fromGeoJson), bounds).map(points => ({ kind, points })));
for (const { kind, points } of detected.filter(({ kind }) => kind !== 'lane')) {
  if (runsAlong(points, roads.map(road => road.points), 8, 0.7)) continue;
  const type = kind === 'track' ? 'track' : 'unclassified';
  roads.push({ osmId: '', source: 'detected', type, reference: '', name: '', oneWay: false, width: roadWidths[type], points: betweenHouses(points, `Detected ${kind}`) });
}

// How far the sloping sides reach beyond the road, in metres. The same numbers stand in MapPrefabBuilder.cs.
const sides = { highway: 0.6, road: 0.45, lane: 0.8 };
for (const road of roads) road.points = withoutFolds(road.points, road.width / 2 + (road.type === 'trunk' ? sides.highway : sides.road));

// ---------------------------------------------------------------- where roads meet the railway and the river

const mappedUnderpasses = village.underpasses ?? [];
const passesBelow = at => mappedUnderpasses.some(({ lat, lon }) => distance(at, toLocal(lat, lon)) < 15);
const overRails = railways.flatMap(rail => roads.filter(road => road.type !== 'trunk').flatMap(road => crossingsOf(road.points, rail.points).map(({ at, from, to }) => {
  // The part of the road up to so many metres before and after the rails.
  const part = reach => [[at, ...road.points.slice(0, from).reverse()], [at, ...road.points.slice(from)]].map(side => firstMetres(side, reach));
  const heading = (line, i) => Math.atan2(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
  return { at, road, part, turn: heading(road.points, from) - heading(rail.points, to) };
})));
const levelCrossings = overRails.filter(({ at }) => !passesBelow(at)).map(({ at, road, part, turn }) => {
  // The more slanted a road crosses, the longer it stays between the rails.
  const width = road.width + 0.8, slope = 1.1, level = (2.5 + (width / 2) * Math.abs(Math.cos(turn))) / Math.max(0.3, Math.abs(Math.sin(turn))), ramp = 9;
  const [before, after] = part(level + ramp);
  return { at, points: withoutFolds(subdivide([...before.slice(1).reverse(), ...after], 1), width / 2 + slope), rails: lengthOf(before), level, width };
});
const underpasses = overRails.filter(({ at }) => passesBelow(at)).map(({ at, road, part }) => {
  const [before, after] = part(60);
  return { at, points: [...before.slice(1).reverse(), ...after], width: road.width };
});
if (underpasses.length !== mappedUnderpasses.length) throw new Error(`Each underpass of village.json needs exactly one road across the railway; found ${underpasses.length} for ${mappedUnderpasses.length}. If OpenStreetMap has only a part of that road, draw it on both sides of the railway too.`);

// Over the stream the roads run on a bank: nobody knows whether there are bridges.
const bridges = waterways.filter(({ type }) => type === 'river').flatMap(river => {
  const over = (points, reach, rest) => crossingsOf(points, river.points).map(({ at }) => ({ points: partAround(points, at, p => distanceToLine(p, river.points) < reach), isHighway: false, isRailway: false, ...rest }));
  // Highway and railway cross the whole valley, the other roads only the river itself.
  const valley = 18, bank = river.width / 2 + riverBank + 1.5;
  return [...roads.flatMap(road => over(road.points, road.type === 'trunk' ? valley : bank, { width: road.width, isHighway: road.type === 'trunk' })), ...railways.flatMap(rail => over(rail.points, valley, { width: 4.4, isRailway: true }))];
});

// ---------------------------------------------------------------- lanes

const crossings = [...levelCrossings, ...underpasses].map(({ at }) => ({ at, reach: 7 }));
const barriers = [...railways.map(({ points }) => ({ points, reach: 4 })), ...waterways.map(({ points, width }) => ({ points, reach: width / 2 + riverBank }))];
for (const area of settlements) {
  const inside = houses.filter(house => house.ring.some(p => isInside(p, area)));
  const seen = detected.filter(({ kind }) => kind === 'lane').flatMap(({ points }) => clipLine(points, area));
  const { lanes, doors } = findLanes({ area, houses: inside.map(house => house.ring), roads, barriers, crossings, seen });
  // Until the lanes are known, a door is where there is the most room. Later it turns to the lane.
  inside.forEach((house, i) => { house.door ??= doors[i]; });
  // The Mission Antyodaya survey of 2020 says that some of the lanes are paved, but not which ones. The busier ones are the best guess.
  for (const { points, width, traffic, isSeen } of lanes) roads.push({ osmId: '', source: isSeen ? 'detected' : 'estimate', type: 'lane', reference: '', name: '', oneWay: false, width, paved: traffic > busyLane, points: withoutFolds(points, width / 2 + sides.lane) });
  console.log(`${area.name}: ${inside.length} houses, ${lanes.length} pieces of lane (${lanes.filter(lane => lane.isSeen).length} seen from space), ${doors.filter(door => !door).length} houses without a way out.`);
}

// ---------------------------------------------------------------- walls that face a neighbour

const cells = new Map(), cellSize = 16;
const cellsOf = ({ minX, maxX, minZ, maxZ }) => {
  const keys = [];
  for (let i = Math.floor(minX / cellSize); i <= Math.floor(maxX / cellSize); i++) for (let j = Math.floor(minZ / cellSize); j <= Math.floor(maxZ / cellSize); j++) keys.push(`${i}_${j}`);
  return keys;
};
for (const house of houses) for (const key of cellsOf(boxAround(house.ring))) cells.set(key, [...(cells.get(key) ?? []), house]);

/** For each wall: 1 if there is open space in front of it, 0 if other houses stand less than 0.9 m away all along it, 2 if they hide most of it. */
function openWalls(house) {
  return house.ring.map((a, i) => {
    const b = house.ring[(i + 1) % house.ring.length], length = lengthOf([a, b]), out = [(a[1] - b[1]) / length, (b[0] - a[0]) / length];
    const isHidden = t => {
      const p = [a[0] + (b[0] - a[0]) * t + out[0] * 0.9, a[1] + (b[1] - a[1]) * t + out[1] * 0.9];
      return cellsOf(boxAround([p])).some(key => cells.get(key)?.some(other => other !== house && contains(other.ring, p)));
    };
    if ([0.2, 0.5, 0.8].filter(isHidden).length < 2) return 1;

    const pieces = Math.ceil(length / 0.4), corner = Math.min(0.1 / length, 0.2);
    return Array.from({ length: pieces + 1 }, (_, k) => corner + ((1 - 2 * corner) * k) / pieces).every(isHidden) ? 0 : 2;
  });
}

// ---------------------------------------------------------------- front doors

/** Metres from the start of a wall where the game can draw a door. Keep in step with House.Panels in House.cs. */
function doorSpots(length) {
  const shortest = 1.8, cell = 3, widest = 3.45, enoughForTwo = 4.5, count = Math.ceil(length / widest);
  if (length < shortest) return [];
  return length < cell || (count === 2 && length < enoughForTwo) ? [length / 2] : Array.from({ length: count }, (_, i) => ((i + 0.5) * length) / count);
}

/** All spots in the walls of a house where a door has free ground before it. */
function possibleDoors(house) {
  const halfDoor = 0.5, open = openWalls(house);
  return house.ring.flatMap((a, i) => {
    const b = house.ring[(i + 1) % house.ring.length], length = distance(a, b), along = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
    const spot = (at, far) => [a[0] + along[0] * at - along[1] * far, a[1] + along[1] * at + along[0] * far];
    if (open[i] !== 1) return [];
    return doorSpots(length).filter(at => [0.4, 0.8, 1.2].every(far => [-halfDoor, 0, halfDoor].every(side => !houseAt(spot(at + side, far)))))
      .map(at => ({ inWall: spot(at, 0), inFront: spot(at, 0.8), out: [-along[1], along[0]], length, fromMiddle: Math.abs(at - length / 2) }));
  });
}

const houseAt = p => cells.get(`${Math.floor(p[0] / cellSize)}_${Math.floor(p[1] / cellSize)}`)?.some(({ ring }) => contains(ring, p));

function isHouseBetween(from, to) {
  return [...new Set(cellsOf(boxAround([from, to])).flatMap(key => cells.get(key) ?? []))].some(({ ring }) => contains(ring, to) || crossingsOf([from, to], [...ring, ring[0]]).length);
}

/** Metres from a door to the edge of the nearest road or lane that it faces, with nothing in between. */
function wayBefore({ inWall, inFront, out }, ways) {
  const farthest = 14;
  return Math.min(Infinity, ...ways.map(({ points, width }) => {
    const way = nearestOnLine(inWall, points), far = distance(inWall, way);
    const isFacing = far < 0.3 || (way[0] - inWall[0]) * out[0] + (way[1] - inWall[1]) * out[1] > far * 0.6;
    return isFacing && far - width / 2 < farthest && (far < 1 || !isHouseBetween(inFront, way)) ? far - width / 2 : Infinity;
  }));
}

// Houses turn their front to a lane or road beside them, others to the side with the most room. Nobody knows the real doors.
let facing = 0;
const doorways = [];
for (const house of houses) {
  const ways = roads.filter(road => distanceToLine(house.centre, road.points) < 40);
  const doors = possibleDoors(house).map(door => ({ ...door, away: wayBefore(door, ways) }));
  const byWay = doors.filter(({ away }) => away < Infinity).sort((a, b) => a.away + a.fromMiddle * 0.2 - b.away - b.fromMiddle * 0.2)[0];
  const byRoom = doors.sort((a, b) => (house.door ? distance(a.inFront, house.door) - distance(b.inFront, house.door) : b.length - a.length || a.fromMiddle - b.fromMiddle))[0];
  const door = byWay ?? byRoom;
  house.door = door?.inFront ?? house.door;
  if (door) doorways.push(door);
  if (byWay) facing++;
}

console.log(`Front doors: ${facing} of ${houses.length} houses face a road or lane, ${doorways.length - facing} the side with the most room, ${houses.length - doorways.length} have no free wall for a door.`);

// ---------------------------------------------------------------- places, fields and trees

const landmarks = village.landmarks.map(({ lat, lon, ...rest }) => {
  const [x, z] = toLocal(lat, lon).map(round);
  return { headingDegrees: 0, accuracy: 0, verified: false, ...rest, lat, lon, x, z };
});

/** How much of the soil the plants hide, from the greenness (NDVI) that the satellite measured: bare soil has about 0.2, a dense crop 0.75 or more. */
const plantCover = ndvi => Math.min(1, Math.max(0, (ndvi - 0.2) / 0.55));
const fields = read('source/fields.geojson').features.map(({ geometry, properties: { use, ndvi } }) => ({ use, green: round(plantCover(ndvi ?? 0.6)), points: clockwise(geometry.coordinates[0].slice(0, -1).map(fromGeoJson)) }));

const mapped = read('source/trees.geojson').features.map(({ geometry, properties: { height, crownRadius } }) => ({ at: fromGeoJson(geometry.coordinates), height, crownRadius }));
const busStop = landmarks.find(({ id }) => id === 'bus_stop');
if (!busStop) throw new Error('village.json needs the entry "bus_stop", because the game starts there. Move or rename it, but do not delete it.');
const rings = houses.map(house => house.ring);
const temples = placeTemples({
  wishes: village.temples, ways: roads.filter(({ type }) => type !== 'trunk' && type !== 'track'), trees: mapped, settlements, heightAt: p => land.heightAt(p),
  isBlocked: p => contains(pondFull, p) || waterways.some(({ points, width }) => distanceToLine(p, points) < width / 2 + riverBank + 2),
  surroundings: new Surroundings({
    houses: rings, roads: [...roads, ...railways.map(({ points }) => ({ points, width: 24 }))],
    spots: [...doorways.map(({ inFront }) => ({ at: inFront, reach: 2.6 })), { at: [busStop.x, busStop.z], reach: 14 }, ...[...levelCrossings, ...underpasses].map(({ at }) => ({ at, reach: 20 }))]
  })
});
// Trees, poles, wires and yards treat a temple like a house.
const templeRings = temples.map(temple => templeOutline(temple, 0.4));
const trees = placeTrees({
  trees: mapped, bounds, outlines: [...rings, ...templeRings, pondNow],
  lines: [...roads.map(keepOff.road), ...railways.map(keepOff.railway), ...waterways.map(keepOff.water)],
  spots: [...doorways.map(({ inWall }) => keepOff.door(inWall)), { at: [busStop.x, busStop.z], reach: 6 }, ...underpasses.map(({ at }) => ({ at, reach: 15 }))]
});
console.log(`Trees: ${trees.placed.length} of ${mapped.length} placed, ${trees.moved} of them moved off a house, road or river by up to 4 m; ${trees.dropped} had no room.`);

// ---------------------------------------------------------------- poles, platforms and yards

const placed = placePoles(roads.filter(({ type, paved }) => type !== 'trunk' && type !== 'track' && (type !== 'lane' || paved)), new Surroundings({
  houses: [...rings, ...templeRings, pondFull], roads: [...roads, ...waterways.map(({ points, width }) => ({ points, width: width + 2 * riverBank }))],
  spots: [...doorways.map(({ inWall }) => ({ at: inWall, reach: 1.6 })), { at: [busStop.x, busStop.z], reach: 7 }, ...[...levelCrossings, ...underpasses].map(({ at }) => ({ at, reach: 16 })), ...trees.placed.map(({ at }) => ({ at, reach: 1 }))]
}), settlements);
// Wires neither touch the roofs of high houses nor cross the wires of the railway.
const highThings = [...[...houses.filter(({ floors }) => floors > 1).map(({ ring }) => ring), ...templeRings].map(ring => [...ring, ring[0]]), ...railways.map(({ points }) => points)];
const farthestHouse = 12; // metres that a cable from a pole to a house may be long, see BuildPowerLines in MapPrefabBuilder.cs
const { poles, wires } = joinPoles(placed, (a, b) => highThings.some(line => crossingsOf([a, b], line).length), pole => houses.some(({ ring, centre }) => distance(centre, pole) < 40 && distanceToLine(pole, [...ring, ring[0]]) < farthestHouse));
const post = (at, width) => ({ points: [at, [at[0] + 0.01, at[1]]], width });
const postsAndRoads = [...roads, ...poles.map(at => post(at, 0.5))];
const street = new Surroundings({ houses: [...rings, ...templeRings], roads: postsAndRoads, spots: doorways.map(({ inFront }) => ({ at: inFront, reach: 3.5 })) });
const treePlatforms = placeTreePlatforms(trees.placed, houses, street);
temples.push(...placeWaysideShrines(treePlatforms, roads, village.waysideShrines));

// Everything upright that vehicles have to keep away from, thin things as small squares.
const squareAround = ([x, z], half) => [[x - half, z - half], [x - half, z + half], [x + half, z + half], [x + half, z - half]];
const obstacles = new Surroundings({ houses: [...rings, ...templeRings, ...poles.map(at => squareAround(at, 0.12)), ...trees.placed.map(({ at, crownRadius }) => squareAround(at, trunkRadius(crownRadius))), ...treePlatforms.map(({ at, radius }) => squareAround(at, radius * 0.9))], roads: [] });
const network = new RoadNetwork(roads.filter(({ type, width }) => type !== 'track' && (type !== 'lane' || width > 2.1)));
const routes = village.traffic.map(({ stops, isFast = false, ...rest }) => ({ ...rest, isFast, ...drivingLine(network.route(stops, ({ type }) => type !== 'lane'), { obstacles, shift: isFast ? 3.6 : 0 }) }));
const drivenWays = routes.map(({ points }) => ({ points, width: 2.2 }));

const parked = parkVehicles({
  wishes: village.parked, houses, roads: roads.filter(({ type }) => type !== 'track' && type !== 'lane'), settlements, heightAt: p => land.heightAt(p),
  surroundings: new Surroundings({
    houses: [...rings, ...templeRings, pondFull], roads: [...postsAndRoads, ...drivenWays, ...trees.placed.map(({ at, crownRadius }) => post(at, 2 * trunkRadius(crownRadius)))],
    spots: [...doorways.map(({ inFront }) => ({ at: inFront, reach: 1.1 })), ...treePlatforms.map(({ at, radius }) => ({ at, reach: radius + 0.4 })), { at: [busStop.x, busStop.z], reach: 4.5 }, ...[...levelCrossings, ...underpasses].map(({ at }) => ({ at, reach: 14 }))]
  })
});
// Vehicles move over by up to 0.6 m to let others pass.
const yards = new Surroundings({ houses: [...rings, ...templeRings], roads: [...postsAndRoads, ...routes.map(({ points }) => ({ points, width: 3.4 })), ...parked.map(({ at }) => post(at, 2.4)), ...trees.placed.map(({ at, crownRadius }) => post(at, 2 * trunkRadius(crownRadius)))] });
const pavedShare = roads.filter(road => road.paved).reduce((sum, road) => sum + lengthOf(road.points), 0) / roads.filter(road => road.type === 'lane').reduce((sum, road) => sum + lengthOf(road.points), 0);
console.log(`Invented: ${poles.length} power poles with ${wires.length} spans of wire, ${treePlatforms.length} platforms around trees, ${Math.round(pavedShare * 100)} % of the lanes paved.`);

// ---------------------------------------------------------------- traffic

const driven = routes.map(route => {
  const line = thinned(route);
  return { ...line, room: roomToTheLeft(line.points, obstacles) };
}), { narrows, waits, joins } = meetings(driven);
const traffic = {
  routes: routes.map(({ name, every, kinds, halt, isFast }, i) => ({
    name, every, kinds: Object.keys(kinds), shares: Object.values(kinds), isFast, halt: halt ? round(along(driven[i].points, halt.at).travelled) : -1, haltSeconds: halt?.seconds ?? 0,
    points: flat(driven[i].points), limits: driven[i].limits, room: driven[i].room, waits: waits[i].map(({ zone, from, to }) => ({ zone, from: round(from), to: round(to) }))
  })),
  narrows: narrows.map(({ conflicts }) => ({ conflicts: conflicts.flat() })),
  joins: joins.map(({ stop, at, ...rest }) => ({ ...rest, stop: round(stop), at: round(at) })),
  parked: parked.map(({ kind, at, heading }) => ({ kind, x: round(at[0]), z: round(at[1]), heading: round(heading) }))
};
console.log(`Traffic: ${traffic.routes.length} ways for vehicles with ${traffic.routes.reduce((sum, { limits }) => sum + limits.length, 0)} points, ${traffic.narrows.length} narrow places and ${joins.length} places where they join; ${parked.length} parked vehicles.`);

/** Leaves out points on straight parts, but keeps one where the speed changes and one at least every 40 m. */
function thinned({ points, limits }) {
  const kept = [0];
  for (let i = 1; i < points.length; i++) {
    const from = kept.at(-1), isLast = i === points.length - 1;
    const isStraight = !isLast && limits[i + 1] === limits[from] && i + 1 - from < 27 && points.slice(from + 1, i + 1).every(p => distance(p, nearestOnSegment(p, points[from], points[i + 1])) < 0.05);
    if (!isStraight) kept.push(i);
  }
  return { points: kept.map(i => points[i].map(round)), limits: kept.map(i => limits[i]) };
}

// ---------------------------------------------------------------- output

const map = {
  name: village.name, originLat: origin.lat, originLon: origin.lon, ...bounds,
  attribution: village.attribution,
  licence: 'This map is a database under the Open Database License (ODbL) 1.0: https://opendatacommons.org/licenses/odbl/1-0/ . Documentation/ASSET_LICENSES.md lists its sources and their licences.',
  ground: { size: ground.size, step: ground.step, heights: ground.heights.map(height => round(height - village.zero)) },
  roads: roads.map(road => ({ ...road, points: flat(road.points), heights: road.type === 'trunk' ? land.heightsAlong(road.points, ground.profiles.highway).map(round) : [] })),
  railways: railways.map(rail => ({ ...rail, points: flat(rail.points), heights: land.heightsAlong(rail.points, ground.profiles.railway).map(round) })),
  waterways: waterways.map(flow => ({ ...flow, points: flat(flow.points), bed: flow.bed.map(round) })),
  ponds: ponds.map(({ points, shore, level }) => ({ points: flat(points), shore: flat(shore), level: round(level) })),
  crossings: levelCrossings.map(({ points, rails, level, width }) => ({ points: flat(points), rails: round(rails), level: round(level), width })),
  underpasses: underpasses.map(({ at, points, width }) => ({ x: round(at[0]), z: round(at[1]), points: flat(points), width })),
  bridges: bridges.map(bridge => ({ ...bridge, points: flat(bridge.points) })),
  buildings: houses.map(house => ({ points: flat(house.ring), floors: house.floors, oldLook: house.oldLook, ...(house.roof && { roof: house.roof }), door: house.door ? house.door.map(round) : [], open: openWalls(house), yard: yardsOf(house.ring, yards) })),
  poles: flat(poles), wires: wires.flat(),
  treePlatforms: treePlatforms.map(({ at, radius, crownRadius }) => ({ x: round(at[0]), z: round(at[1]), radius, trunk: round(trunkRadius(crownRadius)) })),
  temples: temples.map(({ kind, at, heading, verified }) => ({ kind, x: round(at[0]), z: round(at[1]), heading: round(heading), verified })),
  traffic,
  fields: fields.map(field => ({ ...field, points: flat(field.points) })),
  trees: trees.placed.flatMap(({ at, height, crownRadius }) => [...at, height, crownRadius].map(round)),
  landmarks,
};
const output = path.join(project, 'Assets/Maps/panwadi_map.json');
fs.mkdirSync(path.dirname(output), { recursive: true });
fs.writeFileSync(output, JSON.stringify(map));
fs.writeFileSync(path.join(project, 'Documentation/panwadi_map.svg'), drawPlan(map));

const lanes = roads.filter(road => road.type === 'lane');
const kilometres = source => (lanes.filter(lane => lane.source === source).reduce((sum, lane) => sum + lengthOf(lane.points), 0) / 1000).toFixed(1);
console.log(`Roads ${roads.length - lanes.length} pieces, lanes ${kilometres('detected')} km seen from space and ${kilometres('estimate')} km estimated, level crossings ${levelCrossings.length}, underpasses ${underpasses.length}, bridges ${bridges.length}, railways ${railways.length}, rivers and streams ${waterways.length}, houses ${houses.length}, fields ${fields.length}, landmarks ${landmarks.length}`);
console.log(`Heights in the game: ${Math.min(...map.ground.heights)} to ${Math.max(...map.ground.heights)} m, pond at ${map.ponds[0].level} m, river bed from ${map.waterways[0].bed[0]} to ${map.waterways[0].bed.at(-1)} m`);
console.log('Houses left out:', skipped);

// ---------------------------------------------------------------- download

async function refresh() {
  const query = `[out:json][timeout:45];(way(around:2500,${origin.lat},${origin.lon});node(around:2500,${origin.lat},${origin.lon})[~"."~"."];);out tags geom;`;
  const answer = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', body: new URLSearchParams({ data: query }), headers: { 'User-Agent': 'village-map-builder/1.0' } });
  if (!answer.ok) throw new Error(`OpenStreetMap download failed: HTTP ${answer.status}`);
  const text = await answer.text();
  if (!JSON.parse(text).elements?.length) throw new Error('OpenStreetMap returned no data; keeping the saved copy.');
  fs.writeFileSync(path.join(here, 'source/osm.json'), text);
  console.log('Downloaded the current OpenStreetMap data.');
}
