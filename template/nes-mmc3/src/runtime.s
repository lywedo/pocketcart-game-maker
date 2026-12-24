; Copyright (c) 2026 lywedo. GNU General Public License, version 3 only; see LICENSE.
; Console and MMC3 start-up, the once-a-frame picture update, the scanline splits, controller reading,
; the sprite list and PocketCart Link detection. Game code is C and talks to this through pcart.h.

.include "chr.inc"

.export __STARTUP__ : absolute = 1
.export _pc_frame, _pc_oam_begin, _pc_spr, _pc_fill
.export _pc_split_begin, _pc_split, pc_split_add
.export pc_split_copy, pc_split_reuse, pc_band_x, pc_band_bank
.export pc_far_map, pc_far_home
.exportzp _pc_pad, _pc_pad_new, _pc_pad2, _pc_pad2_new
.exportzp _pc_frames, _pc_lag, _pc_link
.exportzp _pc_ppu_ctrl, _pc_ppu_mask, _pc_scroll_x, _pc_scroll_y
.exportzp _pc_pal_dirty, _pc_vbuf_len, _pc_oam_first
.exportzp pc_oam_next = oam_next, pc_oam_left = oam_left
.exportzp pc_split_xlo, pc_split_xhi, pc_split_bank
.export _pc_oam, _pc_pal, _pc_vbuf, _pc_switch, _pc_chr_slot

.import _main, copydata, initlib, popa, popax, incsp3
.import __RAM_START__, __RAM_SIZE__, __STACKSIZE__
.import __XDATA_LOAD__, __XDATA_RUN__, __XDATA_SIZE__
.import pc_far_move
.importzp sp, ptr1, ptr2, ptr3

; The C stack sits above the variables; the linker refuses a game whose variables would reach into it.
STACK_TOP = __RAM_START__ + __RAM_SIZE__ + __STACKSIZE__

PPU_CTRL   = $2000
PPU_MASK   = $2001
PPU_STATUS = $2002
OAM_ADDR   = $2003
PPU_SCROLL = $2005
PPU_ADDR   = $2006
PPU_DATA   = $2007
APU_BASE   = $4000
OAM_DMA    = $4014
APU_STATUS = $4015
PAD1       = $4016
PAD2       = $4017

LINK_ID0     = $4100            ; reads 'P' on PocketCart, open bus elsewhere
LINK_ID1     = $4101            ; reads 'C'
LINK_VERSION = $4102
LINK_EVENT   = $4100            ; write: one event code
EV_LAG       = $f0

MMC_SELECT = $8000
MMC_DATA   = $8001
MMC_MIRROR = $a000
MMC_WRAM   = $a001
MMC_COUNT  = $c000
MMC_RELOAD = $c001
MMC_IRQOFF = $e000
MMC_IRQON  = $e001

SEL_SLOT1  = 1                  ; the select register always rests here, so the interrupt can skip writing it
SEL_LOW    = 6
HOME_LOW   = 4
CHR_SLOTS  = 6

WRAM_ON    = $80
XRAM       = $6000              ; the cartridge's own memory, 8 KB
XRAM_PAGES = $20
XDATA_BANK = 3                  ; where cfg/mmc3.cfg loads XDATA

SPLITS     = 10
BAND_TABLE = SPLITS + 1         ; the band at the top of the screen, then one for each split
KEEP       = $ff

; Sized so that sprites, a palette change and a full buffer all fit in one vertical blank.
VBUF_SIZE = 72
SWITCHES  = 8

.segment "HEADER"
    .byte "NES", $1a
    .byte 4                     ; 64 KB of program
    .byte CHR_8K_BANKS
    .byte %01000001             ; mapper 4, two screens side by side, no battery
    .byte %00000000
    .res 8, 0

