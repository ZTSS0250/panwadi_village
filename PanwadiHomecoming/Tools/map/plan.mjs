// Draws the labelled plan of the map (Documentation/panwadi_map.svg).

const Cells = 16, Margin = 70, RowHeight = 40;
const Colours = { trunk: '#d9822b', survey: '#c22f45', road: '#8d8d8d', seen: '#2f6fb0', estimate: '#8fbbe6', railway: '#444', water: '#7fb2d6', dry: '#b9b08f', house: '#a8442f', tree: '#4f8a3c', crop: '#cfe3ab', bare: '#e6dcc0', grass: '#dfe5b4', trees: '#a9cf8f' };
const plain = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;');

export function drawPlan(map) {
  const size = map.maxX - map.minX, cell = size / Cells;
  const X = x => x - map.minX, Y = z => map.maxZ - z;
  const pairs = p => Array.from({ length: p.length / 2 }, (_, i) => `${X(p[i * 2]).toFixed(1)},${Y(p[i * 2 + 1]).toFixed(1)}`).join(' ');
  const line = (p, colour, width, extra = '') => `<polyline points="${pairs(p)}" fill="none" stroke="${colour}" stroke-width="${width}" stroke-linejoin="round" ${extra}/>`;
  const area = (p, colour) => `<polygon points="${pairs(p)}" fill="${colour}"/>`;
  const svg = [
    `<text x="0" y="-85" font-size="46" font-weight="700" fill="#1c2733">Panwadi, Shajapur: layout from open map data</text>`,
    `<rect width="${size}" height="${size}" fill="#eef0dd"/>`,
    `<svg width="${size}" height="${size}">`, // cuts off what reaches over the edge
  ];

  for (const { use, points } of map.fields) svg.push(`<polygon points="${pairs(points)}" fill="${Colours[use]}" stroke="#fff" stroke-width="1.5"/>`);
  for (const { points } of map.ponds) svg.push(area(points, Colours.water));
  for (const flow of map.waterways) svg.push(line(flow.points, flow.type === 'river' ? Colours.water : Colours.dry, Math.max(flow.width, 4)));
  svg.push(...drawTrees(map.trees, X, Y));
  for (const r of map.roads.filter(road => road.type === 'lane')) svg.push(line(r.points, r.source === 'estimate' ? Colours.estimate : Colours.seen, r.width));
  for (const r of map.roads.filter(road => road.type !== 'lane')) svg.push(line(r.points, r.source === 'geosadak' ? Colours.survey : Colours[r.type] ?? Colours.road, Math.max(r.width, 5)));
  for (const r of map.railways) svg.push(line(r.points, Colours.railway, 7), line(r.points, '#fff', 3.5, 'stroke-dasharray="14 14"'));
  for (const b of map.buildings) svg.push(area(b.points, Colours.house));
  svg.push('</svg>');

  for (let i = 0; i <= Cells; i++) {
    svg.push(`<path d="M${i * cell} 0V${size}M0 ${i * cell}H${size}" stroke="#1c2733" stroke-opacity=".22" stroke-width="1.5"/>`);
    if (i === Cells) break;
    const column = String.fromCharCode(65 + i), middle = (i + 0.5) * cell;
    for (const y of [-14, size + 38]) svg.push(`<text x="${middle}" y="${y}" font-size="34" text-anchor="middle" fill="#1c2733">${column}</text>`);
    for (const x of [-34, size + 34]) svg.push(`<text x="${x}" y="${middle + 12}" font-size="34" text-anchor="middle" fill="#1c2733">${i + 1}</text>`);
  }

  map.landmarks.forEach((place, i) => svg.push(numbered(i + 1, X(place.x), Y(place.z), place.verified)));

  const legend = [[Colours.trunk, 'NH52 / AB Road'], [Colours.survey, 'Village road'], [Colours.road, 'Other road'], [Colours.seen, 'Lane seen from space'], [Colours.estimate, 'Lane (estimate)'], [Colours.railway, 'Railway'],
    [Colours.water, 'River, pond'], [Colours.dry, 'Dry stream (estimate)'], [Colours.house, 'House'], [Colours.tree, 'Tree'], [Colours.crop, 'Field with crop'], [Colours.bare, 'Bare field'], [Colours.grass, 'Grass'], [Colours.trees, 'Area with trees']];
  const columns = 6, top = size + 62;
  legend.forEach(([colour, label], i) => {
    const x = (i % columns) * (size / columns), y = top + Math.floor(i / columns) * RowHeight;
    svg.push(`<rect x="${x}" y="${y}" width="34" height="22" fill="${colour}"/><text x="${x + 44}" y="${y + 20}" font-size="25" fill="#1c2733">${label}</text>`);
  });

  const placesTop = top + Math.ceil(legend.length / columns) * RowHeight + 30, perRow = 3;
  map.landmarks.forEach(({ label, accuracy, verified }, i) => {
    const x = (i % perRow) * (size / perRow) + 16, y = placesTop + Math.floor(i / perRow) * RowHeight;
    svg.push(numbered(i + 1, x, y, verified), `<text x="${x + 28}" y="${y + 9}" font-size="25" fill="#1c2733">${plain(label)}${verified ? '' : accuracy ? ` (within about ${accuracy} m)` : ' (not checked)'}</text>`);
  });

  const end = placesTop + Math.ceil(map.landmarks.length / perRow) * RowHeight + 10;
  svg.push(`<text x="0" y="${end}" font-size="22" fill="#1c2733">Each square is ${cell} m. North is up. Yellow places come from official or open lists or are a guess: nobody from the village has confirmed them yet.</text>`);
  const words = map.attribution.split(' '), rows = [''];
  for (const word of words) {
    if (rows.at(-1).length + word.length > 175) rows.push('');
    rows[rows.length - 1] += `${word} `;
  }

  rows.forEach((row, i) => svg.push(`<text x="0" y="${end + 32 + i * 28}" font-size="22" fill="#1c2733">${plain(row.trim())}</text>`));
  const height = end + 32 + rows.length * 28 + Margin + 60;
  return [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-Margin} ${-Margin - 60} ${size + Margin * 2} ${height}" font-family="Segoe UI, Arial, sans-serif">`,
    `<rect x="${-Margin}" y="${-Margin - 60}" width="100%" height="100%" fill="#ffffff"/>`, ...svg, '</svg>'].join('\n');
}

/** Crowns of the same size share one path of round dots, which keeps the file small. */
function drawTrees(trees, X, Y) {
  const dots = new Map();
  for (let i = 0; i < trees.length; i += 4) {
    const radius = Math.max(1, Math.round(trees[i + 3]));
    dots.set(radius, `${dots.get(radius) ?? ''}M${X(trees[i]).toFixed(0)} ${Y(trees[i + 1]).toFixed(0)}h0`);
  }

  return [...dots].map(([radius, path]) => `<path d="${path}" fill="none" stroke="${Colours.tree}" stroke-opacity=".6" stroke-linecap="round" stroke-width="${radius * 2}"/>`);
}

function numbered(number, x, y, verified) {
  return `<circle cx="${x}" cy="${y}" r="16" fill="${verified ? '#9fdcb0' : '#ffd400'}" stroke="#1c2733" stroke-width="3"/><text x="${x}" y="${y + 8}" font-size="23" font-weight="700" text-anchor="middle" fill="#1c2733">${number}</text>`;
}
