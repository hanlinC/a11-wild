#!/usr/bin/env python3
"""Compare a full-size final against the draft the owner picked.

Resizes both 4:5 pictures to 128x160, applies a light Gaussian blur to ignore
resolution and grain differences, removes per-channel mean shifts (overall
exposure/white-balance drift), and measures the share of pixels whose max RGB
channel difference exceeds `diff`.

Exits 0 on pass (changed <= tolerance), 1 on fail.
"""
import argparse
import sys

import numpy as np
from PIL import Image, ImageFilter

COMPARE_SIZE = (128, 160)
BLUR_RADIUS = 1.5
DEFAULT_DIFF = 0.12
DEFAULT_TOLERANCE = 0.05


def _prepare(path):
    with Image.open(path) as picture:
        rgb = picture.convert("RGB").resize(COMPARE_SIZE, Image.Resampling.LANCZOS)
        blurred = rgb.filter(ImageFilter.GaussianBlur(radius=BLUR_RADIUS))
        arr = np.asarray(blurred, dtype=np.float32) / 255.0
    return arr - arr.mean(axis=(0, 1), keepdims=True)


def measure(draft_path, final_path, diff=DEFAULT_DIFF):
    a = _prepare(draft_path)
    b = _prepare(final_path)
    delta = np.abs(a - b).max(axis=2)
    changed = float((delta > diff).mean())
    denom = float(np.linalg.norm(a) * np.linalg.norm(b))
    if denom > 1e-6:
        ncc = float(np.sum(a * b) / denom)
    else:
        ncc = 1.0 if np.allclose(a, b) else 0.0
    return changed, ncc


def main(argv=None):
    parser = argparse.ArgumentParser(description="Measure whether a final kept its picked draft's scene.")
    parser.add_argument("--draft", required=True, help="Path to the bare picked draft.")
    parser.add_argument("--final", required=True, help="Path to the bare final (or its repair).")
    parser.add_argument("--tolerance", type=float, default=DEFAULT_TOLERANCE, help="Max allowed changed share (default 0.05).")
    parser.add_argument("--diff", type=float, default=DEFAULT_DIFF, help="Per-channel difference threshold (default 0.12).")
    args = parser.parse_args(argv)

    changed, ncc = measure(args.draft, args.final, diff=args.diff)
    ok = changed <= args.tolerance
    verdict = "PASS" if ok else "FAIL"
    print(f"pick_check: changed {changed * 100:.1f}% of the picture (correlation {ncc:.3f}) — {verdict} at {args.tolerance * 100:.0f}%")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
