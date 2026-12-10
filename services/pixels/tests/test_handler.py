"""Tests for the Lambda handler: a store in memory, synthetic pictures, no network."""
import importlib.util
import io
import json
import os
import tempfile
import unittest
from unittest.mock import patch

import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("handler", os.path.join(HERE, "handler.py"))
handler = importlib.util.module_from_spec(spec)
spec.loader.exec_module(handler)
headline = handler.headline

STAGE = (232, 60, 40)


class MemoryStore:
    def __init__(self):
        self.files = {}

    def add(self, key, picture, fmt="PNG"):
        body = io.BytesIO()
        picture.save(body, format=fmt)
        self.files[key] = body.getvalue()

    def get(self, key, path):
        with open(path, "wb") as file:
            file.write(self.files[key])

    def put(self, key, path, content_type):
        with open(path, "rb") as file:
            self.files[key] = file.read()

    def put_json(self, key, value):
        self.files[key] = json.dumps(value).encode()

    def picture(self, key):
        return Image.open(io.BytesIO(self.files[key]))


def packshot(width=200, height=400):
    """A dark blue pack, 100 x 300, on a white backdrop."""
    a = np.full((height, width, 3), 255, np.uint8)
    a[50:350, 50:150] = (20, 40, 160)
    return Image.fromarray(a)


def render(pack_w, pack_h, size=(1024, 1280)):
    """A pack of the given size standing on a plain stage."""
    a = np.empty((size[1], size[0], 3), np.uint8)
    a[:] = STAGE
    x0, y0 = (size[0] - pack_w) // 2, 1100 - pack_h
    a[y0:1100, x0:x0 + pack_w] = (20, 40, 160)
    return Image.fromarray(a)


def bottle(shift):
    """A dark bottle on a light stage: a 200 px body with an 80 px cap, the cap `shift` px off centre."""
    a = np.full((1280, 1024, 3), 235, np.uint8)
    a[500:1000, 412:612] = 40
    a[400:500, 472 + shift:552 + shift] = 40
    return Image.fromarray(a)


