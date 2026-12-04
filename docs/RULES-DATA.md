# iv4ever – Game data

Generated automatically from `src/sim/rules/` (`npm run docs`). Do not edit by hand – rules and explanations are in `RULES.md`.

## Civilizations

| Civilization | Leaders and traits | Unique unit | Capital |
|---|---|---|---|
| Romans | Augustus: ⚔️ Martial, 🏛️ Builder<br>Hadrian: 🛡️ Defensive, 💰 Trader | 🛡️ Legionary (replaces Swordsman) | Rome |
| Greeks | Pericles: 📜 Scholarly, ⚓ Seafaring<br>Themistocles: ⚓ Seafaring, ⚔️ Martial | 🏺 Hoplite (replaces Spearman) | Athens |
| Egyptians | Hatshepsut: 🏛️ Builder, 🙏 Devout<br>Thutmose III: ⚔️ Martial, ⛺ Expansive | 🛞 Chariot (replaces Horseman) | Memphis |
| Persians | Cyrus II: 💰 Trader, ⛺ Expansive<br>Shapur I: ⚔️ Martial, 🏛️ Builder | 🌙 Immortal (replaces Spearman) | Pasargadae |
| Aztecs | Itzcóatl: ⚔️ Martial, 🙏 Devout<br>Ahuitzotl: ⛺ Expansive, 🏛️ Builder | 🐆 Jaguar Warrior (replaces Warrior) | Tenochtitlan |
| Indians | Chandragupta: 🙏 Devout, 💰 Trader<br>Harsha: 📜 Scholarly, 🙏 Devout | 🐘 War Elephant (replaces Knight) | Pataliputra |
| Ottomans | Mehmed II: 💰 Trader, 🛡️ Defensive<br>Murad II: ⚔️ Martial, 🏛️ Builder | 🪖 Janissary (replaces Musketeer) | Istanbul |
| Inca | Túpac Yupanqui: 🌾 Agrarian, 🛡️ Defensive<br>Viracocha Inca: ⛺ Expansive, 🏛️ Builder | ⛰️ Terrace Builder (replaces Worker) | Cusco |
| Japanese | Tokugawa Ieyasu: ⚔️ Martial, 🛡️ Defensive<br>Toyotomi Hideyoshi: 💰 Trader, 🏛️ Builder | 🎎 Samurai (replaces Pikeman) | Kyoto |
| Mongols | Kublai Khan: ⚔️ Martial, ⛺ Expansive<br>Möngke Khan: 💰 Trader, ⚔️ Martial | 🏇 Horse Archer (replaces Archer) | Karakorum |
| Chinese | Kangxi: 📜 Scholarly, 🌾 Agrarian<br>Tang Taizong: ⛺ Expansive, 💰 Trader | 🏹 Crossbowman (replaces Longbowman) | Changan |
| Norsemen | Harald Fairhair: ⚓ Seafaring, ⛺ Expansive<br>Cnut the Great: 💰 Trader, ⚔️ Martial | 🐉 Longship (replaces War Galley) | Trondheim |
| French | Henry IV: 🏛️ Builder, 🌾 Agrarian<br>Louis IX: 🙏 Devout, 🛡️ Defensive | 🐎 Gendarme (replaces Knight) | Paris |
| Germans | Otto I: 📜 Scholarly, 🛡️ Defensive<br>Charles IV: 🏛️ Builder, 💰 Trader | 🎯 Arquebusier (replaces Musketeer) | Aachen |
| English | Alfred the Great: ⚓ Seafaring, 💰 Trader<br>Henry II: 🌾 Agrarian, 🛡️ Defensive | 🚢 East Indiaman (replaces Frigate) | Winchester |
| Spanish | Charles V: 🙏 Devout, ⛺ Expansive<br>Ferdinand III: ⚔️ Martial, 🙏 Devout | 🗡️ Almogávar (replaces Swordsman) | Toledo |
| Portuguese | Manuel I: ⚓ Seafaring, 🙏 Devout<br>John II: ⚓ Seafaring, 📜 Scholarly | 🧗 Bandeirante (replaces Scout) | Lisbon |
| Zulu | Shaka: ⚔️ Martial, 🌾 Agrarian | 🐂 Iklwa Warrior (replaces Spearman) | KwaBulawayo |

## Leader traits

