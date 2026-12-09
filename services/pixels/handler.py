"""The pixel tools as one AWS Lambda function.

The API sends one job: a tool name, the keys of the pictures it reads (the API looked them up; an agent never types a
key), the key the new picture goes to, and the key of the result. The function reads and writes the picture store and
nothing else: it has no table, no provider key and calls no other service. It always writes a result, so a job that
failed says why.

  event  = {"jobId", "batchId", "tool", "input": {...}, "resultKey", "outKey"?}
  result = {"ok": true, "tool", "line", "passed"?, "imageKey"?, "type"?} or {"ok": false, "tool", "error"}
"""
import contextlib
import io
import json
import os
import re
import sys
import tempfile
import types

import numpy as np
from PIL import Image, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import box_print  # noqa: E402
import cap_check  # noqa: E402
import detail_merge  # noqa: E402
import exposure  # noqa: E402
import food_crop  # noqa: E402
import food_grade  # noqa: E402
import graphic_layout  # noqa: E402
import headline  # noqa: E402
import label_transfer  # noqa: E402
import lock_measure  # noqa: E402
import pack_check  # noqa: E402
import paper_clean  # noqa: E402
import patch_merge  # noqa: E402
import photo_finish  # noqa: E402
import pick_check  # noqa: E402
import print_patch  # noqa: E402
import product_lock  # noqa: E402
import shape_fix  # noqa: E402
import tone_match  # noqa: E402

# A picture over this many pixels is refused before it is decoded (a final is 1536 x 1920, under 3 million).
Image.MAX_IMAGE_PIXELS = 40_000_000
MAX_BYTES = 12_000_000
FORMATS = ["JPEG", "PNG", "WEBP"]
# A font file: TrueType, OpenType, WOFF or WOFF2, told by its first bytes.
FONT_MAGIC = (b"\x00\x01\x00\x00", b"true", b"OTTO", b"wOFF", b"wOF2")
MAX_FONT_BYTES = 5_000_000


class Refused(Exception):
    """The job cannot run as asked. The message goes back to the agent."""


def read_prefix_ok(key):
    return isinstance(key, str) and ".." not in key and key.startswith(("brands/", "products/", "batches/"))


class S3Store:
    def __init__(self, bucket):
        import boto3

        self.bucket = bucket
        self.s3 = boto3.client("s3")

    def get(self, key, path):
        head = self.s3.head_object(Bucket=self.bucket, Key=key)
        if head["ContentLength"] > MAX_BYTES:
            raise Refused("A picture is over 12 MB.")
        self.s3.download_file(self.bucket, key, path)

    def put(self, key, path, content_type):
        self.s3.upload_file(path, self.bucket, key, ExtraArgs={"ContentType": content_type})

    def put_json(self, key, value):
        self.s3.put_object(Bucket=self.bucket, Key=key, Body=json.dumps(value).encode(), ContentType="application/json")


def run(fn, *args):
    """Runs one tool. Gives (what it returned, what it printed); a sys.exit with words is a refusal."""
    out = io.StringIO()
    try:
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(io.StringIO()):
            code = fn(*args)
    except SystemExit as stop:
        if isinstance(stop.code, str):
            raise Refused(stop.code) from None
        code = stop.code
    return code, out.getvalue().strip()


def four_by_five(path, what):
    with Image.open(path, formats=FORMATS) as picture:
        width, height = picture.size
    if abs(width * 5 - height * 4) > 4:
        raise Refused(f"{what} is {width} x {height}: the studio makes 4:5 pictures only.")
    return width, height


def numbers(value, count, name, whole=True):
    ok = isinstance(value, list) and len(value) == count and all(isinstance(v, (int, float)) and not isinstance(v, bool) for v in value)
    if not ok or (whole and any(int(v) != v for v in value)):
        raise Refused(f"{name} needs {count} {'whole ' if whole else ''}numbers.")
    return ",".join(str(int(v)) if whole else repr(float(v)) for v in value)


def colour(value, name):
    text = str(value).lstrip("#")
    if len(text) != 6 or any(c not in "0123456789abcdefABCDEF" for c in text):
        raise Refused(f"{name} needs a colour as RRGGBB.")
    return text


