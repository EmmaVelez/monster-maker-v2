"""
Slice the Monster Maker card art (Tabletop Simulator mod image folder) into
one web-friendly WebP image per card, written to game-core/src/data/CARD-ART/.

Source:
  C:/Users/Manny/Documents/My Games/Tabletop Simulator/Mods/Images/monster

The sheets are 3x3 / 3x2 scans of the physical cards. Character, monster and
labyrinth cards only exist on multi-card sheets, so each cell is cropped,
(resized / rotated) and saved under the uppercase card id used by game-core.
Treasure cards and the four special adventure cards exist as individual scans
and are converted directly. Card backs, enter/exit tiles and the cover art are
copied as table assets.

Usage:
  python tools/slice_art.py [--src <dir>] [--out <dir>]

Requires Pillow with WebP support. Re-run only when the source art changes.
"""
from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_SRC = Path(
    r"C:\Users\Manny\Documents\My Games\Tabletop Simulator\Mods\Images\monster"
)
DEFAULT_OUT = ROOT / "game-core" / "src" / "data" / "CARD-ART"

# Every file in the source folder, sorted the same way Python's sorted() does.
# The indices below are stable for this mod image folder.
S = sorted  # readability alias

# --- character sheets: (sheet file index, cols, rows, {cell: out_id}) --------
CHAR_SHEETS = [
    # Sheet 109 (file 44) - first character sheet, includes the Cleric art.
    (44, 3, 3, {
        0: "CH-TAMRON", 1: "CH-ZELDRAN", 2: "CH-JOAN",
        3: "CH-ARURU", 4: "CH-HATTATOS", 5: "CH-SHING",
        6: "CH-REJIK", 8: "CH-ZARUSAI",
    }),
    # Sheet 110 (file 45)
    (45, 3, 3, {
        0: "CH-ROLAND", 1: "CH-TARTUS", 2: "CH-ROCKMOCK",
        3: "CH-CHICHINA", 4: "CH-LUFIA", 5: "CH-IRENA",
        6: "CH-SIGIRD", 7: "CH-DIANE", 8: "CH-ELSAIS",
    }),
    # Sheet 107 (file 46)
    (46, 3, 3, {
        0: "CH-GOLBOWA", 1: "CH-VISHNAS", 2: "CH-BERTANIUS",
        3: "CH-CANAAN", 4: "CH-GANDAWULF", 5: "CH-NIMREM",
        6: "CH-ARJARUK", 7: "CH-LACUNA", 8: "CH-LORIENE",
    }),
    # Sheet 104 (file 47)
    (47, 3, 2, {
        0: "CH-HAHN", 1: "CH-MIKU", 2: "CH-BORGARD", 3: "CH-MIRIECE",
    }),
]

# --- monster sheets (landscape cards stored rotated in portrait cells) ------
MONSTER_SHEETS = [
    (40, 3, 3, {
        0: "MO-LIZARDMAN", 1: "MO-HELL-HOUND", 2: "MO-GIANT-RAT",
        3: "MO-OGRE", 4: "MO-DULLAHAN", 5: "MO-WYVERN",
        6: "MO-TROLL", 7: "MO-GARGOYLE", 8: "MO-MINOTAUR",
    }),
    (42, 3, 2, {
        0: "MO-CHIMERA", 1: "MO-COCKATRICE", 2: "MO-ZOMBIE",
        3: "MO-BLACK-MAGICIAN", 4: "MO-DRAGON",
    }),
    (43, 3, 2, {
        0: "MO-SLIME", 1: "MO-SKELETON", 2: "MO-KOBOLD",
        3: "MO-JACK-O-LANTERN", 4: "MO-GOBLIN", 5: "MO-GIANT-SPIDER",
    }),
]

# --- labyrinth sheet (file 48): only the four numbered Labyrinth cards ------
LABYRINTH_SHEET = (48, 3, 3, {0: "LAB-10", 2: "LAB-20", 3: "LAB-30", 4: "LAB-40"})

