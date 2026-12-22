/**
 * Coupon 1 as a print job for an A1 with a 0.4 mm nozzle in PLA Tough+: a cutter edge, a stamp edge, levers and jaws. Writes the 3MF, slices it
 * with the installed Bambu Studio and checks the result. Output goes to a git-ignored folder; only the numbers go to data/.
 * The structure is that of tools/bambu/durability-test-a1.ts.
 *
 *   TSX_TSCONFIG_PATH=docs/research/universal-locking-mechanism/scripts/tsconfig.json node --import tsx docs/research/universal-locking-mechanism/scripts/slice-coupon.ts
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { buildBambuProject, type PartMesh } from '@charm-studio/bambu3mf';
import { colourByCode, filamentById, makeSetup, plateGeometry, printerById, slotFor } from '@charm-studio/catalog';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { printingDefaults } from '@charm-studio/defaults';
import { commands, createProject, DocumentStore, type Project } from '@charm-studio/document';
import type { PrintPlan } from '@charm-studio/printopt';

const here = 'docs/research/universal-locking-mechanism';
const out = resolve('tools/validate/out/lock-coupon');
const exe = 'C:/Program Files/Bambu Studio/bambu-studio.exe';
/** `bolt`, `solid`, `thumb` or `both` (thumb bolt and hidden bolt) or `slider` (captive thumb bolt) or `snap` (its version 3) or `module` (lock modules) or `options` (four different locks) or `rocker` (hidden rocker) or `turn` (turn button) or `side` (sideways slide) or `backup` (the two backups) or `strong` (the stronger sideways slide) or `wedge` (its wedge version) or `cart` (the slide with a snap-in cover) or `cart2` (its second version, with the press-to-unlock button) or `cart3` (plate 19, the rigid cover) or `knob` (plate 20, the half-turn knob) or `knob2` (plate 21, the knob under a cover) or `combo` (plate 23, the compact slide and knob on one ring) as the argument makes that plate, otherwise the lever's.
 * `x2d` after it: for the X2D with its 0.4 mm nozzle, instead of the A1. */
