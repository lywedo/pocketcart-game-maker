# Copyright (c) 2026 lywedo. GNU General Public License, version 3 only; see LICENSE.
"""Reads and writes palette PNG files with the standard library only."""

import struct
import zlib

SIGNATURE = b"\x89PNG\r\n\x1a\n"
INDEXED = 3


class PngError(Exception):
    pass


def _chunks(data):
    at = len(SIGNATURE)
    while at + 8 <= len(data):
        (length,) = struct.unpack(">I", data[at : at + 4])
        kind = data[at + 4 : at + 8]
        yield kind, data[at + 8 : at + 8 + length]
        at += 12 + length


def _paeth(a, b, c):
    p = a + b - c
    pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
    if pa <= pb and pa <= pc:
        return a
    return b if pb <= pc else c


def _unfilter(raw, stride, height):
    rows = []
    prev = bytearray(stride)
    at = 0
    for _ in range(height):
        kind = raw[at]
        line = bytearray(raw[at + 1 : at + 1 + stride])
        at += 1 + stride
        for i in range(stride):
            left = line[i - 1] if i else 0
            up = prev[i]
            corner = prev[i - 1] if i else 0
            if kind == 1:
                line[i] = (line[i] + left) & 0xFF
            elif kind == 2:
                line[i] = (line[i] + up) & 0xFF
            elif kind == 3:
                line[i] = (line[i] + (left + up) // 2) & 0xFF
            elif kind == 4:
                line[i] = (line[i] + _paeth(left, up, corner)) & 0xFF
            elif kind != 0:
                raise PngError(f"unknown row filter {kind}")
        rows.append(line)
        prev = line
    return rows


def read_indexed(path):
    """Returns (width, height, rows) where each row is a list of palette indices."""
    with open(path, "rb") as f:
        data = f.read()
    if not data.startswith(SIGNATURE):
        raise PngError(f"{path} is not a PNG file")
    header = None
    packed = b""
    for kind, body in _chunks(data):
        if kind == b"IHDR":
            header = struct.unpack(">IIBBBBB", body)
        elif kind == b"IDAT":
            packed += body
    if header is None:
        raise PngError(f"{path} has no header")
    width, height, depth, colour, _, _, interlace = header
    if colour != INDEXED:
        raise PngError(f"{path} must be saved as an indexed (palette) PNG, not true colour or greyscale")
    if interlace:
        raise PngError(f"{path} must not be interlaced")
    stride = (width * depth + 7) // 8
    rows = []
    for line in _unfilter(zlib.decompress(packed), stride, height):
        row = []
        for x in range(width):
            bit = x * depth
            row.append((line[bit // 8] >> (8 - depth - bit % 8)) & ((1 << depth) - 1))
        rows.append(row)
    return width, height, rows


def _chunk(kind, body):
    return struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body))


def write_indexed(path, rows, palette):
    """rows hold palette indices; palette is a list of (r, g, b)."""
    height = len(rows)
    width = len(rows[0])
    raw = b"".join(b"\x00" + bytes(row) for row in rows)
    plte = b"".join(bytes(c) for c in palette)
    with open(path, "wb") as f:
        f.write(SIGNATURE)
        f.write(_chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, INDEXED, 0, 0, 0)))
        f.write(_chunk(b"PLTE", plte))
        f.write(_chunk(b"IDAT", zlib.compress(raw, 9)))
        f.write(_chunk(b"IEND", b""))