class Job:
    def __init__(self, store, event, folder):
        self.store, self.event, self.folder = store, event, folder
        self.input = event.get("input") or {}
        self.count = 0

    def fetch(self, name):
        key = self.input.get(name)
        if not read_prefix_ok(key):
            raise Refused(f"The job names no picture for {name}.")
        self.count += 1
        path = os.path.join(self.folder, f"in{self.count}{os.path.splitext(key)[1].lower() or '.jpg'}")
        self.store.get(key, path)
        with Image.open(path, formats=FORMATS) as picture:  # refuses any other file type, and a picture that is too large
            picture.load()
        return path

    def font(self, name):
        """A font file of the brand. It is opened here once, so a file that is no font is refused before a tool reads it."""
        key = self.input.get(name)
        if not read_prefix_ok(key) or "/fonts/" not in key:
            raise Refused("The job names no font file.")
        self.count += 1
        path = os.path.join(self.folder, f"font{self.count}{os.path.splitext(key)[1].lower()}")
        self.store.get(key, path)
        with open(path, "rb") as file:
            head = file.read(4)
        if os.path.getsize(path) > MAX_FONT_BYTES or not head.startswith(FONT_MAGIC):
            raise Refused("The font file is not a TrueType, OpenType, WOFF or WOFF2 font.")
        try:
            ImageFont.truetype(path, 40)
        except OSError:
            raise Refused("The font file cannot be read.") from None
        return path

    def cut(self, path, options=None, box=None):
        """The silhouette mask of a real photo, and the product's box in it.

        A photo with its own transparency gives the mask; any other needs a plain backdrop, which `cutout` removes.
        """
        self.count += 1
        mask_path = os.path.join(self.folder, f"mask{self.count}.png")
        with Image.open(path, formats=FORMATS) as picture:
            alpha = np.asarray(picture.convert("RGBA").getchannel("A")) if "A" in picture.getbands() or "transparency" in picture.info else None
        if alpha is not None and alpha.min() <= 128:
            Image.fromarray(alpha, "L").save(mask_path)
        else:
            options = options or {}
            run(product_lock.cutout, types.SimpleNamespace(
                packshot=path, out=mask_path,
                dark_max=int(options.get("darkMax", 48)), light_sat=float(options.get("lightSat", 0.17)), light_min=int(options.get("lightMin", 150)),
                open=int(options.get("open", 3)), smooth=float(options.get("smooth", 0)), erode=int(options.get("erode", 1)), outline=float(options.get("outline", 12)),
                edges=str(options.get("edges", "top,bottom,left,right")),
            ))
        if box is not None:
            box = numbers(box, 4, "box")
        else:
            ys, xs = np.where(np.asarray(Image.open(mask_path)) > 128)
            if len(xs) == 0:
                raise Refused("No product was found in the photo.")
            box = f"{xs.min()},{ys.min()},{xs.max() + 1},{ys.max() + 1}"
        return mask_path, box

    def pack(self):
        """The packshot, its silhouette mask and the product's box in it."""
        path = self.fetch("packKey")
        mask_path, box = self.cut(path, self.input.get("cutout"), self.input.get("box"))
        return path, mask_path, box

    def plan(self, pack=None, mask=None):
        """The layout plan as a file. A product of the plan is the pack photo, or another real photo of the product that the API named
        (`photoKey`: a cake slice of each flavour, a real prop); never a file an agent typed. With `vary`, each pack of a row gets its
        own arrangement of the real food, so the row does not show the same kernels again and again."""
        plan = self.input.get("plan")
        if not isinstance(plan, dict):
            raise Refused("The job has no layout plan.")
        products = plan.get("products") or []
        if any(isinstance(product, dict) and ("photo" in product or "alpha" in product) for product in products):
            raise Refused("A plan product cannot name its own file here: it is the pack photo, or a saved photo of the product by its name.")
        plan = {**plan, "products": [dict(product) if isinstance(product, dict) else product for product in products]}
        own = [product for product in plan["products"] if isinstance(product, dict) and "photoKey" in product]
        if len(own) > 12:
            raise Refused("A plan takes 12 products with their own photo or fewer.")
        fetched = {}
        for product in own:
            key = product.pop("photoKey")
            cache_key = (key, json.dumps(product.get("cutout"), sort_keys=True))
            if cache_key not in fetched:
                self.input["_photo"] = key
                photo = self.fetch("_photo")
                fetched[cache_key] = (photo, *self.cut(photo, product.get("cutout")))
            photo, alpha, box = fetched[cache_key]
            product.pop("cutout", None)
            product.update(photo=os.path.basename(photo), alpha=os.path.basename(alpha))
            product.setdefault("box", [int(v) for v in box.split(",")])
        vary = self.input.get("vary")
        rest = [product for product in plan["products"] if isinstance(product, dict) and "photo" not in product]
        if vary is not None and pack is not None and len(rest) > 1:
            if not isinstance(vary, dict) or not isinstance(vary.get("regions"), list) or not 1 <= len(vary["regions"]) <= 6:
                raise Refused("vary needs 1 to 6 food regions of the pack photo.")
            prefix = os.path.join(self.folder, "vary")
            run(product_lock.vary_food, types.SimpleNamespace(
                packshot=pack, region=[numbers(region, 4, "region") for region in vary["regions"]], count=len(rest), seed=int(vary.get("seed", 7)), extra_src=None,
                edge=int(vary.get("edge", 34)), overlap=int(vary.get("overlap", 18)), feather=int(vary.get("feather", 7)),
                strip_min=int(vary.get("stripMin", 90)), strip_max=int(vary.get("stripMax", 125)), out_prefix=prefix,
            ))
            for number, product in enumerate(rest, start=1):  # copy 1 is the photo unchanged
                product.update(photo=f"vary{number}.jpg", alpha=os.path.basename(mask))
        path = os.path.join(self.folder, "plan.json")
        with open(path, "w") as file:
            json.dump(plan, file)
        return path

    def out(self, ext="jpg"):
        return os.path.join(self.folder, f"out.{ext}")


def skeleton(job):
    out = job.out()
    if job.input.get("packKey") is None:
        # A product with no pack (a cake, a dish): every item of the plan is a saved real photo of the product.
        plan = job.input.get("plan")
        products = plan.get("products") if isinstance(plan, dict) else None
        if not products or any(not isinstance(product, dict) or "photoKey" not in product for product in products):
            raise Refused("With no pack photo, each item of the plan names a saved real photo of the product.")
        _, line = run(product_lock.layout, types.SimpleNamespace(packshot=None, box=None, alpha=None, plan=job.plan(), out=out))
        four_by_five(out, "The skeleton")
        return {"line": line}, out
    pack, mask, box = job.pack()
    if job.input.get("plan") is not None:
        _, line = run(product_lock.layout, types.SimpleNamespace(packshot=pack, box=box, alpha=mask, plan=job.plan(pack, mask), out=out))
    else:
        size = job.input.get("size", [1024, 1280])
        _, line = run(product_lock.skeleton, types.SimpleNamespace(
            packshot=pack, box=box, alpha=mask, size=numbers(size, 2, "size"), bg="#" + colour(job.input.get("bg"), "bg"),
            jar_height=float(job.input.get("height", 0.5)), cx=float(job.input.get("cx", 0.5)), base=float(job.input.get("base", 0.9)),
            count=int(job.input.get("count", 1)), gap=float(job.input.get("gap", 0.18)), out=out,
        ))
    four_by_five(out, "The skeleton")
    return {"line": line, "box": [int(v) for v in box.split(",")]}, out


