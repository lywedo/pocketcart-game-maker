// Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.
// The documented 6502 instructions, enough to name one instruction and find where it points.

const SPEC =
  "00 BRK imp|01 ORA izx|05 ORA zp|06 ASL zp|08 PHP imp|09 ORA imm|0A ASL acc|0D ORA abs|0E ASL abs|10 BPL rel|11 ORA izy|15 ORA zpx|16 ASL zpx|18 CLC imp|19 ORA aby|1D ORA abx|1E ASL abx|" +
  "20 JSR abs|21 AND izx|24 BIT zp|25 AND zp|26 ROL zp|28 PLP imp|29 AND imm|2A ROL acc|2C BIT abs|2D AND abs|2E ROL abs|30 BMI rel|31 AND izy|35 AND zpx|36 ROL zpx|38 SEC imp|39 AND aby|3D AND abx|3E ROL abx|" +
  "40 RTI imp|41 EOR izx|45 EOR zp|46 LSR zp|48 PHA imp|49 EOR imm|4A LSR acc|4C JMP abs|4D EOR abs|4E LSR abs|50 BVC rel|51 EOR izy|55 EOR zpx|56 LSR zpx|58 CLI imp|59 EOR aby|5D EOR abx|5E LSR abx|" +
  "60 RTS imp|61 ADC izx|65 ADC zp|66 ROR zp|68 PLA imp|69 ADC imm|6A ROR acc|6C JMP ind|6D ADC abs|6E ROR abs|70 BVS rel|71 ADC izy|75 ADC zpx|76 ROR zpx|78 SEI imp|79 ADC aby|7D ADC abx|7E ROR abx|" +
  "81 STA izx|84 STY zp|85 STA zp|86 STX zp|88 DEY imp|8A TXA imp|8C STY abs|8D STA abs|8E STX abs|90 BCC rel|91 STA izy|94 STY zpx|95 STA zpx|96 STX zpy|98 TYA imp|99 STA aby|9A TXS imp|9D STA abx|" +
  "A0 LDY imm|A1 LDA izx|A2 LDX imm|A4 LDY zp|A5 LDA zp|A6 LDX zp|A8 TAY imp|A9 LDA imm|AA TAX imp|AC LDY abs|AD LDA abs|AE LDX abs|B0 BCS rel|B1 LDA izy|B4 LDY zpx|B5 LDA zpx|B6 LDX zpy|B8 CLV imp|B9 LDA aby|BA TSX imp|BC LDY abx|BD LDA abx|BE LDX aby|" +
  "C0 CPY imm|C1 CMP izx|C4 CPY zp|C5 CMP zp|C6 DEC zp|C8 INY imp|C9 CMP imm|CA DEX imp|CC CPY abs|CD CMP abs|CE DEC abs|D0 BNE rel|D1 CMP izy|D5 CMP zpx|D6 DEC zpx|D8 CLD imp|D9 CMP aby|DD CMP abx|DE DEC abx|" +
  "E0 CPX imm|E1 SBC izx|E4 CPX zp|E5 SBC zp|E6 INC zp|E8 INX imp|E9 SBC imm|EA NOP imp|EC CPX abs|ED SBC abs|EE INC abs|F0 BEQ rel|F1 SBC izy|F5 SBC zpx|F6 INC zpx|F8 SED imp|F9 SBC aby|FD SBC abx|FE INC abx";

const LENGTH = { imp: 1, acc: 1, imm: 2, zp: 2, zpx: 2, zpy: 2, izx: 2, izy: 2, rel: 2, abs: 3, abx: 3, aby: 3, ind: 3 };
export const MEMORY_MODES = ["zp", "zpx", "zpy", "abs", "abx", "aby", "izx", "izy"];

export const OPCODES = new Array(256);
for (const entry of SPEC.split("|")) {
  const [code, name, mode] = entry.split(" ");
  OPCODES[parseInt(code, 16)] = { name, mode, length: LENGTH[mode] };
}

const two = (n) => n.toString(16).toUpperCase().padStart(2, "0");
const four = (n) => n.toString(16).toUpperCase().padStart(4, "0");

/** The instruction that starts at `at`, written as text. `address` is where the CPU sees that byte. */
export function decode(bytes, at, address) {
  const op = OPCODES[bytes[at]];
  if (!op || at + op.length > bytes.length) return { text: `.byte $${two(bytes[at] ?? 0)}`, length: 1, known: false };
  const low = bytes[at + 1];
  const word = low | (bytes[at + 2] << 8);
  const operand = {
    imp: "",
    acc: " A",
    imm: ` #$${two(low)}`,
    zp: ` $${two(low)}`,
    zpx: ` $${two(low)},X`,
    zpy: ` $${two(low)},Y`,
    izx: ` ($${two(low)},X)`,
    izy: ` ($${two(low)}),Y`,
    rel: ` $${four((address + 2 + (low < 128 ? low : low - 256)) & 0xffff)}`,
    abs: ` $${four(word)}`,
    abx: ` $${four(word)},X`,
    aby: ` $${four(word)},Y`,
    ind: ` ($${four(word)})`,
  }[op.mode];
  return { text: op.name + operand, length: op.length, known: true, name: op.name, mode: op.mode, word };
}
