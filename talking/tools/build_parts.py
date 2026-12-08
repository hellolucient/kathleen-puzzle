#!/usr/bin/env python3
"""Build layered Kathleen parts from the existing cartoon drawings only."""
from __future__ import annotations

import json
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
REF = ROOT / "assets" / "ref"
OUT = ROOT / "assets" / "parts"


def load(name: str) -> np.ndarray:
    return np.array(Image.open(REF / name).convert("RGBA"))


def over(base: np.ndarray, part: np.ndarray) -> np.ndarray:
    a = part[:, :, 3:4].astype(np.float32) / 255.0
    out = base.copy()
    out[:, :, :3] = (
        base[:, :, :3].astype(np.float32) * (1 - a) + part[:, :, :3].astype(np.float32) * a
    ).astype(np.uint8)
    out[:, :, 3] = np.maximum(base[:, :, 3], part[:, :, 3])
    return out


def crop(img: np.ndarray, pad: int = 2):
    ys, xs = np.where(img[:, :, 3] > 8)
    if len(xs) == 0:
        return img, {"x": 0, "y": 0, "w": 1, "h": 1}
    x0, x1 = max(0, int(xs.min()) - pad), min(img.shape[1], int(xs.max()) + 1 + pad)
    y0, y1 = max(0, int(ys.min()) - pad), min(img.shape[0], int(ys.max()) + 1 + pad)
    return img[y0:y1, x0:x1], {"x": x0, "y": y0, "w": x1 - x0, "h": y1 - y0}


def stroke(shape, pts, width: int) -> np.ndarray:
    m = np.zeros(shape[:2], np.uint8)
    for i in range(len(pts) - 1):
        cv2.line(m, (int(pts[i][0]), int(pts[i][1])), (int(pts[i + 1][0]), int(pts[i + 1][1])), 255, width)
    return m > 0


def hair_mask(a: np.ndarray) -> np.ndarray:
    r, g, b, al = [a[:, :, i].astype(np.int16) for i in range(4)]
    return (al > 16) & (r < 88) & (g < 76) & (b < 76)


def ellipse_mask(h, w, c, rx, ry) -> np.ndarray:
    yy, xx = np.mgrid[0:h, 0:w]
    return ((xx - c[0]) ** 2) / (rx ** 2) + ((yy - c[1]) ** 2) / (ry ** 2) <= 1


