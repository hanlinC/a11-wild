#!/usr/bin/env python3
"""Builds the plate of an Engine v4 ad in code: a flat brand colour, clean cutouts of real product photos with a drawn contact
shadow, and the graphic parts of one winning format (a stat, a price, a table, callouts, a review card). No image model is called.

Owner, 06-12-2026: the first Engine v4 boards put real packs into generated rooms, on generated stone, beside generated plants.
The formats that win in the swipe library are flat graphics. This tool makes those, and nothing a model could invent.

A layout is a dict: template, variant ("a", "b" or "c"), the colours bg, ink and accent (RRGGBB), the font files, the product
cutouts, and the items of the template. Every place is a share of the picture, so a draft (1024x1280) and a final (1536x1920)
are the same layout at two sizes. The headline, the subline and the logo are not drawn here: type_set sets them afterwards in
the place this tool names, so they pass the same measures as the words of every other ad.

Geometry is a property of the layout, not something to inspect afterwards: every part has a box, and the tool stops when a box
crosses the margin, when two parts come closer than the least gap, or when words have too little contrast with their ground.
"""
import math
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

import headline
import product_lock

SS = 2  # the plate is drawn at twice its size and reduced, so rules, stars and pointers have smooth edges
MARGIN = 0.045  # every part stays this share of the width (sides) or the height (top, bottom) from the picture edge
GAP = 0.02  # the least space between two parts, x the picture height
MIN_LC = 45  # APCA lightness contrast every drawn word needs against its ground
CUT_FILL = 0.9  # a cutout that fills more of its photo than this is a scene, not a product on a plain backdrop
CUT_SOLID = 0.72  # the least share of its convex hull a cutout fills: a pack is solid; a collage with swooshes is not
LOGO_WIDTH = 0.24
LOGO = (0.045, 0.07)  # the logo's top and height, x the picture height: the same place on every layout
WORDS_TOP = 0.15

# template -> variant -> the place of the words (x0, y0, x1, y1), how they align, and where the logo's left edge stands (None: centred)
WORDS = {
    "product-hero": {"a": ((0.08, 0.15, 0.92, 0.36), "center", None), "b": ((0.07, 0.15, 0.93, 0.40), "left", 0.07), "c": ((0.08, 0.72, 0.92, 0.93), "center", None)},
    "editorial-headline": {"a": ((0.07, 0.15, 0.93, 0.52), "left", 0.07), "b": ((0.08, 0.15, 0.92, 0.48), "center", None), "c": ((0.07, 0.15, 0.93, 0.50), "left", 0.07)},
    "stat-frame": {"a": ((0.08, 0.15, 0.92, 0.32), "center", None), "b": ((0.08, 0.50, 0.92, 0.66), "center", None), "c": ((0.07, 0.15, 0.93, 0.32), "left", 0.07)},
    "offer-anchor": {"a": ((0.08, 0.15, 0.92, 0.32), "center", None), "b": ((0.07, 0.15, 0.52, 0.46), "left", 0.07), "c": ((0.08, 0.15, 0.92, 0.32), "center", None)},
    "us-vs-them": {"a": ((0.08, 0.15, 0.92, 0.30), "center", None), "b": ((0.07, 0.15, 0.93, 0.30), "left", 0.07), "c": ((0.08, 0.15, 0.92, 0.30), "center", None)},
    "annotated-callout": {"a": ((0.08, 0.15, 0.92, 0.38), "center", None), "b": ((0.07, 0.15, 0.93, 0.38), "left", 0.07), "c": ((0.08, 0.15, 0.92, 0.36), "center", None)},
    "social-proof": {"a": ((0.08, 0.15, 0.92, 0.31), "center", None), "b": ((0.08, 0.15, 0.92, 0.31), "center", None), "c": ((0.07, 0.15, 0.93, 0.31), "left", 0.07)},
}
TEMPLATES = tuple(WORDS)
MOST_PRODUCTS = {"offer-anchor": 3}


def rgb(text, name):
    text = str(text).lstrip("#")
    if len(text) != 6 or any(c not in "0123456789abcdefABCDEF" for c in text):
        sys.exit(f"{name} needs a colour as RRGGBB")
    return tuple(int(text[i:i + 2], 16) for i in (0, 2, 4))


def mix(a, b, t):
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))