| Trait | Effect | Leaders |
|---|---|---|
| 📜 Scholarly | +15% research. | Pericles (Greeks)<br>Harsha (Indians)<br>Kangxi (Chinese)<br>Otto I (Germans)<br>John II (Portuguese) |
| 🏛️ Builder | World wonders cost 20% less. | Augustus (Romans)<br>Hatshepsut (Egyptians)<br>Shapur I (Persians)<br>Ahuitzotl (Aztecs)<br>Murad II (Ottomans)<br>Viracocha Inca (Inca)<br>Toyotomi Hideyoshi (Japanese)<br>Henry IV (French)<br>Charles IV (Germans) |
| 💰 Trader | +1 trade in every city, trade routes +50%. | Hadrian (Romans)<br>Cyrus II (Persians)<br>Chandragupta (Indians)<br>Mehmed II (Ottomans)<br>Toyotomi Hideyoshi (Japanese)<br>Möngke Khan (Mongols)<br>Tang Taizong (Chinese)<br>Cnut the Great (Norsemen)<br>Charles IV (Germans)<br>Alfred the Great (English) |
| ⚓ Seafaring | Ships and harbors cost 30% less, new ships are battle-hardened. | Pericles (Greeks)<br>Themistocles (Greeks)<br>Harald Fairhair (Norsemen)<br>Alfred the Great (English)<br>Manuel I (Portuguese)<br>John II (Portuguese) |
| ⛺ Expansive | Settlers cost 20% less. | Thutmose III (Egyptians)<br>Cyrus II (Persians)<br>Ahuitzotl (Aztecs)<br>Viracocha Inca (Inca)<br>Kublai Khan (Mongols)<br>Tang Taizong (Chinese)<br>Harald Fairhair (Norsemen)<br>Charles V (Spanish) |
| ⚔️ Martial | New land units are battle-hardened (start one rank higher, e.g. as Veteran). | Augustus (Romans)<br>Themistocles (Greeks)<br>Thutmose III (Egyptians)<br>Shapur I (Persians)<br>Itzcóatl (Aztecs)<br>Murad II (Ottomans)<br>Tokugawa Ieyasu (Japanese)<br>Kublai Khan (Mongols)<br>Möngke Khan (Mongols)<br>Cnut the Great (Norsemen)<br>Ferdinand III (Spanish)<br>Shaka (Zulu) |
| 🛡️ Defensive | Cities +25% defense, palisades and castles cost half. | Hadrian (Romans)<br>Mehmed II (Ottomans)<br>Túpac Yupanqui (Inca)<br>Tokugawa Ieyasu (Japanese)<br>Louis IX (French)<br>Otto I (Germans)<br>Henry II (English) |
| 🌾 Agrarian | Workers work 25% faster. | Túpac Yupanqui (Inca)<br>Kangxi (Chinese)<br>Henry IV (French)<br>Henry II (English)<br>Shaka (Zulu) |
| 🙏 Devout | +50% faith, doctrine changes without upheaval. | Hatshepsut (Egyptians)<br>Itzcóatl (Aztecs)<br>Chandragupta (Indians)<br>Harsha (Indians)<br>Louis IX (French)<br>Charles V (Spanish)<br>Ferdinand III (Spanish)<br>Manuel I (Portuguese) |

## Terrain

| Terrain | Yields | Note |
|---|---|---|
| Ocean | 🍞1 ⚒️0 💰1 | Water – ships only |
| Coast | 🍞2 ⚒️0 💰1 | Water – ships only |
| Grassland | 🍞2 ⚒️0 💰0 |  |
| Plains | 🍞1 ⚒️1 💰0 |  |
| Desert | 🍞0 ⚒️1 💰0 |  |
| Tundra | 🍞1 ⚒️0 💰0 |  |
| Snow | 🍞0 ⚒️0 💰0 |  |
| Lake | 🍞2 ⚒️0 💰2 | Water – ships only |
| Hills | +1 ⚒️ | Movement 2, defense +25% |
| Mountains | +0 ⚒️ | impassable |
| Forest | 🍞0 ⚒️1 💰0 | Movement 2, defense +25% |
| Jungle | 🍞-1 ⚒️0 💰0 | Movement 2, defense +15% |
| Pack Ice | 🍞0 ⚒️0 💰0 | impassable |
| Floodplain | 🍞2 ⚒️0 💰0 | Movement 1, defense +0% |

## Resources

