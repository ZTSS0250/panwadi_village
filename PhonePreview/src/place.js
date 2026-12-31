// Links the game world to the real one. Same formulas as MapDefinition.cs and MapManager.cs in the Unity project.

const GridSquares = 16;
// Between the bus shelter and the road, with room behind for the camera.
const ArrivalDistance = 3.5;
const Degrees = Math.PI / 180;
const GoogleMaps = 'https://www.google.com/maps/@?api=1&map_action=';

/** Where the player starts: in front of the bus stop, facing it, as if just out of the car. */
export function arrivalPoint(place) {
  const stop = place.landmarks.find(({ id }) => id === 'bus_stop');
  const heading = stop.heading * Degrees;
  return { x: stop.x + Math.sin(heading) * ArrivalDistance, z: -stop.north - Math.cos(heading) * ArrivalDistance, heading: heading + Math.PI };
}

/** Latitude and longitude of a spot in the game, with six decimals (about 10 cm). */
function toGeographic(place, { x, z }) {
  const phi = place.originLatitude * Degrees;
  const latitude = place.originLatitude - z / (111132.92 - 559.82 * Math.cos(2 * phi) + 1.175 * Math.cos(4 * phi));
  const longitude = place.originLongitude + x / (111412.84 * Math.cos(phi) - 93.5 * Math.cos(3 * phi) + 0.118 * Math.cos(5 * phi));
  return [latitude.toFixed(6), longitude.toFixed(6)];
}

/**
 * Opens the nearest Google Street View picture, looking the given way. Google does not allow its pictures inside a game,
 * but anybody may link to them, without a key.
 */
export function streetViewLink(place, spot, heading) {
  const turn = Math.round(heading / Degrees) % 360;
  return `${GoogleMaps}pano&viewpoint=${toGeographic(place, spot).join('%2C')}&heading=${turn < 0 ? turn + 360 : turn}`;
}

/** Opens the satellite picture of a spot in Google Maps. */
export function satelliteLink(place, spot) {
  return `${GoogleMaps}map&center=${toGeographic(place, spot).join('%2C')}&zoom=19&basemap=satellite`;
}

/** Used to report where real places are. The square is the one on the printed plan. */
export function positionText(place, { x, z }) {
  const square = share => Math.max(0, Math.min(GridSquares - 1, Math.floor(share * GridSquares)));
  const column = String.fromCharCode(65 + square((x - place.west) / (place.east - place.west)));
  const row = square((place.north + z) / (place.north - place.south)) + 1;
  return `${toGeographic(place, { x, z }).join(', ')} (map square ${column}${row})`;
}