def cut_piece(photo, alpha, box):
    """The real product as one RGBA piece, and a refusal when the photo cannot give a clean cutout."""
    with Image.open(photo, formats=product_lock.FORMATS) as picture:
        pack = picture.convert("RGB")
    mask = np.asarray(Image.open(alpha).convert("L").resize(pack.size)) > 128
    if not mask.any():
        sys.exit("no product was found in the photo")
    fill = float(mask.mean())
    if fill > CUT_FILL:
        sys.exit(f"this photo cannot give a clean cutout: the product fills {100 * fill:.0f}% of it, more than {100 * CUT_FILL:.0f}%, so it has no plain backdrop to remove (a scene, or a crop). "
                 "Use a saved pack photo on a plain backdrop, or ask the owner for one")
    import cv2
    points = cv2.findNonZero(mask.astype(np.uint8))
    hull = cv2.contourArea(cv2.convexHull(points))
    solid = float(mask.sum()) / max(1.0, hull)
    if solid < CUT_SOLID:
        sys.exit(f"this photo cannot give a clean cutout: the shape cut from it fills {100 * solid:.0f}% of its outline, under {100 * CUT_SOLID:.0f}%, so decoration or a second object is joined to the product "
                 "(a collage, a swoosh, a splash). Use a saved pack photo of the product alone on a plain backdrop, or ask the owner for one")
    piece = product_lock.product_piece(pack, [int(v) for v in box], alpha)
    piece.putalpha(clean_edge(piece.getchannel("A")))
    return piece


def clean_edge(alpha):
    """A cutout's own soft fringe (a baked shadow, a grey halo from the shop's backdrop) made into one clean edge: the half-clear
    band is cut at its middle, drawn in one pixel, and smoothed by one pixel, so the pack stands sharp on any colour."""
    hard = alpha.point(lambda v: 255 if v >= 160 else 0).filter(ImageFilter.MinFilter(3))
    return hard.filter(ImageFilter.GaussianBlur(0.8))