| Resource | Kind | Bonus | Requires |
|---|---|---|---|
| 🌾 Wheat | Bonus | 🍞1 ⚒️0 💰0 | Farm |
| 🍚 Rice | Bonus | 🍞1 ⚒️0 💰0 | Farm |
| 🐄 Cattle | Bonus | 🍞1 ⚒️1 💰0 | Pasture |
| 🐑 Sheep | Bonus | 🍞1 ⚒️0 💰1 | Pasture |
| 🦌 Game | Bonus | 🍞1 ⚒️0 💰0 | Hunting Camp |
| 🐟 Fish | Bonus | 🍞2 ⚒️0 💰0 | Fishing Boats |
| 🪨 Stone | Bonus | 🍞0 ⚒️2 💰0 | Quarry |
| 🌴 Dates | Bonus | 🍞1 ⚒️0 💰1 | Plantation |
| 🍇 Wine | Luxury | 🍞0 ⚒️0 💰2 | Plantation |
| 🌶️ Spices | Luxury | 🍞0 ⚒️0 💰2 | Plantation |
| 🧵 Silk | Luxury | 🍞0 ⚒️0 💰2 | Plantation |
| 🧂 Salt | Luxury | 🍞0 ⚒️1 💰1 | Mine |
| 💎 Gems | Luxury | 🍞0 ⚒️0 💰3 | Mine |
| 🪙 Gold | Luxury | 🍞0 ⚒️0 💰3 | Mine |
| 🦊 Furs | Luxury | 🍞0 ⚒️0 💰2 | Hunting Camp |
| 🦪 Pearls | Luxury | 🍞0 ⚒️0 💰2 | Fishing Boats |
| 🥉 Copper | Strategic | 🍞0 ⚒️1 💰0 | Mine |
| ⛓️ Iron | Strategic | 🍞0 ⚒️1 💰0 | Mine |
| 🐎 Horses | Strategic | 🍞0 ⚒️1 💰0 | Pasture |

## Units