def reprint(job):
    pack, mask, box = job.pack()
    render = job.fetch("renderKey")
    four_by_five(render, "The render")
    out = job.out()
    _, line = run(product_lock.reprint, types.SimpleNamespace(
        packshot=pack, box=box, alpha=mask, face=numbers(job.input.get("face"), 4, "face"), plan=job.plan(), render=render, out=out, debug=None,
        min_score=float(job.input.get("minScore", 0.8)), search_scale=0.08, search_rot=1.5, search_px=70, light_px=14,
    ))
    return {"line": line}, out


def swap(job):
    pack, mask, box = job.pack()
    scene = job.fetch("renderKey")
    four_by_five(scene, "The picture")
    out = job.out()
    lower = bool(job.input.get("lowerOnly"))
    _, line = run(product_lock.swap, types.SimpleNamespace(
        packshot=pack, box=box, alpha=None if lower else mask, scene=scene, old=numbers(job.input.get("old"), 4, "old"),
        scale=job.input.get("scale"), cx=job.input.get("cx"), lower_only=lower, band_top=job.input.get("bandTop"), out=out,
    ))
    return {"line": line}, out


def measured(code, line):
    """A check script returns 0 for a pass and 1 for a fail. Anything else is no measurement."""
    if code not in (0, 1):
        raise Refused("The check could not measure that picture.")
    return {"line": line, "passed": code == 0}, None


def _box_mask(mask_path, box_str, out_path):
    """Crop a packshot mask to `box` for pack_check, padded with a 1px black rim.

    On each side of `box`, keep pixels in the 4px skeleton/swap PAD margin only when that side has
    cutout separation (not solid opaque fill) and belongs to a foreground region already inside `box`.
    This retains genuine pack edges from skeleton/swap while excluding both detached props and uncut
    opaque studio backdrops outside `box`.
    """
    x0, y0, x1, y1 = (int(v) for v in box_str.split(","))
    pad = product_lock.PAD
    with Image.open(mask_path) as m:
        w, h = m.size
        if not (0 <= x0 < x1 <= w and 0 <= y0 < y1 <= h):
            raise Refused("box must lie inside the pack photo.")
        grey = m.convert("L")
        px0, py0, px1, py1 = max(0, x0 - pad), max(0, y0 - pad), min(w, x1 + pad), min(h, y1 + pad)
        ex0, ey0, ex1, ey1 = max(0, x0 - pad - 1), max(0, y0 - pad - 1), min(w, x1 + pad + 1), min(h, y1 + pad + 1)
        ext = np.asarray(grey.crop((ex0, ey0, ex1, ey1))) > 128
        ix0, iy0, ix1, iy1 = x0 - ex0, y0 - ey0, x1 - ex0, y1 - ey0
        # Keep only foreground regions that overlap the inner box, so detached props in or just outside PAD are excluded.
        import cv2
        _, labels = cv2.connectedComponents(ext.astype(np.uint8), connectivity=4)
        inside_labels = set(np.unique(labels[iy0:iy1, ix0:ix1])) - {0}
        if not inside_labels:
            raise Refused("No product was found inside box.")
        keep = np.isin(labels, list(inside_labels))
        # Clip a padded side back to the exact box only when connected foreground continues past PAD (or to the photo edge).
        top = iy0 if y0 > 0 and keep[0, ix0:ix1].mean() >= 0.9 else py0 - ey0
        bot = iy1 if y1 < h and keep[-1, ix0:ix1].mean() >= 0.9 else py1 - ey0
        left = ix0 if x0 > 0 and keep[iy0:iy1, 0].mean() >= 0.9 else px0 - ex0
        right = ix1 if x1 < w and keep[iy0:iy1, -1].mean() >= 0.9 else px1 - ex0
        out = keep[top:bot, left:right].astype(np.uint8) * 255
        cropped = Image.new("L", (out.shape[1] + 2, out.shape[0] + 2), 0)
        cropped.paste(Image.fromarray(out, "L"), (1, 1))
        cropped.save(out_path)
        return out_path


def _hint_base_y(hint, height, at_y):
    """Return the skeleton's planned pack base row (`base * height`) when valid and strictly below `at_y`.

    Used only as a fallback when an uncropped check hits a full-width tabletop bleed-in, cropping
    strictly at the base (zero extra tabletop rows, and no top/side clipping).
    """
    if not isinstance(hint, dict):
        return None
    base = hint.get("base")
    if not isinstance(base, (int, float)) or isinstance(base, bool):
        return None
    if not (0.05 <= base < 1.0):
        return None
    y1 = int(round(base * height))
    if not (at_y < y1 < height and y1 >= 16):
        return None
    return y1


def check_pack(job):
    _, mask, box = job.pack()
    if job.input.get("box") is not None:
        mask = _box_mask(mask, box, os.path.join(job.folder, "pack_mask_box.png"))
    render = job.fetch("renderKey")
    full_w, full_h = four_by_five(render, "The render")
    at = numbers(job.input.get("at"), 2, "at")
    sideways = bool(job.input.get("sideways"))
    tilted = bool(job.input.get("tilted"))
    bg = colour(job.input.get("bg"), "bg")
    tol = repr(float(job.input.get("tolerance", 0.02)))
    explicit_around = job.input.get("around") is not None
    if explicit_around:
        # A pack that stands on something: measure inside a box that ends at its base, so the thing below is not taken as pack.
        x0, y0, x1, y1 = (int(v) for v in numbers(job.input["around"], 4, "box").split(","))
        x, y = (int(v) for v in at.split(","))
        with Image.open(render) as picture:
            if not (0 <= x0 < x1 <= picture.width and 0 <= y0 < y1 <= picture.height and x0 <= x < x1 and y0 <= y < y1):
                raise Refused("box must lie inside the picture and hold the point `at`.")
            render = os.path.join(job.folder, "boxed.png")
            picture.convert("RGB").crop((x0, y0, x1, y1)).save(render)
        at = f"{x - x0},{y - y0}"

    def build_argv(render_path, at_str):
        argv = ["--render", render_path, "--at", at_str, "--bg", bg, "--packshot", mask]
        argv += ["--tolerance", tol, "--full-width", str(full_w), "--full-height", str(full_h)]
        if sideways:
            argv.append("--sideways")
        if tilted:
            argv.append("--tilted")
        return argv

    try:
        return measured(*run(pack_check.main, build_argv(render, at)))
    except Refused as err:
        if explicit_around or tilted or "bled across the full width" not in str(err):
            raise
        _, at_y = (int(v) for v in at.split(","))
        y1 = _hint_base_y(job.input.get("hint"), full_h, at_y)
        if y1 is None:
            raise
        boxed = os.path.join(job.folder, "boxed_base.png")
        with Image.open(render) as picture:
            picture.convert("RGB").crop((0, 0, full_w, y1)).save(boxed)
        return measured(*run(pack_check.main, build_argv(boxed, at)))