.segment "ZEROPAGE"
_pc_pad:        .res 1
_pc_pad_new:    .res 1
_pc_pad2:       .res 1
_pc_pad2_new:   .res 1
_pc_frames:     .res 2
_pc_lag:        .res 1
_pc_link:       .res 1
_pc_ppu_ctrl:   .res 1
_pc_ppu_mask:   .res 1
_pc_scroll_x:   .res 1
_pc_scroll_y:   .res 1
_pc_pal_dirty:  .res 1
_pc_vbuf_len:   .res 1
_pc_oam_first:  .res 1
nmi_ready:      .res 1
pad_prev:       .res 1
pad2_prev:      .res 1
oam_next:       .res 1
oam_left:       .res 1

mmc_select:     .res 1          ; what MMC_SELECT holds, for the vertical blank to put back
irq_a:          .res 1
irq_x:          .res 1
split_at:       .res 1          ; the band the next interrupt starts
split_shown:    .res 1          ; first entry of the table on screen: 0 or BAND_TABLE
split_new:      .res 1
split_put:      .res 1
split_last:     .res 1
split_line:     .res 1
split_ctrl:     .res 1
pc_split_xlo:   .res 1
pc_split_xhi:   .res 1
pc_split_bank:  .res 1

; The top band as last shown: a late frame must repeat it, because the splits have moved the scroll.
shown_ctrl:     .res 1
shown_mask:     .res 1
shown_x:        .res 1
shown_y:        .res 1
shown_bank:     .res 1

.segment "OAM"
_pc_oam:        .res 256

.segment "SYSBSS"
_pc_pal:        .res 32
_pc_vbuf:       .res VBUF_SIZE
_pc_switch:     .res SWITCHES
_pc_chr_slot:   .res CHR_SLOTS
; Two tables: one on screen, one being filled.
pc_band_x:      .res 2 * BAND_TABLE
band_ctrl:      .res 2 * BAND_TABLE
pc_band_bank:   .res 2 * BAND_TABLE
band_gap:       .res 2 * BAND_TABLE     ; scanlines to the next split, less 1; 0 when there is none

; Released cheats name these addresses ($03F8 to $03FF), so the linker map pins them.
.segment "SWITCHPORT"
switch_port:    .res SWITCHES

.segment "RODATA"
; PocketCart switches the Link port on only for a game that carries this text.
link_marker:    .byte "PCART-LINK-1"

apu_quiet:
    .byte $30, $08, $00, $00
    .byte $30, $08, $00, $00
    .byte $80, $00, $00, $00
    .byte $30, $00, $00, $00
    .byte $00, $00, $00, $00

; Only the last 8 KB is mapped at power on. Everything here may also run while a data bank hides $8000-$9FFF.
.segment "FIXED"

bank_init:
    .byte 0, 2, 4, 5, 6, 7, HOME_LOW, HOME_LOW + 1

reset:
    sei
    cld
    ldx #$40
    stx PAD2                    ; no APU frame interrupts
    ldx #$ff
    txs
    stx MMC_IRQOFF
    ldx #$07
@banks:
    stx MMC_SELECT
    lda bank_init,x
    sta MMC_DATA
    dex
    bpl @banks
    inx
    stx MMC_MIRROR
    lda #WRAM_ON
    sta MMC_WRAM
    stx PPU_CTRL
    stx PPU_MASK
    stx APU_STATUS
    bit PPU_STATUS
@warm1:
    bit PPU_STATUS
    bpl @warm1
    txa
@clear:                         ; RAM is not zero at power on; nothing may be read before this
    sta $00,x
    sta $0100,x
    sta $0300,x
    sta $0400,x
    sta $0500,x
    sta $0600,x
    sta $0700,x
    inx
    bne @clear
    lda #$ff
@hide:                          ; a sprite at Y $FF is off screen
    sta _pc_oam,x
    inx
    bne @hide
    jsr clear_xram
@warm2:
    bit PPU_STATUS
    bpl @warm2

    ldx #CHR_SLOTS - 1
@slots:
    lda bank_init,x
    sta _pc_chr_slot,x
    dex
    bpl @slots
    lda #SEL_SLOT1
    sta mmc_select
    sta MMC_SELECT

    ldy #$13
