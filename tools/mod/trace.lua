-- Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.
-- Runs in Mesen. trace.mjs puts OUT, PLAN, the watch lists, MODES, EVENT_LIMIT and hold() in front of this file.

local mem = emu.memType
local frame, index, left = 0, 1, PLAN[1][1]
local events, capped, stopped = 0, false, false
local found, order, layout, shots = {}, {}, {}, {}

local function peek(address)
  return emu.read(address & 0xFFFF, mem.nesDebug)
end

local function word(address)
  return peek(address) | peek(address + 1) << 8
end

local function target(mode, at, x, y)
  if mode == "zp" then return peek(at)
  elseif mode == "zpx" then return (peek(at) + x) & 0xFF
  elseif mode == "zpy" then return (peek(at) + y) & 0xFF
  elseif mode == "abs" then return word(at)
  elseif mode == "abx" then return (word(at) + x) & 0xFFFF
  elseif mode == "aby" then return (word(at) + y) & 0xFFFF
  elseif mode == "izx" then
    local p = (peek(at) + x) & 0xFF
    return peek(p) | peek((p + 1) & 0xFF) << 8
  else
    local p = peek(at)
    return ((peek(p) | peek((p + 1) & 0xFF) << 8) + y) & 0xFFFF
  end
end

-- The program counter has already moved past the instruction when its memory access is reported.
local function instruction(after, address, x, y)
  for length = 2, 3 do
    local start = after - length
    local m = MODES[peek(start)]
    if m and m[1] == length then
      local t = target(m[2], start + 1, x, y)
      if t == address or (t < 0x2000 and address < 0x2000 and t & 0x7FF == address & 0x7FF) then return start end
    end
  end
  return nil
end

local function prg(address)
  local at = emu.convertAddress(address, mem.nesMemory, emu.cpuType.nes)
  if at and at.memType == mem.nesPrgRom then return at.address end
  return -1
end

local function note(kind, group, address, value)
  if capped or stopped then return end
  local s = emu.getState()
  local after = s["cpu.pc"]
  local start = instruction(after, address, s["cpu.x"], s["cpu.y"])
  -- The CPU fetching its own instruction bytes also counts as a read of the ROM.
  local running = kind == "rom" and not start and after - address >= 0 and after - address <= 3
  if not running then
    events = events + 1
    if events > EVENT_LIMIT then
      capped = true
      return
    end
  end
  local key = kind .. group .. ":" .. (running and "run" or start or -after)
  if kind ~= "rom" then key = key .. ":" .. address end
  local r = found[key]
  if not r then
    r = { kind = kind, group = group, pc = running and -2 or start or -1, after = after, offset = start and prg(start) or -1,
      count = 0, first = frame, low = value, high = value, from = address, to = address, samples = {} }
    if kind == "rom" then
      r.fromOffset = prg(address)
      r.toOffset = r.fromOffset
    end
    found[key] = r
    order[#order + 1] = r
  end
  r.count = r.count + 1
  r.last = frame
  if value < r.low then r.low = value end
  if value > r.high then r.high = value end
  if address < r.from then
    r.from = address
    if kind == "rom" then r.fromOffset = prg(address) end
  end
  if address > r.to then
    r.to = address
    if kind == "rom" then r.toOffset = prg(address) end
  end
  if #r.samples < 8 then r.samples[#r.samples + 1] = { frame, address, value } end
end

local function save(name, data)
  local f = assert(io.open(OUT .. name, "wb"))
  f:write(data)
  f:close()
end

local function give_up(problem)
  stopped = true
  pcall(save, "error.txt", tostring(problem))
  emu.stop(3)
end

local function watch(list, kind, how, where)
  for i, span in ipairs(list) do
    emu.addMemoryCallback(function(address, value)
      local ok, problem = pcall(note, kind, i, address, value)
      if not ok and not stopped then give_up(problem) end
    end, how, span[1], span[2], emu.cpuType.nes, where)
  end
end
watch(WRITES, "write", emu.callbackType.write, mem.nesInternalRam)
watch(READS, "read", emu.callbackType.read, mem.nesInternalRam)
watch(ROM_READS, "rom", emu.callbackType.read, mem.nesPrgRom)

emu.addEventCallback(function()
  local row = PLAN[index]
  if not hold(row and row[2] or 0, row and row[3] or 0) and not stopped then give_up("Mesen did not take the button presses") end
end, emu.eventType.inputPolled)

local function bytes(where, first, last)
  local parts = {}
  for a = first, last do parts[#parts + 1] = string.char(emu.read(a, where)) end
  return table.concat(parts)
end

local function json(v)
  local kind = type(v)
  if kind == "string" then return '"' .. v .. '"' end
  if kind ~= "table" then return tostring(v) end
  local parts = {}
  if #v > 0 or next(v) == nil then
    for i = 1, #v do parts[i] = json(v[i]) end
    return "[" .. table.concat(parts, ",") .. "]"
  end
  for k, x in pairs(v) do parts[#parts + 1] = '"' .. k .. '":' .. json(x) end
  return "{" .. table.concat(parts, ",") .. "}"
end

local function shot(name)
  save(name .. ".png", emu.takeScreenshot())
  save(name .. ".bin", bytes(mem.nesPpuDebug, 0x2000, 0x2FFF) .. bytes(mem.nesPaletteRam, 0, 31) .. bytes(mem.nesSpriteRam, 0, 255) .. bytes(mem.nesPpuDebug, 0, 0x1FFF))
  local s = emu.getState()
  shots[#shots + 1] = { name = name, frame = frame, background = s["ppu.control.backgroundPatternAddr"], sprites = s["ppu.control.spritePatternAddr"],
    tall = s["ppu.control.largeSprites"], scroll = s["ppu.tmpVideoRamAddr"], fine = s["ppu.xScroll"],
    backgroundOn = s["ppu.mask.backgroundEnabled"], spritesOn = s["ppu.mask.spritesEnabled"] }
end

local function finish()
  stopped = true
  local cdl = emu.getCdlData(mem.nesPrgRom)
  local f = assert(io.open(OUT .. "cdl.bin", "wb"))
  local chunk = {}
  for i = 0, emu.getMemorySize(mem.nesPrgRom) - 1 do
    chunk[#chunk + 1] = string.char(cdl[i])
    if #chunk == 4096 then
      f:write(table.concat(chunk))
      chunk = {}
    end
  end
  f:write(table.concat(chunk))
  f:close()
  local pages = {}
  for key, count in pairs(layout) do
    local page, at = key:match("(%d+):(%d+)")
    pages[#pages + 1] = { tonumber(page), tonumber(at), count }
  end
  save("trace.json", json({ frames = frame, events = events, capped = capped, layout = pages, shots = shots, found = order }))
  emu.stop(0)
end

local function step()
  frame = frame + 1
  for page = 8, 15 do
    local at = prg(page << 12)
    if at >= 0 then
      local key = page .. ":" .. at
      layout[key] = (layout[key] or 0) + 1
    end
  end
  left = left - 1
  if left > 0 then return end
  if PLAN[index][4] then shot(PLAN[index][4]) end
  index = index + 1
  if PLAN[index] then
    left = PLAN[index][1]
    return
  end
  finish()
end

emu.addEventCallback(function()
  if stopped then return end
  local ok, problem = pcall(step)
  if not ok then give_up(problem) end
end, emu.eventType.endFrame)