class Plate:
    def __init__(self, spec):
        size = spec.get("size") or [1024, 1280]
        self.w, self.h = int(size[0]), int(size[1])
        if abs(self.w * 5 - self.h * 4) > 4 or self.w < 400:
            sys.exit("the plate is a 4:5 picture, 400 px wide or more")
        self.W, self.H = self.w * SS, self.h * SS
        self.bg, self.ink, self.accent = rgb(spec.get("bg"), "bg"), rgb(spec.get("ink"), "ink"), rgb(spec.get("accent"), "accent")
        self.font, self.sub_font = spec["font"], spec.get("subFont") or spec["font"]
        self.wght, self.sub_wght = spec.get("wght"), spec.get("subWght")
        self.im = Image.new("RGB", (self.W, self.H), self.bg)
        self.draw = ImageDraw.Draw(self.im)
        self.solid = Image.new("L", (self.W, self.H), 0)  # where a pack stands, so a pointer can end on the pack itself
        self.parts = []  # (name, box in px, the part it stands on or None, bleed, group)
        self.group = None  # parts of one group (a price and the price before it) need no gap between them, only no overlap
        self.template = spec["template"]
        # The colour for anything that stands on the accent: the background colour or the ink, whichever reads better there.
        self.on = self.best(self.accent, self.bg, self.ink)
        # The accent as a colour of text on the background, when it reads there; the ink when it does not (a yellow on white).
        self.loud = self.accent if abs(headline.apca_lc(self.accent, self.bg)) >= MIN_LC + 5 else self.ink

    def quiet(self, colour, fill, share):
        """A softer tone of a text colour on a fill: mixed toward the fill, but never so far that it is hard to read."""
        while share > 0 and abs(headline.apca_lc(mix(colour, fill, share), fill)) < MIN_LC + 8:
            share -= 0.05
        return mix(colour, fill, max(share, 0))

    @staticmethod
    def best(fill, *colours):
        return max(colours, key=lambda colour: abs(headline.apca_lc(colour, fill)))

    # places are shares of the picture; boxes are px of the large plate
    def px(self, box):
        return (round(box[0] * self.W), round(box[1] * self.H), round(box[2] * self.W), round(box[3] * self.H))

    def part(self, name, box, parent=None, bleed=False):
        self.parts.append((name, tuple(box), parent, bleed, self.group))
        return box

    def panel(self, name, place, colour, radius=0.02, bleed=False, parent=None):
        box = self.px(place)
        self.draw.rounded_rectangle(box, radius=round(radius * self.H), fill=colour)
        return self.part(name, box, parent, bleed)

    def ground(self, box):
        return headline.backdrop_colour(self.im, box) or self.bg

    def text(self, name, place, text, colour, size, least=None, lines=2, align="left", valign="top", heavy=False, parent=None, caps=False, leading=1.16):
        """Sets words in a place at the largest size from `size` down to `least` (x the picture height) that fits. Returns the ink box."""
        text = " ".join(str(text).split())
        if caps:
            text = text.upper()
        bad = headline.non_latin(text)
        if bad:
            sys.exit(f"the words hold {bad!r}: the tool sets Latin script only")
        x0, y0, x1, y1 = self.px(place)
        path, wght = (self.font, self.wght) if heavy else (self.sub_font, self.sub_wght)
        size, least = size * self.H, (least or size * 0.6) * self.H
        while size >= least:
            font = headline.load_font(path, size, wght)
            wrapped = headline.wrap(self.draw, text.split(), font, x1 - x0)
            step = size * leading
            if wrapped and len(wrapped) <= lines and step * (len(wrapped) - 1) + size * 1.05 <= y1 - y0:
                if len(wrapped) == 2:
                    wrapped = headline.even(self.draw, text.split(), font, wrapped)
                break
            size *= 0.95
        else:
            sys.exit(f"\"{text}\" does not fit its place in the {self.template} layout ({name}), in {lines} line(s) at a size a phone can read: write it shorter")
        block = step * (len(wrapped) - 1) + size
        top = y0 if valign == "top" else y1 - block if valign == "bottom" else (y0 + y1 - block) / 2
        anchor, x = {"left": ("la", x0), "center": ("ma", (x0 + x1) / 2), "right": ("ra", x1)}[align]
        # A glyph can reach under its line (the g of 100g): the ink stays inside the place, so it keeps its gap to the next part.
        boxes = [self.draw.textbbox((x, top + i * step), line, font=font, anchor=anchor) for i, line in enumerate(wrapped)]
        low, high = max(box[3] for box in boxes), min(box[1] for box in boxes)
        top += y1 - low if low > y1 else y0 - high if high < y0 and valign == "top" else 0
        back = self.ground((x0, top, x1, top + block))
        lc = abs(headline.apca_lc(colour, back))
        if lc < MIN_LC:
            sys.exit(f"\"{text}\" is hard to read: {'%02X%02X%02X' % colour} on {'%02X%02X%02X' % back} gives APCA Lc {lc:.0f}, under {MIN_LC}. Choose bg, ink and accent from the brand's palette with more contrast")
        ink = None
        for i, line in enumerate(wrapped):
            at = (x, top + i * step)
            self.draw.text(at, line, font=font, fill=colour, anchor=anchor)
            b = self.draw.textbbox(at, line, font=font, anchor=anchor)
            ink = b if ink is None else (min(ink[0], b[0]), min(ink[1], b[1]), max(ink[2], b[2]), max(ink[3], b[3]))
        self.part(name, ink, parent)
        return ink, size

    def products(self, name, place, pieces, parent=None, between=0.03, middle=False):
        """Stands the cutouts in a row in a place: each as large as fits, on one base line, with a contact shadow under it.
        `middle` lifts a pack that is lower than its place to the middle of it, so no empty band is left over a squat pack."""
        x0, y0, x1, y1 = self.px(place)
        gap = between * self.W
        scale = min((y1 - y0) / max(p.height for p in pieces), (x1 - x0 - gap * (len(pieces) - 1)) / sum(p.width for p in pieces))
        if middle:
            y1 -= round((y1 - y0 - scale * max(p.height for p in pieces)) / 2)
        sized = [p.resize((max(1, round(p.width * scale)), max(1, round(p.height * scale))), Image.Resampling.LANCZOS) for p in pieces]
        width = sum(p.width for p in sized) + gap * (len(sized) - 1)
        x = (x0 + x1 - width) / 2
        ground = self.ground((x0, y1 - 4, x1, y1))
        # A shadow is darker than its ground. On a dark colour there is little room below it, so the ground under the pack is lit
        # first (a soft pool, as a studio floor under a key light), and the shadow is drawn to black on it.
        deep = sum(ground) / 765 < 0.35
        dark = (0, 0, 0) if deep else mix(ground, (0, 0, 0), 0.55)
        shadow = Image.new("L", (self.W, self.H), 0)
        sd = ImageDraw.Draw(shadow)
        spots = []
        for piece in sized:
            left, top = round(x), round(y1 - piece.height)
            spots.append((piece, left, top))
            # the contact shadow: a narrow dark line under the base, and a wide soft one round it
            sd.ellipse((left + piece.width * 0.04, y1 - piece.width * 0.035, left + piece.width * 0.96, y1 + piece.width * 0.035), fill=220 if deep else 150)
            x += piece.width + gap
        if deep:
            pool = Image.new("L", (self.W, self.H), 0)
            pd = ImageDraw.Draw(pool)
            for piece, left, _ in spots:
                pd.ellipse((left - piece.width * 0.12, y1 - piece.width * 0.14, left + piece.width * 1.12, y1 + piece.width * 0.14), fill=70)
            self.im.paste(Image.new("RGB", self.im.size, mix(ground, (255, 255, 255), 0.5)), (0, 0), pool.filter(ImageFilter.GaussianBlur(0.03 * self.H)))
        soft = shadow.filter(ImageFilter.GaussianBlur(0.012 * self.H))
        tight = shadow.filter(ImageFilter.GaussianBlur(0.003 * self.H)).point(lambda v: v * (0.95 if deep else 0.6))
        self.im.paste(Image.new("RGB", self.im.size, dark), (0, 0), Image.fromarray(np.maximum(np.asarray(soft), np.asarray(tight))))
        for piece, left, top in spots:
            self.im.paste(piece, (left, top), piece)
            self.solid.paste(piece.getchannel("A"), (left, top))
        self.draw = ImageDraw.Draw(self.im)
        box = (round((x0 + x1 - width) / 2), min(top for _, _, top in spots), round((x0 + x1 + width) / 2), y1)
        self.part(name, box, parent)
        return box

    def star(self, cx, cy, r, colour):
        points = []
        for i in range(10):
            angle = -math.pi / 2 + i * math.pi / 5
            radius = r if i % 2 == 0 else r * 0.42
            points.append((cx + radius * math.cos(angle), cy + radius * math.sin(angle)))
        self.draw.polygon(points, fill=colour)

    def stars(self, name, place, rating, colour, parent=None, align="left"):
        """Five stars, filled as far as the rating (0 to 5) reaches."""
        x0, y0, x1, y1 = self.px(place)
        r = (y1 - y0) / 2
        width = r * 2 * 5 + r * 0.5 * 4
        left = x0 if align == "left" else (x0 + x1 - width) / 2
        ground = self.ground((x0, y0, x1, y1))
        for i in range(5):
            self.star(left + r + i * r * 2.5, y0 + r, r, mix(ground, colour, 0.25))
        full = Image.new("RGB", self.im.size, ground)
        keep, self.draw = self.draw, ImageDraw.Draw(full)
        for i in range(5):
            self.star(left + r + i * r * 2.5, y0 + r, r, colour)
        self.draw = keep
        edge = round(left + width * max(0.0, min(1.0, rating / 5)))
        region = (round(left), y0, edge, y1)
        if region[2] > region[0]:
            self.im.paste(full.crop(region), region[:2])
        self.draw = ImageDraw.Draw(self.im)
        return self.part(name, (round(left), y0, round(left + width), y1), parent)

    def check(self):
        """The geometry gate: the margin, and the least gap between two parts."""
        mx, my, gap = MARGIN * self.W, MARGIN * self.H, GAP * self.H
        on = {name: parent for name, _, parent, _, _ in self.parts}

        def chain(name):
            found = []
            while on.get(name):
                name = on[name]
                found.append(name)
            return found

        for name, box, parent, bleed, _ in self.parts:
            if not bleed and (box[0] < mx - 1 or box[1] < my - 1 or box[2] > self.W - mx + 1 or box[3] > self.H - my + 1):
                sys.exit(f"the {name} crosses the margin of the {self.template} layout ({100 * MARGIN:.1f}% of each side): its text is too long or its product too wide for this variant")
        for i, (name, a, _, _, group) in enumerate(self.parts):
            mine = chain(name)
            for other, b, _, _, other_group in self.parts[i + 1:]:
                theirs = chain(other)
                if other in mine or name in theirs:
                    continue
                # parts that stand on one panel, or belong to one group, are spaced by their template: they need only not to overlap
                together = (group is not None and group == other_group) or bool(mine and theirs and mine[-1] == theirs[-1])
                need = 0 if together else gap
                apart = max(b[0] - a[2], a[0] - b[2], b[1] - a[3], a[1] - b[3])
                if apart < need - 1:
                    sys.exit(f"the {name} and the {other} are {100 * max(apart, 0) / self.H:.1f}% of the height apart, under the least gap of {100 * need / self.H:.0f}%: shorten the text, or use another variant")

    def save(self, out):
        self.check()
        self.im.resize((self.w, self.h), Image.Resampling.LANCZOS).save(out, quality=95, subsampling=0)