@apu:
    lda apu_quiet,y
    sta APU_BASE,y
    dey
    bpl @apu
    lda #$0f
    sta APU_STATUS

    lda #<STACK_TOP
    sta sp
    lda #>STACK_TOP
    sta sp+1
    jsr copydata
    jsr load_xdata
    jsr initlib
    jsr link_detect
    lda #%10001000              ; frame interrupt on, sprites from the second tile table
    sta _pc_ppu_ctrl
    sta PPU_CTRL
    cli
    jsr _main
@halt:
    jmp @halt

; Runs at the start of every vertical blank. A frame the game has not finished is counted
; as late, and the last one is shown again.
nmi:
    pha
    txa
    pha
    tya
    pha
    lda nmi_ready
    bne @show
    jmp @late

@show:
    bit PPU_STATUS
    lda #$00
    sta OAM_ADDR
    lda #>_pc_oam
    sta OAM_DMA
    lda _pc_ppu_ctrl
    and #%11111011
    sta PPU_CTRL
    lda _pc_pal_dirty
    bne @palette
    jmp @vbuf
@palette:
    lda #$3f
    sta PPU_ADDR
    lda #$00
    sta PPU_ADDR
    sta _pc_pal_dirty
.repeat 32, n                   ; unrolled: 256 cycles in place of 480, which pays for the bank writes
    lda _pc_pal+n
    sta PPU_DATA
.endrepeat
@vbuf:
    ldx #$00
@entry:                         ; each entry: address high, address low, length, bytes. A zero ends the list.
    lda _pc_vbuf,x
    beq @flushed
    sta PPU_ADDR
    inx
    lda _pc_vbuf,x
    sta PPU_ADDR
    inx
    ldy _pc_vbuf,x
    inx
@byte:
    lda _pc_vbuf,x
    sta PPU_DATA
    inx
    dey
    bne @byte
    beq @entry
@flushed:
    lda #$00
    sta _pc_vbuf
    sta _pc_vbuf_len
    sta PPU_ADDR                ; leave the address off the palette, or its colour shows as the backdrop
    sta PPU_ADDR
    lda _pc_ppu_ctrl
    sta shown_ctrl
    sta PPU_CTRL
    lda _pc_scroll_x
    sta shown_x
    sta PPU_SCROLL
    lda _pc_scroll_y
    sta shown_y
    sta PPU_SCROLL
    lda _pc_ppu_mask
    sta shown_mask
    sta PPU_MASK

.macro slot n
    lda #n
    sta MMC_SELECT
    lda _pc_chr_slot+n
    sta MMC_DATA
.endmacro
    slot 0
    slot 2
    slot 3
    slot 4
    slot 5
    slot SEL_SLOT1              ; last, so that the select register is back at rest
    sta shown_bank

    lda split_new
    beq @same
    lda split_shown
    eor #BAND_TABLE
    sta split_shown
    lda #$00
    sta split_new
@same:
    jsr arm_splits
    lda #$00
    sta nmi_ready
    beq @count

@late:
    lda shown_mask
    and #%00011000
    beq @lag                    ; the game may be writing to the picture right now
    lda shown_ctrl
    sta PPU_CTRL
    lda shown_x
    sta PPU_SCROLL
    lda shown_y
    sta PPU_SCROLL
    lda #SEL_SLOT1
    sta MMC_SELECT
    lda shown_bank
    sta MMC_DATA
    lda mmc_select
    sta MMC_SELECT
    jsr arm_splits
@lag:
    lda _pc_ppu_mask
    and #%00011000
    beq @count                  ; screen off means loading, not lagging
    lda _pc_lag
    cmp #$ff
    beq @tell
    inc _pc_lag
@tell:
    lda _pc_link
    beq @count
    lda #EV_LAG
    sta LINK_EVENT
@count:
    inc _pc_frames
    bne @done
    inc _pc_frames+1
@done:
    pla
    tay
    pla
    tax
    pla
    rti

