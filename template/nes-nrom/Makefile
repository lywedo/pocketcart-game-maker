# Copyright (c) 2026 lywedo. GNU General Public License, version 3 only; see LICENSE.
#
# make                builds build/$(GAME).nes
# make GAME=my-game   picks the ROM's file name
# make clean          removes build/
# make art            redraws the template's own tile sheets (assets/*.png)

# Set with := so that only the command line can change them, never a stray environment variable.
GAME   := pocketcart-template
BUILD  := build
CC65   := cc65
CA65   := ca65
LD65   := ld65
PYTHON := python3

# Sorted so the link order, and so the ROM, never depends on the file system.
C_SRC  := $(sort $(wildcard src/*.c))
S_SRC  := $(sort $(wildcard src/*.s))
OBJ    := $(patsubst src/%.s,$(BUILD)/%.o,$(S_SRC)) $(patsubst src/%.c,$(BUILD)/%.o,$(C_SRC))
ROM    := $(BUILD)/$(GAME).nes

.PHONY: all clean art
.SECONDARY:

all: $(ROM)

$(ROM): $(OBJ) cfg/nrom128.cfg Makefile
	$(LD65) -C cfg/nrom128.cfg -m $(BUILD)/$(GAME).map -Ln $(BUILD)/$(GAME).lbl -o $@ $(OBJ) nes.lib

$(BUILD)/%.c.s: src/%.c $(wildcard src/*.h) | $(BUILD)
	$(CC65) -t nes -Oirs -o $@ $<

$(BUILD)/%.o: $(BUILD)/%.c.s
	$(CA65) -t nes -o $@ $<

$(BUILD)/%.o: src/%.s | $(BUILD)
	$(CA65) -t nes --bin-include-dir $(BUILD) -o $@ $<

$(BUILD)/chr.o: $(BUILD)/bg.chr $(BUILD)/sprites.chr

$(BUILD)/%.chr: assets/%.png tools/png2chr.py tools/pngio.py | $(BUILD)
	$(PYTHON) tools/png2chr.py $< $@

$(BUILD):
	mkdir -p $(BUILD)

art:
	$(PYTHON) tools/make_art.py

clean:
	rm -rf $(BUILD)
