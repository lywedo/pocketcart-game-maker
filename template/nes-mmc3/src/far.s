; Copyright (c) 2026 lywedo. GNU General Public License, version 3 only; see LICENSE.
;
; Reads the data banks: draws a packed screen (tools/pack-screen.mjs describes the format), copies bytes to memory.

.export _pc_far_screen, _pc_far_copy, pc_far_move
.import pc_far_map, pc_far_home, popa, popax
.importzp ptr1, ptr2, ptr3, tmp1, tmp2, tmp3

PPU_STATUS = $2002
PPU_ADDR   = $2006
PPU_DATA   = $2007

.segment "CODE"

; void __fastcall__ pc_far_copy(void *to, const void *from, unsigned int count, unsigned char bank)
_pc_far_copy:
    sta tmp3
    jsr popax
    sta ptr3
    stx ptr3+1
    jsr popax
    sta ptr1
    stx ptr1+1
    jsr popax
    sta ptr2
    stx ptr2+1
    lda tmp3
    jmp pc_far_move

.segment "FIXED"

; The same for assembly: A = bank, ptr1 = from, ptr2 = to, ptr3 = count. Changes A, X, Y, ptr1 and ptr2.
pc_far_move:
    jsr pc_far_map
    ldy #$00
    ldx ptr3+1
    beq @rest
@page:
    lda (ptr1),y
    sta (ptr2),y
    iny
    bne @page
    inc ptr1+1
    inc ptr2+1
    dex
    bne @page
@rest:
    ldx ptr3
    beq @done
@byte:
    lda (ptr1),y
    sta (ptr2),y
    iny
    dex
    bne @byte
@done:
    jmp pc_far_home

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
@count:
    sbc #$9f
    tax
    jsr @next
@up:
    sta PPU_DATA
    clc
    adc #$01
    dex
    bne @up
    beq @token
@pattern:
    cmp #$a0
    bcs @count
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