; The counter first counts on the line before the picture, so a split whose band starts on line L,
; and whose interrupt must come on line L-2, needs L counts. Nothing may touch the picture unit after this.
arm_splits:
    sta MMC_IRQOFF
    lda shown_mask
    and #%00011000
    beq @none
    ldx split_shown
    lda band_gap,x
    beq @none
    sta MMC_COUNT
    sta MMC_RELOAD
    sta MMC_IRQON
    inx
    stx split_at
@none:
    rts

; One split: 72 cycles, 60 for the last, plus 7 to get here. It starts two lines above the band, right of the
; picture; the last write lands on the line above the band, long before the console copies the scroll at its end.
irq:
    sta irq_a
    stx irq_x
    ldx split_at
    lda pc_band_x,x
    sta PPU_SCROLL
    sta PPU_SCROLL              ; the second write keeps the pair in step; its value is not used
    lda band_ctrl,x
    sta PPU_CTRL
    lda pc_band_bank,x
    sta MMC_DATA
    sta MMC_IRQOFF              ; any value: this only answers the interrupt
    lda band_gap,x
    beq @last
    sta MMC_COUNT               ; the counter stands at 0, so its next count loads this
    sta MMC_IRQON
    inx
    stx split_at
@last:
    lda irq_a
    ldx irq_x
    rti

; Maps the data bank in A at $8000-$9FFF; pc_far_home puts the program back. Both keep X and Y.
; Call them only from FIXED, and call nothing outside FIXED in between.
pc_far_home:
    lda #HOME_LOW
pc_far_map:
    sei                         ; a split between the two writes would send the bank number to slot 1
    pha
    lda #SEL_LOW
    sta mmc_select
    sta MMC_SELECT
    pla
    sta MMC_DATA
    lda #SEL_SLOT1
    sta mmc_select
    sta MMC_SELECT
    cli
    rts

; Empty, so that the linker knows this segment in a game that puts nothing there.
.segment "XDATA"

.segment "CODE"

clear_xram:
    lda #>XRAM
    sta ptr1+1
    lda #$00
    sta ptr1
    tay
    ldx #XRAM_PAGES
@byte:
    sta (ptr1),y
    iny
    bne @byte
    inc ptr1+1
    dex
    bne @byte
    rts

load_xdata:
    lda #<__XDATA_LOAD__
    sta ptr1
    lda #>__XDATA_LOAD__
    sta ptr1+1
    lda #<__XDATA_RUN__
    sta ptr2
    lda #>__XDATA_RUN__
    sta ptr2+1
    lda #<__XDATA_SIZE__
    sta ptr3
    lda #>__XDATA_SIZE__
    sta ptr3+1
    lda #XDATA_BANK
    jmp pc_far_move

link_detect:
    lda #$00
    sta _pc_link
    lda LINK_ID0
    cmp #'P'
    bne @none
    lda LINK_ID1
    cmp #'C'
    bne @none
    lda LINK_VERSION
    sta _pc_link
@none:
    rts

; void pc_frame(void): hands the finished frame to the next vertical blank,
; waits for it, then takes in the cheat switches and reads both controllers.
_pc_frame:
    lda #$01
    sta nmi_ready
@wait:
    lda nmi_ready
    bne @wait

    tax                         ; X = 0. Unrolled: 98 cycles in place of 170
.repeat SWITCHES, n
    lda switch_port+n
    sta _pc_switch+n
    stx switch_port+n           ; a cheat that is still on writes it again before the next frame
.endrepeat

    lda _pc_pad
    sta pad_prev
    lda _pc_pad2
    sta pad2_prev
    lda #$01
    sta PAD1
    sta _pc_pad2                ; this 1 falls out after eight shifts and ends the loop
    lsr a
    sta PAD1
@bit:
    lda PAD1
    lsr a
    rol _pc_pad
    lda PAD2
    lsr a
    rol _pc_pad2
    bcc @bit
    lda pad_prev
    eor #$ff
    and _pc_pad
    sta _pc_pad_new
    lda pad2_prev
    eor #$ff
    and _pc_pad2
    sta _pc_pad2_new
    rts