| Unit | Class | Cost | Strength | Ranged | Movement | Technology | Resources | Special |
|---|---|---|---|---|---|---|---|---|
| ⛺ Settler | Civilian | 35 | – | – | 1 | – | – | Founds cities |
| ⛏️ Worker | Civilian | 25 | – | – | 1 | – | – | Improves tiles |
| 🧭 Scout | Recon | 15 | 1 | – | 2 | – | – | Sight 2 |
| 🪓 Warrior | Melee | 12 | 2 | – | 1 | – | – | Outdated by Swordsman (upgrade) |
| 🔱 Spearman | Melee | 25 | 4 | – | 1 | Bronze Working | Copper | +100% vs. Mounted<br>Outdated by Pikeman (upgrade) |
| 🏹 Archer | Ranged | 22 | 2 | 3 (2) | 1 | Hunting | – | +25% defense in cities<br>Outdated by Longbowman (upgrade) |
| 🐎 Horseman | Mounted | 30 | 4 | – | 2 | Animal Husbandry | Horses | Outdated by Knight (upgrade) |
| ⚔️ Swordsman | Melee | 40 | 6 | – | 1 | Iron Working | Iron | +25% when attacking cities<br>Outdated by Musketeer (upgrade) |
| 🪨 Catapult | Siege | 45 | 2 | 6 (2) | 1 | Mathematics | – | +100% when attacking cities<br>Outdated by Trebuchet (upgrade) |
| 🎯 Longbowman | Ranged | 45 | 4 | 5 (2) | 1 | Architecture | – | +50% defense in cities |
| 🗡️ Pikeman | Melee | 50 | 7 | – | 1 | Feudalism | Iron | +100% vs. Mounted<br>Outdated by Musketeer (upgrade) |
| 🏇 Knight | Mounted | 70 | 10 | – | 2 | Feudalism | Horses, Iron | Outdated by Cavalry (upgrade) |
| 🏗️ Trebuchet | Siege | 70 | 3 | 9 (2) | 1 | Fortification | – | +100% when attacking cities<br>Outdated by Cannon (upgrade) |
| 🛶 Galley | Naval | 35 | 1 | – | 3 | Sailing | – | Coastal waters only<br>Carries 2 land units<br>Outdated by Caravel (upgrade) |
| ⛵ War Galley | Naval | 40 | 3 | – | 3 | Seafaring | – | Coastal waters only<br>Outdated by Frigate (upgrade) |
| 🚢 Caravel | Naval | 55 | 2 | – | 4 | Astronomy | – | Ocean-going<br>Carries 3 land units<br>Outdated by Transport (upgrade) |
| 🐪 Merchant | Civilian | 40 | – | – | 2 | Currency | – | Establishes trade routes |
| 💂 Musketeer | Melee | 60 | 9 | – | 1 | Gunpowder | – | Outdated by Rifleman (upgrade) |
| 💣 Cannon | Siege | 80 | 4 | 12 (2) | 1 | Metallurgy | – | +75% when attacking cities<br>Outdated by Artillery (upgrade) |
| 🐴 Cavalry | Mounted | 85 | 13 | – | 3 | Military Tradition | Horses | Outdated by Tank (upgrade) |
| ⛴️ Frigate | Naval | 75 | 7 | – | 5 | Navigation | – | Ocean-going<br>Carries 2 land units<br>Outdated by Ironclad (upgrade) |
| 🎖️ Rifleman | Melee | 100 | 16 | – | 1 | Rifling | – | Outdated by Infantry (upgrade) |
| 🎇 Artillery | Siege | 120 | 6 | 22 (2) | 1 | Electricity | – | +50% when attacking cities |
| 🛳️ Ironclad | Naval | 110 | 14 | – | 4 | Steam Power | Iron | Ocean-going<br>Outdated by Destroyer (upgrade) |
| 🪖 Infantry | Melee | 140 | 24 | – | 1 | Motorization | – | Outdated by Combat Robot (upgrade) |
| 🛡 Tank | Mounted | 180 | 32 | – | 3 | Motorization | Iron | – |
| 🚤 Destroyer | Naval | 140 | 24 | – | 7 | Combustion | – | Ocean-going |
| 🚛 Transport | Naval | 110 | 6 | – | 6 | Combustion | – | Ocean-going<br>Carries 4 land units |
| ✈️ Fighter | Air | 150 | 20 | 12 (6) | 1 | Aviation | – | Takes off from a city or carrier<br>Intercepts air strikes |
| 🛩️ Bomber | Air | 200 | 10 | 34 (8) | 1 | Aviation | – | +50% vs. Naval<br>+25% when attacking cities<br>Takes off from a city or carrier |
| 🎯 Anti-Air | Melee | 110 | 20 | – | 1 | Aviation | – | Fires at aircraft within radius 2<br>Sight 2 |
| 🚢 Carrier | Naval | 180 | 14 | – | 5 | Aviation | – | Ocean-going<br>Carries 3 aircraft |
| 📿 Missionary | Civilian | 50 | – | – | 2 | Theology | – | Spreads the state religion |
| 🛡️ Legionary<br>Romans only, replaces Swordsman | Melee | 40 | 7 | – | 1 | Iron Working | Iron | +25% when attacking cities<br>Outdated by Musketeer (upgrade) |
| 🏺 Hoplite<br>Greeks only, replaces Spearman | Melee | 25 | 5 | – | 1 | Bronze Working | Copper | +100% vs. Mounted<br>Outdated by Pikeman (upgrade) |
| 🛞 Chariot<br>Egyptians only, replaces Horseman | Mounted | 30 | 5 | – | 2 | Animal Husbandry | Horses | Outdated by Knight (upgrade) |
| 🌙 Immortal<br>Persians only, replaces Spearman | Melee | 25 | 4 | – | 1 | Bronze Working | Copper | +100% vs. Mounted<br>Starts with "Tenacious"<br>Outdated by Pikeman (upgrade) |
| 🏹 Crossbowman<br>Chinese only, replaces Longbowman | Ranged | 45 | 5 | 6 (2) | 1 | Architecture | – | +50% defense in cities |
| 🎎 Samurai<br>Japanese only, replaces Pikeman | Melee | 50 | 7 | – | 1 | Feudalism | Iron | +100% vs. Mounted<br>Starts as Veteran<br>Outdated by Musketeer (upgrade) |
| 🐘 War Elephant<br>Indians only, replaces Knight | Mounted | 70 | 13 | – | 1 | Feudalism | Horses, Iron | Outdated by Cavalry (upgrade) |
| 🐆 Jaguar Warrior<br>Aztecs only, replaces Warrior | Melee | 12 | 3 | – | 1 | – | – | Starts with "Woodsman"<br>Outdated by Swordsman (upgrade) |
| ⛰️ Terrace Builder<br>Inca only, replaces Worker | Civilian | 25 | – | – | 1 | – | – | Improves tiles (25% faster) |
| 🐉 Longship<br>Norsemen only, replaces War Galley | Naval | 40 | 3 | – | 4 | Seafaring | – | Coastal waters only<br>Outdated by Frigate (upgrade) |
| 🏇 Horse Archer<br>Mongols only, replaces Archer | Ranged | 22 | 2 | 3 (2) | 2 | Hunting | – | +25% defense in cities<br>Outdated by Longbowman (upgrade) |
| 🪖 Janissary<br>Ottomans only, replaces Musketeer | Melee | 60 | 10 | – | 1 | Gunpowder | – | Outdated by Rifleman (upgrade) |
| 🐎 Gendarme<br>French only, replaces Knight | Mounted | 70 | 12 | – | 2 | Feudalism | Horses, Iron | Outdated by Cavalry (upgrade) |
| 🎯 Arquebusier<br>Germans only, replaces Musketeer | Melee | 60 | 9 | – | 1 | Gunpowder | – | +25% defense in cities<br>Outdated by Rifleman (upgrade) |
| 🚢 East Indiaman<br>English only, replaces Frigate | Naval | 75 | 7 | – | 5 | Navigation | – | Establishes trade routes<br>Ocean-going<br>Carries 3 land units<br>Outdated by Ironclad (upgrade) |
| 🗡️ Almogávar<br>Spanish only, replaces Swordsman | Melee | 40 | 6 | – | 2 | Iron Working | Iron | +25% when attacking cities<br>Outdated by Musketeer (upgrade) |
| 🧗 Bandeirante<br>Portuguese only, replaces Scout | Recon | 15 | 3 | – | 2 | – | – | Sight 3 |
| 🐂 Iklwa Warrior<br>Zulu only, replaces Spearman | Melee | 25 | 4 | – | 2 | Bronze Working | Copper | +100% vs. Mounted<br>Outdated by Pikeman (upgrade) |
| 🎣 Work Boat | Civilian | 30 | – | – | 2 | Fishing | – | Improves tiles<br>Coastal waters only |
| 🛸 Drone | Air | 80 | 6 | 16 (5) | 1 | Drones | – | Takes off from a city or carrier |
| 🤖 Combat Robot | Melee | 240 | 40 | – | 2 | Autonomous Weapons | Iron | Sight 2 |