def check_cap(job):
    render = job.fetch("renderKey")
    four_by_five(render, "The render")
    split = job.input.get("split")
    if not isinstance(split, int) or isinstance(split, bool):
        raise Refused("split needs a whole number.")
    argv = ["--render", render, "--box", numbers(job.input.get("box"), 4, "box"), "--split", str(split)]
    argv += ["--tolerance", repr(float(job.input.get("tolerance", 0.01)))]
    return measured(*run(cap_check.main, argv))


def check_pick(job):
    draft = job.fetch("draftKey")
    four_by_five(draft, "The picked draft")
    render = job.fetch("renderKey")
    four_by_five(render, "The final")
    argv = ["--draft", draft, "--final", render]
    argv += ["--tolerance", repr(float(job.input.get("tolerance", 0.05)))]
    return measured(*run(pick_check.main, argv))


def finish(job):
    source = job.fetch("renderKey")
    four_by_five(source, "The picture")
    seed = job.input.get("seed")
    if not isinstance(seed, int) or isinstance(seed, bool):
        raise Refused("seed needs a whole number, so the same picture gets the same grain.")
    out = job.out()
    argv = ["--in", source, "--out", out, "--seed", str(seed), "--strength", repr(float(job.input.get("strength", 1.0)))]
    for box in job.input.get("sharp") or []:
        argv += ["--sharp", numbers(box, 4, "sharp", whole=False)]
    for value in job.input.get("keep") or []:
        argv += ["--keep", colour(value, "keep")]
    code, line = run(photo_finish.main, argv)
    if code not in (0, None):
        raise Refused(line or "The finish did not run.")
    return {"line": line}, out


def crop_food(job):
    render = job.fetch("renderKey")
    four_by_five(render, "The render")
    food = job.fetch("foodKey")
    out = job.out()
    box = [int(v) for v in numbers(job.input.get("box"), 4, "box").split(",")]
    line, _ = run(food_crop.side_by_side, render, box, food, out)
    return {"line": line}, out


def logo_png(job, path):
    """The brand logo as a PNG with a clear backdrop, which the type tool needs. A logo on a plain backdrop loses that backdrop;
    `logoColour` gives a one-colour version (a light logo for a dark picture)."""
    with Image.open(path, formats=FORMATS) as picture:
        logo = picture.convert("RGBA")
    pixels = np.asarray(logo).astype(float)
    if pixels[..., 3].min() > 128:  # no clear part: the backdrop is the colour of the corners
        corners = np.array([pixels[0, 0, :3], pixels[0, -1, :3], pixels[-1, 0, :3], pixels[-1, -1, :3]])
        if np.abs(corners - corners.mean(axis=0)).max() > 12:
            raise Refused("The saved logo has no clear backdrop and no plain one. Save a logo with a transparent or plain backdrop.")
        distance = np.sqrt(((pixels[..., :3] - corners.mean(axis=0)) ** 2).sum(axis=2))
        pixels[..., 3] = np.clip((distance - 18) / 60, 0, 1) * 255
    if job.input.get("logoColour") is not None:
        fill = colour(job.input["logoColour"], "logoColour")
        pixels[..., :3] = [int(fill[i:i + 2], 16) for i in (0, 2, 4)]
    out = os.path.join(job.folder, "logo.png")
    Image.fromarray(pixels.astype(np.uint8), "RGBA").save(out)
    return out


def fraction(value, name, low=0.0, high=1.0):
    if not isinstance(value, (int, float)) or isinstance(value, bool) or not low <= value <= high:
        raise Refused(f"{name} needs a number from {low} to {high}.")
    return repr(float(value))


def words(value, name, limit, needed=False):
    if not isinstance(value, str) or len(value) > limit or (needed and not value.strip()):
        raise Refused(f"{name} needs {'words' if needed else 'text'} of {limit} characters or fewer.")
    return value


# The script names its own command-line flags. A client of the studio sets the tool's fields, and two limits it cannot set at all.
TYPE_FIELDS = {
    "--min-logo-gap": "the least gap",
    "--min-margin": "the least margin",
    "--min-clear": "the least clear space",
    "--clear-below": "the clear band",
    "--min-head": "minHead",
    "--product-top": "productTop",
    "--logo-width": "logoWidth",
    "--logo-top": "logoTop",
    "--logo-x": "logoX",
    "--footnote-align": "footnoteAlign",
    "--footnote-y": "footnoteY",
    "--accent-color": "accentColour",
    "--sub-ratio": "subRatio",
    "--color": "colour",
}


def tool_words(line):
    """A refusal of the headline script, in the words of the tool's fields."""
    for flag, field in TYPE_FIELDS.items():
        line = line.replace(flag, field)
    return re.sub(r"--([a-z]+)", r"\1", line)