class Handler(unittest.TestCase):
    def setUp(self):
        self.store = MemoryStore()
        self.store.add("products/p/pack.png", packshot())

    def job(self, tool, **input):
        event = {"jobId": "j1", "batchId": "b1", "tool": tool, "input": input, "resultKey": "jobs/b1/j1.json", "outKey": "batches/b1/pixels/j1.jpg"}
        answer = handler.work(event, self.store)
        self.assertEqual(json.loads(self.store.files["jobs/b1/j1.json"]), answer)  # a result is always written
        return answer

    def test_a_skeleton_holds_the_real_pack_at_its_real_proportions(self):
        answer = self.job("skeleton", packKey="products/p/pack.png", bg="#E83C28", height=0.5)
        self.assertTrue(answer["ok"], answer)
        self.assertEqual(answer["imageKey"], "batches/b1/pixels/j1.jpg")
        box = answer["box"]
        self.assertTrue(abs(box[0] - 50) <= 2 and abs(box[1] - 50) <= 2 and abs(box[2] - 150) <= 2 and abs(box[3] - 350) <= 2, box)
        picture = self.store.picture(answer["imageKey"]).convert("RGB")
        self.assertEqual(picture.size, (1024, 1280))
        blue = np.asarray(picture)[..., 2] > 120
        ys, xs = np.where(blue)
        self.assertAlmostEqual((ys.max() - ys.min()) / (xs.max() - xs.min()), 3.0, delta=0.08)
        self.assertNotIn("/tmp", answer["line"])

    def test_a_packshot_with_its_own_transparency_needs_no_backdrop(self):
        rgba = packshot().convert("RGBA")
        alpha = np.zeros((400, 200), np.uint8)
        alpha[50:350, 50:150] = 255
        rgba.putalpha(Image.fromarray(alpha))
        self.store.add("products/p/cut.png", rgba)
        answer = self.job("skeleton", packKey="products/p/cut.png", bg="#E83C28", height=0.4)
        self.assertTrue(answer["ok"], answer)
        self.assertEqual(answer["box"], [50, 50, 150, 350])

    def test_a_skeleton_from_a_plan_places_each_pack(self):
        plan = {"size": [1024, 1280], "bg": "#E83C28", "products": [{"cx": 0.3, "base": 0.8, "height": 0.3}, {"cx": 0.7, "base": 0.8, "height": 0.3}]}
        answer = self.job("skeleton", packKey="products/p/pack.png", plan=plan)
        self.assertTrue(answer["ok"], answer)
        blue = np.asarray(self.store.picture(answer["imageKey"]).convert("RGB"))[..., 2] > 120
        self.assertTrue(blue[:, :512].any() and blue[:, 512:].any())

    def test_a_plan_cannot_name_a_file(self):
        plan = {"products": [{"cx": 0.5, "base": 0.8, "height": 0.3, "photo": "/etc/passwd"}]}
        answer = self.job("skeleton", packKey="products/p/pack.png", plan=plan)
        self.assertFalse(answer["ok"])
        self.assertIn("cannot name its own file", answer["error"])

    def test_pack_check_passes_the_real_proportions_and_fails_a_squat_pack(self):
        self.store.add("batches/b1/drafts/good.png", render(150, 450))
        self.store.add("batches/b1/drafts/squat.png", render(170, 450))
        good = self.job("pack_check", packKey="products/p/pack.png", renderKey="batches/b1/drafts/good.png", at=[512, 900], bg="E83C28")
        self.assertTrue(good["ok"] and good["passed"], good)
        squat = self.job("pack_check", packKey="products/p/pack.png", renderKey="batches/b1/drafts/squat.png", at=[512, 900], bg="E83C28")
        self.assertTrue(squat["ok"], squat)
        self.assertFalse(squat["passed"])
        self.assertIn("FAIL", squat["line"])
        self.assertNotIn("imageKey", squat)

    def test_pack_check_measures_a_pack_that_stands_on_something_inside_a_box(self):
        on_plinth = np.asarray(render(150, 450)).copy()
        on_plinth[1100:1250, 300:724] = (120, 110, 100)  # a plinth under the pack
        self.store.add("batches/b1/drafts/plinth.png", Image.fromarray(on_plinth))
        args = dict(packKey="products/p/pack.png", renderKey="batches/b1/drafts/plinth.png", at=[512, 900], bg="E83C28")
        self.assertFalse(self.job("pack_check", **args)["passed"])  # the plinth is taken as pack
        boxed = self.job("pack_check", **args, around=[300, 600, 724, 1100])
        self.assertTrue(boxed["ok"] and boxed["passed"], boxed)
        outside = self.job("pack_check", **args, around=[600, 600, 724, 1100])
        self.assertIn("box must lie inside the picture and hold the point", outside["error"])

    def test_pack_check_refuses_full_width_tabletop_bleed_and_auto_bounds_skeleton_hint(self):
        on_table = np.asarray(render(150, 450)).copy()
        on_table[1100:1280, :] = (165, 130, 95)  # full-width tabletop beneath the pack
        self.store.add("batches/b1/drafts/table.png", Image.fromarray(on_table))
        args = dict(packKey="products/p/pack.png", renderKey="batches/b1/drafts/table.png", at=[512, 900], bg="E83C28")
        # Without box or hint (e.g. non-skeleton v1/v3 ad), full-width tabletop bleed is refused rather than saving a bogus D11.
        bleed = self.job("pack_check", **args)
        self.assertFalse(bleed["ok"], bleed)
        self.assertIn("bled across the full width", bleed["error"])
        # With a skeleton hint (cx=0.5, base=1100/1280, height=450/1280), pack_check auto-crops at the exact base and passes cleanly.
        hinted = self.job("pack_check", **args, hint={"cx": 0.5, "base": 1100 / 1280, "height": 450 / 1280})
        self.assertTrue(hinted["ok"] and hinted["passed"], hinted)
        # On a plain stage (no tabletop bleed), a pack stretched below its planned base is NOT clipped by the hint and still fails.
        stretched = render(150, 490)
        self.store.add("batches/b1/drafts/stretched.png", stretched)
        stretched_res = self.job("pack_check", packKey="products/p/pack.png", renderKey="batches/b1/drafts/stretched.png", at=[512, 900], bg="E83C28", hint={"cx": 0.5, "base": 1100 / 1280, "height": 450 / 1280})
        self.assertTrue(stretched_res["ok"] and not stretched_res["passed"], stretched_res)
        # Tight explicit box with small top margin (8px < 3%*1280/2) does not inflate pack height to the crop edge.
        tight = self.job("pack_check", **args, around=[400, 642, 624, 1100])
        self.assertTrue(tight["ok"] and tight["passed"], tight)
        banded = on_table.copy()
        banded[860:890, :] = (232, 60, 40)  # 30px stage-coloured band (< 3% of 1280 = 38px)
        self.store.add("batches/b1/drafts/banded_table.png", Image.fromarray(banded))
        banded_res = self.job("pack_check", packKey="products/p/pack.png", renderKey="batches/b1/drafts/banded_table.png", at=[512, 950], bg="E83C28", hint={"cx": 0.5, "base": 1100 / 1280, "height": 450 / 1280})
        self.assertTrue(banded_res["ok"] and banded_res["passed"], banded_res)

    def test_pack_check_respects_pack_box_on_opaque_square_packshot(self):
        # 1. Tall pack inside a square photo with opaque coloured fill inside a light border (measures 1.000 without box).
        square = Image.new("RGB", (400, 400), (255, 255, 255))
        square.paste(Image.new("RGB", (360, 360), (180, 120, 210)), (20, 20))
        self.store.add("products/p/square.png", square)
        self.store.add("batches/b1/drafts/tall.png", render(150, 450))
        without_box = self.job("pack_check", packKey="products/p/square.png", renderKey="batches/b1/drafts/tall.png", at=[512, 900], bg="E83C28")
        self.assertTrue(without_box["ok"], without_box)
        self.assertFalse(without_box["passed"])
        with_box = self.job("pack_check", packKey="products/p/square.png", box=[150, 50, 250, 350], renderKey="batches/b1/drafts/tall.png", at=[512, 900], bg="E83C28")
        self.assertTrue(with_box["ok"] and with_box["passed"], with_box)
        self.assertIn("packshot H/W 3.000", with_box["line"])
        # 2. Box whose top touches the cleared border while left/right/bottom sit in opaque studio fill still clips the opaque sides to box.
        top_edge = self.job("pack_check", packKey="products/p/square.png", box=[150, 20, 250, 320], renderKey="batches/b1/drafts/tall.png", at=[512, 900], bg="E83C28")
        self.assertTrue(top_edge["ok"] and top_edge["passed"], top_edge)
        self.assertIn("packshot H/W 2.990", top_edge["line"])
        # 3. Cutout pack extending into PAD is retained (even with a detached tall prop just past PAD on left and a detached prop inside PAD on right).
        rgba = Image.new("RGBA", (400, 400), (0, 0, 0, 0))
        rgba.paste(Image.new("RGBA", (100, 300), (40, 80, 200, 255)), (150, 50))
        rgba.paste(Image.new("RGBA", (20, 300), (80, 200, 40, 255)), (129, 50))  # detached tall prop ending at x=148 (1px gap before pack at 150)
        rgba.paste(Image.new("RGBA", (20, 20), (200, 80, 40, 255)), (251, 180))  # detached prop 1px right of pack (inside PAD)
        self.store.add("products/p/with_prop.png", rgba)
        # Box sits 3px inside left edge (x0=153, so PAD+1 hits detached prop at x=148) and at pack's right edge (x1=250): pack stays 100x300 (H/W 3.000).
        prop_boxed = self.job("pack_check", packKey="products/p/with_prop.png", box=[153, 50, 250, 350], renderKey="batches/b1/drafts/tall.png", at=[512, 900], bg="E83C28")
        self.assertTrue(prop_boxed["ok"] and prop_boxed["passed"], prop_boxed)
        self.assertIn("packshot H/W 3.000", prop_boxed["line"])
        # 4. Opaque studio fill reaching photo boundary on left (x=0) with box=[4, 50, 104, 350] clips left edge to box -> 100x300 (H/W 3.000).
        edge_fill = Image.new("RGB", (400, 400), (255, 255, 255))
        edge_fill.paste(Image.new("RGB", (400, 360), (180, 120, 210)), (0, 20))
        self.store.add("products/p/edge_fill.png", edge_fill)
        edge_boxed = self.job("pack_check", packKey="products/p/edge_fill.png", box=[4, 50, 104, 350], renderKey="batches/b1/drafts/tall.png", at=[512, 900], bg="E83C28")
        self.assertTrue(edge_boxed["ok"] and edge_boxed["passed"], edge_boxed)
        self.assertIn("packshot H/W 3.000", edge_boxed["line"])
        # 5. Out-of-bounds box is refused.
        bad_box = self.job("pack_check", packKey="products/p/square.png", box=[150, 50, 450, 350], renderKey="batches/b1/drafts/tall.png", at=[512, 900], bg="E83C28")
        self.assertFalse(bad_box["ok"])
        self.assertIn("box must lie inside the pack photo", bad_box["error"])

    def test_cap_check_fails_a_cap_that_sits_off_centre(self):
        self.store.add("batches/b1/finals/centred.png", bottle(0))
        self.store.add("batches/b1/finals/shifted.png", bottle(6))
        centred = self.job("cap_check", renderKey="batches/b1/finals/centred.png", box=[300, 380, 724, 1000], split=500)
        self.assertTrue(centred["ok"] and centred["passed"], centred)
        shifted = self.job("cap_check", renderKey="batches/b1/finals/shifted.png", box=[300, 380, 724, 1000], split=500)
        self.assertTrue(shifted["ok"], shifted)
        self.assertFalse(shifted["passed"])
        self.assertIn("right of the body centre", shifted["line"])

    def test_photo_finish_gives_the_same_picture_for_the_same_seed(self):
        self.store.add("batches/b1/finals/f.png", render(150, 450))
        first = self.job("photo_finish", renderKey="batches/b1/finals/f.png", seed=7, sharp=[[0.4, 0.5, 0.6, 0.86]], keep=["E83C28"])
        self.assertTrue(first["ok"], first)
        one = self.store.files[first["imageKey"]]
        self.job("photo_finish", renderKey="batches/b1/finals/f.png", seed=7, sharp=[[0.4, 0.5, 0.6, 0.86]], keep=["E83C28"])
        self.assertEqual(one, self.store.files[first["imageKey"]])
        self.job("photo_finish", renderKey="batches/b1/finals/f.png", seed=8)
        self.assertNotEqual(one, self.store.files[first["imageKey"]])
        self.assertEqual(self.store.picture(first["imageKey"]).size, (1024, 1280))

    def test_photo_finish_needs_a_seed(self):
        self.store.add("batches/b1/finals/f.png", render(150, 450))
        self.assertIn("seed", self.job("photo_finish", renderKey="batches/b1/finals/f.png")["error"])

    def test_a_picture_that_is_not_4_to_5_is_refused(self):
        self.store.add("batches/b1/finals/wide.png", render(150, 450, size=(1280, 1280)))
        answer = self.job("photo_finish", renderKey="batches/b1/finals/wide.png", seed=1)
        self.assertFalse(answer["ok"])
        self.assertIn("4:5 pictures only", answer["error"])

    def test_food_crop_puts_the_render_food_beside_the_brand_photo(self):
        self.store.add("batches/b1/drafts/d.png", render(150, 450))
        self.store.add("brands/b/products/p/food.jpg", Image.new("RGB", (600, 400), (200, 150, 40)), "JPEG")
        answer = self.job("food_crop", renderKey="batches/b1/drafts/d.png", foodKey="brands/b/products/p/food.jpg", box=[400, 600, 656, 856])
        self.assertTrue(answer["ok"], answer)
        sheet = self.store.picture(answer["imageKey"])
        self.assertEqual(sheet.size, (768 + 16 + 1152, 768))

    def test_a_key_outside_the_picture_folders_is_not_read(self):
        self.store.files["jobs/b1/other.json"] = b"{}"
        answer = self.job("cap_check", renderKey="jobs/b1/other.json", box=[0, 0, 100, 100], split=50)
        self.assertFalse(answer["ok"])
        answer = self.job("cap_check", renderKey="batches/../jobs/b1/other.json", box=[0, 0, 100, 100], split=50)
        self.assertFalse(answer["ok"])

    def test_a_file_that_is_no_picture_fails_with_a_plain_line(self):
        self.store.files["batches/b1/drafts/bad.png"] = b"<svg onload=alert(1)>"
        answer = self.job("cap_check", renderKey="batches/b1/drafts/bad.png", box=[0, 0, 100, 100], split=50)
        self.assertEqual(answer, {"ok": False, "tool": "cap_check", "error": "The tool could not read or work on that picture."})

    def test_an_unknown_tool_is_refused(self):
        self.assertIn("no pixel tool", self.job("rm_rf")["error"])

    def test_a_picture_is_written_only_inside_its_batch(self):
        event = {"jobId": "j1", "batchId": "b1", "tool": "skeleton", "input": {"packKey": "products/p/pack.png", "bg": "#E83C28"}, "resultKey": "jobs/b1/j1.json", "outKey": "batches/b2/pixels/j1.jpg"}
        self.assertFalse(handler.work(event, self.store)["ok"])
        self.assertNotIn("batches/b2/pixels/j1.jpg", self.store.files)

    def test_a_job_with_no_place_for_its_result_does_not_run(self):
        with self.assertRaises(ValueError):
            handler.work({"tool": "skeleton", "resultKey": "batches/b1/x.json"}, self.store)


FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"


def stage(size=(1024, 1280), tone=(236, 226, 205)):
    a = np.empty((size[1], size[0], 3), np.uint8)
    a[:] = tone
    return Image.fromarray(a)


@unittest.skipUnless(os.path.isfile(FONT), "needs DejaVu Sans (on the Ubuntu CI runner)")
class Words(unittest.TestCase):
    def setUp(self):
        self.store = MemoryStore()
        self.store.add("batches/b1/drafts/d1.png", stage())
        with open(FONT, "rb") as file:
            self.store.files["brands/br1/fonts/dejavu-700.ttf"] = file.read()
        logo = np.zeros((60, 240, 4), np.uint8)
        logo[10:50, 10:230] = (20, 20, 20, 255)
        self.store.add("brands/br1/logo.png", Image.fromarray(logo, "RGBA"))

    def job(self, **input):
        event = {"jobId": "j1", "batchId": "b1", "tool": "headline", "input": input, "resultKey": "jobs/b1/j1.json", "outKey": "batches/b1/typesets/j1.jpg"}
        return handler.work(event, self.store)

    def words(self, **more):
        return self.job(**{"renderKey": "batches/b1/drafts/d1.png", "fontKey": "brands/br1/fonts/dejavu-700.ttf", "headline": "Ten flavours, | one cake.", "subline": "Every slice differs.", "area": [0.08, 0.2, 0.92, 0.5], "case": "upper", **more})

    def test_the_words_and_the_logo_are_set_on_the_picture(self):
        answer = self.words(logoKey="brands/br1/logo.png", logoWidth=0.2, logoTop=0.05)
        self.assertTrue(answer["ok"], answer)
        picture = np.asarray(self.store.picture(answer["imageKey"]).convert("RGB")).astype(int)
        dark = picture.sum(axis=2) < 200
        self.assertTrue(dark[int(0.2 * 1280):int(0.5 * 1280)].any())  # the words
        self.assertTrue(dark[int(0.05 * 1280):int(0.12 * 1280)].any())  # the logo
        self.assertFalse(dark[int(0.6 * 1280):].any())  # nothing below the area
        self.assertIn("headline", answer["line"])

    def test_a_logo_on_a_plain_backdrop_loses_the_backdrop_and_takes_one_colour(self):
        flat = np.full((60, 240, 3), 255, np.uint8)
        flat[10:50, 10:230] = (20, 20, 20)
        self.store.add("brands/br1/flat.jpg", Image.fromarray(flat), fmt="JPEG")
        self.store.add("batches/b1/drafts/d1.png", stage(tone=(30, 30, 40)))
        answer = self.words(logoKey="brands/br1/flat.jpg", logoColour="FFFFFF", colour="FFFFFF", logoWidth=0.2, logoTop=0.05)
        self.assertTrue(answer["ok"], answer)
        band = np.asarray(self.store.picture(answer["imageKey"]).convert("RGB")).astype(int)[int(0.05 * 1280):int(0.09 * 1280)]
        light = band.sum(axis=2) > 600
        self.assertTrue(light.any())  # the logo's ink, now light
        self.assertLess(light.mean(), 0.2)  # and no white box round it

    def test_words_that_run_over_a_sharp_edge_are_refused(self):
        split = np.asarray(stage()).copy()
        split[:, 512:] = (20, 20, 20)
        self.store.add("batches/b1/drafts/d1.png", Image.fromarray(split))
        answer = self.words()
        self.assertFalse(answer["ok"])
        self.assertIn("one tone", answer["error"])

    def test_a_file_that_is_no_font_is_refused(self):
        self.store.files["brands/br1/fonts/bad.ttf"] = b"<html>not a font</html>"
        answer = self.words(fontKey="brands/br1/fonts/bad.ttf")
        self.assertEqual(answer["error"], "The font file is not a TrueType, OpenType, WOFF or WOFF2 font.")
        answer = self.words(fontKey="brands/br1/logo.png")
        self.assertEqual(answer["error"], "The job names no font file.")

    def test_a_subline_of_two_lines_leaves_no_word_alone_on_the_last(self):
        # Found live (22-11-2026): "Free delivery when you take / three."
        draw = ImageDraw.Draw(Image.new("RGB", (10, 10)))
        font = ImageFont.truetype(FONT, 40)
        words = "Free delivery when you take three.".split()
        greedy = headline.wrap(draw, words, font, draw.textlength("Free delivery when you take", font=font) + 2)
        self.assertEqual(greedy, ["Free delivery when you take", "three."])
        self.assertEqual(headline.even(draw, words, font, greedy), ["Free delivery when", "you take three."])
        # A break the writer forced stays, and so does one line.
        forced = "Free delivery | when you take three.".split()
        self.assertEqual(headline.even(draw, forced, font, ["Free delivery", "when you take three."]), ["Free delivery", "when you take three."])
        self.assertEqual(headline.even(draw, words[:2], font, ["Free delivery"]), ["Free delivery"])

    def test_a_refusal_names_the_fields_of_the_tool_not_the_flags_of_the_script(self):
        # Found live (22-11-2026): "... is under --min-logo-gap 3%", a flag that a client of the studio cannot set.
        answer = self.words(logoKey="brands/br1/logo.png", logoWidth=0.2, logoTop=0.15)
        self.assertFalse(answer["ok"])
        self.assertIn("under the least gap 3%", answer["error"])
        self.assertNotIn("--", answer["error"])
        self.assertNotIn("--", self.words(productTop=0.5, minHead=0.4)["error"])

    def test_the_words_must_fit_and_be_given(self):
        self.assertIn("do not fit", self.words(area=[0.4, 0.4, 0.45, 0.42])["error"])
        self.assertIn("headline needs words", self.words(headline=" ")["error"])
        self.assertIn("align is one of", self.words(align="justify")["error"])

    def test_logo_set_places_real_logo_with_no_words_and_enforces_margins(self):
        event = {
            "jobId": "j-logo", "batchId": "b1", "tool": "logo_set",
            "input": {"renderKey": "batches/b1/drafts/d1.png", "logoKey": "brands/br1/logo.png", "logoWidth": 0.25, "logoTop": 0.05},
            "resultKey": "jobs/b1/j-logo.json", "outKey": "batches/b1/typesets/j-logo.jpg",
        }
        answer = handler.work(event, self.store)
        self.assertTrue(answer["ok"], answer)
        picture = np.asarray(self.store.picture(answer["imageKey"]).convert("RGB")).astype(int)
        self.assertEqual(picture.shape, (1280, 1024, 3))
        dark = picture.sum(axis=2) < 200
        self.assertTrue(dark[int(0.05 * 1280):int(0.12 * 1280)].any())  # the logo
        self.assertFalse(dark[int(0.2 * 1280):].any())  # no words below
        # Margin violation (logoTop < 0.04) is refused.
        bad = dict(event, input=dict(event["input"], logoTop=0.01))
        self.assertFalse(handler.work(bad, self.store)["ok"])