; void pc_split_begin(void): starts a new list of splits, shown from the next pc_frame().
_pc_split_begin:
    lda split_shown
    eor #BAND_TABLE
    sta split_put
    tax
    clc
    adc #SPLITS
    sta split_last
    lda _pc_chr_slot+SEL_SLOT1
    sta pc_band_bank,x
    lda _pc_ppu_ctrl
    and #%11111110
    sta split_ctrl
    lda #$00
    sta band_gap,x
    sta split_line
    lda #$01
    sta split_new
    rts

; void __fastcall__ pc_split(unsigned char line, unsigned int x, unsigned char bank)
_pc_split:
    sta pc_split_bank
    jsr popax
    sta pc_split_xlo
    stx pc_split_xhi
    jsr popa

; The same for assembly: A = line, the rest in pc_split_xlo, pc_split_xhi and pc_split_bank. Changes A, X and Y.
; A split past the tenth, or one less than two lines below the last, is dropped.
pc_split_add:
    ldx split_put
    cpx split_last
    bcs @drop
    tay
    clc
    sbc split_line              ; lines since the last split, less 1
    bcc @drop
    beq @drop
    sta band_gap,x
    sty split_line
    lda pc_split_bank
    cmp #KEEP
    bne @bank
    lda pc_band_bank,x
@bank:
    inx
    sta pc_band_bank,x
    lda pc_split_xlo
    sta pc_band_x,x
    lda pc_split_xhi
    and #$01
    ora split_ctrl
    sta band_ctrl,x
    lda #$00
    sta band_gap,x
    stx split_put
@drop:
    rts

; Screen off only. Makes both tables equal to the list just filled, which pc_split_reuse needs.
pc_split_copy:
    ldx split_shown
    txa
    eor #BAND_TABLE
    tay
    lda #BAND_TABLE
    sta split_line
@band:
    lda pc_band_x,y
    sta pc_band_x,x
    lda band_ctrl,y
    sta band_ctrl,x
    lda pc_band_bank,y
    sta pc_band_bank,x
    lda band_gap,y
    sta band_gap,x
    inx
    iny
    dec split_line
    bne @band
    rts

; Shows the same list again with new values: returns X, where split n (from 1) has its scroll at pc_band_x + n,x and
; its bank at pc_band_bank + n,x. Write all of them; scroll bit 8 stays as it was. Changes A and X.
pc_split_reuse:
    lda split_shown
    eor #BAND_TABLE
    tax
    lda #$01
    sta split_new
    rts

; void __fastcall__ pc_fill(unsigned char tile): both screens, palette 0. Screen off only.
_pc_fill:
    ldx #$20
    stx PPU_ADDR
    ldx #$00
    stx PPU_ADDR
    ldy #$02
@screen:
    ldx #240
@tile:
    sta PPU_DATA
    sta PPU_DATA
    sta PPU_DATA
    sta PPU_DATA
    dex
    bne @tile
    pha
    txa
    ldx #64
@colour:
    sta PPU_DATA
    dex
    bne @colour
    pla
    dey
    bne @screen
    rts

; void pc_oam_begin(void): hides every sprite and starts a new list at pc_oam_first.
_pc_oam_begin:
    lda #$ff
    ldx #$00
@park:
    sta _pc_oam,x
    inx
    inx
    inx
    inx
    bne @park
    lda _pc_oam_first
    and #%11111100
    sta oam_next
    lda #64
    sta oam_left
    rts

; void __fastcall__ pc_spr(unsigned char x, unsigned char y, unsigned char tile, unsigned char attr)
; A 65th sprite in one frame is dropped.
_pc_spr:
    ldy oam_left
    bne @room
    jmp incsp3
@room:
    dec oam_left
    ldx oam_next
    sta _pc_oam+2,x
    jsr popa
    ldx oam_next
    sta _pc_oam+1,x
    jsr popa
    ldx oam_next
    sec
    sbc #$01                    ; the console draws a sprite one line below its Y byte
    sta _pc_oam,x
    jsr popa
    ldx oam_next
    sta _pc_oam+3,x
    txa
    clc
    adc #$04
    sta oam_next
    rts

.segment "VECTORS"
    .addr nmi, reset, irq
