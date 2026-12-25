; Copyright (c) 2026 lywedo. GNU General Public License, version 3 only; see LICENSE.
; Draws the objects that tools/stack-bake.mjs makes. The build links this only into a game that calls it.

.export _stk_draw, _stk_lean_at, _stk_sway
.exportzp _stk_x, _stk_y, _stk_view, _stk_lean, _stk_attr
.import _pc_oam
.importzp pc_oam_next, pc_oam_left
.importzp ptr1, ptr2, ptr3, ptr4, tmp1, tmp2, tmp3, tmp4, sreg
.ifdef STK_BANKED
.import _pc_chr_slot
.endif
.ifdef STK_LIVE
.export _solid_draw, _solid_ready
.importzp _pc_link

LINK_CAPS     = $4103
CAP_SOLIDS    = $10
SOLID_VERSION = 4
SOLID_BANK    = $4110           ; read: the tile bank and the sprite slot of the channel last chosen
SOLID_SLOT    = $4111
SOLID_LIST    = $4200
.endif

; An object, as tools/stack-bake.mjs writes it: these six bytes, then bank, address low and high for each view.
H_SLOT  = 0
H_LEFT  = 1
H_REACH = 2
H_MOST  = 3
H_DROP  = 4
H_TALL  = 5
H_VIEWS = 6

LAST_IN_BAND = $10
BOTTOM       = 240
MIDDLE       = 128
MOST_LEAN    = 16

object = ptr2
view   = ptr1
left   = tmp1
left_h = ptr3
foot   = tmp2
foot_h = ptr3+1
top    = tmp3
top_h  = ptr4
part   = tmp4                   ; the lean so far, in 1/256 pixel below left
step   = sreg                   ; what each band adds to it
step_h = sreg+1
step_s = ptr4+1

.segment "ZEROPAGE"
_stk_x:    .res 2
_stk_y:    .res 2
_stk_view: .res 1
_stk_lean: .res 1
_stk_attr: .res 1

.segment "RODATA"
sway:
    .byte 0, 3, 6, 9, 11, 13, 15, 16, 16, 16, 15, 13, 11, 9, 6, 3
    .byte 0, <-3, <-6, <-9, <-11, <-13, <-15, <-16, <-16, <-16, <-15, <-13, <-11, <-9, <-6, <-3

.segment "CODE"

; Carry must be clear, and stays so: an object that gets here lies inside the picture.
.macro SPRITES
    .local sprite
sprite:
    lda top
    sta _pc_oam,x
    lda (view),y
    adc left
    sta _pc_oam+3,x
    iny
    lda (view),y
    sta _pc_oam+1,x
    iny
    lda (view),y
    iny
    ora _stk_attr
    sta _pc_oam+2,x
    inx
    inx
    inx
    inx
    and #LAST_IN_BAND
    beq sprite
.endmacro

.ifdef STK_LIVE
; void __fastcall__ solid_draw(const unsigned char *solid): the chip answers with a list like those in the ROM
_solid_draw:
    sta object
    stx object+1
.ifdef STK_BANKED
    ldx SOLID_SLOT
    lda SOLID_BANK
    sta _pc_chr_slot,x
.endif
    lda #<SOLID_LIST
    sta view
    lda #>SOLID_LIST
    sta view+1
    ldy #0
    jmp listed

; unsigned char solid_ready(void)
_solid_ready:
    ldx #0
    lda _pc_link
    cmp #SOLID_VERSION
    lda #0
    bcc @none
    lda LINK_CAPS
    and #CAP_SOLIDS
@none:
    rts
.endif

; void __fastcall__ stk_draw(const unsigned char *object)
_stk_draw:
    sta object
    stx object+1
    lda _stk_view
    asl a
    adc _stk_view
    adc #H_VIEWS
    tay
.ifdef STK_BANKED
    lda (object),y
    sta part
.endif
    iny
    lda (object),y
    sta view
    iny
    lda (object),y
    sta view+1
    ldy #0
.ifdef STK_BANKED
    lda (object),y
    tax
    lda part
    sta _pc_chr_slot,x
.endif
listed:
    lda pc_oam_left
    sec
    sbc (view),y
    bcs room
    rts

outside:
    jmp clipped