def need(items, name, most, what):
    value = items.get(name)
    if not isinstance(value, str) or not value.strip():
        sys.exit(f"the layout needs {name}: {what}")
    if len(value) > most:
        sys.exit(f"{name} has {len(value)} characters, and the most is {most}")
    return value.strip()


def rows_of(items, name, least, most, keys, what):
    rows = items.get(name)
    if not isinstance(rows, list) or not least <= len(rows) <= most or any(not isinstance(row, dict) for row in rows):
        sys.exit(f"the layout needs {name}: {least} to {most} {what}")
    return [{key: need(row, key, limit, f"each of {name} has it") for key, limit in keys.items()} for row in rows]


def product_hero(p, v, pieces, items):
    place = {"a": (0.2, 0.42, 0.8, 0.93), "b": (0.36, 0.46, 0.94, 0.93), "c": (0.2, 0.15, 0.8, 0.66)}[v]
    p.products("product", place, pieces)


def editorial_headline(p, v, pieces, items):
    if v == "c":
        # the words keep the whole width; the pack stands on a floor of the accent colour, half above it
        p.panel("colour field", (0, 0.78, 1, 1), p.accent, radius=0, bleed=True)
        p.products("product", (0.52, 0.55, 0.93, 0.93), pieces, parent="colour field")
        if items.get("kicker"):
            p.text("kicker", (0.07, 0.83, 0.48, 0.95), need(items, "kicker", 60, ""), p.on, 0.028, lines=2, valign="middle", parent="colour field")
        return
    p.products("product", {"a": (0.58, 0.6, 0.93, 0.93), "b": (0.3, 0.56, 0.7, 0.93)}[v], pieces)
    if v == "a":
        x0, y0, x1, _ = p.px((0.07, 0.6, 0.19, 0))
        p.draw.rectangle((x0, y0, x1, y0 + round(0.006 * p.H)), fill=p.accent)
        p.part("rule", (x0, y0, x1, y0 + round(0.006 * p.H)))
        if items.get("kicker"):
            p.text("kicker", (0.07, 0.64, 0.5, 0.93), need(items, "kicker", 60, ""), p.ink, 0.028, lines=3)