const cap6 = process.argv[2] === 'cap6';
const slide8 = process.argv[2] === 'slide8';
const latch = process.argv[2] === 'latch';
const cap7 = process.argv[2] === 'cap7';
const lock6 = process.argv[2] === 'lock6';
const cart5 = process.argv[2] === 'cart5';
const combo = process.argv[2] === 'combo', knob2 = process.argv[2] === 'knob2', knob = process.argv[2] === 'knob', cart3 = process.argv[2] === 'cart3', cart2 = process.argv[2] === 'cart2', cart = process.argv[2] === 'cart', wedge = process.argv[2] === 'wedge', strong = process.argv[2] === 'strong', backup = process.argv[2] === 'backup', side = process.argv[2] === 'side', turn = process.argv[2] === 'turn', rocker = process.argv[2] === 'rocker', options = process.argv[2] === 'options', module_ = process.argv[2] === 'module', snap = process.argv[2] === 'snap', slider = process.argv[2] === 'slider', both = process.argv[2] === 'both', thumb = process.argv[2] === 'thumb', solid = process.argv[2] === 'solid', bolt = slide8 || latch || cap7 || cap6 || lock6 || cart5 || combo || knob2 || knob || cart3 || cart2 || cart || wedge || strong || backup || side || turn || rocker || options || module_ || snap || slider || both || thumb || solid || process.argv[2] === 'bolt', n = slide8 ? 29 : latch ? 28 : cap7 ? 27 : cap6 ? 26 : lock6 ? 25 : cart5 ? 24 : combo ? 23 : knob2 ? 21 : knob ? 20 : cart3 ? 19 : cart2 ? 18 : cart ? 17 : wedge ? 16 : strong ? 15 : backup ? 14 : side ? 13 : turn ? 12 : rocker ? 11 : options ? 10 : module_ ? 9 : snap ? 8 : slider ? 7 : both ? 5 : thumb ? 4 : solid ? 3 : 2;
const x2d = process.argv[3] === 'x2d';
const NAME = (slide8 ? 'Slide lock test plate 29 - A1 0.4 - PLA Tough+' : latch ? 'Swing latch test plate 28 - A1 0.4 - PLA Tough+' : cap7 ? 'Glued cover slide test plate 27 - A1 0.4 - PLA Tough+' : cap6 ? 'Capped slide test plate 26 - A1 0.4 - PLA Tough+' : lock6 ? 'Direct bolt test plate 25 - A1 0.4 - Bambu PETG HF' : cart5 ? 'Slide test plate 24 - A1 0.4 - Bambu PETG HF' : combo ? 'Slide and knob test plate 23 - A1 0.4 - PLA Tough+' : knob2 ? 'Knob under a cover test plate 21 - A1 0.4 - PLA Tough+' : knob ? 'Half-turn knob test plate 20 - A1 0.4 - PLA Tough+' : cart3 ? 'Rigid cover slide test plate 19 - A1 0.4 - PLA Tough+' : cart2 ? 'Slide and press button test plate 18 - A1 0.4 - PLA Tough+' : cart ? 'Snap-in cover slide test plate 17 - A1 0.4 - PLA Tough+' : wedge ? 'Wedge slide test plate 16 - A1 0.4 - PLA Tough+' : strong ? 'Stronger slide test plate 15 - A1 0.4 - PLA Tough+' : backup ? 'Backup locks test plate 14 - A1 0.4 - PLA Tough+' : side ? 'Sideways slide test plate 13 - A1 0.4 - PLA Tough+' : turn ? 'Turn button test plate 12 - A1 0.4 - PLA Tough+' : rocker ? 'Hidden rocker test plate 11 - A1 0.4 - PLA Tough+' : options ? 'Four locks test plate 10 - A1 0.4 - PLA Tough+' : module_ ? 'Lock module test plate 9 - A1 0.4 - PLA Tough+' : snap ? 'Snap-in thumb bolt test plate 8 - A1 0.4 - PLA Tough+' : slider ? 'Captive thumb bolt test plate 7 - A1 0.4 - PLA Tough+' : both ? 'Two bolts test plate 5 - A1 0.4 - PLA Tough+' : thumb ? 'Thumb bolt test plate 4 - A1 0.4 - PLA Tough+' : solid ? 'Solid flat bolt test plate 3 - A1 0.4 - PLA Tough+' : bolt ? 'Flat bolt test plate 2 version 2 - A1 0.4 - PLA Tough+' : 'Lever lock test plate 1 - A1 0.4 - PLA Tough+').replace('A1', x2d ? 'X2D' : 'A1');
const parts: [string, string, number, number, number][] = slide8 ? [
  ['Rim', 'coupon29-rim', -22, 0, 8],
  ...[0, 1, 2].map((i): [string, string, number, number, number] => [`Cover ${i + 1}`, 'coupon29-cover', 12 * i - 6, 12, 2.1]),
  ...[0, 1, 2].map((i): [string, string, number, number, number] => [`Button ${i + 1}`, 'coupon29-button', 12 * i - 6, -2, 4.75]),
  ...[0, 1, 2].map((i): [string, string, number, number, number] => [`Cap ${i + 1}`, 'coupon29-cap', 12 * i - 6, -14, 2.2]),
  ...[0, 1, 2].map((i): [string, string, number, number, number] => [`Bolt ${i + 1}`, 'coupon24-bolt', 14 * i - 6, -26, 4]),
] : latch ? [
  ['Round test cutter', 'coupon28-cutter', -36, 0, 12],
  ['Stamp blank with a stub', 'coupon28-stamp', 22, 0, 15],
  ...[0, 1, 2].map((i): [string, string, number, number, number] => [`Lever ${i + 1}`, 'coupon28-lever', i * 20 - 28, -40, 7]),
  ...[0, 1].flatMap((i): [string, string, number, number, number][] => [
    [`Right cover ${i + 1}`, 'coupon28-cover-right', i * 34 - 36, 40, 4.65],
    [`Left cover ${i + 1}`, 'coupon28-cover-left', i * 34 - 19, 40, 4.65],
  ]),
] : cap7 ? [
  ['Rim', 'coupon27-rim', -22, 0, 8],
  ...[0, 1, 2].map((i): [string, string, number, number, number] => [`Cover ${i + 1}`, 'coupon27-cover', 12 * i - 6, 12, 2.45]),
  ...[0, 1, 2].map((i): [string, string, number, number, number] => [`Button ${i + 1}`, 'coupon27-button', 12 * i - 6, -2, 5.1]),
  ...[0, 1, 2].map((i): [string, string, number, number, number] => [`Cap ${i + 1}`, 'coupon27-cap', 12 * i - 6, -14, 2.55]),
  ...[0, 1, 2].map((i): [string, string, number, number, number] => [`Bolt ${i + 1}`, 'coupon24-bolt', 14 * i - 6, -26, 4]),
] : cap6 ? [
  ['Rim', 'coupon24-rim', -22, 0, 8],
  ...[0, 1, 2].map((i): [string, string, number, number, number] => [`Cover ${i + 1}`, 'coupon24-cover', 12 * i - 6, 12, 2.45]),
  ...[0, 1, 2].map((i): [string, string, number, number, number] => [`Button ${i + 1}`, 'coupon26-button', 12 * i - 6, -2, 4.5]),
  ...[0, 1, 2].map((i): [string, string, number, number, number] => [`Cap ${i + 1}`, 'coupon26-cap', 12 * i - 6, -14, 1.55]),
  ...[0, 1, 2].map((i): [string, string, number, number, number] => [`Bolt ${i + 1}`, 'coupon24-bolt', 14 * i - 6, -26, 4]),
] : lock6 ? [
  ['Rim', 'coupon25-rim', -14, 0, 8],
  ...[0, 1, 2].map((i): [string, string, number, number, number] => [`Bolt ${i + 1}`, 'coupon25-bolt', 5, 10 * i - 10, 4.64]),
] : cart5 ? [
  ['Rim', 'coupon24-rim', -22, 0, 8],
  ...[0, 1, 2].map((i): [string, string, number, number, number] => [`Cover ${i + 1}`,  'coupon24-cover', 12 * i - 6, 12, 2.45]),
  ...[0, 1, 2].map((i): [string, string, number, number, number] => [`Button ${i + 1}`, 'coupon24-button', 12 * i - 6, -5, 8]),
  ...[0, 1, 2].map((i): [string, string, number, number, number] => [`Bolt ${i + 1}`, 'coupon24-bolt', 14 * i - 6, -15, 4]),
] : combo ? [
  ['Ring', 'coupon23-ring', -36, 0, 8],
  ...[0, 1, 2, 3].map((i): [string, string, number, number, number] => [`Slide cover ${i + 1}`, 'coupon23-slide-cover', 10 * i + 12, 34, 2.45]),
  ...[0, 1, 2, 3].map((i): [string, string, number, number, number] => [`Knob cover ${i + 1}`, 'coupon23-knob-cover', 11 * (i % 2) + 55, 36 - 14 * Math.floor(i / 2), 2.6]),
  ...[0, 1, 2, 3].map((i): [string, string, number, number, number] => [`Button ${i + 1}`, 'coupon23-button', 8 * i + 10, 18, 8]),
  ...[0, 1, 2].map((i): [string, string, number, number, number] => [`Grip knob ${i + 1}`, 'coupon23-knob-grip', 9 * i + 10, 6, 5.9]),
  ...[0, 1, 2].map((i): [string, string, number, number, number] => [`Cross knob ${i + 1}`, 'coupon23-knob-cross', 9 * i + 40, 6, 3.7]),
  ...[0, 1, 2].map((i): [string, string, number, number, number] => [`Slide bolt ${i + 1}`, 'coupon23-slide-bolt', 14 * i + 14, -7, 4]),
  ...[0, 1, 2].map((i): [string, string, number, number, number] => [`Loose slide bolt ${i + 1}`, 'coupon23-slide-bolt-loose', 14 * i + 14, -16, 4]),
  ...[0, 1, 2].map((i): [string, string, number, number, number] => [`Knob bolt ${i + 1}`, 'coupon23-knob-bolt', 14 * i + 14, -27, 4]),
  ...[0, 1, 2].map((i): [string, string, number, number, number] => [`Loose knob bolt ${i + 1}`, 'coupon23-knob-bolt-loose', 14 * i + 14, -36, 4]),
] : knob2 ? [
  ['Ring', 'coupon21-ring', -36, 0, 8],
  ...[0, 1, 2, 3, 4, 5].map((i): [string, string, number, number, number] => [`Knob ${i + 1}`, 'coupon21-knob', 9 * (i % 3) + 12, 30 - 10 * Math.floor(i / 3), 4.6]),
  ...[0, 1, 2, 3, 4, 5].map((i): [string, string, number, number, number] => [`Cover ${i + 1}`, 'coupon21-cover', 15 * (i % 3) + 46, 25 - 15 * Math.floor(i / 3), 2.6]),
  ...[0, 1, 2, 3, 4, 5].map((i): [string, string, number, number, number] => [`Bolt ${i + 1}`, 'coupon21-bolt', 14 * (i % 3) + 12, 2 - 9 * Math.floor(i / 3), 4]),
  ...[0, 1, 2, 3, 4, 5].map((i): [string, string, number, number, number] => [`Loose bolt ${i + 1}`, 'coupon21-bolt-loose', 14 * (i % 3) + 12, -20 - 9 * Math.floor(i / 3), 4]),
] : knob ? [
  ['Ring', 'coupon20-ring', -36, 0, 8],
  ...[0, 1, 2, 3, 4, 5].map((i): [string, string, number, number, number] => [`Knob ${i + 1}`, 'coupon20-knob', 10 * (i % 3) + 14, 28 - 11 * Math.floor(i / 3), 6.3]),
  ...[0, 1, 2, 3, 4, 5].map((i): [string, string, number, number, number] => [`Bolt ${i + 1}`, 'coupon20-bolt', 14 * (i % 3) + 14, -2 - 9 * Math.floor(i / 3), 4]),
  ...[0, 1, 2, 3, 4, 5].map((i): [string, string, number, number, number] => [`Loose bolt ${i + 1}`, 'coupon20-bolt-loose', 14 * (i % 3) + 14, -22 - 9 * Math.floor(i / 3), 4]),
] : cart3 ? [
  ['Ring', 'coupon19-ring', -36, 0, 8],
  ...[0, 1, 2, 3, 4, 5].map((i): [string, string, number, number, number] => [`Cover ${i + 1}`, 'coupon19-cover', 11 * (i % 3) + 12, 30 - 19 * Math.floor(i / 3), 2.45]),
  ...[0, 1, 2, 3, 4, 5].map((i): [string, string, number, number, number] => [`Button ${i + 1}`, 'coupon19-button', 8 * i + 10, -12, 8]),
  ...[0, 1, 2, 3, 4, 5].map((i): [string, string, number, number, number] => [`Bolt ${i + 1}`, 'coupon19-bolt', 14 * (i % 3) + 14, -24 - 9 * Math.floor(i / 3), 4]),
  ...[0, 1, 2, 3, 4, 5].map((i): [string, string, number, number, number] => [`Loose bolt ${i + 1}`, 'coupon19-bolt-loose', 14 * (i % 3) + 14, -42 - 9 * Math.floor(i / 3), 4]),
] : cart2 ? [
  ['Ring', 'coupon18-ring', -36, 0, 8],
  ...[0, 1, 2, 3].map((i): [string, string, number, number, number] => [`Slide cover ${i + 1}`, 'coupon18-cover', 12 * (i % 2) + 14, 34 - 20 * Math.floor(i / 2), 5.07]),
  ...[0, 1].map((i): [string, string, number, number, number] => [`Press cover ${i + 1}`, 'coupon18-press-cover', 40, 34 - 20 * i, 5.07]),
  ...[0, 1, 2, 3].map((i): [string, string, number, number, number] => [`Slide button ${i + 1}`, 'coupon18-button', 9 * i + 10, -4, 8]),
  ...[0, 1].map((i): [string, string, number, number, number] => [`Press button ${i + 1}`, 'coupon18-press-button', 9 * i + 46, -4, 8]),
  ...[0, 1, 2, 3, 4, 5].map((i): [string, string, number, number, number] => [`Bolt ${i + 1}`, 'coupon18-bolt', 14 * (i % 3) + 14, -16 - 10 * Math.floor(i / 3), 4]),
  ...[0, 1, 2, 3, 4, 5].map((i): [string, string, number, number, number] => [`Loose bolt ${i + 1}`, 'coupon18-bolt-loose', 14 * (i % 3) + 14, -36 - 10 * Math.floor(i / 3), 4]),
] : cart ? [
  ['Ring', 'coupon17-ring', -36, 0, 8],
  ...[0, 1, 2, 3, 4, 5].map((i): [string, string, number, number, number] => [`Cover ${i + 1}`, 'coupon17-cover', 12 * (i % 3) + 14, 34 - 20 * Math.floor(i / 3), 2.45]),
  ...[0, 1, 2, 3, 4, 5].map((i): [string, string, number, number, number] => [`Button ${i + 1}`, 'coupon17-button', 9 * i + 10, -4, 8]),
  ...[0, 1, 2, 3, 4, 5].map((i): [string, string, number, number, number] => [`Bolt ${i + 1}`, 'coupon17-bolt', 14 * (i % 3) + 14, -16 - 10 * Math.floor(i / 3), 4]),
] : wedge ? [
  ['Ring', 'coupon16-ring', -36, 0, 8],
  ...['soft', 'normal', 'normal', 'normal', 'normal', 'firm'].map((k, i): [string, string, number, number, number] => [`Button ${k} ${i + 1}`, `coupon16-button-${k}`, 14 * (i % 3) + 16, 36 - 16 * Math.floor(i / 3), 5.05]),
  ...[0, 1, 2, 3, 4, 5].map((i): [string, string, number, number, number] => [`Bolt ${i + 1}`, 'coupon16-bolt', 14 * (i % 3) + 16, -14 - 14 * Math.floor(i / 3), 2.06]),
] : strong ? [
  ['Ring rib', 'coupon15-ring-rib', -36, 34, 8], ['Ring pin', 'coupon15-ring-pin', -36, -34, 8],
  ...['rib', 'pin'].flatMap((v, w) => [
    ...['soft', 'normal', 'normal', 'normal', 'normal', 'firm'].map((k, i): [string, string, number, number, number] => [`Button ${v} ${k} ${i + 1}`, `coupon15-button-${v}-${k}`, 12 * i + 8, 44 - 68 * w, 5.35]),
    ...[0, 1, 2, 3, 4, 5].map((i): [string, string, number, number, number] => [`Bolt ${v} ${i + 1}`, `coupon15-bolt-${v}`, 12 * i + 8, 28 - 68 * w, 2.06]),
  ]),
] : backup ? [
  ['Ring', 'coupon14-ring', -38, 0, 8], ['Disc', 'coupon14-disc', 30, 28, 4],
  ...['low', 'middle', 'high'].flatMap((k, j) => [0, 1, 2, 3].map((i): [string, string, number, number, number] => [`Hook ${k} ${i + 1}`, `coupon14-hook-${k}`, 16 * i + 6, -6 - 10 * j, 3.2])),
  ...[0, 1].flatMap((i): [string, string, number, number, number][] => [[`Button ${i + 1}`, 'coupon14-button', 12 * i + 6, -40, 5.85], [`Bolt ${i + 1}`, 'coupon14-bolt', 12 * i + 30, -40, 1.56], [`Plug ${i + 1}`, 'coupon14-plug', 12 * i + 54, -40, 2.4]]),
] : side ? [
  ['Ring', 'coupon13-ring', -36, 0, 8],
  ...['soft', 'normal', 'firm'].flatMap((k, j) => [0, 1, 2, 3].map((i): [string, string, number, number, number] => [`Button ${k} ${i + 1}`, `coupon13-button-${k}`, 12 * i + 14, 28 - 14 * j, 5.85])),
  ...[0, 1, 2, 3, 4, 5].map((i): [string, string, number, number, number] => [`Bolt ${i + 1}`, 'coupon13-bolt', 13 * (i % 3) + 14, -16 - 13 * Math.floor(i / 3), 1.56]),
] : turn ? [
  ['Ring', 'coupon12-ring', -32, 0, 8], ['Disc', 'coupon12-disc', 26, 20, 4],
  ...['low', 'middle', 'high'].flatMap((k, j) => [0, 1, 2, 3].map((i): [string, string, number, number, number] => [`Button ${k} ${i + 1}`, `coupon12-button-${k}`, 16 * i + 6, -10 - 10 * j, 3.2])),
] : rocker ? [
  ['Ring', 'coupon11-ring', -42, 0, 8],
  ...[1, 2, 3, 4].map((i): [string, string, number, number, number] => [`Rocker ${i}`, 'coupon11-rocker', 16 * i - 10, 22, 4.7]),
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((i): [string, string, number, number, number] => [`Pin ${i < 5 ? 'normal' : 'tight'} ${((i - 1) % 4) + 1}`, `coupon11-pin-${i < 5 ? 'normal' : 'tight'}`, 11 * i - 8, -6, 2.6]),
  ...[1, 2, 3, 4, 5, 6].map((i): [string, string, number, number, number] => [`Key ${i}`, 'coupon11-key', 9 * i - 6, -18, 1.6]),
  ...['bolt-normal', 'bolt-firm', 'stopper-loose', 'stopper-middle', 'stopper-tight'].flatMap((k, j) => [0, 1].map((i): [string, string, number, number, number] => [`A ${k} ${i + 1}`, `coupon10-a-${k}`, j < 2 ? 24 * j + 12 * i + 2 : 18 * (j - 2) + 9 * i + 2, j < 2 ? -34 : -54, j < 2 ? 8.4 : 3])),
] : options ? [
  ['Ring', 'coupon10-ring', -42, 0, 8],
  ...([
    ['A bolt normal', 'a-bolt-normal', 0, 40, 8.4], ['A bolt firm', 'a-bolt-firm', 26, 40, 8.4], ['A stopper loose', 'a-stopper-loose', 52, 40, 3], ['A stopper middle', 'a-stopper-middle', 72, 40, 3], ['A stopper tight', 'a-stopper-tight', 92, 40, 3],
    ['B slider', 'b-slider', 0, 18, 12.4], ['B spring soft', 'b-spring-soft', 28, 18, 1.71], ['B spring middle', 'b-spring-middle', 54, 18, 1.71], ['B spring firm', 'b-spring-firm', 80, 18, 1.71],
    ['B cover normal', 'b-cover-normal', 0, -2, 1], ['B cover loose', 'b-cover-loose', 30, -2, 1], ['CD bolt', 'cd-bolt', 60, -2, 1.64],
    ['CD cover normal', 'cd-cover-normal', 0, -22, 1], ['CD cover loose', 'cd-cover-loose', 30, -22, 1], ['C dial', 'c-dial', 60, -22, 4.96], ['D lever', 'd-lever', 0, -48, 4.96],
  ] as [string, string, number, number, number][]).flatMap(([name, file, x, y, h]) => [0, 1].map((i): [string, string, number, number, number] => [`${name} ${i + 1}`, `coupon10-${file}`, x + i * (file.startsWith('a-') ? (file.includes('stop') ? 9 : 12) : file.includes('cover') || file.includes('cd-') || file.includes('dial') || file.includes('lever') ? 15 : 13), y, h])),
] : module_ ? [
  ['Rim piece', 'coupon9-rim', -50, 0, 8],
  ...['a', 'b', 'c', 'a', 'b', 'c'].map((k, i): [string, string, number, number, number] => [`Module ${k.toUpperCase()}${i < 3 ? 1 : 2}`, `coupon9-module-${k}`, i < 3 ? 12 : 34, 22 * (i % 3) - 22, 4.86]),
] : snap ? [
  ['Ring', 'coupon8-ring', -42, 0, 8], ['Disc', 'coupon8-disc', 24, 22, 4],
  ...['a', 'a', 'a', 'b', 'b', 'b'].map((k, i): [string, string, number, number, number] => [`Slider ${k.toUpperCase()}${(i % 3) + 1}`, `coupon8-slider-${k}`, 14 * i - 4, -18, 2.44]),
  ...['', '', '', '-easy', '-easy', '-easy'].map((k, i): [string, string, number, number, number] => [`Button ${k ? 'easy' : 'snug'} ${(i % 3) + 1}`, `coupon8-button${k}`, 14 * i - 4, -42, k ? 5.96 : 5.8]),
] : slider ? [
  ['Ring', 'coupon7-ring', -42, 0, 8], ['Disc', 'coupon7-disc', 24, 22, 4],
  ...['a', 'a', 'b', 'b', 'c', 'c'].map((k, i): [string, string, number, number, number] => [`Slider ${k.toUpperCase()}${(i % 2) + 1}`, `coupon7-slider-${k}`, 12 * i + 2, -18, 2.12]),
  ...[1, 2, 3, 4, 5, 6].map((i): [string, string, number, number, number] => [`Button ${i}`, 'coupon7-button', 12 * i - 10, -42, 5]),
] : both ? [
  ['Ring', 'coupon5-ring', -42, 0, 17], ['Disc', 'coupon5-disc', 24, 22, 4],
  ...['thumb', 'hidden'].flatMap((d, j) => ['light', 'normal', 'normal', 'firm'].map((k, i): [string, string, number, number, number] => [`${j ? 'Hidden' : 'Thumb'} bolt ${k}${i === 2 ? ' 2' : ''}`, `coupon5-${d}-${k}`, 13 * i + 4, -14 - 22 * j, j ? 9.7 : 8.4])),
] : thumb ? [
  ['Ring', 'coupon4-ring', -40, 0, 8], ['Disc', 'coupon4-disc', 22, 16, 4],
  ...['light', 'normal', 'normal', 'firm', 'low'].map((k, i): [string, string, number, number, number] => [`Bolt ${k}${i === 2 ? ' 2' : ''}`, `coupon4-bolt-${k}`, 11 * i, -26, 8.4]),
] : bolt ? [
  ['Ring', `coupon${n}-ring`, -36, 0, 8], ['Disc', `coupon${n}-disc`, 24, 14, 4],
  ...[1, 2, 3, 4, 5].map((i): [string, string, number, number, number] => [`Bolt ${i}`, `coupon${n}-bolt`, 10 * i - 2, -26, 6]),
] : [
  ['Cutter edge', 'coupon1-cutter', -36, 0, 6], ['Stamp edge', 'coupon1-stamp', -12, 0, 4],
  ...[1, 2, 3, 4].map((n): [string, string, number, number, number] => [`Lever ${n}`, 'coupon1-lever', 12, 14 * n - 35, 9]),
  ...[1, 2, 3, 2].map((k, i): [string, string, number, number, number] => [`Jaw ${k}${i === 3 ? ' spare' : ''}`, `coupon1-jaw-${k}`, 34, 15 * i - 22.5, 7]),
];

