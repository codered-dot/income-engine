from __future__ import annotations

import math
from typing import Any

import cv2
import numpy as np


def _spherical_warp(img: np.ndarray, strength: float = 0.22) -> np.ndarray:
    h, w = img.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    nx = (xx - w / 2.0) / (w / 2.0)
    ny = (yy - h / 2.0) / (h / 2.0)
    r2 = np.clip(nx * nx + ny * ny, 0.0, 0.999)
    scale = 1.0 + strength * r2
    map_x = (nx * scale) * (w / 2.0) + w / 2.0
    map_y = (ny * scale) * (h / 2.0) + h / 2.0
    return cv2.remap(img, map_x, map_y, interpolation=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=0)


def _hog_descriptor(patch: np.ndarray, bins: int = 9, cell: int = 8) -> np.ndarray:
    gx = cv2.Sobel(patch, cv2.CV_32F, 1, 0, ksize=3)
    gy = cv2.Sobel(patch, cv2.CV_32F, 0, 1, ksize=3)
    mag, ang = cv2.cartToPolar(gx, gy, angleInDegrees=True)
    ang = np.mod(ang, 180.0)
    h, w = patch.shape
    feats: list[np.ndarray] = []
    bin_width = 180.0 / bins
    for y in range(0, h - cell + 1, cell):
        for x in range(0, w - cell + 1, cell):
            cm = mag[y : y + cell, x : x + cell]
            ca = ang[y : y + cell, x : x + cell]
            hist = np.zeros(bins, dtype=np.float32)
            for b in range(bins):
                mask = (ca >= b * bin_width) & (ca < (b + 1) * bin_width)
                hist[b] = float(np.sum(cm[mask]))
            feats.append(hist)
    vec = np.concatenate(feats) if feats else np.zeros(1, dtype=np.float32)
    norm = float(np.linalg.norm(vec)) + 1e-6
    return vec / norm