class Repairs(unittest.TestCase):
    def setUp(self):
        self.store = MemoryStore()
        self.store.add("products/p/pack.png", packshot())

    def job(self, tool, **input):
        event = {"jobId": "j1", "batchId": "b1", "tool": tool, "input": input, "resultKey": "jobs/b1/j1.json", "outKey": "batches/b1/pixels/j1.jpg"}
        return handler.work(event, self.store)

    def test_a_plan_product_takes_another_real_photo_of_the_product(self):
        slice_ = np.full((300, 300, 3), 255, np.uint8)
        slice_[60:240, 40:260] = (200, 150, 40)
        self.store.add("products/p/food.png", Image.fromarray(slice_))
        plan = {"size": [1024, 1280], "bg": "#E83C28", "products": [{"cx": 0.3, "base": 0.8, "height": 0.3}, {"cx": 0.7, "base": 0.8, "height": 0.2, "photoKey": "products/p/food.png"}]}
        answer = self.job("skeleton", packKey="products/p/pack.png", plan=plan)
        self.assertTrue(answer["ok"], answer)
        picture = np.asarray(self.store.picture(answer["imageKey"]).convert("RGB")).astype(int)
        blue = picture[..., 2] > 120
        yellow = (picture[..., 0] > 170) & (picture[..., 1] > 120) & (picture[..., 2] < 90)
        self.assertTrue(blue[:, :512].any() and not blue[:, 512:].any())
        self.assertTrue(yellow[:, 512:].any() and not yellow[:, :512].any())

    def test_repeated_photo_key_with_different_cutouts_gets_two_masks(self):
        cutouts = [{"darkMax": 30}, {"darkMax": 60}]
        plan = {"size": [1024, 1280], "bg": "#E83C28", "products": [
            {"cx": 0.3, "base": 0.8, "height": 0.3, "photoKey": "products/p/pack.png", "cutout": cutouts[0]},
            {"cx": 0.7, "base": 0.8, "height": 0.3, "photoKey": "products/p/pack.png", "cutout": cutouts[1]},
        ]}
        with tempfile.TemporaryDirectory() as folder:
            job = handler.Job(self.store, {"input": {"plan": plan}}, folder)
            calls = []
            cut = job.cut

            def record_cut(path, options=None, box=None):
                calls.append(options)
                return cut(path, options, box)

            job.cut = record_cut
            path = job.plan()
            with open(path) as file:
                planned = json.load(file)["products"]
        self.assertEqual(calls, cutouts)
        self.assertNotEqual(planned[0]["alpha"], planned[1]["alpha"])

    def test_an_all_photo_key_plan_never_calls_job_pack_and_keeps_its_pixels(self):
        slice_ = np.full((300, 300, 3), 255, np.uint8)
        slice_[60:240, 100:200] = (200, 150, 40)
        self.store.add("products/p/food.png", Image.fromarray(slice_))
        tart = np.full((300, 300, 3), 255, np.uint8)
        tart[60:240, 100:200] = (30, 140, 60)
        self.store.add("products/p/tart.png", Image.fromarray(tart))
        plan = {"size": [1024, 1280], "bg": "#E83C28", "products": [
            {"cx": 0.3, "base": 0.8, "height": 0.3, "photoKey": "products/p/food.png"},
            {"cx": 0.7, "base": 0.8, "height": 0.2, "photoKey": "products/p/tart.png"},
        ]}
        with patch.object(handler.Job, "pack") as pack:
            answer = self.job("skeleton", plan=plan)
            pack.assert_not_called()
        self.assertTrue(answer["ok"], answer)
        picture = np.asarray(self.store.picture(answer["imageKey"]).convert("RGB")).astype(int)
        yellow = (picture[..., 0] > 170) & (picture[..., 1] > 120) & (picture[..., 2] < 90)
        green = (picture[..., 0] < 80) & (picture[..., 1] > 110) & (picture[..., 2] < 110)
        self.assertTrue(yellow[:, :512].any() and not yellow[:, 512:].any())
        self.assertTrue(green[:, 512:].any() and not green[:, :512].any())
        # Each cut-out stands at the height and the base its plan gives.
        rows = np.where(yellow.any(axis=1))[0]
        self.assertAlmostEqual((rows.max() + 1 - rows.min()) / 1280, 0.3, delta=0.02)
        self.assertAlmostEqual((rows.max() + 1) / 1280, 0.8, delta=0.02)

    def test_a_plan_with_no_pack_names_a_real_photo_for_each_item(self):
        plan = {"size": [1024, 1280], "bg": "#E83C28", "products": [{"cx": 0.3, "base": 0.8, "height": 0.3}]}
        answer = self.job("skeleton", plan=plan)
        self.assertFalse(answer["ok"])
        self.assertIn("names a saved real photo", answer["error"])
        self.assertFalse(self.job("skeleton", bg="E83C28")["ok"])

    def test_a_plan_photo_outside_the_picture_folders_is_not_read(self):
        self.store.files["jobs/b1/other.json"] = b"{}"
        plan = {"products": [{"cx": 0.5, "base": 0.8, "height": 0.3, "photoKey": "jobs/b1/other.json"}]}
        self.assertFalse(self.job("skeleton", packKey="products/p/pack.png", plan=plan)["ok"])

    def test_a_row_of_packs_gets_food_that_differs_from_pack_to_pack(self):
        rng = np.random.default_rng(3)
        jar = np.full((400, 400, 3), 255, np.uint8)
        jar[50:350, 50:350] = (20, 40, 160)
        jar[120:220, 60:340] = rng.integers(80, 220, (100, 280, 3))  # the food window
        self.store.add("products/p/jar.png", Image.fromarray(jar))
        plan = {"size": [1024, 1280], "bg": "#E83C28", "products": [{"cx": 0.3, "base": 0.8, "height": 0.3}, {"cx": 0.7, "base": 0.8, "height": 0.3}]}
        answer = self.job("skeleton", packKey="products/p/jar.png", plan=plan, vary={"regions": [[60, 120, 340, 220]], "seed": 5})
        self.assertTrue(answer["ok"], answer)
        picture = np.asarray(self.store.picture(answer["imageKey"]).convert("RGB")).astype(int)
        left, right = picture[:, :512], picture[:, 512:]
        self.assertGreater(np.abs(left - right).mean(), 1.0)  # not the same kernels twice
        self.assertFalse(self.job("skeleton", packKey="products/p/jar.png", plan=plan, vary={"regions": []})["ok"])

    def test_food_grade_moves_the_food_toward_the_real_close_up(self):
        rng = np.random.default_rng(1)
        pale = np.full((1280, 1024, 3), 235, np.uint8)
        pale[400:800, 300:700] = np.clip(rng.normal((200, 170, 120), 12, (400, 400, 3)), 0, 255)
        golden = np.clip(rng.normal((205, 140, 50), 14, (300, 300, 3)), 0, 255).astype(np.uint8)
        self.store.add("batches/b1/drafts/d1.png", Image.fromarray(pale))
        self.store.add("products/p/food.png", Image.fromarray(golden))
        answer = self.job("food_grade", renderKey="batches/b1/drafts/d1.png", foodKey="products/p/food.png", refBox=[20, 20, 280, 280], regions=[[300, 400, 700, 800]])
        self.assertTrue(answer["ok"], answer)
        after = np.asarray(self.store.picture(answer["imageKey"]).convert("RGB")).astype(int)
        self.assertLess(after[450:750, 350:650, 2].mean(), 110)  # less blue: warmer
        self.assertTrue(np.abs(after[:300] - 235).max() <= 3)  # the backdrop stays
        self.assertIn("never pushed past", self.job("food_grade", renderKey="batches/b1/drafts/d1.png", foodKey="products/p/food.png", refBox=[20, 20, 280, 280], regions=[[300, 400, 700, 800]], strength=1.6)["error"])

    def test_relight_shades_the_side_away_from_the_light(self):
        self.store.add("batches/b1/drafts/d1.png", render(200, 600))
        answer = self.job("relight", renderKey="batches/b1/drafts/d1.png", box=[412, 612, 500, 1100], light="left", floor=[232, 60, 40])
        self.assertTrue(answer["ok"], answer)
        after = np.asarray(self.store.picture(answer["imageKey"]).convert("RGB")).astype(int)
        self.assertGreater(after[800, 440].sum(), after[800, 590].sum())
        self.assertIn("left or right", self.job("relight", renderKey="batches/b1/drafts/d1.png", box=[412, 612, 500, 1100], light="up")["error"])

    def test_box_print_refuses_a_typeset_block_and_a_render_without_the_printed_face(self):
        self.store.add("batches/b1/finals/f1.png", stage())
        typeset = self.job("box_print", packKey="products/p/pack.png", renderKey="batches/b1/finals/f1.png", face=[50, 50, 150, 350], blocks=[{"box": [60, 100, 140, 130], "typeset": {"text": "X"}}])
        self.assertIn("Leave typeset out", typeset["error"])
        plain = self.job("box_print", packKey="products/p/pack.png", renderKey="batches/b1/finals/f1.png", face=[50, 50, 150, 350], blocks=[{"box": [60, 100, 140, 130]}])
        self.assertFalse(plain["ok"])
        self.assertRegex(plain["error"], "features|matches")

    def test_an_open_pack_keeps_the_real_photo_below_the_cut(self):
        square = np.full((400, 400, 3), 255, np.uint8)
        square[100:380, 120:280] = (20, 40, 160)
        square[60:100, 150:250] = (200, 30, 30)  # the cap
        self.store.add("products/p/square.png", Image.fromarray(square))
        padded = self.job("pack_pad", packKey="products/p/square.png")
        self.assertTrue(padded["ok"], padded)
        pad = self.store.picture(padded["imageKey"]).convert("RGB")
        self.assertEqual(pad.size, (400, 500))
        self.store.add("batches/b1/pack_pads/pad.png", pad)
        edit = np.asarray(pad).copy()
        edit[110:150, 150:250] = (180, 180, 190)  # the model took the cap off: an open neck
        edit[300:] = 0  # and spoiled the label below
        self.store.add("batches/b1/drafts/edit.png", Image.fromarray(edit))
        answer = self.job("pack_open", paddedKey="batches/b1/pack_pads/pad.png", renderKey="batches/b1/drafts/edit.png", realFrom=200, strip=[130, 139])
        self.assertTrue(answer["ok"], answer)
        opened = np.asarray(self.store.picture(answer["imageKey"]).convert("RGB")).astype(int)
        self.assertTrue(np.abs(opened[320:420, 130:270] - np.asarray(pad).astype(int)[320:420, 130:270]).max() <= 12)  # the real label, not the model's
        self.assertIn("realFrom", self.job("pack_open", paddedKey="batches/b1/pack_pads/pad.png", renderKey="batches/b1/drafts/edit.png", strip=[130, 139])["error"])

    def test_pick_check_passes_matching_final_and_fails_drifted_final(self):
        base = np.full((1280, 1024, 3), (242, 236, 226), np.uint8)
        base[380:1020, 260:760] = (180, 60, 45)
        self.store.add("batches/b1/drafts/d1.png", Image.fromarray(base))
        self.store.add("batches/b1/finals/good.png", Image.fromarray(base).resize((1536, 1920), Image.Resampling.LANCZOS))
        passed = self.job("pick_check", draftKey="batches/b1/drafts/d1.png", renderKey="batches/b1/finals/good.png")
        self.assertTrue(passed["ok"], passed)
        self.assertTrue(passed["passed"], passed)
        self.assertIn("PASS at 5%", passed["line"])

        drifted = base.copy()
        drifted[80:520, 60:520] = (40, 120, 60)
        drifted[800:1200, 600:960] = (60, 70, 150)
        self.store.add("batches/b1/finals/bad.png", Image.fromarray(drifted))
        failed = self.job("pick_check", draftKey="batches/b1/drafts/d1.png", renderKey="batches/b1/finals/bad.png")
        self.assertTrue(failed["ok"], failed)
        self.assertFalse(failed["passed"], failed)
        self.assertIn("FAIL at 5%", failed["line"])

        self.store.add("batches/b1/finals/wide.png", Image.new("RGB", (800, 600), (240, 240, 240)))
        wrong_ratio = self.job("pick_check", draftKey="batches/b1/drafts/d1.png", renderKey="batches/b1/finals/wide.png")
        self.assertFalse(wrong_ratio["ok"])
        self.assertIn("4:5", wrong_ratio["error"])

    def test_shape_fix_scales_two_tone_carton_without_bottom_overhang(self):
        # Packshot: straight-sided two-tone carton (orange upper 70% + pink lower 30%), 300x400 px
        pack = np.full((600, 600, 3), (250, 246, 240), np.uint8)
        pack[100:380, 150:450] = (238, 129, 2)     # orange top
        pack[380:500, 150:450] = (224, 110, 158)   # pink bottom band
        self.store.add("products/p/two_tone.png", Image.fromarray(pack))

        # Render: same two-tone carton, 5% too wide (420x533 px -> H/W 1.269 vs 1.333)
        canvas = np.full((1280, 1024, 3), (244, 236, 226), np.uint8)
        canvas[500:873, 302:722] = (238, 129, 2)   # orange top (420px wide)
        canvas[873:1033, 302:722] = (224, 110, 158)  # pink bottom (420px wide)
        self.store.add("batches/b1/drafts/two_tone.png", Image.fromarray(canvas))

        fixed = self.job(
            "shape_fix",
            renderKey="batches/b1/drafts/two_tone.png",
            packKey="products/p/two_tone.png",
            body="EE8102",
            at=[512, 650],
            packAt=[300, 220],
            tolerance=0.008,
        )
        self.assertTrue(fixed["ok"], fixed)
        arr = np.asarray(self.store.picture(fixed["imageKey"]).convert("RGB"))
        orange = (arr[:, :, 0] > 200) & (arr[:, :, 1] > 90) & (arr[:, :, 1] < 170) & (arr[:, :, 2] < 60)
        pink = (arr[:, :, 0] > 180) & (arr[:, :, 1] < 145) & (arr[:, :, 2] > 110)
        _, ox = np.nonzero(orange)
        _, px = np.nonzero(pink)
        # Orange top and pink bottom must narrow together with zero stair-step overhang
        self.assertLessEqual(abs(int(ox.min()) - int(px.min())), 2)
        self.assertLessEqual(abs(int(ox.max()) - int(px.max())), 2)
        self.assertLess(int(px.max() - px.min() + 1), 410)

        checked = self.job(
            "pack_check",
            renderKey=fixed["imageKey"],
            packKey="products/p/two_tone.png",
            at=[512, 760],
            bg="F4ECE2",
        )
        self.assertTrue(checked["ok"], checked)
        self.assertTrue(checked["passed"], checked)

    def test_lock_measure_passes_matching_and_refuses_drifted(self):
        lock = np.full((640, 512, 3), (242, 238, 230), np.uint8)
        lock[180:520, 140:370] = (180, 65, 45)
        mask = np.zeros((640, 512), np.uint8)
        mask[180:520, 140:370] = 255
        self.store.add("batches/b1/skeletons/lock.png", Image.fromarray(lock))
        self.store.add("batches/b1/skeletons/mask.png", Image.fromarray(mask))
        self.store.add("batches/b1/drafts/same.png", Image.fromarray(lock))
        ok = self.job(
            "lock_measure",
            lockKey="batches/b1/skeletons/lock.png",
            maskKey="batches/b1/skeletons/mask.png",
            renderKey="batches/b1/drafts/same.png",
        )
        self.assertTrue(ok["ok"], ok)
        self.assertTrue(ok["passed"], ok)

        drifted = np.full((640, 512, 3), (242, 238, 230), np.uint8)
        drifted[180:520, 134:376] = (180, 65, 45)  # +5.2% wider, within default 6% search window
        self.store.add("batches/b1/drafts/wide.png", Image.fromarray(drifted))
        bad = self.job(
            "lock_measure",
            lockKey="batches/b1/skeletons/lock.png",
            maskKey="batches/b1/skeletons/mask.png",
            renderKey="batches/b1/drafts/wide.png",
        )
        self.assertFalse(bad["ok"], bad)
        self.assertIn("changed size", bad["error"])

    def test_detail_merge_and_patch_merge_and_tone_match(self):
        base = np.full((640, 512, 3), (235, 225, 210), np.uint8)
        base[200:460, 140:370] = (200, 110, 40)
        self.store.add("batches/b1/drafts/base.png", Image.fromarray(base))
        final = base.copy()
        final[220:240, 160:350] = (180, 95, 35)
        self.store.add("batches/b1/finals/hi.png", Image.fromarray(final))

        dm = self.job("detail_merge", draftKey="batches/b1/drafts/base.png", finalKey="batches/b1/finals/hi.png", sigma=3.0)
        self.assertTrue(dm["ok"], dm)
        self.assertTrue(dm["imageKey"].startswith("batches/b1/"))

        pm = self.job(
            "patch_merge",
            baseKey="batches/b1/drafts/base.png",
            renderKey="batches/b1/finals/hi.png",
            boxes=[[150, 210, 360, 250]],
            feather=6,
        )
        self.assertTrue(pm["ok"], pm)
        self.assertTrue(pm["imageKey"].startswith("batches/b1/"))

        ref = np.full((300, 300, 3), (220, 130, 30), np.uint8)
        self.store.add("products/p/ref.png", Image.fromarray(ref))
        tm = self.job(
            "tone_match",
            renderKey="batches/b1/drafts/base.png",
            refKey="products/p/ref.png",
            refBox=[50, 50, 200, 200],
            box=[140, 200, 370, 460],
            hue=[5, 30],
        )
        self.assertTrue(tm["ok"], tm)
        self.assertTrue(tm["imageKey"].startswith("batches/b1/"))

    def test_print_patch_and_paper_clean(self):
        skel = np.full((640, 512, 3), (240, 238, 232), np.uint8)
        skel[120:520, 120:392] = (246, 244, 240)
        skel[220:260, 180:330] = (30, 30, 30)  # crisp dark ink on pack face
        rd = skel.copy()
        rd[215:265, 175:335] = (140, 140, 140)  # smudged halo on render
        face = np.zeros((640, 512), np.uint8)
        face[120:520, 120:392] = 255
        self.store.add("batches/b1/skeletons/sk.png", Image.fromarray(skel))
        self.store.add("batches/b1/drafts/rd.png", Image.fromarray(rd))
        self.store.add("batches/b1/skeletons/face.png", Image.fromarray(face))

        pp = self.job(
            "print_patch",
            skeletonKey="batches/b1/skeletons/sk.png",
            renderKey="batches/b1/drafts/rd.png",
            mode="ink",
            box=[170, 210, 340, 270],
        )
        self.assertTrue(pp["ok"], pp)

        pc = self.job(
            "paper_clean",
            renderKey="batches/b1/drafts/rd.png",
            faceKey="batches/b1/skeletons/face.png",
            mode="blocks",
            boxes=[[170, 210, 340, 270]],
        )
        self.assertTrue(pc["ok"], pc)


