; Copyright (c) 2026 lywedo. GNU General Public License, version 3 only; see LICENSE.
;
; Draws a packed screen from a data bank. tools/pack-screen.mjs describes the format.

.export _pc_far_screen
.import pc_far_map, pc_far_home, popa, popax
.importzp ptr1, ptr2, tmp1, tmp2

PPU_STATUS = $2002
PPU_ADDR   = $2006
PPU_DATA   = $2007

.segment "FIXED"

; void __fastcall__ pc_far_screen(const unsigned char *data, unsigned char bank, unsigned char ppu_hi)
_pc_far_screen:
    bit PPU_STATUS
    sta PPU_ADDR
    lda #$00
    sta PPU_ADDR
    jsr popa
    pha
    jsr popax
    sta ptr1
    stx ptr1+1
    pla
    jsr pc_far_map

@token:
    jsr @next
    tax
    beq @done
    bmi @pattern
@literal:
    jsr @next
    sta PPU_DATA
    dex
    bne @literal
    beq @token
@pattern:
    and #$7f
    sta tmp1
    inc tmp1
    jsr @next
    sta tmp2
    lda ptr1
    sta ptr2
    lda ptr1+1
    sta ptr2+1
    ldy #$00
@repeat:
    lda (ptr2),y
    sta PPU_DATA
    iny
    cpy tmp1
    bcc @more
    ldy #$00
@more:
    dec tmp2
    bne @repeat
    lda ptr1
    clc
    adc tmp1
    sta ptr1
    bcc @token
    inc ptr1+1
    bne @token
@done:
    jmp pc_far_home

@next:
    ldy #$00
    lda (ptr1),y
    inc ptr1
    bne @same
    inc ptr1+1
@same:
    rts
