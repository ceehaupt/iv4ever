/**
 * Fetches one period image per technology from Wikimedia Commons – free licenses only.
 *   npm run techs            fetch only what is missing or was changed in FILES (the result is the cache)
 *   npm run techs -- --force fetch everything again
 * Only if the Commons file is public domain or under CC0 / CC BY / CC BY-SA; otherwise "imageSkipped" is recorded
 * (pick another file). The descriptive texts are our own (rules/techs.ts `description`), not from Wikipedia.
 * Result: public/techs/*.jpg|png, src/ui/techImages.json (license details), docs/SOURCES.md (credits).
 * Saved after every technology – an abort (network, throttling) loses nothing.
 */
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { TECH_DATA, writeSources } from './sources.mjs';
import { commonsImage, sleep } from './wiki.mjs';

/**
 * Technology key (rules/techs.ts) → Commons file, hand-picked: a work or find from the technology's own era
 * (tomb painting, relief, manuscript, engraving, period photograph) – not a modern photo. Add new technologies here.
 */
const FILES = {
  agriculture: 'File:Maler der Grabkammer des Sennudem 001.jpg',
  hunting: 'File:Lascaux2.jpg',
  mysticism: 'File:Stonehenge from the north.jpg',
  mining: 'File:Plate from De re metallica showing three methods of ventilating mines LCCN2006675899.tif',
  fishing: 'File:Maler der Grabkammer des Ipi 002.jpg',
  husbandry: 'File:Maler der Grabkammer des Menna 012.jpg',
  pottery: 'File:Ancient Greek Pottery Amphora (28190209820).jpg',
  bronze: 'File:Bronze swords-MGR Lyon-IMG 9734.jpg',
  wheel: 'File:Standard of Ur - Chariots.jpg',
  writing: 'File:Cuneiform tablet with Sumerian inscription, Ur III, Museum of Archaeology and Anthropology.jpg',
  sailing: 'File:Ancient Egyptians on a small craft - mastaba of Nikauisesi, Saqqara.jpg',
  irrigation: 'File:Egyptian Man Using Shaduf for Water movement.webp',
  calendar: 'File:Dendera zodiac 702.jpg',
  woodworking: 'File:Carpenters at Work, Tomb of Rekhmire MET DP256369.jpg',
  currency: 'File:Electrum trite, Alyattes, Lydia, 620-563 BC.jpg',
  masonry: 'File:Lion Gate, Mycenae, 201507.jpg',
  seafaring: 'File:Arkesilas Cup Cdm Paris DeRidder189 n2.jpg',
  iron: 'File:Hydria Achilles weapons Louvre E869.jpg',
  mathematics: 'File:Rhind Mathematical Papyrus.jpg',
  astronomy: "File:NAMA Machine d'Anticythère 1.jpg",
  philosophy: "File:Plato's Academy mosaic from Pompeii.jpg",
  drama: 'File:Ancient Greek terracotta mask - AGMA.jpg',
  law: 'File:Code of Hammurabi (Louvre Sb 8)-31434550325.jpg',
  engineering: 'File:Pont-du-gard-hubert-robert-1786.jpg',
  architecture: 'File:Parthenon from west.jpg',
  scholarship: 'File:Gero-Kodex01.jpg',
  theology: 'File:KellsFol292rIncipJohn.jpg',
  fortification: 'File:Les Très Riches Heures du duc de Berry septembre.jpg',
  feudalism: 'File:Scène de vendange - Septembre - Très Riches Heures du duc de Berry (f.9).jpg',
  banking: 'File:Massysm Quentin — The Moneylender and his Wife — 1514.jpg',
  printing: 'File:Bodleian Library Gutenberg Bible Vol2 563.jpg',
  gunpowder: 'File:Lgehumble 1400.jpg',
  navigation: 'File:Andalusian astrolabe 420 AH.jpg',
  economics: 'File:Berckheyde, Job Adriaensz.—Binnenplaats van de Oude Beurs te Amsterdam na 1668—c.1670—Museum Boijmans Van Beuningen—1043 (OK)—WD item Q19924911.jpg',
  constitution: 'File:Declaration of the Rights of Man and of the Citizen in 1789 cropped header.jpg',
  physics: "File:Newton's Principia title page.png",
  metallurgy: 'File:Loutherbourg, Coalbrookdale by Night.jpg',
  military_tradition: 'File:2-12th Madras Native Infantry at the Battle of Assaye, 1803. Painting by JC Stadler (1780-1822), c. 1815..jpg',
  education: 'File:Steen, Jan Havickszoon - The Village School - c. 1670.jpg',
  steam: 'File:Engineering; a Newcomen steam-engine. Engraving, 174-. Wellcome V0024483ER.jpg',
  chemistry: 'File:David - Portrait of Monsieur Lavoisier and His Wife.jpg',
  railroad: "File:Stephenson's Rocket drawing.jpg",
  industrialization: 'File:Baines 1835-Weaving Shed.png',
  electricity: 'File:Edison carbon filament light bulb.jpg',
  rifling: 'File:Pattern 1851 rifle musket.jpg',
  medicine: 'File:Thomas Eakins, American - Portrait of Dr. Samuel D. Gross (The Gross Clinic) - Google Art Project.jpg',
  combustion: 'File:1885Benz.jpg',
  ideologies: 'File:France-003348 - Liberty Leading the People (16238458795).jpg',
  radio: 'File:Vintage Atwater Kent Breadboard Radio, Circa 1920s (9176456895).jpg',
  motorization: 'File:1910 Ford Souvenir Booklet - Model T Roadster - left front.png',
  rocketry: 'File:Goddard and Rocket.jpg',
  computers: 'File:Eniac Aberdeen.jpg',
  spaceflight: 'File:Aldrin Apollo 11.jpg',
  globalization: 'File:SOS - Day-Night cycle with Blue Marble and Black Marble Nightlights (SVS5477 - day-night KSC SOS stills 00297).png',
  aviation: 'File:First flight3.jpg',
  ecology: 'File:Cropped NASA-Apollo8-Dec24-Earthrise (cropped).jpg',
  artificial_intelligence: 'File:Deep Blue.jpg',
  drones: 'File:MQ-1 Predator unmanned aircraft.jpg',
  social_media: 'File:Tahrir Square on February11.png',
  genetic_engineering: 'File:Dolly face closeup.jpg',
  autonomous_weapons: 'File:Phalanx CIWS fires aboard USS Nimitz - Pacific Ocean - May 6, 2013 - US Navy.jpg',
};