def set_type(job):
    """The approved words and the real logo, set in the brand's own font. The words come from the API, which read them from the
    owner's approval: an agent cannot type them here."""
    source = job.fetch("renderKey")
    four_by_five(source, "The picture")
    out = job.out()
    given = job.input
    argv = ["--in", source, "--out", out, "--font", job.font("fontKey")]
    if given.get("subFontKey") is not None:
        argv += ["--sub-font", job.font("subFontKey")]
    argv += ["--headline", words(given.get("headline"), "headline", 200, needed=True), "--subline", words(given.get("subline", ""), "subline", 200)]
    argv += ["--area", numbers(given.get("area"), 4, "area", whole=False), "--color", colour(given.get("colour", "000000"), "colour")]
    for flag, name, choices in (("--align", "align", ("left", "right", "center")), ("--case", "case", ("asis", "upper")), ("--sub-case", "subCase", ("asis", "upper")), ("--footnote-align", "footnoteAlign", ("left", "right"))):
        if given.get(name) is not None:
            if given[name] not in choices:
                raise Refused(f"{name} is one of: {', '.join(choices)}.")
            argv += [flag, given[name]]
    for flag, name, low, high in (
        ("--wght", "weight", 100, 1000), ("--sub-wght", "subWeight", 100, 1000), ("--sub-ratio", "subRatio", 0.2, 1), ("--gap", "gap", 0, 2), ("--leading", "leading", 0.8, 2),
        ("--min-head", "minHead", 0, 0.5), ("--product-top", "productTop", 0.01, 1), ("--min-clear", "minClear", 0.03, 0.5), ("--clear-below", "clearBelow", 0.03, 0.5), ("--logo-width", "logoWidth", 0.02, 1),
        ("--logo-top", "logoTop", 0, 0.9), ("--logo-height", "logoHeight", 0.02, 0.5), ("--logo-x", "logoX", 0, 1), ("--footnote-size", "footnoteSize", 0.008, 0.05), ("--footnote-y", "footnoteY", 0.5, 0.99),
    ):
        if given.get(name) is not None:
            argv += [flag, fraction(given[name], name, low, high)]
    if given.get("accent"):
        argv += ["--accent", words(given["accent"], "accent", 120), "--accent-color", colour(given.get("accentColour"), "accentColour")]
    if given.get("footnote"):
        argv += ["--footnote", words(given["footnote"], "footnote", 200)]
    if given.get("logoKey") is not None:
        argv += ["--logo", logo_png(job, job.fetch("logoKey"))]
    try:
        code, line = run(headline.main, argv)
    except Refused as stop:
        raise Refused(tool_words(str(stop))) from None
    if code not in (0, None):
        raise Refused(line or "The words were not set.")
    return {"line": line}, out


def set_logo(job):
    """Places the brand's real logo on a v1 picture with no words. Optically centred unless logoX is given, with breathing space from the edges."""
    source = job.fetch("renderKey")
    four_by_five(source, "The picture")
    out = job.out()
    given = job.input
    logo_width = float(fraction(given.get("logoWidth", 0.25), "logoWidth", 0.02, 1.0))
    logo_top = float(fraction(given.get("logoTop", 0.045), "logoTop", 0.0, 0.9))
    logo_x = float(fraction(given["logoX"], "logoX", 0.0, 1.0)) if given.get("logoX") is not None else None
    margin = 0.04
    if logo_x is not None and logo_x + logo_width > 1.0:
        raise Refused("logoX + logoWidth must be 1 or less so the logo stays inside the picture.")
    logo_file = logo_png(job, job.fetch("logoKey"))
    with Image.open(source, formats=FORMATS) as base, Image.open(logo_file, formats=["PNG"]) as mark:
        im = base.convert("RGB")
        W, H = im.size
        logo = mark.convert("RGBA")
        if logo.getbbox():
            logo = logo.crop(logo.getbbox())
        lw = max(1, int(W * logo_width))
        logo = logo.resize((lw, max(1, round(logo.height * lw / logo.width))), Image.LANCZOS)
        ly = int(H * logo_top)
        lx = round(W / 2 - headline.body_centre(logo)) if logo_x is None else round(W * logo_x)
        if logo_top < margin or lx < margin * W or lx + logo.width > (1 - margin) * W or ly + logo.height > (1 - margin) * H:
            raise Refused(f"The logo is less than {int(margin * 100)}% from the picture edge: keep logoTop >= {margin} and the logo inside the margins.")
        im.paste(logo, (lx, ly), logo)
        im.save(out, quality=95)
    return {"line": f"logo {logo.width}x{logo.height}px at ({lx},{ly}), top {100 * ly / H:.1f}% bottom {100 * (ly + logo.height) / H:.1f}% of the height"}, out


def grade_food(job):
    """The food in a picture, moved toward the colour of a real close-up of the same food. Only colour moves: texture and shape stay."""
    source = job.fetch("renderKey")
    reference = job.fetch("foodKey")
    regions = job.input.get("regions")
    if not isinstance(regions, list) or not 1 <= len(regions) <= 8:
        raise Refused("regions needs 1 to 8 boxes where the food shows.")
    box = lambda value, name: tuple(int(v) for v in numbers(value, 4, name).split(","))  # noqa: E731
    strength = float(job.input.get("strength", 0.8))
    if not 0 <= strength <= 1:
        raise Refused("strength is from 0 to 1: a food colour is never pushed past the real photo.")
    backdrop = tuple(int(v) for v in numbers(job.input.get("refBg", [245, 230, 210]), 3, "refBg").split(","))
    out = job.out()
    try:
        with Image.open(source, formats=FORMATS) as picture, Image.open(reference, formats=FORMATS) as close_up:
            graded, (before, after) = food_grade.grade(
                picture, [box(region, "region") for region in regions], close_up, box(job.input.get("refBox"), "refBox"), strength,
                ref_bg=backdrop, dist=float(job.input.get("dist", 70)), sat_min=float(job.input.get("satMin", 0.28)),
            )
    except ValueError as error:
        raise Refused(str(error)) from None
    graded.save(out, quality=95)
    return {"line": f"Lab mean of the food {before.round(1).tolist()} -> {after.round(1).tolist()}"}, out


