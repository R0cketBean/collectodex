// Trainer- und Energiekarten der japanischen Sets von 1996 bis 2006. TCGdex
// führt sie ohne Illustrator und oft mit maschinell übersetzten Namen; deshalb
// steht der englische Name hier von Hand, der Reihe nach ab der Startnummer.
// „-“: kein sicheres englisches Gegenstück.
// `sets`: englische Sets, in denen gesucht wird – das erste mit diesem Namen zählt.

const list = (text) => text.split('|').map((s) => s.trim());

export const VINTAGE_TRAINERS = {
  PMCG1: { from: 70, sets: ['base1'], names: list('Energy Removal|Potion|Gust of Wind|Switch|Bill|Super Potion|Energy Retrieval|Professor Oak|Revive|Defender|Full Heal|PlusPower|Pokédex|Pokémon Center|Pokémon Flute|Maintenance|Devolution Spray|Item Finder|Super Energy Removal|Impostor Professor Oak|Computer Search|Clefairy Doll|Scoop Up|Pokémon Trader|Pokémon Breeder|Lass|Double Colorless Energy|Grass Energy|Fire Energy|Water Energy|Lightning Energy|Psychic Energy|Fighting Energy') },
  PMCG2: { from: 48, sets: ['base2'], names: list('Poké Ball') },
  PMCG3: { from: 44, sets: ['base3'], names: list('Energy Search|Gambler|Mysterious Fossil|Recycle|Mr. Fuji') },
  PMCG4: { from: 54, sets: ['base5'], names: list("Sleep!|Digger|Goop Gas Attack|Nightly Garbage Run|Challenge!|Imposter Oak's Revenge|The Boss's Way|Rocket's Sneak Attack|Here Comes Team Rocket!|Potion Energy|Full Heal Energy|Rainbow Energy") },
  PMCG5: { from: 67, sets: ['gym1', 'gym2'], names: list("Energy Flow|Misty's Duel|Misty's Tears|Narrow Gym|Recall|Erika's Maids|Erika's Perfume|-|Misty's Wrath|Vermilion City Gym|Brock's Training Method|Celadon City Gym|Pewter City Gym|Cerulean City Gym|Lt. Surge's Treaty|Good Manners|Erika|Erika's Kindness|Misty|Misty's Wish|Chaos Gym|Secret Mission|Brock|Brock's Protection|Resistance Gym|Lt. Surge|Lt. Surge's Secret Plan|No Removal Gym|The Rocket's Training Gym|The Rocket's Trap") },
  PMCG6: { from: 76, sets: ['gym2', 'gym1'], names: list("Blaine's Gamble|Trash Exchange|Sabrina's Gaze|Transparent Walls|Warp Point|Blaine's Last Resort|Blaine's Quiz #3|Koga's Ninja Trick|Tickling Machine|Cinnabar City Gym|Fuchsia City Gym|Sabrina's ESP|Sabrina's Psychic Control|Minion of Team Rocket|Saffron City Gym|Rocket's Secret Experiment|Rocket's Minefield Gym|Blaine|Koga|Giovanni|Giovanni's Last Resort|Viridian City Gym|Sabrina") },
  neo1: { from: 73, sets: ['neo1'], names: list("Berry|Super Rod|Double Gust|Pokémon March|Moo-Moo Milk|Professor Elm|Gold Berry|Card-Flip Game|Miracle Berry|New Pokédex|Super Scoop Up|Bill's Teleporter|Sprout Tower|Ecogym|Energy Charge|Focus Band|Mary|Arcade Game|Time Capsule|Super Energy Retrieval|Pokégear|Darkness Energy|Metal Energy|Recycle Energy") },
  neo2: { from: 53, sets: ['neo2'], names: list('Energy Ark|-|Fossil Egg|Hyper Devolution Spray|-') },
  neo3: { from: 53, sets: ['neo3'], names: list("Old Rod|Healing Field|Balloon Berry|Pokémon Breeder Fields|Rocket's Hideout") },
  neo4: { from: 99, sets: ['neo4'], names: list("Heal Powder|Mail from Bill|Energy Stadium|Energy Amplifier|Counterattack Claws|Magnifier|Pokémon Personality Test|Lucky Stadium|Team Rocket's Evil Deeds|Thought Wave Machine|EXP.ALL|Broken Ground Gym|Impostor Professor Oak's Invention|Radio Tower|Miracle Energy") },
  E1: { from: 49, sets: ['ecard1'], names: list("Professor Elm's Training Method|Energy Restore|Energy Charge|Energy Removal 2|Professor Oak's Research|Mary's Impulse|Super Scoop Up|Strength Charm|Dual Ball|Pokémon Nurse|Pokémon Reversal|Bill's Maintenance|Master Ball|Multi Technical Machine 01|Copycat|Warp Point") },
  E2: { from: 75, sets: ['ecard2', 'ecard1'], names: list('Weakness Guard|Super Energy Removal 2|Seer|Pokémon Fan Club|Town Volunteers|Grass Cube 01|Fire Cube 01|Water Cube 01|Lightning Cube 01|Psychic Cube 01|Fighting Cube 01|Darkness Cube 01|Metal Cube 01|Pokémon Park|Power Plant|Darkness Energy|Metal Energy|Rainbow Energy') },
  E3: { from: 76, sets: ['ecard2'], names: list('Energy Switch|Traveling Salesman|Juggler|Forest Guardian|Memory Berry|Healing Berry|Time Shard|Undersea Ruins|Apricorn Forest|Crystal Energy|Boost Energy|Warp Energy') },
  E4: { from: 77, sets: ['ecard3', 'ecard2'], names: list('Hyper Potion|Desert Shaman|Oracle|Underground Expedition|Crystal Shard|Star Piece|Mystery Plate α|Mystery Plate β|Mystery Plate γ|Mystery Plate δ|Underground Lake|Mirage Stadium') },
  E5: { from: 75, sets: ['ecard3'], names: list('Fast Ball|Friend Ball|Lure Ball|Relic Hunter|Fisherman|Apricorn Maker|Miracle Sphere α|Miracle Sphere β|Miracle Sphere γ|Ancient Ruins|Mystery Zone|Cyclone Energy|Bounce Energy|Retro Energy') },
  PCG1: { from: 75, sets: ['ex6'], names: list("Great Ball|VS Seeker|Pokédex HANDY909|Prof. Oak's Research|Celio's Network|Bill's Maintenance|EXP.ALL|Mt. Moon") },
  PCG2: { from: 76, sets: ['ex8'], names: list("Professor Cozmo's Discovery|Crystal Shard|Space Center|Meteor Falls|Scramble Energy|Heal Energy|Boost Energy") },
  PCG3: { from: 73, sets: ['ex7'], names: list("Pow! Hand Extension|Swoop! Teleporter|Surprise! Time Machine|Venture Bomb|Pokémon Retriever|Copycat|Rocket's Admin.|Rocket's Mission|Rocket's Hideout|Rocket's Tricky Gym|R Energy|Dark Metal Energy|Here Comes Team Rocket!") },
  PCG4: { from: 97, sets: ['ex10'], names: list("Professor Elm's Training Method|Mary's Request|Solid Rage|Sitrus Berry|Energy Root|Curse Powder|Fluffy Berry|Protective Orb|Cyclone Energy|Warp Energy") },
  PCG5: { from: 77, sets: ['ex12'], names: list('Claw Fossil|Mysterious Fossil|Root Fossil|Fieldworker|Strange Cave|Full Flame|Giant Stump|Cursed Stone|Power Tree|React Energy') },
  PCG6: { from: 76, sets: ['ex11'], names: list('Holon Transceiver|Holon Scientist|Holon Researcher|Holon Mentor|Holon Farmer|Holon Lass|Holon Research Tower|Holon Ruins|Holon Energy GL|Holon Energy FF|Holon Energy WP') },
  PCG7: { from: 48, sets: ['ex13'], names: list('Rare Candy|Holon Fossil|Holon Adventurer|Holon Lake|δ Rainbow Energy') },
  PCG8: { from: 67, sets: ['ex14'], names: list('Windstorm|Castaway|Memory Berry|Mysterious Shard|Crystal Shard|Cessation Crystal|Crystal Beach|Holon Circle|Double Rainbow Energy') },
  PCG9: { from: 64, sets: ['ex15'], names: list('Old Rod|Island Hermit|Strength Charm|Holon Legacy|Scramble Energy') },
  CP1: { from: 23, sets: ['dc1'], names: list("Team Aqua's Great Ball|Team Magma's Great Ball|Aqua Diffuser|Magma Pointer|Team Aqua Admin|Team Aqua Grunt|Team Magma Admin|Team Magma Grunt|Team Aqua's Secret Base|Team Magma's Secret Base|Double Aqua Energy|Double Magma Energy") },
};

// Japanisches Vintage-Set → englische Sets mit denselben Motiven. VS und web
// gab es auf Englisch nicht.
export const VINTAGE_SETS = {
  PMCG1: ['base1'], PMCG2: ['base2'], PMCG3: ['base3'], PMCG4: ['base5'],
  PMCG5: ['gym1', 'gym2'], PMCG6: ['gym1', 'gym2'],
  neo1: ['neo1'], neo2: ['neo2'], neo3: ['neo3'], neo4: ['neo4'],
  E1: ['ecard1'], E2: ['ecard1', 'ecard2'], E3: ['ecard2', 'ecard3'], E4: ['ecard2', 'ecard3'], E5: ['ecard3'],
  PCG1: ['ex6'], PCG2: ['ex8'], PCG3: ['ex7'], PCG4: ['ex10'], PCG5: ['ex12', 'ex9'], PCG6: ['ex11', 'ex9'],
  PCG7: ['ex13'], PCG8: ['ex14'], PCG9: ['ex15'],
};