def stat_frame(p, v, pieces, items):
    stat, label = need(items, "stat", 12, "the one number of the ad, with its unit, as a saved fact holds it"), need(items, "label", 60, "what the number is, in a few words")
    if v == "a":
        p.text("stat", (0.07, 0.38, 0.56, 0.62), stat, p.loud, 0.2, 0.09, lines=1, heavy=True, valign="bottom")
        p.text("label", (0.07, 0.65, 0.54, 0.8), label, p.ink, 0.034, lines=3)
        p.products("product", (0.6, 0.4, 0.93, 0.93), pieces)
    elif v == "b":
        p.text("stat", (0.08, 0.15, 0.92, 0.37), stat, p.loud, 0.2, 0.09, lines=1, heavy=True, align="center", valign="bottom")
        p.text("label", (0.15, 0.395, 0.85, 0.46), label, p.ink, 0.03, lines=2, align="center")
        p.products("product", (0.3, 0.72, 0.7, 0.95), pieces)
    else:
        p.panel("card", (0.07, 0.4, 0.55, 0.93), p.accent)
        p.text("stat", (0.11, 0.45, 0.51, 0.68), stat, p.on, 0.16, 0.07, lines=1, heavy=True, valign="bottom", parent="card")
        p.text("label", (0.11, 0.72, 0.51, 0.89), label, p.on, 0.032, lines=3, parent="card")
        p.products("product", (0.6, 0.42, 0.93, 0.93), pieces)


def price_block(p, place, items, colour, struck, align, parent=None):
    """The price, large; and the price before it, smaller, with a line through it."""
    price = need(items, "price", 14, "the price the buyer pays, as a saved fact holds it")
    x0, y0, x1, y1 = place
    was = items.get("was")
    p.group = "price"
    if not was:
        p.text("price", place, price, colour, 0.085, 0.05, lines=1, heavy=True, align=align, valign="center", parent=parent)
        p.group = None
        return
    was = need(items, "was", 14, "")
    share = 0.36
    if align == "center":
        left, right = (x0, y0, x0 + (x1 - x0) * share - 0.02, y1), (x0 + (x1 - x0) * share, y0, x1, y1)
        ink, _ = p.text("was", left, was, struck, 0.045, 0.03, lines=1, align="right", valign="center", parent=parent)
        p.text("price", right, price, colour, 0.085, 0.05, lines=1, heavy=True, valign="center", parent=parent)
    else:
        ink, _ = p.text("was", (x0, y0, x1, y0 + (y1 - y0) * 0.3), was, struck, 0.04, 0.028, lines=1, valign="center", parent=parent)
        p.text("price", (x0, y0 + (y1 - y0) * 0.36, x1, y1), price, colour, 0.085, 0.05, lines=1, heavy=True, valign="center", parent=parent)
    mid = (ink[1] + ink[3]) / 2 + 0.002 * p.H
    p.draw.line((ink[0] - 0.006 * p.W, mid, ink[2] + 0.006 * p.W, mid), fill=struck, width=max(2, round(0.004 * p.H)))
    p.group = None


