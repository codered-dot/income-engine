import importlib.util
import json
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("video_metrics", str(ROOT / "os" / "video_metrics.py"))
vm = importlib.util.module_from_spec(spec)
spec.loader.exec_module(vm)


class VideoMetricsCliTest(unittest.TestCase):
    def setUp(self):
        self.td = tempfile.TemporaryDirectory()
        self.tmp = Path(self.td.name)

    def tearDown(self):
        self.td.cleanup()

    def _make_av(self, name: str, audio_filter: str, dur: int = 3) -> Path:
        p = self.tmp / name
        subprocess.run([
            "ffmpeg", "-y", "-v", "error",
            "-f", "lavfi", "-i", f"testsrc2=size=1920x1080:rate=30:duration={dur}",
            "-f", "lavfi", "-i", f"{audio_filter}:d={dur}",
            "-c:v", "libx264", "-preset", "ultrafast", "-b:v", "8500k",
            "-c:a", "aac", "-b:a", "192k", "-shortest", str(p),
        ], check=True)
        return p

    def test_clip_mode_clean_noise_passes_and_harmonic_voice_fails_closed(self):
        clean = self._make_av("clean.mp4", "anoisesrc=color=pink:amplitude=0.015:sample_rate=48000")
        self.assertEqual(vm.main(["--clip", str(clean), "--json"]), 0)

        voice = self._make_av("voice.mp4", "aevalsrc=0.4*sin(2*PI*180*t)+0.5*sin(2*PI*540*t)+0.35*sin(2*PI*1620*t):s=48000")
        self.assertEqual(vm.main(["--clip", str(voice), "--json"]), 1)

    def test_short_long_cli_writes_video_metrics_json_and_enforces_vmaf_bar(self):
        short_mp4 = self._make_av("short.mp4", "anoisesrc=color=pink:amplitude=0.015:sample_rate=48000")
        long_mp4 = self._make_av("long.mp4", "anoisesrc=color=pink:amplitude=0.015:sample_rate=48000", dur=4)
        short_ref = self._make_av("short_ref.mkv", "anoisesrc=color=pink:amplitude=0.015:sample_rate=48000")
        long_ref = self._make_av("long_ref.mkv", "anoisesrc=color=pink:amplitude=0.015:sample_rate=48000")
        out_json = self.tmp / "video-metrics.json"

        orig_run = subprocess.run

        def fake_libvmaf_run(cmd, *a, **kw):
            if any("libvmaf" in str(x) for x in cmd):
                for part in cmd:
                    if "log_path=" in str(part):
                        lp = str(part).split("log_path=")[1]
                        Path(lp).write_text(json.dumps({"pooled_metrics": {"vmaf": {"mean": 94.2, "min": 91.0}}}), encoding="utf-8")
                return subprocess.CompletedProcess(cmd, 0, "", "")
            return orig_run(cmd, *a, **kw)

        if not vm._vm_ffmpeg_has_libvmaf():
            with mock.patch.object(vm, "_vm_ffmpeg_has_libvmaf", return_value=True), mock.patch.object(vm.subprocess, "run", side_effect=fake_libvmaf_run):
                rc = vm.main(["--short", str(short_mp4), "--long", str(long_mp4), "--short-ref", str(short_ref), "--long-ref", str(long_ref), "--out", str(out_json)])
        else:
            rc = vm.main(["--short", str(short_mp4), "--long", str(long_mp4), "--short-ref", str(short_ref), "--long-ref", str(long_ref), "--out", str(out_json)])

        self.assertEqual(rc, 0)
        data = json.loads(out_json.read_text(encoding="utf-8"))
        self.assertTrue(data["ok"])
        self.assertGreaterEqual(data["short"]["vmaf"], 88.0)
        self.assertGreaterEqual(data["long"]["vmaf"], 88.0)
        self.assertLess(data["short"]["speech_prob_max"], 0.05)
        self.assertLess(data["long"]["speech_prob_max"], 0.05)

    def test_missing_reference_fails_closed(self):
        short_mp4 = self._make_av("only_short.mp4", "anoisesrc=color=pink:amplitude=0.015:sample_rate=48000")
        with self.assertRaises(FileNotFoundError):
            vm.main(["--short", str(short_mp4), "--long", str(short_mp4), "--out", str(self.tmp / "m.json")])


if __name__ == "__main__":
    unittest.main()