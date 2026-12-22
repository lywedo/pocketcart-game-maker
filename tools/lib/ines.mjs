// Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.

export const HEADER = 16;
const TRAINER = 512;
const PRG_UNIT = 16384;
const CHR_UNIT = 8192;

export class RomError extends Error {}

/** Where each part of an NES file sits. Every offset counts from the start of the file, header included. */
export function readRom(bytes) {
  if (bytes.length < HEADER || bytes[0] !== 0x4e || bytes[1] !== 0x45 || bytes[2] !== 0x53 || bytes[3] !== 0x1a) {
    throw new RomError("this is not an NES file: it does not start with the iNES header");
  }
  const nes2 = (bytes[7] & 0x0c) === 0x08;
  let prgUnits = bytes[4];
  let chrUnits = bytes[5];
  let mapper = bytes[6] >> 4;
  if (nes2) {
    if ((bytes[9] & 0x0f) === 0x0f || bytes[9] >> 4 === 0x0f) throw new RomError("the header gives a ROM size in a form this tool does not read");
    prgUnits |= (bytes[9] & 0x0f) << 8;
    chrUnits |= (bytes[9] >> 4) << 8;
    mapper |= (bytes[7] & 0xf0) | ((bytes[8] & 0x0f) << 8);
  } else if (bytes.subarray(12, 16).every((b) => b === 0)) {
    mapper |= bytes[7] & 0xf0;
  }
  const trainer = (bytes[6] & 0x04) !== 0;
  const prgStart = HEADER + (trainer ? TRAINER : 0);
  const prgSize = prgUnits * PRG_UNIT;
  const chrStart = prgStart + prgSize;
  const chrSize = chrUnits * CHR_UNIT;
  if (prgSize === 0) throw new RomError("the header says the game has no program");
  if (bytes.length < chrStart + chrSize) throw new RomError(`the file is cut short: the header promises ${chrStart + chrSize} bytes, the file has ${bytes.length}`);
  return {
    nes2,
    mapper,
    battery: (bytes[6] & 0x02) !== 0,
    trainer,
    mirroring: bytes[6] & 0x08 ? "four-screen" : bytes[6] & 0x01 ? "vertical" : "horizontal",
    prgStart,
    prgSize,
    chrStart,
    chrSize,
    extra: bytes.length - chrStart - chrSize,
  };
}

/** The three addresses the console reads from the end of the last program bank. */
export function vectors(bytes, rom) {
  const end = rom.prgStart + rom.prgSize;
  const word = (at) => bytes[at] | (bytes[at + 1] << 8);
  return { nmi: word(end - 6), reset: word(end - 4), irq: word(end - 2) };
}

/** The CPU address a cartridge with no bank switching gives a program offset, or null when banks move. */
export function fixedAddress(rom, prgOffset) {
  if (rom.mapper !== 0 && rom.mapper !== 3) return null;
  return rom.prgSize === PRG_UNIT ? 0xc000 + prgOffset : 0x8000 + prgOffset;
}
