# Basic Fantasy Companion

A browser-based table companion for the **Basic Fantasy Role-Playing Game**
(Core Rules 4th Edition). Everything runs locally in your browser. There's no
server and no account, and data is saved in the browser's IndexedDB.
n**Live app:** https://gochihr.github.io/BasicFantasyCompanion/ (deployed to GitHub
Pages automatically on every push to `main`).

## Features

- **Character builder**: walks through the Core Rules steps: roll abilities
  (3d6 in order, or GM-approved alternatives), race, class (core classes plus
  optional supplement classes), hit points, starting spells, starting gold and
  equipment shopping, languages and details. It finishes by opening the sheet.
- **Character sheet**: click to roll ability checks, saves (with racial
  bonuses and natural 1/20), attacks and damage, initiative, thief skills, Turn
  Undead and racial abilities. Manages HP, XP (with the Human +10% bonus),
  level-ups, inventory, money, encumbrance and movement, spellbook, prepared
  spells and castings, and notes. Optional 0-level and 7th-level spells.
- **Bestiary**: 936 stat blocks from the Core Rules and the Field Guide
  Omnibus, searchable. Click to roll HP, attacks, damage per attack, saves,
  morale and number appearing. Add creatures to initiative or the battle map.
  Paste stat blocks from any Basic Fantasy PDF, or write your own NPCs.
- **Battle map**: square grid, paint squares, background image, round tokens
  (name, size in squares, colour, image, HP bar). Maps auto-save and can be
  loaded, copied, exported and imported.
- **Initiative tracker**: 1d6 + DEX each round (per the Core Rules), turn
  order, HP, mark down/dead. Add combatants from characters, bestiary or map.
- **Discord**: post character sheets, dice rolls, NPC stat blocks, map images
  and initiative. Each kind of post can go to its own channel (its own webhook);
  anything without a webhook falls back to the default one.

## Running it

Requires [Node.js](https://nodejs.org/) 18 or newer.

```bash
npm install
npm run dev
```

Then open http://localhost:5173.

Other commands:

```bash
npm test          # unit tests
npm run build     # production build in dist/
npm run preview   # serve the production build
```

## Setting up Discord

1. In Discord, open a channel's settings, then **Integrations → Webhooks → New
   Webhook**, and copy the webhook URL.
2. In the app, go to **Settings → Discord**. Paste the URL into *Default* (one
   channel for everything) and/or into the specific rows (character sheets,
   dice rolls, NPC stat blocks, battle map images, initiative).
3. Click **Test**, then **Save Discord settings**.

Webhook URLs are stored only in your browser and are left out of backup files.
Anyone who has a webhook URL can post to that channel, so keep them private.

## Rebuilding the book data

The bestiary and spell data in `src/data/generated/` were extracted from the
Basic Fantasy `.odt` books. To regenerate it (for example, after a new release
of the Field Guide), put the `.odt` files in `reference/odt/` and run:

```bash
python scripts/extract_data.py
```

The script finds the core rules, Field Guide Omnibus and the Druid,
Illusionist, Necromancer, Spellcrafter, New Spells and 0 Level Spells
supplements by filename. The `.odt` files themselves are git-ignored.

## Project layout

```
scripts/extract_data.py        .odt → JSON extractor
src/data/rules.ts              races, classes, XP/save/attack/turning tables
src/data/equipment.ts          weapons, armor, gear
src/data/content.ts            loads generated monsters/spells; stat-block parsers
src/data/generated/            monsters.json, spells.json (CC BY-SA 4.0)
src/features/characters/       builder, sheet, character model
src/features/npcs/             bestiary / stat blocks
src/features/map/              battle map (canvas)
src/features/initiative/       initiative tracker
src/features/settings/         Discord webhooks, theme, backups
src/lib/                       dice, IndexedDB, Discord, roll log, router
```

## License

Basic Fantasy rules text and data: CC BY-SA 4.0. See [ATTRIBUTION.md](ATTRIBUTION.md).