def relight(job):
    scene = job.fetch("renderKey")
    out = job.out()
    given = job.input
    _, line = run(product_lock.relight, types.SimpleNamespace(
        scene=scene, box=numbers(given.get("box"), 4, "box"), light=str(given.get("light")), floor=numbers(given.get("floor", [120, 80, 55]), 3, "floor"),
        shade=float(given.get("shade", 0.30)), edge=float(given.get("edge", 0.12)), bounce=float(given.get("bounce", 0.14)), bounce_zone=float(given.get("bounceZone", 0.22)),
        contact=float(given.get("contact", 0.55)), contact_blur=float(given.get("contactBlur", 9)), out=out,
    ))
    return {"line": line}, out


def print_box(job):
    """The print of a box, put back crisp from the real pack photo at the box's own angle."""
    pack = job.fetch("packKey")
    render = job.fetch("renderKey")
    four_by_five(render, "The picture")
    blocks = job.input.get("blocks")
    if not isinstance(blocks, list) or not 1 <= len(blocks) <= 12 or not all(isinstance(block, dict) for block in blocks):
        raise Refused("blocks needs 1 to 12 print blocks.")
    whole = lambda value, name: [int(v) for v in numbers(value, 4, name).split(",")]  # noqa: E731
    made = []
    for block in blocks:
        if "typeset" in block:
            raise Refused("A block is put back from the pack photo's own ink here. Leave typeset out, and use a larger pack photo when the print is too small to read.")
        entry = {"box": whole(block.get("box"), "A block's box")}
        for name in ("thr", "ink_rel", "xmin", "band"):
            if block.get(name) is not None:
                entry[name] = block[name]
        made.append(entry)
    out = job.out()
    _, line = run(box_print.run, {"packshot": pack, "face": whole(job.input.get("face"), "face"), "blocks": made}, render, out)
    return {"line": line}, out


def pad_pack(job):
    """The pack photo padded to 4:5, for the model to take the cap off at the photo's own camera angle."""
    pack = job.fetch("packKey")
    out = job.out()
    _, line = run(product_lock.pad45, types.SimpleNamespace(packshot=pack, out=out))
    return {"line": line}, out


def open_pack(job):
    """An open product: the model's open neck over the real photo, which stays real from the label's top band down."""
    padded = job.fetch("paddedKey")
    edit = job.fetch("renderKey")
    given = job.input
    real_from = given.get("realFrom")
    if not isinstance(real_from, int) or isinstance(real_from, bool):
        raise Refused("realFrom needs a whole number.")
    out = job.out()
    _, line = run(product_lock.open_source, types.SimpleNamespace(
        padded=padded, edit=edit, real_from=real_from, strip=numbers(given.get("strip"), 2, "strip"), repeat=int(given.get("repeat", 1)),
        neck=numbers(given["neck"], 3, "neck") if given.get("neck") is not None else None, neck_widen=float(given.get("neckWiden", 1.05)),
        cx=float(given["cx"]) if given.get("cx") is not None else None, out=out,
    ))
    return {"line": line}, out


def adjust_exposure(job):
    """Whole-picture exposure gain (or brightness measure against a picked draft), ported from a11-adgen exposure.py."""
    picture = job.fetch("renderKey")
    given = job.input
    argv = ["--in", picture]
    out = None
    if given.get("measure") is not None:
        ref = job.fetch("refKey")
        argv += [
            "--measure", numbers(given["measure"], 4, "measure"),
            "--ref", ref,
            "--ref-box", numbers(given["refBox"], 4, "refBox"),
        ]
    else:
        out = job.out()
        argv += ["--out", out, "--gain", str(float(given["gain"]))]
        if given.get("shoulder") is not None:
            argv += ["--shoulder", str(float(given["shoulder"]))]
    code, line = run(exposure.main, argv)
    if code not in (0, None):
        raise Refused(line or "Exposure adjustment could not complete.")
    if out is None:
        return {"line": line, "passed": True}, None
    return {"line": line}, out


def fix_shape(job):
    """Measures a front-on product's H/W drift against the packshot and corrects 1-8% drift in code (a11-adgen shape_fix.py)."""
    picture = job.fetch("renderKey")
    try:
        pack, mask, _ = job.pack()
    except Refused:
        pack, mask = job.fetch("packKey"), None
    given = job.input
    out = job.out()
    argv = [
        "--in", picture, "--out", out,
        "--body", colour(given.get("body"), "body"),
        "--at", numbers(given.get("at"), 2, "at"),
        "--packshot", pack,
        "--pack-at", numbers(given.get("packAt"), 2, "packAt"),
    ]
    if mask is not None:
        argv += ["--pack-mask", mask]
    if given.get("capH") is not None:
        argv += ["--cap-h", str(float(given["capH"]))]
    if given.get("tolerance") is not None:
        argv += ["--tolerance", str(float(given["tolerance"]))]
    if given.get("maxChange") is not None:
        argv += ["--max-change", str(float(given["maxChange"]))]
    code, line = run(shape_fix.main, argv)
    if code not in (0, None):
        raise Refused(line or "The product shape is still outside tolerance after shape_fix; re-render the picture.")
    return {"line": line}, out


def transfer_label(job):
    """Transfers sharp packshot ink onto a front-on product while keeping scene light (a11-adgen label_transfer.py)."""
    picture = job.fetch("renderKey")
    pack = job.fetch("packKey")
    given = job.input
    out = job.out()
    argv = [
        "--in", picture, "--out", out,
        "--body", colour(given.get("body"), "body"),
        "--at", numbers(given.get("at"), 2, "at"),
        "--packshot", pack,
        "--pack-at", numbers(given.get("packAt"), 2, "packAt"),
    ]
    if given.get("inset") is not None:
        argv += ["--inset", numbers(given["inset"], 4, "inset", whole=False)]
    if given.get("minScore") is not None:
        argv += ["--min-score", str(float(given["minScore"]))]
    if given.get("lightPrint"):
        argv.append("--light-print")
    code, line = run(label_transfer.main, argv)
    if code not in (0, None):
        raise Refused(line or "Label transfer could not align cleanly; re-render the picture.")
    return {"line": line}, out


