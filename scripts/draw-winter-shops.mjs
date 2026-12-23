// Run from repo root. Keep the release originals and their silhouettes intact.
import { mkdirSync, readFileSync } from 'node:fs';
import sharp from 'sharp';

const read = path => JSON.parse(readFileSync('apps/web/public/' + path, 'utf8'));
const release = read(read('releases/current.json').snapshotPath);
const dest = 'apps/web/src/lib/winter-shops';
mkdirSync(dest, { recursive: true });

const at = (x,y,s,angle,art) => `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${s})">${art}</g>`;
const dots = (points, color, r) => points.map(([x,y]) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}"/>`).join('');
const berry = `<path fill="#266342" stroke="#103e30" d="M0 0Q-5-10-14-8L-21-10L-18-3Q-19 5-8 5L-9 9ZM0 0Q3-12 11-9L18-14L16-5Q21 2 9 3L11 7Z"/>
  <path stroke="#ccc975" fill="none" d="M-17-6L0 0L14-9"/>
  ${dots([[-5,1],[4,-3],[2,6]],'#9a1731',5)}${dots([[-6,-1],[3,-5],[1,4]],'#ff7050',2.8)}
  ${dots([[-7,-2],[2,-6],[0,3]],'#ffe7c2',1.3)}`;
const star = `<path stroke="#af561b" fill="#ffd450" d="M0-11L3-4L11-3L5 2L7 10L0 6L-7 10L-5 2L-11-3L-3-4Z"/>
  <path fill="#fff5bf" d="M0-9L0 0L-9-3L-3-3Z"/>`;
const twig = `<path stroke="#78442b" stroke-width="2" d="M0 0L0-38"/>
  ${Array.from({length:8},(_,i)=>`<path d="M-11 ${-10-i*4}L0 ${-i*4}L10 ${-11-i*4}" fill="none" stroke="${i%2?'#49783b':'#174d39'}" stroke-width="3"/>`).join('')}`;
const fir = `<path fill="#1f6347" stroke="#624626" d="M0-28L-13-8H-8L-18 5H-11L-22 21Q0 28 22 21L11 5H18L8-8H13Z"/>
  <path fill="none" stroke="#fff0c8" stroke-width="3" d="M-11-9Q0-4 10-9M-16 4Q0 11 16 4M-19 19Q0 25 19 19"/>
  ${dots([[-5,-10],[8,2],[-10,13]],'#ed4627',3)}${at(0,-26,.65,0,star)}`;
const ribbon = `<path fill="#b12331" stroke="#7b261b" stroke-width="1.4" d="M-2 1Q-28-27-23-4Q-21 7-4 2L-18 22L-9 18L-5 25L0 5L8 25L10 17L20 21L4 2Q27 11 23-9Q20-21 1-2Z"/>
  <path stroke="#ff9864" stroke-width="2" fill="none" d="M-21-8L0 1L19-10M-12 17L0 1L11 16"/>${dots([[0,0]],'#ffbc44',4)}`;
const icing = `<g stroke="#fff8d9" stroke-width="3.2" stroke-linecap="round">
  <path d="M0-14V14M-12-7L12 7M12-7L-12 7M-4-11L0-7L4-11M-4 11L0 7L4 11"/></g>`;
const garland = `<path d="M-34-6Q0 18 34-6" fill="none" stroke="#21523c" stroke-width="6"/>
  ${dots([[-28,-2],[-9,5],[10,5],[28,-2]],'#ffda54',3.4)}${dots([[-19,3],[0,6],[19,3]],'#fe5434',3.6)}`;
const cloth = (x,y,s,a) => at(x,y,s,a,`<path fill="#1d634c" stroke="#efd398" d="M-32-8H32V8H-32Z"/>
  ${[-22,0,22].map(x=>at(x,0,.44,0,icing)).join('')}`);

// 150-square coordinates on the actual winter canvases. Repeated storefronts
// get different food garnishes, china, wrappers or table linens.
const designs = {
  'a-cafe-ryokuen': at(70,73,.88,-6,garland)+at(105,91,.83,-20,berry),
  'keys-cafe-ryokuentoshi': at(66,73,.78,-8,icing)+at(38,101,.83,24,ribbon),
  'sazaby-ryokuentoshi': at(74,30,.65,0,star)+at(73,75,.84,-6,ribbon),
  'totaru-tei': at(101,75,.73,13,fir)+at(62,124,.75,12,berry),
  'hearth-brown-minamimakigahara': at(82,91,.86,-16,icing)+at(110,114,.93,-10,ribbon),
  'bamiyan-ryokuentoshi': at(76,101,.86,0,garland)+at(52,68,.75,-10,star)+at(97,56,.57,10,star),
  'sake-to-itasoba-tomoshibi': at(87,60,.86,12,berry)+cloth(85,126,1,-4),
  'seven-eleven-ryokuen-1': at(67,97,.63,0,icing)+at(92,65,.8,10,star),
  'seven-eleven-ryokuen-6': at(68,98,.54,0,fir)+at(39,119,.73,18,berry),
  'seven-eleven-izumi-shinbashicho': at(67,98,.61,0,ribbon)+at(111,103,.68,4,star),
  'lawson-izumi-ryokuen-2': at(66,86,.8,5,icing)+at(46,115,.82,12,ribbon),
  'lawson-izumi-shinbashicho': at(78,92,.65,-8,berry)+at(47,71,.56,-14,star),
  'lawson-yokohama-shinbashicho': at(70,90,.67,0,fir)+cloth(62,127,.81,8),
  'familymart-ryokuentoshi-higashiguchi': at(68,102,.8,0,garland)+at(92,62,.88,18,berry),
  'familymart-ryokuentoshi-nishiguchi': at(46,58,.87,-21,star)+at(75,41,.6,8,star)+at(74,116,.77,0,icing),
  'ootoya-yokohama-ryokuentoshi': at(88,66,.75,8,berry)+cloth(63,129,1,0),
  'hottomotto-ryokuentoshi': at(99,76,.9,11,fir)+at(48,109,.8,12,ribbon),
  'torattoria-bosco': at(79,63,.84,18,berry)+at(51,85,.72,-16,star)+at(93,94,.51,12,star),
  'cafe-curry-hygge': at(66,54,.82,-15,fir)+at(115,118,.69,0,star),
  'gusto-ryokuentoshi': at(67,91,.94,10,berry)+at(95,66,.75,8,star),
  'torisho-ryokuentoshi': at(46,105,.82,-65,twig)+at(82,113,.77,-18,ribbon),
  'sousaku-wagashi-koyama': at(94,67,.76,5,icing)+at(63,116,.8,6,berry),
  'augusta-milk-farm': at(76,54,.73,3,berry)+at(75,103,.88,0,ribbon),
};
for (const [id, painting] of Object.entries(designs)) {
  const spot = release.spots.find(s => s.id === id);
  const asset = release.assets.find(a => a.id === spot.mapAssetId + '.christmas');
  const original = 'apps/web/public' + asset.detailUrl;
  const {width,height} = await sharp(original).metadata();
  const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 150 150">${painting}</svg>`);
  const painted = await sharp(original).composite([{input:svg,blend:'atop'}]).png().toBuffer();
  await sharp(painted).webp({quality:94}).toFile(dest + '/' + id + '.webp');
  await sharp(painted).resize(256).webp({quality:88}).toFile(dest + '/' + id + '@256.webp');
}