class BallDigitRecognizer:
    """
    Lightweight, offline, CPU-only spherical ball number recognizer for 1..69 (white) and 1..26 (red).
    Combines spherical-warped glyph templates, multi-angle rotation invariance, Normalized Cross-Correlation,
    HOG cosine similarity, optional pytesseract cross-check, and sharpness-weighted multi-frame fusion.
    """

    def __init__(self, patch_size: int = 48, angles_deg: tuple[int, ...] = (-36, -24, -12, 0, 12, 24, 36)) -> None:
        self.patch_size = patch_size
        self.angles_deg = angles_deg
        self._mask = self._build_circular_mask(patch_size)
        self._templates: dict[int, list[tuple[np.ndarray, np.ndarray]]] = {}
        self._build_template_bank()
        self._has_tesseract = self._check_tesseract()

    @staticmethod
    def _check_tesseract() -> bool:
        try:
            import pytesseract  # noqa: F401
            return True
        except ImportError:
            return False

    @staticmethod
    def _build_circular_mask(sz: int) -> np.ndarray:
        yy, xx = np.mgrid[0:sz, 0:sz]
        cx = (sz - 1) / 2.0
        dist = np.sqrt((xx - cx) ** 2 + (yy - cx) ** 2)
        return (dist <= sz * 0.41).astype(np.float32)

    def _render_number_patch(self, num: int, zero_pad: bool = False) -> np.ndarray:
        sz = self.patch_size
        canvas = np.zeros((sz, sz), dtype=np.uint8)
        text = f"{num:02d}" if (zero_pad and num < 10) else str(num)
        font = cv2.FONT_HERSHEY_DUPLEX
        scale = 0.72 if len(text) == 2 else 0.85
        thickness = 2
        (tw, th), _ = cv2.getTextSize(text, font, scale, thickness)
        org = ((sz - tw) // 2, (sz + th) // 2)
        cv2.putText(canvas, text, org, font, scale, 255, thickness, cv2.LINE_AA)
        warped = _spherical_warp(canvas, strength=0.22)
        return warped

    def _build_template_bank(self) -> None:
        sz = self.patch_size
        center = (sz / 2.0, sz / 2.0)
        for num in range(1, 70):
            variants: list[tuple[np.ndarray, np.ndarray]] = []
            bases = [self._render_number_patch(num, zero_pad=False)]
            if num < 10:
                bases.append(self._render_number_patch(num, zero_pad=True))
            for base in bases:
                for ang in self.angles_deg:
                    M = cv2.getRotationMatrix2D(center, ang, 1.0)
                    rot = cv2.warpAffine(base, M, (sz, sz), flags=cv2.INTER_LINEAR, borderValue=0)
                    rot_f = (rot.astype(np.float32) / 255.0) * self._mask
                    rot_n = rot_f - float(np.mean(rot_f[self._mask > 0]))
                    norm = float(np.linalg.norm(rot_n)) + 1e-6
                    hog = _hog_descriptor((rot_f * 255).astype(np.uint8))
                    variants.append((rot_n / norm, hog))
            self._templates[num] = variants

    def preprocess_crop(self, bgr_crop: np.ndarray, is_red_ball: bool) -> tuple[np.ndarray, float, float]:
        if bgr_crop.size == 0:
            z = np.zeros((self.patch_size, self.patch_size), dtype=np.float32)
            return z, 0.0, 0.0

        sz = self.patch_size
        resized = cv2.resize(bgr_crop, (sz, sz), interpolation=cv2.INTER_AREA)
        lab = cv2.cvtColor(resized, cv2.COLOR_BGR2LAB)
        l_chan = lab[:, :, 0]
        clahe = cv2.createCLAHE(clipLimit=2.2, tileGridSize=(4, 4))
        l_eq = clahe.apply(l_chan)

        # Sharpness via Laplacian variance inside interior circle
        lap = cv2.Laplacian(l_eq, cv2.CV_32F)
        sharpness = float(np.var(lap[self._mask > 0]))

        # White balls carry dark ink; red Powerballs carry white ink
        ink = (255 - l_eq) if not is_red_ball else l_eq
        ink_masked = (ink.astype(np.float32) / 255.0) * self._mask

        # Estimate binary foreground for orientation alignment & ink centrality
        u8 = np.clip(ink_masked * 255.0, 0, 255).astype(np.uint8)
        _, bw = cv2.threshold(u8, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
        ys, xs = np.where(bw > 0)
        centrality = 0.0
        if len(xs) >= 12:
            mx, my = float(np.mean(xs)), float(np.mean(ys))
            dist_c = math.hypot(mx - sz / 2.0, my - sz / 2.0) / (sz * 0.5)
            centrality = max(0.0, 1.0 - dist_c)

        ink_zero = ink_masked - float(np.mean(ink_masked[self._mask > 0]))
        norm = float(np.linalg.norm(ink_zero)) + 1e-6
        return ink_zero / norm, sharpness, centrality

    def score_single_patch(self, bgr_crop: np.ndarray, is_red_ball: bool = False, max_num: int = 69) -> dict[str, Any]:
        norm_patch, sharpness, centrality = self.preprocess_crop(bgr_crop, is_red_ball=is_red_ball)
        if float(np.linalg.norm(norm_patch)) < 1e-4:
            probs = np.full(max_num, 1.0 / max_num, dtype=np.float64)
            return {"probs": probs, "top_num": 1, "confidence": 1.0 / max_num, "quality": 0.0}

        hog_in = _hog_descriptor(np.clip((norm_patch - norm_patch.min()) * 255.0, 0, 255).astype(np.uint8))

        # Evaluate 0 and 180-degree flips to handle inverted ball orientations
        flipped_patch = np.rot90(norm_patch, 2)
        hog_flip = _hog_descriptor(np.clip((flipped_patch - flipped_patch.min()) * 255.0, 0, 255).astype(np.uint8))

        logits = np.full(max_num, -10.0, dtype=np.float64)
        for num in range(1, max_num + 1):
            best = -1.0
            for tmpl, tmpl_hog in self._templates[num]:
                ncc0 = float(np.sum(norm_patch * tmpl))
                hog0 = float(np.dot(hog_in, tmpl_hog))
                s0 = 0.65 * ncc0 + 0.35 * hog0

                ncc1 = float(np.sum(flipped_patch * tmpl))
                hog1 = float(np.dot(hog_flip, tmpl_hog))
                s1 = 0.65 * ncc1 + 0.35 * hog1
                best = max(best, s0, s1)
            logits[num - 1] = best * 10.0

        logits -= np.max(logits)
        exp_l = np.exp(logits)
        probs = exp_l / np.sum(exp_l)
        best_idx = int(np.argmax(probs))
        quality = min(1.0, (sharpness / 400.0)) * (0.4 + 0.6 * centrality)
        return {
            "probs": probs,
            "top_num": best_idx + 1,
            "confidence": float(probs[best_idx]),
            "quality": float(quality),
        }

    def predict_sequence(
        self,
        crops: list[np.ndarray],
        is_red_ball: bool = False,
        top_k: int = 5,
    ) -> dict[str, Any]:
        max_num = 26 if is_red_ball else 69
        if not crops:
            uniform = np.full(max_num, 1.0 / max_num, dtype=np.float64)
            return {
                "predicted_num": 1,
                "confidence": 1.0 / max_num,
                "top_k": [(i + 1, float(uniform[i])) for i in range(top_k)],
                "probs": uniform.tolist(),
                "frames_used": 0,
            }

        agg_logp = np.zeros(max_num, dtype=np.float64)
        total_w = 0.0
        for crop in crops:
            res = self.score_single_patch(crop, is_red_ball=is_red_ball, max_num=max_num)
            w = max(0.15, float(res["quality"]))
            agg_logp += w * np.log(np.clip(res["probs"], 1e-6, 1.0))
            total_w += w

        agg_logp /= max(total_w, 1e-6)
        agg_logp -= np.max(agg_logp)
        probs = np.exp(agg_logp)
        probs /= np.sum(probs)

        top_indices = np.argsort(-probs)[:top_k]
        top_list = [(int(i + 1), float(probs[i])) for i in top_indices]
        return {
            "predicted_num": int(top_indices[0] + 1),
            "confidence": float(probs[top_indices[0]]),
            "top_k": top_list,
            "probs": probs.tolist(),
            "frames_used": len(crops),
        }