room:
    sta pc_oam_left
    ldy #H_LEFT
    lda _stk_x
    sbc (object),y
    sta left
    lda _stk_x+1
    sbc #0
    sta left_h
    ldy #H_DROP
    clc
    lda _stk_y
    adc (object),y
    sta foot
    lda _stk_y+1
    adc #0
    sta foot_h
    ora left_h
    bne outside
    lda foot
    cmp #BOTTOM
    bcs outside
    iny
    cmp (object),y
    bcc outside
    lda left
    ldy #H_MOST
    cmp (object),y
    bcs outside
    dey
    cmp (object),y
    bcc outside

    ldx pc_oam_next
    ldy #1
    clc
    lda _stk_lean
    bne leaning

upright:
    lda (view),y
    beq finish
    iny
    adc foot
    sta top
    clc
    SPRITES
    bne upright
finish:
    stx pc_oam_next
    rts

leaning:
    jsr lean_step
lean_band:
    lda (view),y
    beq finish
    iny
    clc
    adc foot
    sta top
    clc
    SPRITES
    lda part
    adc step
    sta part
    lda left
    adc step_h
    sta left
    jmp lean_band

; Near an edge, or past one: every sprite is tested on its own.
clipped:
    lda left_h
    beq edge
    ldy #H_REACH
    cmp #$01
    beq beyond
    iny
    cmp #$ff
    bne off
    lda left
    cmp (object),y
    bcs edge
off:
    ldy #0
    lda pc_oam_left
    clc
    adc (view),y
    sta pc_oam_left
    rts
beyond:                         ; a sprite's lean may still bring it back across the right edge
    lda left
    cmp (object),y
    bcs off

edge:
    lda _stk_lean
    jsr lean_step
    ldx pc_oam_next
    ldy #1
edge_band:
    lda (view),y
    beq finish
    iny
    clc
    adc foot
    sta top
    lda foot_h
    adc #$ff
    sta top_h
edge_sprite:
    lda (view),y
    iny
    clc
    adc left
    sta _pc_oam+3,x
    lda left_h
    adc #0
    ora top_h
    bne gone
    lda top
    sta _pc_oam,x
    lda (view),y
    sta _pc_oam+1,x
    iny
    lda (view),y
    ora _stk_attr
    sta _pc_oam+2,x
    inx
    inx
    inx
    inx
    jmp next
gone:
    inc pc_oam_left
    iny
next:
    lda (view),y
    iny
    and #LAST_IN_BAND
    beq edge_sprite
    clc
    lda part
    adc step
    sta part
    lda left
    adc step_h
    sta left
    lda left_h
    adc step_s
    sta left_h
    jmp edge_band

; A = the lean, in sixteenths of a pixel a band. Keeps X and Y.
lean_step:
    sta step
    asl a
    lda #0
    adc #$ff
    eor #$ff
    sta step_s
    lda step
    lsr a
    lsr a
    lsr a
    lsr a
    eor #$08
    sec
    sbc #$08
    sta step_h
    lda step
    asl a
    asl a
    asl a
    asl a
    sta step
    lda #$80
    sta part
    rts

; signed char __fastcall__ stk_lean_at(int x): 0 in the middle of the picture, 16 at its right edge, -16 at its left
_stk_lean_at:
    sec
    sbc #MIDDLE
    bcs @high
    dex
@high:
    cpx #$00
    beq @right
    cpx #$ff
    bne @far
    lsr a
    lsr a
    lsr a
    ora #$e0
    cmp #<-MOST_LEAN
    bcs @left
@far_left:
    lda #<-MOST_LEAN
@left:
    ldx #$ff
    rts
@far:
    txa
    bmi @far_left
    lda #MOST_LEAN << 3
@right:
    lsr a
    lsr a
    lsr a
    cmp #MOST_LEAN
    bcc @done
    lda #MOST_LEAN
@done:
    ldx #$00
    rts

; signed char __fastcall__ stk_sway(unsigned char phase): from -16 to 16 and back while phase counts through 256
_stk_sway:
    lsr a
    lsr a
    lsr a
    tax
    lda sway,x
    ldx #$00
    cmp #$80
    bcc @done
    dex
@done:
    rts