# --- individual scans: (source file index, out_id, target width) ------------
# Treasure cards, mapped by the TTS CustomDeck ids 120..144 (verified against
# the mod JSON and the printed English names).
TREASURE_SCANS = {
    120: "TR-HOLY-SWORD",
    121: "TR-PILE-OF-SILVER-COIN",
    122: "TR-BURNING-AXE",
    123: "TR-MOONLIGHT-DAGGER",
    124: "TR-ANCIENT-AMULET",
    125: "TR-DEMON-STATUE",
    126: "TR-EARTH-STAFF",
    127: "TR-GODDESS-STATUE",
    128: "TR-PILE-OF-GOLD-COIN",
    129: "TR-HOLY-GRAIL",
    130: "TR-BOOK-OF-CONTRAINDICATIONS",
    131: "TR-THUNDER-SPEAR",
    132: "TR-GOLDEN-STATUE",
    133: "TR-FROZEN-SWORD",
    134: "TR-PRINCESS",
    135: "TR-MITHRIL-ARMOUR",
    136: "TR-CROWN-OF-KINGS",
    137: "TR-ANCIENT-TEXTS",
    138: "TR-MYSTERIOUS-MAP",
    139: "TR-SUN-RING",
    140: "TR-ROYAL-TOMB-MAP",
    141: "TR-STATUE-OF-A-HERO",
    142: "TR-MITHRIL-SHIELD",
    143: "TR-MAGIC-GRIMOIRE",
    144: "TR-WIND-BOW",
}

# Special adventure cards + table assets (individual source files).
# Keys are the *source filename prefix* after "httpsiibbco"; values are output ids.
SPECIAL_SCANS = {
    "MC31bkcTREASUREROOM": "TREASURE-ROOM",
    "MhT913qALTERNATEPATH": "DIVERSION",
    "gZFm3FrTRAP": "TRAP",
    "XDRTtcDCLERIC": "CLERIC",
    "Cwpwt7cBACK": "BACK-TREASURE",
    "dDjpPcSREVERSEADVENTURECARD": "BACK-REVERSE",
    "Yt8qRyPCHART": "SHEET-SCORING",
    "0FrrFMtONYOURTURN": "HELP-TURN",
    "DWkC3JfENDGAME": "HELP-ENDGAME",
    "hLF82ZHBONUSTOKEN": "TOKEN-EXIT-BONUS",
}


def list_images(src: Path) -> list[str]:
    return sorted(
        f for f in os.listdir(src) if f.lower().endswith((".png", ".jpg", ".jpeg"))
    )


def cell_crop(
    im: Image.Image,
    cols: int,
    rows: int,
    cell: int,
    inset: tuple[float, float] = (0.006, 0.004),
) -> Image.Image:
    """Crop one card cell out of a cols x rows sheet, with a small inset so the
    grey scan background / neighbouring card edge never bleeds in."""
    w, h = im.size
    cw, ch = w / cols, h / rows
    r, c = divmod(cell, cols)
    inset_x = cw * inset[0]
    inset_y = ch * inset[1]
    box = (
        round(c * cw + inset_x),
        round(r * ch + inset_y),
        round((c + 1) * cw - inset_x),
        round((r + 1) * ch - inset_y),
    )
    return im.crop(box)