const force = process.argv.includes('--force');

async function writeOutputs(data) {
  await writeFile(TECH_DATA, `${JSON.stringify(data, null, 2)}\n`);
  await writeSources();
}

async function main() {
  await mkdir('public/techs', { recursive: true });
  const data = existsSync(TECH_DATA) && !force ? JSON.parse(await readFile(TECH_DATA, 'utf8')) : {};
  let fetched = 0;
  for (const [key, title] of Object.entries(FILES)) {
    const old = data[key];
    if (old?.image?.title === title && existsSync(`public/${old.image.file}`)) continue;
    if (old?.imageSkipped && old.title === title) continue;
    process.stdout.write(`${key} … `);
    try {
      const entry = { title, ...(await commonsImage(title, 330, 'techs', key)) };
      if (entry.image) delete entry.title;
      data[key] = entry;
      await writeOutputs(data); // save right away
      console.log(entry.image ? `✓ ${entry.image.license}` : `✗ ${entry.imageSkipped}`);
      fetched++;
      await sleep(600);
    } catch (e) {
      console.log(`✗ ${e.message} – retrying on the next run`);
    }
  }
  await writeOutputs(data);
  for (const k of Object.keys(data)) if (!(k in FILES)) delete data[k];
  await writeOutputs(data);
  const missing = Object.keys(FILES).filter((k) => !data[k]?.image);
  console.log(`${fetched} fetched, ${Object.keys(FILES).length - missing.length}/${Object.keys(FILES).length} with image${missing.length ? ` – without: ${missing.join(', ')}` : ''}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