function stl(name: string, dx: number, dy: number): PartMesh {
  const b = readFileSync(`${here}/coupons/${name}.stl`), n = b.readUInt32LE(80);
  if (b.length !== 84 + 50 * n) throw new Error(`${name} is not a binary STL`);
  const seen = new Map<string, number>(), positions: number[] = [], indices: number[] = [];
  for (let t = 0; t < n; t++)
    for (let c = 0; c < 3; c++) {
      const o = 84 + 50 * t + 12 + 12 * c;
      const p = [b.readFloatLE(o) + dx, b.readFloatLE(o + 4) + dy, b.readFloatLE(o + 8)], k = p.join();
      let i = seen.get(k);
      if (i === undefined) { i = positions.length / 3; seen.set(k, i); positions.push(...p); }
      indices.push(i);
    }
  return { positions, indices };
}

mkdirSync(out, { recursive: true });
const model = printerById(cat, x2d ? 'N6' : 'N2S')!, machinePreset = model.presets.find((p) => p.nozzleMm === 0.4)!;
const process_ = cat.processes.find((p) => p.name === (x2d ? '0.16mm Standard @BBL X2D' : '0.16mm Optimal @BBL A1'))!;
const material = filamentById(cat, lock6 || cart5 ? 'GFG02' : 'GFA10')!;
const store = new DocumentStore(createProject('Lock coupon 1'));
for (const _ of parts) commands.addPrimitive(store, 'box');
const ids = store.project.rootIds.slice();
commands.assignFilament(store, ids, commands.addFilament(store, slotFor(material, lock6 || cart5 ? null : colourByCode(material, '12107') ?? null)) as unknown as string);
const meshes = new Map(ids.map((id, i) => [id, stl(parts[i]![1], parts[i]![2], parts[i]![3])]));
const nodes = { ...store.project.nodes };
ids.forEach((id, i) => { nodes[id] = { ...nodes[id]!, name: parts[i]![0] }; });
const project: Project = { ...store.project, nodes, printing: { ...store.project.printing, printer: { ...makeSetup(model, 0.4), bedType: 'Textured PEI Plate' } } };
/** Captive bolt: the sliding faces of hill and bumps in layers half as thick, so that their slopes are smooth. Heights above the bed, from cad/slider.py. */
const fine = (name: string): PrintPlan['objects'][number]['ranges'] => {
  const arm = { a: 1, b: 1.16, c: 1.32 }[/^coupon7-slider-(.)$/.exec(name)?.[1] ?? ''], z = name === 'coupon7-ring' ? [0.68, 1.16] : name.startsWith('coupon8-button') ? [1.96, name.endsWith('easy') ? 5.08 : 4.92] : name === 'coupon11-ring' ? [1.16, 1.8] : arm ? [arm, 2.12] : null;
  return z ? [{ minZ: z[0]!, maxZ: z[1]!, kind: 'raised-detail', cls: 'precision', layerHeightMm: 0.08, layers: Math.round((z[1]! - z[0]!) / 0.08), settings: { layer_height: '0.08' } }] : [];
};
/** The slider of lock B stands on a narrow end: a brim keeps it upright. */
const brim = (name: string): Record<string, string> => (name === 'coupon10-b-slider' || name === 'coupon23-knob-grip' || name === 'coupon26-button' || name === 'coupon27-button' || name === 'coupon29-button' ? { brim_type: 'outer_only', brim_width: '3', brim_object_gap: '0' } : {});
const plan: PrintPlan = {
  strategy: 'custom', machinePreset, process: process_, structural: process_, precision: process_, structuralLayerMm: 0.16, precisionLayerMm: 0.16, nozzle: null, notes: [],
  globalSettings: {
    layer_height: '0.16', initial_layer_print_height: '0.2', wall_loops: '3', wall_generator: 'arachne', sparse_infill_density: '100%', sparse_infill_pattern: 'zig-zag',
    xy_hole_compensation: '0', xy_contour_compensation: '0', enable_support: '0', brim_type: 'no_brim',
  },
  objects: ids.map((id, i) => ({ id, name: parts[i]![0], role: 'part', heightMm: parts[i]![4], layerHeightMm: 0.16, note: null, settings: brim(parts[i]![1]), ranges: fine(parts[i]![1]) })),
};
const built = buildBambuProject({ project, catalog: cat, presets: bambuPresets, plan, geometry: plateGeometry(model, { width: 256, depth: 256, height: 256 }, printingDefaults.plateGapRatio), plateOf: new Map(ids.map((id) => [id, 0])), meshes });
for (const i of built.issues) console.log(`${i.severity}: ${i.message}`);
if (!built.ok) process.exit(1);
const file = join(out, `${NAME}.3mf`), dir = join(out, 'sliced');
writeFileSync(file, built.bytes);
if (!existsSync(exe)) { console.log('Written, NOT SLICED: Bambu Studio not found'); process.exit(1); }
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });
spawnSync(exe, ['--outputdir', dir, '--slice', '0', '--export-3mf', 'sliced.gcode.3mf', file], { cwd: dir, timeout: 600_000 });
const r = JSON.parse(readFileSync(join(dir, 'result.json'), 'utf8'));
const p = r.sliced_plates?.[0];
const ok = r.return_code === 0 && p?.objects.length === parts.length;
const result = {
  note: 'Sliced, not printed. Time and weight are what Bambu Studio predicts.', ok, message: r.error_string, printer: machinePreset.name, process: process_.name, filament: lock6 || cart5 ? 'Bambu PETG HF (GFG02)' : 'Bambu PLA Tough+ (GFA10), white',
  objects: p?.objects.map((o: { name: string }) => o.name), minutes: Math.round(p?.total_predication / 60), grams: p?.filaments.map((f: { total_used_g: number }) => Number(f.total_used_g.toFixed(2))), warnings: p?.warning_message || 'none',
};
writeFileSync(`${here}/data/coupon${bolt ? n : ''}-slice${x2d ? '-x2d' : ''}.json`, `${JSON.stringify(result, null, 2)}\n`);
console.log(result);
process.exit(ok ? 0 : 1);