LAYOUT_ITEMS = {
    "product-hero": {},
    "editorial-headline": {"kicker": "Made in small batches in Singapore."},
    "stat-frame": {"stat": "5 sec", "label": "to take one sachet, with no water"},
    "offer-anchor": {"price": "S$205", "was": "S$230", "note": "Free Singapore shipping"},
    "us-vs-them": {"ours": "Moveon", "theirs": "Three formulas", "rows": [{"ours": "One sachet a day", "theirs": "Three bottles"}, {"ours": "Eggshell membrane", "theirs": "Glucosamine alone"}, {"ours": "No water needed", "theirs": "Large tablets"}]},
    "annotated-callout": {"callouts": [{"text": "Eggshell membrane"}, {"text": "One sachet a day"}, {"text": "No water needed"}, {"text": "30 sachets in a box"}]},
    "social-proof": {"quote": "I take it before my morning walk and my knees feel easier.", "by": "Mdm Tan, verified buyer", "rating": "4.8", "count": "312 reviews"},
}


@unittest.skipUnless(os.path.isfile(FONT), "needs DejaVu Sans (on the Ubuntu CI runner)")
class Layout(unittest.TestCase):
    """layout_build, through the handler. How it could fail, written before the tool (owner, 06-12-2026, the first Engine v4 boards):
    a part over another part or over the margin; words that do not fit, cut or shrunk until no phone reads them; words with no contrast;
    a photo that is a scene or a collage pasted on as if it were a pack; a draft and a final that differ in layout; a plate whose
    place for the words does not pass the measures of type_set; a price layout with no price."""

    def setUp(self):
        self.store = MemoryStore()
        self.store.add("products/p/pack.png", packshot())
        # a tall logo fills the whole height of its place (the rerun of 09-12-2026: it stood 1 px too near the words, so no draft took them)
        mark = Image.new("RGBA", (600, 300), (30, 42, 38, 255))
        for corner in ((0, 0, 40, 40), (560, 0, 600, 40), (0, 260, 40, 300), (560, 260, 600, 300)):
            mark.paste((0, 0, 0, 0), corner)  # a clear backdrop, so the mark itself is drawn
        self.store.add("brands/br1/square.png", mark)
        with open(FONT, "rb") as file:
            self.store.files["brands/br1/fonts/dejavu-700.ttf"] = file.read()

    def build(self, template, variant, **more):
        given = {"template": template, "variant": variant, "bg": "F4EEE3", "ink": "1E2A26", "accent": "C2532B", "fontKey": "brands/br1/fonts/dejavu-700.ttf",
                 "products": [{"photoKey": "products/p/pack.png"}], "items": LAYOUT_ITEMS.get(template, {}), **more}
        event = {"jobId": "j1", "batchId": "b1", "tool": "layout_build", "input": given, "resultKey": "jobs/b1/j1.json", "outKey": f"batches/b1/drafts/{template}-{variant}-{given.get('size', [1024])[0]}.jpg"}
        return handler.work(event, self.store)

    def test_every_template_builds_a_plate_that_takes_the_words_and_is_the_same_layout_at_both_sizes(self):
        for template in LAYOUT_ITEMS:
            for variant in "abc":
                with self.subTest(template=template, variant=variant):
                    draft = self.build(template, variant)
                    self.assertTrue(draft["ok"], draft)
                    self.assertEqual(self.store.picture(draft["imageKey"]).size, (1024, 1280))
                    final = self.build(template, variant, size=[1536, 1920])
                    self.assertTrue(final["ok"], final)
                    self.assertEqual(self.store.picture(final["imageKey"]).size, (1536, 1920))
                    self.assertEqual(draft["set"], final["set"])
                    # the same layout at two sizes: the measure a final must pass against its picked draft
                    event = {"jobId": "j2", "batchId": "b1", "tool": "pick_check", "input": {"draftKey": draft["imageKey"], "renderKey": final["imageKey"]}, "resultKey": "jobs/b1/j2.json"}
                    same = handler.work(event, self.store)
                    self.assertTrue(same["ok"] and same["passed"], same)
                    # the words go where the layout says, and pass every measure of type_set there
                    event = {"jobId": "j3", "batchId": "b1", "tool": "headline", "resultKey": "jobs/b1/j3.json", "outKey": "batches/b1/typesets/j3.jpg",
                             "input": {**draft["set"], "renderKey": draft["imageKey"], "logoKey": "brands/br1/square.png", "fontKey": "brands/br1/fonts/dejavu-700.ttf", "headline": "Your walk starts in 5 seconds.",
                                       "subline": "One sachet a day for your joints.", "case": "upper", "minHead": 0.05, "subRatio": 0.46, "gap": 0.45, "leading": 1.05, "clearBelow": 0.04}}
                    words = handler.work(event, self.store)
                    self.assertTrue(words["ok"], words)
                    band = np.asarray(self.store.picture(words["imageKey"]).convert("RGB")).astype(int)[int(0.06 * 1280):int(0.10 * 1280)]
                    self.assertGreater((np.abs(band - (30, 42, 38)).sum(axis=2) < 40).sum(), 3000)  # the logo is drawn in its place

    def remake(self, parts, words=(0.075, 0.08, 0.6, 0.36), **more):
        composition = {"parts": parts, "words": {"at": list(words), "align": "left"}, "logo": {"x": 0.075, "top": 0.88, "width": 0.2, "height": 0.05}}
        given = {"variant": "a", "bg": "F4EEE3", "ink": "1E2A26", "accent": "C2532B", "fontKey": "brands/br1/fonts/dejavu-700.ttf",
                 "products": [{"photoKey": "products/p/pack.png"}], "composition": composition, **more}
        event = {"jobId": "j1", "batchId": "b1", "tool": "layout_build", "input": given, "resultKey": "jobs/b1/j1.json", "outKey": f"batches/b1/drafts/remake-{given.get('size', [1024])[0]}.jpg"}
        return handler.work(event, self.store)

    def test_a_remake_keeps_the_words_clear_of_the_pack_and_is_the_same_at_both_sizes(self):
        """How it could fail, written before the tool (owner, 09-12-2026, the scratch remakes): the headline stands close to a turned
        pack; two packs touch, or one lies far off with dead space (the agent's to see); a pack cut by the edge is hardly a pack;
        words set as ground run under the headline; a colour not of the brand; the draft and the final differ."""
        pack = {"kind": "pack", "cx": 0.72, "base": 0.9, "height": 0.42, "turn": -8}
        cut = {**pack, "cx": 0.95, "cut": True}
        parts = [{"kind": "repeat", "text": "One a day", "at": [0.075, 0.42, 0.5, 0.8], "rows": 4, "align": "left"}, cut,
                 {"kind": "text", "text": "One sachet a day.", "at": [0.075, 0.82, 0.6, 0.86], "size": 0.026, "lines": 1}]
        draft = self.remake(parts)
        self.assertTrue(draft["ok"], draft)
        final = self.remake(parts, size=[1536, 1920])
        self.assertTrue(final["ok"], final)
        self.assertEqual(draft["set"], final["set"])
        self.assertEqual(draft["set"]["area"], [0.075, 0.08, 0.6, 0.36])
        event = {"jobId": "j2", "batchId": "b1", "tool": "pick_check", "input": {"draftKey": draft["imageKey"], "renderKey": final["imageKey"]}, "resultKey": "jobs/b1/j2.json"}
        same = handler.work(event, self.store)
        self.assertTrue(same["ok"] and same["passed"], same)
        event = {"jobId": "j3", "batchId": "b1", "tool": "headline", "resultKey": "jobs/b1/j3.json", "outKey": "batches/b1/typesets/j3.jpg",
                 "input": {**draft["set"], "renderKey": draft["imageKey"], "logoKey": "brands/br1/square.png", "fontKey": "brands/br1/fonts/dejavu-700.ttf", "headline": "Joint care without the pill box.",
                           "subline": "One sachet a day.", "minHead": 0.05, "subRatio": 0.46, "gap": 0.45, "leading": 1.05, "clearBelow": 0.04}}
        words = handler.work(event, self.store)
        self.assertTrue(words["ok"], words)

        for name, bad, said in (
            ("the words near the pack", self.remake([pack], words=(0.075, 0.4, 0.72, 0.7)), "clear space the headline keeps"),
            ("a pack over the margin, not said to be cut", self.remake([{**cut, "cut": False}]), "crosses the margin"),
            ("a pack nearly out of the picture", self.remake([{**cut, "cx": 1.12}]), "must still be the product"),
            ("two packs that touch", self.remake([{**pack, "cx": 0.6}, {**pack, "cx": 0.78}]), "touch or nearly touch"),
            ("ground words under the headline", self.remake([{"kind": "repeat", "text": "One a day", "at": [0.075, 0.2, 0.5, 0.6], "rows": 4}, {**pack, "cx": 0.8}]), "words set as ground"),
            ("a colour that is no role", self.remake([pack, {"kind": "panel", "at": [0.1, 0.5, 0.4, 0.7], "colour": "FF0000"}]), "named by role"),
            ("no pack", self.remake([{"kind": "panel", "at": [0.1, 0.5, 0.4, 0.7]}]), "shows the real pack"),
            # Owner, 10-12-2026, the MoveOn "750,000 people" drafts: the headline was pressed against the sides of its circle.
            ("words against the sides of a circle", self.remake([{"kind": "circle", "at": [0.06, 0.03, 0.94, 0.73]}, {**pack, "cx": 0.5, "base": 0.95, "height": 0.3, "turn": 0}], words=(0.14, 0.14, 0.86, 0.42)), "round edge"),
        ):
            with self.subTest(name):
                self.assertFalse(bad["ok"], name)
                self.assertIn(said, bad["error"])
        # packs of one group are one stack
        # A reference made of words alone is remade with no photo.
        alone = self.remake([{"kind": "repeat", "text": "One a day", "at": [0.075, 0.42, 0.9, 0.8], "rows": 4, "align": "left"},
                             {"kind": "text", "text": "One sachet a day.", "at": [0.075, 0.82, 0.6, 0.86], "size": 0.026, "lines": 1}], products=[])
        self.assertTrue(alone["ok"], alone)
        round_ = self.remake([{"kind": "circle", "at": [0.06, 0.03, 0.94, 0.73]}, {**pack, "cx": 0.5, "base": 0.95, "height": 0.3, "turn": 0}], words=(0.23, 0.2, 0.77, 0.44))
        self.assertTrue(round_["ok"], round_)
        stack = self.remake([{**pack, "cx": 0.6, "group": "s"}, {**pack, "cx": 0.78, "group": "s"}])
        self.assertTrue(stack["ok"], stack)

    def test_words_set_in_the_middle_of_a_panel_have_equal_space_above_and_below(self):
        """How it could fail (owner, 10-12-2026, the MoveOn "developed with" pill): the middle is taken from the line's full height, which
        holds room under the base line for a g or a p, so the letters sit low in a pill; a second line pushes the block off the middle."""
        pack = {"kind": "pack", "cx": 0.5, "base": 0.92, "height": 0.4, "turn": 0}
        for name, text, lines, box in (("one line", "tested with", 1, [0.3, 0.42, 0.7, 0.47]), ("two lines", "tested with dieticians theirs", 2, [0.3, 0.38, 0.7, 0.47])):
            with self.subTest(name):
                made = self.remake([{"kind": "panel", "at": box, "radius": 0}, {"kind": "text", "text": text, "at": [box[0] + 0.02, box[1], box[2] - 0.02, box[3]], "size": 0.026, "lines": lines,
                                                                                 "align": "center", "valign": "center"}, pack], words=(0.075, 0.08, 0.9, 0.3))
                self.assertTrue(made["ok"], made)
                plate = np.asarray(self.store.picture(made["imageKey"]).convert("RGB")).astype(int)
                y0, y1 = round(box[1] * 1280), round(box[3] * 1280)
                band = plate[y0:y1, round(box[0] * 1024) + 4:round(box[2] * 1024) - 4]
                ink = np.where((np.abs(band - (194, 83, 43)).sum(axis=2) > 200).sum(axis=1) > 2)[0]  # no letter of the words reaches under its line
                self.assertLessEqual(abs(ink.min() - (y1 - y0 - 1 - ink.max())), 2, (ink.min(), y1 - y0 - 1 - ink.max()))

    def test_the_note_of_an_offer_has_equal_space_above_and_below_its_letters(self):
        """How it could fail: the pill of the offer sets its words by the font's own middle, which is not the middle of the letters."""
        made = self.build("offer-anchor", "a", items={**LAYOUT_ITEMS["offer-anchor"], "note": "This is all in it"})
        self.assertTrue(made["ok"], made)
        plate = np.asarray(self.store.picture(made["imageKey"]).convert("RGB")).astype(int)
        y0, y1 = round(0.89 * 1280), round(0.945 * 1280)
        band = plate[y0:y1, 462:562]
        ink = np.where((np.abs(band - (194, 83, 43)).sum(axis=2) > 200).sum(axis=1) > 2)[0]
        self.assertLessEqual(abs(ink.min() - (y1 - y0 - 1 - ink.max())), 1, (ink.min(), y1 - y0 - 1 - ink.max()))

    def test_a_callout_layout_has_a_full_size_pack_and_draws_no_pointer_or_rule(self):
        """How it could fail (owner, 09-12-2026, the second redo boards): the pack is small in a narrow place, with half the picture
        empty; lines, dots and rules of the accent are drawn, which the owner reads as decoration."""
        for variant in "ab":
            with self.subTest(variant=variant):
                plate = np.asarray(self.store.picture(self.build("annotated-callout", variant, bg="101828", ink="FFFFFF", accent="F4C542")["imageKey"]).convert("RGB")).astype(int)
                ys, _ = np.where((plate[..., 2] > 120) & (plate[..., 0] < 60))
                self.assertGreater(ys.max() - ys.min(), (0.4 if variant == "b" else 0.28) * 1280)  # the pack fills its place
                self.assertEqual((np.abs(plate - (244, 197, 66)).sum(axis=2) < 60).sum(), 0)  # nothing of the accent is drawn

    def test_a_soft_fringe_is_cut_to_a_clean_edge_and_a_dark_ground_shows_the_shadow(self):
        """How it could fail (owner, 09-12-2026, the first redo boards): the grey halo of the shop's backdrop comes with the pack and glows
        on a dark colour; the cleaning eats the pack itself; the shadow has the colour of a dark ground, so the pack floats."""
        soft = Image.new("RGBA", (200, 400), (255, 255, 255, 0))
        halo = np.zeros((400, 200), np.uint8)
        halo[50:350, 50:150] = 110  # a half-clear white fringe, 12 px wide, round an opaque pack
        halo[62:338, 62:138] = 255
        soft.putalpha(Image.fromarray(halo))
        soft.paste((20, 40, 160), (62, 62, 138, 338))
        self.store.add("products/p/pack.png", soft)
        bg = (16, 24, 40)
        plate = np.asarray(self.store.picture(self.build("product-hero", "a", bg="101828", ink="FFFFFF", accent="F4C542")["imageKey"]).convert("RGB")).astype(int)
        blue = (plate[..., 2] > 120) & (plate[..., 0] < 60)
        ys, xs = np.where(blue)
        self.assertGreater(blue.sum(), 0.03 * blue.size)  # the pack is still there
        self.assertLess(((plate.min(axis=2) > 200).sum()), 50)  # and its white fringe is not
        under = plate[ys.max() + 2:ys.max() + 30, xs.min():xs.max()].sum(axis=2)
        self.assertLess(under.min(), sum(bg) - 30)  # a shadow darker than the ground
        self.assertGreater(under.max(), sum(bg) + 30)  # on ground lit lighter than it

    def test_a_scene_is_not_pasted_on_as_a_pack(self):
        rng = np.random.default_rng(3)
        self.store.add("products/p/pack.png", Image.fromarray(rng.integers(60, 200, (400, 300, 3), dtype=np.uint8)))
        answer = self.build("product-hero", "a")
        self.assertFalse(answer["ok"])
        self.assertIn("clean cutout", answer["error"])

    def test_a_collage_with_decoration_joined_to_the_pack_is_refused(self):
        picture = packshot(400, 400)
        draw = ImageDraw.Draw(picture)
        draw.arc((60, 20, 390, 380), 200, 80, fill=(210, 170, 40), width=14)  # a gold swoosh that crosses the pack
        self.store.add("products/p/pack.png", picture)
        answer = self.build("product-hero", "a")
        self.assertFalse(answer["ok"])
        self.assertIn("clean cutout", answer["error"])

    def test_words_too_long_for_their_place_are_refused_and_never_cut(self):
        items = {**LAYOUT_ITEMS["us-vs-them"], "rows": [{"ours": "Supercalifragilisticexpialidocious", "theirs": "Three bottles"}] * 3}
        answer = self.build("us-vs-them", "b", items=items)
        self.assertFalse(answer["ok"])
        self.assertIn("does not fit", answer["error"])

    def test_a_square_logo_fits_its_place_above_the_words(self):
        # A square logo at the full logo width would be 14% of the height and stand in the words, which start at 15%.
        logo = np.zeros((300, 300, 4), np.uint8)
        logo[20:280, 20:280] = (30, 42, 38, 255)
        self.store.add("brands/br1/square.png", Image.fromarray(logo, "RGBA"))
        draft = self.build("us-vs-them", "a")
        event = {"jobId": "j3", "batchId": "b1", "tool": "headline", "resultKey": "jobs/b1/j3.json", "outKey": "batches/b1/typesets/j3.jpg",
                 "input": {**draft["set"], "renderKey": draft["imageKey"], "fontKey": "brands/br1/fonts/dejavu-700.ttf", "headline": "One formula, not three.", "case": "upper",
                           "minHead": 0.05, "subRatio": 0.46, "gap": 0.45, "leading": 1.05, "clearBelow": 0.04, "logoKey": "brands/br1/square.png"}}
        answer = handler.work(event, self.store)
        self.assertTrue(answer["ok"], answer)

    def test_every_pack_of_a_bundle_is_in_each_variant_of_the_offer(self):
        for variant in "abc":
            with self.subTest(variant=variant):
                answer = self.build("offer-anchor", variant, products=[{"photoKey": "products/p/pack.png"}] * 3)
                self.assertTrue(answer["ok"], answer)
                # three packs: three dark bodies on the pale ground of the picture
                dark = np.asarray(self.store.picture(answer["imageKey"]).convert("L")) < 120
                h, w = dark.shape
                # b stands them one above the other on the right; a and c in a row above the price
                line = dark[:, w // 2:].sum(axis=1) > 20 if variant == "b" else dark[int(0.3 * h):int(0.72 * h)].sum(axis=0) > 20
                runs = int(np.count_nonzero(np.diff(np.r_[0, line.astype(int)]) == 1))
                self.assertGreaterEqual(runs, 3)

    def test_two_square_packs_of_a_bundle_stand_clear_of_the_words(self):
        # Two square packs fill the width of their place: they stood 1.6% from the words, under the least space.
        square = np.full((400, 400, 3), 255, np.uint8)
        square[50:350, 50:350] = (20, 40, 160)
        self.store.add("products/p/square.png", Image.fromarray(square))
        answer = self.build("offer-anchor", "b", products=[{"photoKey": "products/p/square.png"}] * 2)
        self.assertTrue(answer["ok"], answer)

    def test_words_with_no_contrast_are_refused(self):
        answer = self.build("stat-frame", "a", ink="EFE8DC")
        self.assertFalse(answer["ok"])
        self.assertIn("hard to read", answer["error"])

    def test_an_accent_too_pale_for_the_background_gives_its_place_to_the_ink(self):
        # The real failure: a yellow accent on white. The number is then set in the ink, and the build is not refused.
        for template, variant in (("stat-frame", "a"), ("stat-frame", "c"), ("us-vs-them", "a"), ("offer-anchor", "c"), ("social-proof", "b")):
            with self.subTest(template=template, variant=variant):
                answer = self.build(template, variant, bg="FFFFFF", ink="24202A", accent="E5B80B")
                self.assertTrue(answer["ok"], answer)

    def test_an_offer_with_no_price_is_refused(self):
        answer = self.build("offer-anchor", "a", items={"note": "Free Singapore shipping"})
        self.assertFalse(answer["ok"])
        self.assertIn("price", answer["error"])

    def test_a_format_that_needs_a_real_photograph_is_not_built(self):
        answer = self.build("ugc-native", "a", items={})
        self.assertFalse(answer["ok"])
        self.assertIn("template is one of", answer["error"])


if __name__ == "__main__":
    unittest.main()