## Ranks and awards

| Rank / award | Effect | Earned by |
|---|---|---|
| 🎖️ Veteran | +10% strength, one free award | 5 XP |
| 🏅 Elite | +20% strength, one free award | 15 XP |
| 👑 Legend | +30% strength, one free award | 30 XP |
| 🌲 Woodsman | +25% in hills, forest and jungle | 2× victories or survived attacks in hills, forest or jungle |
| 🧱 Breacher | +25% when attacking cities | 2× survived attacks on cities (a capture counts double) |
| 🏰 Warden | +25% defense in cities | 2× repelled melee attacks in a city |
| 🐴 Horse Bane | +40% against mounted units | 2× defeated or repelled mounted units |
| 🥾 Forced March | +1 movement | 10× tiles traveled in foreign territory |
| 💪 Tenacious | +10 HP healing per turn, even after combat or movement | 2× fights survived badly wounded (below 35 HP) |
| 🎯 Marksman | +20% ranged combat | 4× ranged attacks |
| 🛡️ Bulwark | +25% defense when fortified | 2× repelled melee attacks while fortified outside cities |

## Buildings

| Building | Cost | Technology | Effect |
|---|---|---|---|
| 🏛️ Palace | – | – | Seat of government. +3 research, +2 culture, +1 mood. Other cities connect to it via the trade network. |
| 🗿 Monument | 25 | – | +2 culture – borders grow faster. |
| ⛩️ Shrine | 35 | Mysticism | +2 mood, +1 culture. |
| 🌾 Granary | 45 | Pottery | After growth, 40% of the food stays in store. |
| ⛲ Well | 30 | – | +2 supply. |
| 🪵 Palisade | 40 | – | +50% city defense. |
| 📚 Library | 60 | Writing | +50% research in this city, +1 culture. |
| 🏪 Market | 60 | Currency | +50% gold in this city, +1 mood. |
| ⚓ Harbor | 55 | Sailing | +1 food on worked water tiles. |
| 🛡️ Barracks | 40 | Bronze Working | New units start with experience. |
| ⚒️ Forge | 80 | Iron Working | +25% production. |
| 🚰 Aqueduct | 90 | Engineering | +4 supply. |
| 🎭 Theater | 70 | Drama | +2 mood, +2 culture. |
| ⚖️ Courthouse | 60 | Law | City costs no upkeep, +1 mood. |
| 🎓 University | 130 | Scholarship | +50% research (on top of the library), +1 culture. |
| 🏰 Castle | 100 | Fortification | +100% defense. |
| ⛪ Cathedral | 120 | Theology | +3 mood, +3 culture. |
| 🏦 Bank | 110 | Banking | +50% gold (on top of the market). |
| 🖨️ Printing House | 110 | Printing | +2 culture, +15% research. |
| 🧪 Laboratory | 220 | Computers | +50% research (requires University). |
| 🏭 Factory | 200 | Industrialization | +50% production, −1 supply (requires Forge). |
| ⚡ Power Plant | 220 | Electricity | +25% production (requires Factory). |
| 🏥 Hospital | 160 | Medicine | +4 supply, 25% of food is kept after growth. |
| 📈 Stock Exchange | 200 | Economics | +50% gold (requires Bank). |
| 🏟 Stadium | 180 | Ideologies | +4 mood. |
| 📡 Radio Tower | 160 | Radio | +4 culture, +1 mood. |
| ♻️ Recycling Center | 160 | Ecology | −3 pollution, +1 mood. |
| 🖥️ Data Center | 260 | Artificial Intelligence | +25% research, +15% production (requires Laboratory). |
| 📱 Media Center | 200 | Social Media | +3 culture, +2 mood (requires Radio Tower). |
| 🧬 Genetics Lab | 220 | Genetic Engineering | +3 supply, 50% of food is kept after growth (requires Hospital). |
| 🔬 Research (conversion) | – | Writing | Turns the city's production into research (1 : 1). |
| 💰 Wealth (conversion) | – | Currency | Turns the city's production into gold (1 : 1). |
| 🎭 Festivals (conversion) | – | Drama | Turns the city's production into culture (1 : 1). |