def measure_lock(job):
    """Measures a render's four product sides against its product-lock skeleton (a11-adgen lock_measure.py)."""
    lock = job.fetch("lockKey")
    render = job.fetch("renderKey")
    given = job.input
    argv = ["--lock", lock, "--render", render]
    if given.get("maskKey") is not None:
        argv += ["--mask", job.fetch("maskKey")]
    elif given.get("blackKey") is not None and given.get("whiteKey") is not None:
        argv += ["--black", job.fetch("blackKey"), "--white", job.fetch("whiteKey")]
    else:
        raise Refused(
            "lock_measure needs maskKey, or both blackKey and whiteKey "
            "(render the same skeleton plan with bg='000000' and bg='FFFFFF' for an exact matte)."
        )
    if given.get("tol") is not None:
        argv += ["--tol", str(float(given["tol"]))]
    if given.get("band") is not None:
        argv += ["--band", str(float(given["band"]))]
    if given.get("search") is not None:
        argv += ["--search", str(float(given["search"]))]
    code, line = run(lock_measure.main, argv)
    if code not in (0, None):
        raise Refused(line or "The product changed size against its lock.")
    return {"line": line, "passed": True}, None


def patch_print(job):
    """Restores real small print, badges or seals from the skeleton onto the render (a11-adgen print_patch.py)."""
    skel = job.fetch("skeletonKey")
    render = job.fetch("renderKey")
    given = job.input
    mode = given.get("mode")
    if mode not in ("disc", "ink"):
        raise Refused("print_patch mode must be 'disc' or 'ink'.")
    out = job.out()
    argv = ["--skel", skel, "--render", render, "--out", out, "--mode", mode]
    if given.get("box") is not None:
        argv += ["--box", numbers(given["box"], 4, "box")]
    if given.get("maskKey") is not None:
        argv += ["--mask", job.fetch("maskKey")]
    if given.get("occluderKey") is not None:
        argv += ["--occluder", job.fetch("occluderKey")]
    if given.get("search") is not None:
        argv += ["--search", str(int(given["search"]))]
    code, line = run(print_patch.main, argv)
    if code not in (0, None):
        raise Refused(line or "print_patch could not restore the print cleanly.")
    return {"line": line}, out


def clean_paper(job):
    """Removes grey clouds and ink halos from matte pack faces while keeping card texture (a11-adgen paper_clean.py)."""
    render = job.fetch("renderKey")
    given = job.input
    if given.get("faceKey") is not None:
        face = job.fetch("faceKey")
    elif given.get("faceBox") is not None:
        x0, y0, x1, y1 = [int(v) for v in numbers(given["faceBox"], 4, "faceBox").split(",")]
        with Image.open(render, formats=FORMATS) as rim:
            W, H = rim.size
        if not (0 <= x0 < x1 <= W and 0 <= y0 < y1 <= H):
            raise Refused(f"faceBox is outside the render ({W}x{H}).")
        mask = np.zeros((H, W), dtype=np.uint8)
        mask[y0:y1, x0:x1] = 255
        face = os.path.join(job.folder, "face_box.png")
        Image.fromarray(mask, mode="L").save(face)
    else:
        raise Refused("paper_clean needs faceKey or faceBox.")
    mode = given.get("mode")
    if mode not in ("poly", "blocks"):
        raise Refused("paper_clean mode must be 'poly' or 'blocks'.")
    out = job.out()
    argv = ["--render", render, "--face", face, "--out", out, "--mode", mode]
    for b in given.get("boxes") or []:
        argv += ["--box", numbers(b, 4, "box")]
    for k in given.get("keeps") or []:
        argv += ["--keep", numbers(k, 4, "keep")]
    code, line = run(paper_clean.main, argv)
    if code not in (0, None):
        raise Refused(line or "paper_clean could not clean the face.")
    return {"line": line}, out


def merge_detail(job):
    """Keeps the picked draft's light and mood while taking fine detail from a high final (a11-adgen detail_merge.py)."""
    draft = job.fetch("draftKey")
    final = job.fetch("finalKey")
    given = job.input
    out = job.out()
    argv = ["--draft", draft, "--final", final, "--out", out]
    if given.get("sigma") is not None:
        argv += ["--sigma", str(float(given["sigma"]))]
    if given.get("draftOnlyKey") is not None:
        argv += ["--draft-only", job.fetch("draftOnlyKey")]
    code, line = run(detail_merge.main, argv)
    if code not in (0, None):
        raise Refused(line or "detail_merge could not merge the draft and final.")
    return {"line": line}, out


def merge_patch(job):
    """Keeps a real photo intact and merges only approved changed regions from a render (a11-adgen patch_merge.py)."""
    base = job.fetch("baseKey")
    render = job.fetch("renderKey")
    given = job.input
    out = job.out()
    argv = ["--base", base, "--render", render, "--out", out]
    for b in given.get("boxes") or []:
        argv += ["--box", numbers(b, 4, "box")]
    for e in given.get("ellipses") or []:
        argv += ["--ellipse", numbers(e, 4, "ellipse")]
    if given.get("feather") is not None:
        argv += ["--feather", str(float(given["feather"]))]
    if given.get("search") is not None:
        argv += ["--search", str(int(given["search"]))]
    if given.get("maxDiff") is not None:
        argv += ["--max-diff", str(float(given["maxDiff"]))]
    code, line = run(patch_merge.main, argv)
    if code not in (0, None):
        raise Refused(line or "patch_merge could not merge the patches.")
    return {"line": line}, out