def feather_alpha(img: np.ndarray, sigma: float = 0.6) -> np.ndarray:
    a = img[:, :, 3].astype(np.float32)
    blur = cv2.GaussianBlur(a, (0, 0), sigma)
    out = img.copy()
    out[:, :, 3] = np.clip(blur, 0, 255).astype(np.uint8)
    out[out[:, :, 3] == 0, :3] = 0
    return out


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    idle = load("kathleen.png")
    cheer = load("kathleen-cheer.png")
    H, W = idle.shape[:2]
    yy, xx = np.mgrid[0:H, 0:W]

    # Symmetric resting arms: mirror the hanging arm onto the raised side.
    srcx = np.clip(W - xx, 0, W - 1)
    neutral = idle.copy()
    zone = (xx < 168) & (yy > 218) & (yy < 545)
    neutral[zone] = idle[yy, srcx][zone]

    # Braids follow the real plaits. Stop before the sleeves.
    left_pts = [(166, 172), (156, 210), (144, 250), (128, 295), (112, 335), (104, 375)]
    right_pts = [(290, 172), (300, 215), (308, 260), (314, 305), (316, 345), (312, 385)]
    near_l = stroke(neutral.shape, left_pts, 30)
    near_r = stroke(neutral.shape, right_pts, 30)
    hair = hair_mask(neutral)
    r, g, b, al = [neutral[:, :, i].astype(np.int16) for i in range(4)]
    bow = (al > 20) & (yy > 300) & (yy < 400) & (r > 165) & (g > 80) & (g < 200) & ((r - g) > 12)
    braid_l = (hair & near_l & (yy < 400) & (xx < 230)) | (bow & stroke(neutral.shape, left_pts, 36) & (xx < 200))
    braid_r = (hair & near_r & (yy < 400) & (xx > 230)) | (bow & stroke(neutral.shape, right_pts, 36) & (xx > 250))
    # drop sleeve-coloured pixels that the ribbon stroke may have grazed
    skinish = (r > 150) & ((r - b) > 40) & ((g - b) > 18) & (yy > 300)
    braid_l &= ~skinish
    braid_r &= ~skinish
    braids = braid_l | braid_r

    head_ell = ellipse_mask(H, W, (224, 132), 114, 118)
    tiara = (yy < 74) & (xx > 150) & (xx < 305) & (neutral[:, :, 3] > 16)
    head_m = (head_ell | tiara) & (neutral[:, :, 3] > 12)
    # keep the hair beside the cheeks; braids below the ears are their own parts
    head_m &= ~((braids) & (yy > 188))
    dressish = (yy > 218) & (r > 180) & ((g - b) < 26) & (xx > 150) & (xx < 310)
    head_m &= ~dressish

    def take(src, mask):
        out = np.zeros_like(src)
        out[mask] = src[mask]
        return out

    head = take(neutral, head_m)
    bL = take(neutral, braid_l)
    bR = take(neutral, braid_r)

    # Legs, including the shoes, split down the middle.
    leg_l = (yy > 652) & (xx >= 140) & (xx <= 230) & (neutral[:, :, 3] > 16)
    leg_r = (yy > 652) & (xx >= 231) & (xx <= 330) & (neutral[:, :, 3] > 16)

    body = neutral.copy()
    body[head_m | braids | leg_l | leg_r, 3] = 0
    body[body[:, :, 3] == 0, :3] = 0
    # A short neck so a nod never shows a hole.
    cv2.ellipse(body, (224, 196), (28, 20), 0, 0, 360, (230, 184, 150, 255), -1)

    # Cheer pose, shifted so her shoulders sit under the same head.
    ch, cw = cheer.shape[:2]
    cheer_canvas = np.zeros_like(neutral)
    # Cheer is 16px wider because her arms are up. Nudge left by 8.
    x_off, y_off = -8, 6
    ys = slice(max(0, y_off), max(0, y_off) + ch)
    xs = slice(max(0, x_off), max(0, x_off) + cw)
    # clip if needed
    src_y0 = 0 if y_off >= 0 else -y_off
    src_x0 = 0 if x_off >= 0 else -x_off
    dst_y0 = max(0, y_off)
    dst_x0 = max(0, x_off)
    src_y1 = min(ch, H - dst_y0 + src_y0)
    src_x1 = min(cw, W - dst_x0 + src_x0)
    cheer_canvas[dst_y0:dst_y0 + (src_y1 - src_y0), dst_x0:dst_x0 + (src_x1 - src_x0)] = cheer[src_y0:src_y1, src_x0:src_x1]

    ch_hair = hair_mask(cheer_canvas)
    # reuse the same braid corridors, a little wider for the flung braids
    cheer_braid = ch_hair & (stroke(cheer_canvas.shape, left_pts, 46) | stroke(cheer_canvas.shape, right_pts, 46)) & (yy > 160) & (yy < 430)
    cheer_head = (head_ell | tiara) & (cheer_canvas[:, :, 3] > 12)
    body_cheer = cheer_canvas.copy()
    body_cheer[cheer_head | cheer_braid, 3] = 0
    body_cheer[body_cheer[:, :, 3] == 0, :3] = 0
    cv2.ellipse(body_cheer, (224, 196), (30, 22), 0, 0, 360, (230, 184, 150, 255), -1)

    # Raised arms from the cheer drawing, for cooking and waving.
    # These were already clean extractions; rebuild them on the aligned canvas.
    cskin_r = cheer_canvas[:, :, 0].astype(np.int16)
    cskin_g = cheer_canvas[:, :, 1].astype(np.int16)
    cskin_b = cheer_canvas[:, :, 2].astype(np.int16)
    cal = cheer_canvas[:, :, 3]
    arm_skin = (cal > 30) & (cskin_r > 150) & ((cskin_r - cskin_b) > 40) & ((cskin_g - cskin_b) > 18) & (yy < 280)
    # left and right of the head
    arm_up_l = arm_skin & (xx < 170)
    arm_up_r = arm_skin & (xx > 290)
    sleeve = (cal > 20) & (cskin_r > 160) & ((cskin_r - cskin_b) > 20) & (yy > 150) & (yy < 280)
    k = np.ones((3, 3), np.uint8)
    arm_up_l = arm_up_l | (sleeve & (xx < 180) & cv2.dilate(arm_up_l.astype(np.uint8), k, iterations=2).astype(bool))
    arm_up_r = arm_up_r | (sleeve & (xx > 280) & cv2.dilate(arm_up_r.astype(np.uint8), k, iterations=2).astype(bool))
    arm_up_l &= yy < 275
    arm_up_r &= yy < 275

    # Eyes. Boxes measured from catchlights on the idle drawing.
    boxes = {"L": (166, 118, 222, 172), "R": (218, 104, 274, 158)}

    def eye_overlay(kind: str) -> np.ndarray:
        canvas = np.zeros_like(neutral)
        for _side, (x0, y0, x1, y1) in boxes.items():
            patch = head[y0:y1, x0:x1].copy()
            ph, pw = patch.shape[:2]
            if kind == "open":
                sprite = patch
            else:
                # Only the lash line, stretched down over the iris. The open eye
                # itself is not part of the lid, or the blink still looks open.
                lid_h = max(3, int(ph * (0.14 if kind == "happy" else 0.16)))
                cover = int(ph * (0.62 if kind == "happy" else 0.78 if kind == "closed" else 0.70))
                lid = patch[:lid_h]
                lid_big = np.array(Image.fromarray(lid, "RGBA").resize((pw, cover), Image.Resampling.BILINEAR))
                sprite = patch.copy()
                skin = np.median(patch[int(ph * 0.78): int(ph * 0.94), :, :3], axis=(0, 1))
                sprite[:, :, :3] = np.array(skin, np.uint8)
                sprite[:, :, 3] = np.where(patch[:, :, 3] > 20, 255, 0).astype(np.uint8)
                top = int(ph * (0.08 if kind != "happy" else 0.16))
                sprite[top:top + cover] = lid_big
                ey, ex = np.mgrid[0:ph, 0:pw]
                ell = ((ex - pw / 2) / (pw * 0.48)) ** 2 + ((ey - ph * 0.48) / (ph * 0.46)) ** 2 <= 1.0
                sprite[~ell, 3] = 0
            canvas[y0:y0 + sprite.shape[0], x0:x0 + sprite.shape[1]] = sprite
        return canvas

    eyes = {k: eye_overlay(k) for k in ("closed", "happy", "sleepy")}

    # Open mouth taken from the cheer drawing and set on her resting smile.
    mx0, my0, mx1, my1 = 188, 152, 270, 188
    mouth_src = cheer[my0:my1, mx0:mx1]
    mouth_img = np.array(Image.fromarray(mouth_src, "RGBA").resize((92, 58), Image.Resampling.LANCZOS))
    mh, mw = mouth_img.shape[:2]
    ey, ex = np.mgrid[0:mh, 0:mw]
    ell = ((ex - mw / 2) / (mw * 0.48)) ** 2 + ((ey - mh / 2) / (mh * 0.46)) ** 2
    alpha = np.clip(1.2 - ell, 0, 1)
    alpha = cv2.GaussianBlur(alpha.astype(np.float32), (0, 0), 1.1)
    mouth_img[:, :, 3] = (mouth_img[:, :, 3].astype(np.float32) * alpha).astype(np.uint8)

    def place_mouth(mode: str) -> np.ndarray:
        if mode == "ah":
            sprite = mouth_img
        elif mode == "oh":
            sprite = np.array(Image.fromarray(mouth_img, "RGBA").resize((int(mw * 0.70), int(mh * 0.95)), Image.Resampling.LANCZOS))
        elif mode == "ee":
            sprite = np.array(Image.fromarray(mouth_img, "RGBA").resize((int(mw * 1.02), max(8, int(mh * 0.48))), Image.Resampling.LANCZOS))
        else:
            sprite = np.array(Image.fromarray(mouth_img, "RGBA").resize((int(mw * 0.88), max(6, int(mh * 0.30))), Image.Resampling.LANCZOS))
        sh, sw = sprite.shape[:2]
        canvas = np.zeros_like(neutral)
        ox, oy = 232 - sw // 2, 156 - sh // 2
        canvas[oy:oy + sh, ox:ox + sw] = sprite
        return canvas

    mouths = {k: place_mouth(k) for k in ("ah", "oh", "ee", "mb")}

    def paint_special(kind: str) -> np.ndarray:
        rgb = np.zeros((64, 84, 3), np.uint8)
        aa = np.zeros((64, 84), np.uint8)
        lip = (186, 86, 98)
        inside = (96, 40, 52)
        if kind == "yuck":
            cv2.ellipse(aa, (42, 36), (26, 16), 0, 0, 360, 255, -1)
            rgb[:] = inside
            cv2.ellipse(rgb, (42, 40), (14, 8), 0, 0, 360, (214, 130, 128), -1)
            cv2.ellipse(aa, (42, 40), (14, 8), 0, 0, 360, 255, -1)
            cv2.ellipse(rgb, (42, 28), (24, 11), 10, 200, 340, lip, 4)
            cv2.ellipse(aa, (42, 28), (24, 11), 10, 200, 340, 255, 4)
        else:
            cv2.ellipse(aa, (42, 34), (12, 16), 0, 0, 360, 255, -1)
            rgb[:] = inside
            cv2.ellipse(rgb, (42, 34), (12, 16), 0, 0, 360, lip, 3)
            cv2.ellipse(aa, (42, 34), (12, 16), 0, 0, 360, 255, 3)
            cv2.ellipse(rgb, (42, 26), (7, 3), 0, 0, 360, (245, 236, 230), -1)
            cv2.ellipse(aa, (42, 26), (7, 3), 0, 0, 360, 220, -1)
        aa = cv2.GaussianBlur(aa, (0, 0), 1.1)
        layer = np.dstack([rgb, aa])
        canvas = np.zeros_like(neutral)
        ox, oy = 214 - 42, 172 - 32
        canvas[oy:oy + 64, ox:ox + 84] = layer
        return canvas

    mouths["yuck"] = paint_special("yuck")
    mouths["surprise"] = paint_special("surprise")

    blush = np.zeros_like(neutral)
    aa = np.zeros((H, W), np.uint8)
    cv2.ellipse(aa, (178, 156), (20, 12), 10, 0, 360, 140, -1)
    cv2.ellipse(aa, (262, 148), (20, 12), -10, 0, 360, 140, -1)
    blush[:, :, 0] = 236
    blush[:, :, 1] = 112
    blush[:, :, 2] = 138
    blush[:, :, 3] = cv2.GaussianBlur(aa, (0, 0), 4)

    parts = {
        "body": body,
        "bodyCheer": body_cheer,
        "head": head,
        "braidL": bL,
        "braidR": bR,
        "legL": take(neutral, leg_l),
        "legR": take(neutral, leg_r),
        "armUpL": take(cheer_canvas, arm_up_l),
        "armUpR": take(cheer_canvas, arm_up_r),
        "eyesClosed": eyes["closed"],
        "eyesHappy": eyes["happy"],
        "eyesSleepy": eyes["sleepy"],
        "mouthAh": mouths["ah"],
        "mouthOh": mouths["oh"],
        "mouthEe": mouths["ee"],
        "mouthMb": mouths["mb"],
        "mouthYuck": mouths["yuck"],
        "mouthSurprise": mouths["surprise"],
        "blush": blush,
    }

    anchors = {
        "body": [224, 430],
        "bodyCheer": [224, 430],
        "head": [224, 196],
        "braidL": [156, 176],
        "braidR": [300, 176],
        "legL": [192, 660],
        "legR": [270, 660],
        "armUpL": [132, 250],
        "armUpR": [330, 250],
        "eyesClosed": [224, 136],
        "eyesHappy": [224, 136],
        "eyesSleepy": [224, 136],
        "mouthAh": [214, 172],
        "mouthOh": [214, 172],
        "mouthEe": [214, 172],
        "mouthMb": [214, 172],
        "mouthYuck": [214, 172],
        "mouthSurprise": [214, 172],
        "blush": [220, 152],
    }

    meta = {"w": W, "h": H, "parts": {}}
    for name, img in parts.items():
        img = feather_alpha(img, 0.55)
        cropped, box = crop(img, 3)
        ax, ay = anchors[name]
        meta["parts"][name] = {
            **box,
            "anchor": [ax, ay],
            "pivot": [int(ax - box["x"]), int(ay - box["y"])],
        }
        Image.fromarray(cropped, "RGBA").save(OUT / f"{name}.png")
    (OUT / "parts.json").write_text(json.dumps(meta))
    print("parts", len(meta["parts"]))


if __name__ == "__main__":
    main()