## Wonders and project

| Wonder / project | Cost | Technology | Effect |
|---|---|---|---|
| 🔥 Eternal Flame | 90 | Mysticism | World wonder: +3 culture, +1 mood in all your cities. |
| 🪴 Terrace Gardens | 120 | Irrigation | World wonder: +2 supply in all your cities, +2 culture. |
| 🔭 Sky Watch | 150 | Astronomy | World wonder: +3 research and +50% research in this city, +2 culture. |
| 🏟️ Great Amphitheater | 140 | Drama | World wonder: +1 mood in all your cities, +2 here, +3 culture. |
| ⛵ Traders' Harbor | 130 | Seafaring | World wonder: +4 trade here, +1 trade in all your coastal cities. |
| 🧱 Wall of the Ancestors | 170 | Fortification | World wonder: +50% defense in all your cities. |
| 🦉 Academy of Sages | 180 | Philosophy | World wonder: specialists in all your cities +1 trade, +3 culture. |
| 🚀 Launch Pad | 700 | Rocketry | Grand project "Departure", part 1 of 3. All three parts = project victory. |
| ☄️ Star Drive | 900 | Computers | Grand project "Departure", part 2 of 3. |
| 🛰️ Habitat Module | 1100 | Spaceflight | Grand project "Departure", part 3 of 3. |
| 🎡 World Fair | 380 | Industrialization | World wonder: +6 culture, +1 mood in all your cities. |
| 💡 Beacon of Knowledge | 420 | Education | World wonder: +100% research in this city, +4 culture. |

## Technologies