def match_tone(job):
    """Matches a rendered region's colour to a real reference photo while keeping scene light (a11-adgen tone_match.py)."""
    render = job.fetch("renderKey")
    ref = job.fetch("refKey")
    given = job.input
    out = job.out()
    argv = ["--render", render, "--ref", ref, "--ref-box", numbers(given.get("refBox"), 4, "refBox"), "--out", out]
    if given.get("maskKey") is not None:
        argv += ["--mask", job.fetch("maskKey")]
    else:
        argv += ["--box", numbers(given.get("box"), 4, "box"), "--hue", numbers(given.get("hue"), 2, "hue")]
    code, line = run(tone_match.main, argv)
    if code not in (0, None):
        raise Refused(line or "tone_match could not match the region's colour.")
    return {"line": line}, out


def build_layout(job):
    """The plate of an Engine v4 ad, built in code from real cutouts on a flat brand colour. No image model is called."""
    given = job.input
    products = given.get("products")
    if given.get("composition") is not None and not products:
        products = []
    if not isinstance(products, list) or not (1 if given.get("composition") is None else 0) <= len(products) <= 3 or any(not isinstance(product, dict) for product in products):
        raise Refused("A layout shows one to three real photos of the product.")
    pieces, fetched = [], {}
    for product in products:
        key = product.get("photoKey")
        if key not in fetched:
            job.input["_photo"] = key
            photo = job.fetch("_photo")
            try:
                mask, box = job.cut(photo, product.get("cutout"))
            except Refused as stop:
                raise Refused(f"This photo cannot give a clean cutout ({str(stop).rstrip('.')}). Use a saved pack photo of the product alone on a plain backdrop, or ask the owner for one.") from None
            fetched[key] = {"photo": photo, "alpha": mask, "box": [int(v) for v in box.split(",")]}
        pieces.append(fetched[key])
    size = given.get("size", [1024, 1280])
    numbers(size, 2, "size")
    out = job.out()
    composition = given.get("composition")
    if composition is not None:
        spec = {
            "size": size, "bg": colour(given.get("bg"), "bg"), "ink": colour(given.get("ink"), "ink"), "accent": colour(given.get("accent"), "accent"),
            "font": job.font("fontKey"), "subFont": job.font("subFontKey") if given.get("subFontKey") is not None else None,
            "wght": given.get("weight"), "subWght": given.get("subWeight"), "products": pieces, "composition": composition,
        }
        made, _ = run(graphic_layout.compose, spec, out)
        four_by_five(out, "The layout")
        return {"line": made[0], "set": made[1]}, out
    spec = {
        "template": given.get("template"), "variant": given.get("variant"), "size": size,
        "bg": colour(given.get("bg"), "bg"), "ink": colour(given.get("ink"), "ink"), "accent": colour(given.get("accent"), "accent"),
        "font": job.font("fontKey"), "subFont": job.font("subFontKey") if given.get("subFontKey") is not None else None,
        "wght": given.get("weight"), "subWght": given.get("subWeight"), "products": pieces, "items": given.get("items") or {},
    }
    _, line = run(graphic_layout.build, spec, out)
    four_by_five(out, "The layout")
    return {"line": line, "set": graphic_layout.words_place(spec["template"], spec["variant"], spec["ink"])}, out


TOOLS = {
    "layout_build": build_layout,
    "skeleton": skeleton,
    "reprint": reprint,
    "swap": swap,
    "pack_check": check_pack,
    "cap_check": check_cap,
    "pick_check": check_pick,
    "photo_finish": finish,
    "photo_exposure": adjust_exposure,
    "shape_fix": fix_shape,
    "label_transfer": transfer_label,
    "lock_measure": measure_lock,
    "print_patch": patch_print,
    "paper_clean": clean_paper,
    "detail_merge": merge_detail,
    "patch_merge": merge_patch,
    "tone_match": match_tone,
    "food_crop": crop_food,
    "headline": set_type,
    "logo_set": set_logo,
    "food_grade": grade_food,
    "relight": relight,
    "box_print": print_box,
    "pack_pad": pad_pack,
    "pack_open": open_pack,
}


def work(event, store):
    tool = event.get("tool")
    result_key = event.get("resultKey")
    if not isinstance(result_key, str) or not result_key.startswith("jobs/") or ".." in result_key:
        raise ValueError("the job has no result key")
    try:
        if tool not in TOOLS:
            raise Refused(f"There is no pixel tool {tool}.")
        with tempfile.TemporaryDirectory() as folder:
            result, out = TOOLS[tool](Job(store, event, folder))
            result["line"] = result["line"].replace(folder + os.sep, "")
            if out is not None:
                out_key = event.get("outKey")
                if not isinstance(out_key, str) or not out_key.startswith(f"batches/{event.get('batchId')}/") or ".." in out_key:
                    raise ValueError("the job has no key for its picture")
                store.put(out_key, out, "image/jpeg")
                result = {**result, "imageKey": out_key, "type": "image/jpeg"}
        answer = {"ok": True, "tool": tool, **result}
    except Refused as refusal:
        answer = {"ok": False, "tool": tool, "error": str(refusal)[:600]}
    except Exception as error:  # the agent gets a plain line; the log gets the kind of error and never the picture
        print(json.dumps({"level": "error", "event": "pixel_job_failed", "tool": tool, "job": event.get("jobId"), "kind": type(error).__name__}))
        answer = {"ok": False, "tool": tool, "error": "The tool could not read or work on that picture."}
    store.put_json(result_key, answer)
    return answer


_store = None


def handler(event, _context):
    global _store
    if _store is None:
        _store = S3Store(os.environ["PICTURES_BUCKET"])
    answer = work(event, _store)
    print(json.dumps({"level": "info", "event": "pixel_job", "tool": answer.get("tool"), "job": event.get("jobId"), "ok": answer["ok"]}))
    return {"ok": answer["ok"]}