def save_webp(im: Image.Image, out_path: Path, width: int, quality: int = 84) -> None:
    if im.width > width:
        height = round(im.height * width / im.width)
        im = im.resize((width, height), Image.LANCZOS)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    im.save(out_path, "WEBP", quality=quality, method=6)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", type=Path, default=DEFAULT_SRC)
    ap.add_argument("--out", type=Path, default=DEFAULT_OUT)
    args = ap.parse_args()

    files = list_images(args.src)
    written: list[str] = []

    def src_file(index: int) -> Path:
        return args.src / files[index]

    # Character sheets
    for file_idx, cols, rows, cells in CHAR_SHEETS:
        sheet = Image.open(src_file(file_idx)).convert("RGB")
        for cell, out_id in cells.items():
            crop = cell_crop(sheet, cols, rows, cell)
            save_webp(crop, args.out / f"{out_id}.webp", 360, 82)
            written.append(out_id)

    # Monster sheets: the landscape cards are stored sideways in portrait
    # cells; rotate them counter-clockwise so the art is upright landscape.
    # The monster scans sit slightly looser in their cells, so trim a little
    # more of the grey scanner bed from the edges.
    for file_idx, cols, rows, cells in MONSTER_SHEETS:
        sheet = Image.open(src_file(file_idx)).convert("RGB")
        for cell, out_id in cells.items():
            crop = cell_crop(sheet, cols, rows, cell, (0.022, 0.016)).rotate(90, expand=True)
            save_webp(crop, args.out / f'{out_id}.webp', 440, 82)
            written.append(out_id)

    # Labyrinth cards from the labyrinth sheet
    file_idx, cols, rows, cells = LABYRINTH_SHEET
    sheet = Image.open(src_file(file_idx)).convert("RGB")
    for cell, out_id in cells.items():
        crop = cell_crop(sheet, cols, rows, cell)
        save_webp(crop, args.out / f"{out_id}.webp", 360, 82)
        written.append(out_id)

    # Individual treasure scans. The TTS CustomDeck URL codes map to the
    # "httpsiibbco<code>..." files; the codes are listed here explicitly so the
    # script does not need the mod JSON.
    treasure_codes = {
        120: "M88p9n9", 121: "pjwtddd", 122: "xSxqN1g", 123: "GFrVznm",
        124: "Fhy3nYL", 125: "TwrWfqp", 126: "vkrznv2", 127: "QHvM1c1",
        128: "LNfpY8d", 129: "Fmgnjq4", 130: "7r3Bdzs", 131: "qDvts6k",
        132: "p3rvdWf", 133: "mbNJy8n", 134: "P1Psfvc", 135: "F5XprS5",
        136: "w7bXpzf", 137: "4R5B9yJ", 138: "MN99Jj2", 139: "vzdqkkh",
        140: "PrKrmLB", 141: "vqCyZRB", 142: "hBt7XD0", 143: "yfmjqz1",
        144: "TYx8dSW",
    }
    lower = {f.lower(): f for f in files}
    for deck_id, code in treasure_codes.items():
        key = f"httpsiibbco{code}".lower()
        match = next((orig for low, orig in lower.items() if low.startswith(key)), None)
        if match is None:
            print(f"!! missing treasure scan for {deck_id} ({code})", file=sys.stderr)
            return 1
        im = Image.open(args.src / match).convert("RGB")
        save_webp(im, args.out / f"{TREASURE_SCANS[deck_id]}.webp", 360, 82)
        written.append(TREASURE_SCANS[deck_id])

    # Special scans by filename prefix
    for prefix, out_id in SPECIAL_SCANS.items():
        match = next((f for f in files if f.startswith("httpsiibbco" + prefix)), None)
        if match is None:
            print(f"!! missing scan {prefix}", file=sys.stderr)
            return 1
        im = Image.open(args.src / match).convert("RGB")
        target_w = 760 if out_id.startswith(("SHEET", "HELP")) else 360
        save_webp(im, args.out / f"{out_id}.webp", target_w, 80)
        written.append(out_id)

    # Adventure card back (file 41, the green "adventure card" back). Enter and
    # exit tiles + cover art use the Steam-hosted files by hash prefix.
    save_webp(Image.open(src_file(41)).convert("RGB"), args.out / "BACK-ADVENTURE.webp", 320, 82)
    written.append("BACK-ADVENTURE")
    tile_map = {
        "20824076687541836822F678": ("TILE-EXIT", 420),   # å¾©è·¯ (return path)
        "2082407668754184030E28D81": ("TILE-ENTER", 420),  # å¾€è·¯ (outward path)
        "2082407668758406226D857199": ("ART-LOGO", 600),   # logo strip
        "2097044910968994616D85E3": ("ART-COVER", 900),    # key illustration
    }
    for prefix, (out_id, target) in tile_map.items():
        match = next((f for f in files if prefix in f), None)
        if match is None:
            print(f"!! missing asset {prefix}", file=sys.stderr)
            continue
        im = Image.open(args.src / match).convert("RGB")
        save_webp(im, args.out / f"{out_id}.webp", target, 86)
        written.append(out_id)

    total = sum(p.stat().st_size for p in args.out.glob("*.webp"))
    print(f"wrote {len(written)} files, {total/1024:.0f} KB total -> {args.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())