def pill(p, place, text, fill, colour, align, parent=None):
    x0, y0, x1, y1 = p.px(place)
    size = 0.024 * p.H
    while True:
        font = headline.load_font(p.sub_font, size, p.sub_wght)
        width = p.draw.textlength(text, font=font) + 0.06 * p.W
        if width <= x1 - x0 or size < 0.018 * p.H:
            break
        size *= 0.95
    if width > x1 - x0:
        sys.exit(f"\"{text}\" does not fit the note of the offer: write it in 30 characters or fewer")
    left = x0 if align == "left" else (x0 + x1 - width) / 2
    box = (round(left), y0, round(left + width), y1)
    p.draw.rounded_rectangle(box, radius=(y1 - y0) // 2, fill=fill)
    p.part("note", box, parent)
    lc = abs(headline.apca_lc(colour, fill))
    if lc < MIN_LC:
        sys.exit(f"the note is hard to read: {'%02X%02X%02X' % colour} on {'%02X%02X%02X' % fill} gives APCA Lc {lc:.0f}, under {MIN_LC}. Choose colours of more contrast")
    p.draw.text(((box[0] + box[2]) / 2, (y0 + y1) / 2), text, font=font, fill=colour, anchor="mm")


def offer_anchor(p, v, pieces, items):
    note = need(items, "note", 34, "") if items.get("note") else None
    soft = p.quiet(p.ink, p.bg, 0.25)
    if v == "a":
        p.products("products", (0.1, 0.38, 0.9, 0.72), pieces)
        price_block(p, (0.14, 0.765, 0.86, 0.865), items, p.ink, soft, "center")
        if note:
            pill(p, (0.14, 0.89, 0.86, 0.945), note, p.accent, p.on, "center")
    elif v == "b":
        price_block(p, (0.07, 0.52, 0.5, 0.72), items, p.ink, soft, "left")
        if note:
            pill(p, (0.07, 0.76, 0.52, 0.815), note, p.accent, p.on, "left")
        # Beside the price a row of three would be small: the packs of a bundle stand one above the other, each at a size that reads.
        top, bottom, between = 0.22, 0.9, 0.035
        each = (bottom - top - between * (len(pieces) - 1)) / len(pieces)
        for i, piece in enumerate(pieces):
            y = top + i * (each + between)
            p.products(f"product {i + 1}" if len(pieces) > 1 else "products", (0.555, y, 0.94, y + each), [piece])
    else:
        p.products("products", (0.12, 0.37, 0.88, 0.69), pieces)
        p.panel("offer band", (0, 0.74, 1, 1), p.accent, radius=0, bleed=True)
        price_block(p, (0.14, 0.775, 0.86, 0.875), items, p.on, p.quiet(p.on, p.accent, 0.15), "center", parent="offer band")
        if note:
            pill(p, (0.14, 0.895, 0.86, 0.95), note, p.on, p.best(p.on, p.accent, p.bg, p.ink), "center", parent="offer band")


def mark(p, cx, cy, r, yes, colour):
    w = max(3, round(r * 0.34))
    if yes:
        p.draw.line((cx - r * 0.8, cy, cx - r * 0.2, cy + r * 0.6, cx + r * 0.85, cy - r * 0.65), fill=colour, width=w, joint="curve")
    else:
        p.draw.line((cx - r * 0.6, cy - r * 0.6, cx + r * 0.6, cy + r * 0.6), fill=colour, width=w)
        p.draw.line((cx - r * 0.6, cy + r * 0.6, cx + r * 0.6, cy - r * 0.6), fill=colour, width=w)


def us_vs_them(p, v, pieces, items):
    ours, theirs = need(items, "ours", 26, "the head of the brand's column"), need(items, "theirs", 26, "the head of the other column, a kind of product and never a named rival")
    rows = rows_of(items, "rows", 3, 4, {"ours": 34, "theirs": 34}, "rows, each with ours and theirs from saved facts")
    soft = p.quiet(p.ink, mix(p.bg, p.ink, 0.07), 0.4)
    if v == "c":
        p.group = "cards"
        p.panel("our card", (0.07, 0.35, 0.49, 0.94), p.accent)
        p.panel("their card", (0.51, 0.35, 0.93, 0.94), mix(p.bg, p.ink, 0.07))
        p.group = None
        p.products("product", (0.2, 0.375, 0.36, 0.5), pieces, parent="our card")
        p.text("our head", (0.1, 0.515, 0.46, 0.57), ours, p.on, 0.03, lines=1, heavy=True, align="center", parent="our card")
        p.text("their head", (0.54, 0.43, 0.9, 0.57), theirs, p.ink, 0.03, lines=2, heavy=True, align="center", valign="bottom", parent="their card")
        step = (0.92 - 0.6) / len(rows)
        for i, row in enumerate(rows):
            y = 0.6 + i * step
            p.text(f"our row {i + 1}", (0.1, y, 0.46, y + step - 0.012), row["ours"], p.on, 0.025, 0.018, lines=2, align="center", valign="center", parent="our card")
            p.text(f"their row {i + 1}", (0.54, y, 0.9, y + step - 0.012), row["theirs"], soft, 0.025, 0.018, lines=2, align="center", valign="center", parent="their card")
        return
    table = (0.07, 0.35, 0.93, 0.72) if v == "a" else (0.42, 0.36, 0.93, 0.93)
    x0, y0, x1, y1 = table
    mid = (x0 + x1) / 2
    p.part("table", p.px(table))
    p.panel("our column", (x0, y0, mid - 0.008, y1), p.accent, parent="table")
    head = 0.07
    p.text("our head", (x0 + 0.02, y0 + 0.012, mid - 0.028, y0 + head), ours, p.on, 0.028, lines=2, heavy=True, valign="center", parent="our column")
    p.text("their head", (mid + 0.02, y0 + 0.012, x1 - 0.01, y0 + head), theirs, p.ink, 0.028, lines=2, heavy=True, valign="center", parent="table")
    step = (y1 - y0 - head - 0.012) / len(rows)
    for i, row in enumerate(rows):
        y = y0 + head + i * step
        line = p.px((mid + 0.02, y, x1, y))
        p.draw.line((line[0], line[1], line[2], line[1]), fill=mix(p.bg, p.ink, 0.18), width=max(2, round(0.0016 * p.H)))
        for side, left, right, colour, yes in (("our", x0, mid - 0.008, p.on, True), ("their", mid, x1, soft, False)):
            cx, cy = p.px((left + 0.04, y + step / 2, 0, 0))[:2]
            mark(p, cx, cy, 0.011 * p.H, yes, colour)
            p.text(f"{side} row {i + 1}", (left + 0.075, y + 0.008, right - 0.015, y + step - 0.008), row["ours" if yes else "theirs"], colour, 0.025, 0.017, lines=2 if v == "a" else 3, valign="center",
                   parent="our column" if yes else "table")
    p.products("product", (0.36, 0.76, 0.64, 0.95) if v == "a" else (0.07, 0.42, 0.38, 0.93), pieces)


def pointer(p, cy, x_from, box):
    """A line from a callout to the pack: it ends on the pack itself, with a dot a little inside its edge at that height."""
    y0, y1 = box[1] + 0.06 * (box[3] - box[1]), box[3] - 0.06 * (box[3] - box[1])
    cy = min(max(cy, y0), y1)
    row = np.flatnonzero(np.asarray(p.solid)[round(cy), box[0]:box[2]] > 128)
    left = x_from < (box[0] + box[2]) / 2
    edge = box[0] + (row[0] if left else row[-1]) if len(row) else (box[0] if left else box[2])
    x_to = edge + (0.022 if left else -0.022) * p.W
    width, r = max(2, round(0.0024 * p.H)), 0.008 * p.H
    p.draw.line((x_from, cy, x_to, cy), fill=p.accent, width=width)
    # a ring of the background colour keeps the dot clear on a pack of any colour
    p.draw.ellipse((x_to - r * 1.5, cy - r * 1.5, x_to + r * 1.5, cy + r * 1.5), fill=p.bg)
    p.draw.ellipse((x_to - r, cy - r, x_to + r, cy + r), fill=p.accent)


def annotated_callout(p, v, pieces, items):
    notes = rows_of(items, "callouts", 3, 4, {"text": 44}, "callouts, each a saved fact about the product in a few words")
    if v == "c":
        # the pack alone under the words, and the callouts under it as short columns, each under a rule of the accent
        p.products("product", (0.22, 0.4, 0.78, 0.7), pieces, middle=True)
        across = 2 if len(notes) == 4 else len(notes)
        gap = 0.04
        col = (0.86 - gap * (across - 1)) / across
        for i, note in enumerate(notes):
            x, y = 0.07 + (i % across) * (col + gap), (0.745 if len(notes) == 4 else 0.79) + (i // across) * 0.1
            x0, y0, x1, _ = p.px((x + col / 2 - 0.03, y, x + col / 2 + 0.03, 0))
            p.draw.rectangle((x0, y0, x1, y0 + round(0.005 * p.H)), fill=p.loud)
            p.text(f"callout {i + 1}", (x, y + 0.024, x + col, y + (0.095 if len(notes) == 4 else 0.15)), note["text"], p.ink, 0.03, 0.021, lines=2 if len(notes) == 4 else 3, align="center")
        return
    if v == "b":
        box = p.products("product", (0.07, 0.44, 0.55, 0.93), pieces, middle=True)
        sides = [[], notes]
    else:
        box = p.products("product", (0.3, 0.44, 0.7, 0.93), pieces, middle=True)
        sides = [notes[0::2], notes[1::2]]
    top, height = box[1] / p.H, (box[3] - box[1]) / p.H
    for s, group in enumerate(sides):
        if not group:
            continue
        # the callouts stand beside the pack, spread over its own height, so each line meets the pack
        step = max(height / len(group), 0.1)
        start = top + (height - step * len(group)) / 2
        for i, note in enumerate(group):
            y = start + i * step
            if v == "b":
                place, size, least, align = (0.64, y + 0.008, 0.94, y + step - 0.008), 0.032, 0.022, "left"
            else:
                place, size, least, align = ((0.05, y + 0.008, 0.26, y + step - 0.008), 0.028, 0.02, "right") if s == 0 else ((0.74, y + 0.008, 0.95, y + step - 0.008), 0.028, 0.02, "left")
            ink, _ = p.text(f"callout {s + 1}-{i + 1}", place, note["text"], p.ink, size, least, lines=3, valign="center", align=align)
            pointer(p, (ink[1] + ink[3]) / 2, ink[0] - 0.014 * p.W if align == "left" else ink[2] + 0.014 * p.W, box)


def social_proof(p, v, pieces, items):
    quote, by = need(items, "quote", 150, "a buyer's own words, exactly as a saved fact quotes them"), need(items, "by", 40, "who said it, as the fact names them")
    rating = items.get("rating")
    score = None
    if rating:
        rating = need(items, "rating", 5, "")
        try:
            score = float(rating)
        except ValueError:
            sys.exit("rating is a number from 0 to 5, as a saved fact holds it")
        if not 0 <= score <= 5:
            sys.exit("rating is a number from 0 to 5, as a saved fact holds it")
    count = need(items, "count", 30, "") if items.get("count") else None
    said = f"\u201c{quote}\u201d"
    if v == "a" or v == "c":
        card = (0.07, 0.37, 0.6, 0.9) if v == "a" else (0.07, 0.37, 0.93, 0.66)
        fill, colour = (mix(p.bg, p.ink, 0.07), p.ink) if v == "a" else (p.accent, p.on)
        p.panel("card", card, fill)
        x0, y0, x1, y1 = card
        y = y0 + 0.035
        if score is not None:
            p.stars("stars", (x0 + 0.04, y, x1 - 0.04, y + 0.03), score, p.accent if v == "a" else p.on, parent="card")
            p.text("rating", (x0 + 0.04 + 0.25, y - 0.004, x1 - 0.03, y + 0.036), f"{rating}{' · ' + count if count else ''}", colour, 0.024, 0.016, lines=1, valign="center", parent="card")
            y += 0.055
        p.text("quote", (x0 + 0.04, y, x1 - 0.04, y1 - 0.075), said, colour, 0.04 if v == "a" else 0.036, 0.02, lines=7 if v == "a" else 4, heavy=False, parent="card")
        p.text("by", (x0 + 0.04, y1 - 0.06, x1 - 0.04, y1 - 0.025), by, colour, 0.024, 0.018, lines=1, heavy=True, parent="card")
        p.products("product", (0.66, 0.42, 0.93, 0.9) if v == "a" else (0.34, 0.7, 0.66, 0.95), pieces)
    else:
        y = 0.37
        if score is not None:
            p.group = "rating"
            p.stars("stars", (0.2, y, 0.8, y + 0.04), score, p.accent, align="center")
            p.text("rating", (0.2, y + 0.055, 0.8, y + 0.09), f"{rating}{' · ' + count if count else ''}", p.ink, 0.024, lines=1, align="center")
            p.group = None
            y += 0.115
        p.text("quote", (0.1, y, 0.9, 0.635), said, p.ink, 0.04, 0.022, lines=4, align="center")
        p.text("by", (0.1, 0.645, 0.9, 0.68), by, p.ink, 0.024, lines=1, heavy=True, align="center")
        p.products("product", (0.34, 0.72, 0.66, 0.95), pieces)


def words_place(template, variant, ink):
    """Where type_set puts the words and the logo on this layout. The studio uses it as it is: an agent does not choose the place."""
    area, align, logo_x = WORDS[template][variant]
    return {"area": list(area), "align": align, "colour": ink.upper(), "logoTop": LOGO[0], "logoWidth": LOGO_WIDTH, "logoHeight": LOGO[1], **({} if logo_x is None else {"logoX": logo_x})}


BUILD = {"product-hero": product_hero, "editorial-headline": editorial_headline, "stat-frame": stat_frame, "offer-anchor": offer_anchor, "us-vs-them": us_vs_them,
         "annotated-callout": annotated_callout, "social-proof": social_proof}


def build(spec, out):
    """Builds the plate and returns the line the agent reads: where type_set puts the words and the logo."""
    template, variant = spec.get("template"), spec.get("variant")
    if template not in BUILD:
        sys.exit(f"template is one of: {', '.join(TEMPLATES)}")
    if variant not in WORDS[template]:
        sys.exit("variant is a, b or c: the three drafts of an idea are the three variants of its template")
    products = spec.get("products") or []
    most = MOST_PRODUCTS.get(template, 1)
    if not 1 <= len(products) <= most:
        sys.exit(f"the {template} layout shows {'1 to ' + str(most) + ' products' if most > 1 else 'one product'}")
    items = spec.get("items") if isinstance(spec.get("items"), dict) else {}
    plate = Plate(spec)
    pieces = [cut_piece(product["photo"], product["alpha"], product["box"]) for product in products]
    area, align, logo_x = WORDS[template][variant]
    BUILD[template](plate, variant, pieces, items)
    plate.part("place of the words", plate.px(area))
    width = LOGO_WIDTH
    left = logo_x if logo_x is not None else (1 - width) / 2
    plate.part("place of the logo", plate.px((left, LOGO[0], left + width, LOGO[0] + LOGO[1])))
    plate.save(out)
    colour = "%02X%02X%02X" % plate.ink
    line = (f"{out}: {template} {variant} at {plate.w} x {plate.h}. Set the words with type_set in area {area[0]},{area[1]},{area[2]},{area[3]}, align {align}, colour {colour}; "
            f"the logo at logoTop {LOGO[0]}, logoWidth {width}{'' if logo_x is None else f', logoX {logo_x}'}")
    print(line)
    return line
