; Copyright (c) 2026 lywedo. GNU General Public License, version 3 only; see LICENSE.
;
; Console start-up, the once-a-frame picture update, controller reading,
; the sprite list and PocketCart Link detection. Game code is C and talks to
; this through pcart.h.

.export __STARTUP__ : absolute = 1
.export _pc_frame, _pc_oam_begin, _pc_spr
.exportzp _pc_pad, _pc_pad_new, _pc_pad2, _pc_pad2_new
.exportzp _pc_frames, _pc_lag, _pc_link
.exportzp _pc_ppu_ctrl, _pc_ppu_mask, _pc_scroll_x, _pc_scroll_y
.exportzp _pc_pal_dirty, _pc_vbuf_len, _pc_oam_first
.exportzp pc_oam_next = oam_next, pc_oam_left = oam_left
.export _pc_oam, _pc_pal, _pc_vbuf, _pc_switch

.import _main, copydata, initlib, popa, incsp3
.import __RAM_START__, __RAM_SIZE__, __STACKSIZE__
.importzp sp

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

; Sized so that sprites, a palette change and a full buffer all fit in one vertical blank.
VBUF_SIZE = 72
SWITCHES  = 8

.segment "HEADER"
    .byte "NES", $1a
    .byte 2                     ; 32 KB of program
    .byte 1                     ; 8 KB of tiles
    .byte %00000000             ; mapper 0, no battery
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

.segment "OAM"
_pc_oam:        .res 256

.segment "SYSBSS"
_pc_pal:        .res 32
_pc_vbuf:       .res VBUF_SIZE
_pc_switch:     .res SWITCHES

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

.segment "STARTUP"

reset:
    sei
    cld
    ldx #$40
    stx PAD2                    ; no APU frame interrupts
    ldx #$ff
    txs
    inx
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
@warm2:
    bit PPU_STATUS
    bpl @warm2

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
    jsr initlib
    jsr link_detect
    lda #%10001000              ; frame interrupt on, sprites from the second tile table
    sta _pc_ppu_ctrl
    sta PPU_CTRL
    jsr _main
@halt:
    jmp @halt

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

; Runs at the start of every vertical blank. The picture is only touched when
; the game has finished its frame; otherwise the frame is counted as late.
nmi:
    pha
    txa
    pha
    tya
    pha
    lda nmi_ready
    beq @late

    lda #$00
    sta OAM_ADDR
    lda #>_pc_oam
    sta OAM_DMA
    lda _pc_ppu_ctrl
    and #%11111011
    sta PPU_CTRL
    lda _pc_pal_dirty
    beq @vbuf
    lda #$3f
    sta PPU_ADDR
    lda #$00
    sta PPU_ADDR
    tax
@pal:
    lda _pc_pal,x
    sta PPU_DATA
    inx
    cpx #32
    bne @pal
    lda #$00
    sta _pc_pal_dirty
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
    sta PPU_CTRL
    lda _pc_scroll_x
    sta PPU_SCROLL
    lda _pc_scroll_y
    sta PPU_SCROLL
    lda _pc_ppu_mask
    sta PPU_MASK
    lda #$00
    sta nmi_ready
    beq @count

@late:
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
irq:
    rti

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