| Technology | Tier | Cost | Prerequisites | Unlocks |
|---|---|---|---|---|
| Agriculture | 1 | 24 | – | 🌱 Farm |
| Hunting | 1 | 24 | – | 🏕️ Hunting Camp<br>🏹 Archer<br>🏇 Horse Archer (Mongols) |
| Mysticism | 1 | 24 | – | ⛩️ Shrine<br>🔥 Eternal Flame (world wonder)<br>📜 Hereditary Monarchy |
| Mining | 1 | 24 | – | ⛏️ Mine |
| Fishing | 1 | 24 | – | 🎣 Fishing Boats<br>🎣 Work Boat<br>✨ Work boats build fishing boats on fish and pearls |
| Animal Husbandry | 2 | 42 | Hunting | 🐂 Pasture<br>🐎 Horseman<br>🛞 Chariot (Egyptians) |
| Pottery | 2 | 42 | Agriculture | 🌾 Granary |
| Bronze Working | 2 | 42 | Mining | 🛡️ Barracks<br>🔱 Spearman<br>🏺 Hoplite (Greeks)<br>🌙 Immortal (Persians)<br>🐂 Iklwa Warrior (Zulu)<br>🪓 Clear<br>✨ Workers can clear forest and jungle |
| The Wheel | 2 | 42 | Agriculture | 🛤️ Road<br>✨ Workers build roads |
| Writing | 3 | 70 | Pottery | 📚 Library<br>🔬 Research (conversion) |
| Sailing | 2 | 42 | Fishing | ⚓ Harbor<br>🛶 Galley |
| Irrigation | 3 | 70 | Pottery, The Wheel | 🪴 Terrace Gardens (world wonder)<br>✨ Farms +1 🍞 next to rivers and lakes |
| Calendar | 3 | 70 | Mysticism, Agriculture | 🌿 Plantation |
| Woodworking | 3 | 70 | Bronze Working | 🪵 Lumber Mill |
| Currency | 4 | 110 | Writing, The Wheel | 🏪 Market<br>🐪 Merchant<br>📜 Guild System<br>💰 Wealth (conversion) |
| Masonry | 3 | 70 | Mining, Mysticism | 🧱 Quarry |
| Seafaring | 4 | 110 | Sailing, Calendar | ⛵ Traders' Harbor (world wonder)<br>⛵ War Galley<br>🐉 Longship (Norsemen)<br>✨ Coastal cities are connected by sea |
| Iron Working | 4 | 110 | Bronze Working | ⚒️ Forge<br>⚔️ Swordsman<br>🛡️ Legionary (Romans)<br>🗡️ Almogávar (Spanish) |
| Mathematics | 4 | 110 | Writing, Masonry | 🪨 Catapult |
| Astronomy | 5 | 165 | Calendar, Mathematics | 🔭 Sky Watch (world wonder)<br>🚢 Caravel |
| Philosophy | 4 | 110 | Writing, Mysticism | 🦉 Academy of Sages (world wonder) |
| Drama | 5 | 165 | Mysticism, Currency | 🎭 Theater<br>🏟️ Great Amphitheater (world wonder)<br>🎭 Festivals (conversion) |
| Law | 5 | 165 | Currency | ⚖️ Courthouse<br>📜 Civic Republic |
| Engineering | 5 | 165 | Mathematics, The Wheel | 🚰 Aqueduct<br>✨ Roads cost only ¼ movement |
| Architecture | 5 | 165 | Mathematics | 🎯 Longbowman<br>🏹 Crossbowman (Chinese) |
| Scholarship | 6 | 240 | Philosophy, Astronomy | 🎓 University |
| Theology | 6 | 240 | Philosophy, Drama | ⛪ Cathedral<br>📿 Missionary<br>📜 Temple Duty |
| Fortification | 6 | 240 | Iron Working, Engineering | 🏰 Castle<br>🧱 Wall of the Ancestors (world wonder)<br>🏗️ Trebuchet |
| Feudalism | 7 | 330 | Law, Fortification | 🗡️ Pikeman<br>🏇 Knight<br>🎎 Samurai (Japanese)<br>🐘 War Elephant (Indians)<br>🐎 Gendarme (French)<br>✨ +1 free unit per city |
| Banking | 7 | 330 | Law, Scholarship | 🏦 Bank<br>📜 Merchant Rule |
| Printing | 7 | 330 | Scholarship, Theology | 🖨️ Printing House |
| Gunpowder | 7 | 330 | Fortification | 💂 Musketeer<br>🪖 Janissary (Ottomans)<br>🎯 Arquebusier (Germans) |
| Navigation | 6 | 240 | Seafaring, Astronomy | ⛴️ Frigate<br>🚢 East Indiaman (English)<br>✨ All ships may enter the ocean |
| Economics | 8 | 430 | Banking, Printing | 📈 Stock Exchange<br>📜 Free Market |
| Constitution | 8 | 430 | Law, Printing | 📜 Rule of the People<br>📜 Civil Liberties |
| Physics | 8 | 430 | Printing | – |
| Metallurgy | 8 | 430 | Gunpowder | 💣 Cannon |
| Military Tradition | 8 | 430 | Gunpowder, Feudalism | 🐴 Cavalry |
| Education | 9 | 540 | Constitution, Physics | 💡 Beacon of Knowledge (world wonder)<br>📜 Ideal of Learning |
| Steam Power | 9 | 540 | Physics, Metallurgy | 🛳️ Ironclad |
| Chemistry | 9 | 540 | Metallurgy, Physics | – |
| Railroad | 10 | 660 | Steam Power | ✨ Roads cost only ⅙ movement |
| Industrialization | 10 | 660 | Steam Power, Economics | 🏭 Factory<br>🎡 World Fair (world wonder)<br>📜 Planned Economy |
| Electricity | 11 | 800 | Industrialization, Chemistry | ⚡ Power Plant<br>🎇 Artillery |
| Rifling | 10 | 660 | Chemistry, Military Tradition | 🎖️ Rifleman |
| Medicine | 10 | 660 | Chemistry, Education | 🏥 Hospital<br>📜 Welfare State |
| Combustion | 12 | 950 | Electricity, Railroad | 🚤 Destroyer<br>🚛 Transport |
| Ideologies | 11 | 800 | Industrialization, Constitution | 🏟 Stadium<br>📜 Power State |
| Radio | 12 | 950 | Electricity | 📡 Radio Tower |
| Motorization | 13 | 1120 | Combustion, Rifling | 🪖 Infantry<br>🛡 Tank |
| Rocketry | 13 | 1120 | Combustion, Radio | 🚀 Launch Pad |
| Computers | 14 | 1300 | Rocketry | 🧪 Laboratory<br>☄️ Star Drive |
| Spaceflight | 15 | 1500 | Computers | 🛰️ Habitat Module |
| Globalization | 15 | 1500 | Computers, Ideologies | ✨ +1 trade per trade route |
| Aviation | 13 | 1120 | Combustion, Radio | ✈️ Fighter<br>🛩️ Bomber<br>🎯 Anti-Air<br>🚢 Carrier |
| Ecology | 12 | 950 | Electricity, Medicine | ♻️ Recycling Center<br>✨ Workers clean up in 2 instead of 4 turns |
| Artificial Intelligence | 15 | 1500 | Computers | 🖥️ Data Center |
| Drones | 15 | 1500 | Computers, Aviation | 🛸 Drone |
| Social Media | 15 | 1500 | Computers, Ideologies | 📱 Media Center |
| Genetic Engineering | 15 | 1500 | Computers, Medicine | 🧬 Genetics Lab |
| Autonomous Weapons | 16 | 1720 | Artificial Intelligence, Drones | 🤖 Combat Robot |

