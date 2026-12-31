// Writes map.json and satellite.png for the village map page (index.html) from the game's own map, one record per line.
// Usage: node MapPage/make-data.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const project = path.resolve(here, '../PanwadiHomecoming');
const map = JSON.parse(fs.readFileSync(path.join(project, 'Assets/Maps/panwadi_map.json'), 'utf8'));
const short = points => points.map(v => Math.round(v * 10) / 10);

const names = { trunk: 'NH52 / AB Road' };
// Things that no data answers, only somebody from the village.
const questions = [
  { id: 'railway', x: -305, z: -5, name: 'Sadak railway ke neeche se jaati hai?', about: 'Zameen ki unchai batati hai ki ye sadak railway se 3 m neeche hai. Isliye game me yahan underpass bana hai. Kya sach me aisa hai?', options: ['Underpass hai, neeche se jaate hain', 'Phatak hai, patri ke upar se', 'Pul hai, railway ke upar se', 'Kuch aur'] },
  { id: 'crossing', x: -219, z: 68, name: 'Kya ye seedhi crossing khuli hai?', about: 'Sarkari map me Konta road yahan seedhi railway paar karti hai.', options: ['Khuli hai, gaadi jaati hai', 'Sirf paidal ya bike', 'Band ho gayi', 'Kuch aur'] },
  { id: 'ford', x: 361, z: -110, name: 'Yahan nadi kaise paar karte hain?', about: 'Konta road yahan nadi paar karti hai. Zameen ki unchai se lagta hai ki neecha rapta hai, uncha pul nahi.', options: ['Neecha rapta', 'Uncha pul', 'Paani me se nikalte hain', 'Kuch aur'] },
  { id: 'tall', x: -288, z: -111, name: 'Ye unchi cheez kya hai?', about: 'Ek satellite data me yahan kareeb 18 m unchi koi cheez hai, jo 2023 me pehli baar dikhi.', options: ['Paani ki tanki', 'Mobile tower', 'Unchi imarat', 'Kuch nahi hai'] },
  { id: 'shed', x: 151, z: -44, name: 'Neeli chhat wali ye badi building kya hai?', about: 'Satellite tasveer me yahan kareeb 20 x 15 m ki neeli tin ki chhat dikhti hai.', options: ['Godown ya dukaan', 'Dharamshala ya hall', 'Mandir ka shed', 'Kuch aur'] },
];

// How each place got onto the map, for somebody who can say whether it is right.
const places = {
  bus_stop: ['bus_stop', 'Ye andaza hai: yahan gaon ki sadak NH52 se milti hai.'],
  panchayat: ['panchayat', 'Sarkari sadak survey (PMGSY) me yahan panchayat likha hai.'],
  school: ['school', 'Sarkari sadak survey (PMGSY) me yahan school likha hai. Kaun si building hai, ye pata nahi.'],
  haat: ['dukaan', 'Sarkari sadak survey (PMGSY) me yahan haat bazar likha hai.'],
  bank: ['aur', 'Wikidata me yahan State Bank likha hai.'],
  ramlal_chowk: ['aur', 'Do bank kendron ke pate me yahan ke liye Ramlal Chowk likha hai.'],
  well: ['paani', 'Yahan bhujal vibhag ka kuan hona chahiye, jiska paani naapa jaata hai.'],
  fuel_station: ['aur', 'Sarkari sadak survey (PMGSY) me yahan petrol pump likha hai.'],
  kismat_restaurant: ['dukaan', 'Overture Maps ki list me yahan restaurant hai.'],
};
const records = [
  ...map.ponds.map(({ points }) => ({ k: 'pond', p: short(points) })),
  ...map.waterways.filter(({ type }) => type === 'river').map(({ width, points }) => ({ k: 'river', w: width, name: 'Nadi', p: short(points) })),
  ...map.railways.map(({ points }) => ({ k: 'rail', name: 'Railway line', p: short(points) })),
  ...map.roads.map(({ type, source, name, width, points }) => (type === 'lane'
    ? { k: 'lane', w: width, seen: source === 'detected' || undefined, p: short(points) }
    : { k: 'road', type, source, w: width, name: name && type !== 'trunk' ? name : names[type] ?? '', p: short(points) })),
  ...map.buildings.map(({ points }) => ({ k: 'house', p: short(points) })),
  ...map.landmarks.map(({ id, label, x, z, accuracy }) => {
    const [kind, about] = places[id] ?? ['aur', ''];
    return { k: 'record', id, kind, name: label, x: Math.round(x), z: Math.round(z), about: [about, accuracy ? `Asli jagah ${accuracy} m tak idhar-udhar ho sakti hai.` : ''].filter(Boolean).join(' ') };
  }),
  ...questions.map(question => ({ k: 'record', kind: 'sawaal', ...question })),
];
fs.writeFileSync(path.join(here, 'map.json'), `[\n${records.map(record => JSON.stringify(record)).join(',\n')}\n]\n`);
fs.copyFileSync(path.join(project, 'Tools/map/source/satellite.png'), path.join(here, 'satellite.png'));
console.log(`${records.length} records, ${Math.round(fs.statSync(path.join(here, 'map.json')).size / 1024)} KB`);