## Doctrines

| Doctrine | Category | Technology | Effect |
|---|---|---|---|
| Tribal Council | Government | – | Default state without special effects. |
| Hereditary Monarchy | Government | Mysticism | +1 mood per city, +1 free unit per city. |
| Civic Republic | Government | Law | +10% research and gold, −1 mood per city while at war. |
| Rule of the People | Government | Constitution | +15% research, +20% gold, −2 mood per city while at war. |
| Power State | Government | Ideologies | +15% production, new combat units +5 experience, −1 mood. |
| Barter Economy | Economy | – | Default state without special effects. |
| Guild System | Economy | Currency | +10% production, −5% gold. |
| Merchant Rule | Economy | Banking | +20% gold, −5% research. |
| Free Market | Economy | Economics | +15% gold, +2 trade per trade route. |
| Planned Economy | Economy | Industrialization | +20% production, −1 mood. |
| Ancestor Worship | Society | – | Default state without special effects. |
| Temple Duty | Society | Theology | +2 mood, +10% culture. |
| Ideal of Learning | Society | Education | +15% research. |
| Civil Liberties | Society | Constitution | +1 mood, +25% culture. |
| Welfare State | Society | Medicine | +2 supply, +1 mood, −10% gold. |

## Religious tenets

| Tenet | Effect |
|---|---|
| Pilgrimage | +2 culture in every city of the religion |
| Charity | +1 mood in every city of the religion |
| Monastic Schools | +10% research in every city of the religion |
| Fellowship | +1 supply in every city of the religion |
| Tithe | The founder receives +1 gold per city of the religion (including abroad) |
