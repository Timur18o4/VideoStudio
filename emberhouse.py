"""Run the supplied local film job while the frontend holds its application lock."""
import hashlib
import json
import os
import re
import shutil
import subprocess
import time
from fractions import Fraction
from pathlib import Path

from engine import CREATE_FLAGS, atomic_json, check_engine
from media import binary
from setup_engine import install


def verify_video(engine, movie):
    result = subprocess.run(
        [binary(engine, "ffprobe"), "-v", "error", "-count_frames", "-show_streams",
         "-of", "json", str(movie)], capture_output=True, check=True, timeout=180,
        creationflags=CREATE_FLAGS)
    streams = json.loads(result.stdout)["streams"]
    video = next((s for s in streams if s["codec_type"] == "video"), {})
    if not (video.get("width") == 720 and video.get("height") == 1280
            and Fraction(video.get("avg_frame_rate", "0")) == 24
            and video.get("nb_read_frames") == "264"
            and abs(float(video.get("duration", 0)) - 11) < 1 / 24
            and any(s["codec_type"] == "audio" for s in streams)):
        raise RuntimeError(f"Die Exportprüfung ist fehlgeschlagen: {movie}")
    levels = subprocess.run(
        [binary(engine, "ffmpeg"), "-nostdin", "-hide_banner", "-i", str(movie),
         "-map", "0:a:0", "-af", "volumedetect", "-f", "null", "-"],
        capture_output=True, check=True, timeout=90, creationflags=CREATE_FLAGS)
    peak = re.search(rb"max_volume:\s*([-\d.]+) dB", levels.stderr)
    if not peak or float(peak[1]) <= -90:
        raise RuntimeError(f"Die Tonspur enthält kein messbares Tonsignal: {movie}")


def run(studio):
    recipe = Path(__file__).with_name("EMBERHOUSE.json").read_bytes()
    request = json.loads(recipe)
    fingerprint = hashlib.sha256(recipe).hexdigest()
    receipt = studio.data / "emberhouse-auftrag.json"
    previous = json.loads(receipt.read_text(encoding="utf-8")) if receipt.exists() else {}
    job = previous.get("job", "")
    jobs = studio.data / "jobs"
    reusable = False
    if previous.get("recipe") == fingerprint and re.fullmatch(r"\d{8}-\d{6}-[0-9a-f]{8}", job):
        status = jobs / job / "status.json"
        reusable = (status.is_file() and json.loads(status.read_text(encoding="utf-8")).get("state") == "done"
                    and (status.parent / "video.mp4").is_file())
    if not reusable:
        last_report = 0.0

        def progress(message, percent=None):
            nonlocal last_report
            now = time.monotonic()
            if percent is None or now - last_report >= 5:
                print(message, flush=True)
                last_report = now

        if check_engine(studio.engine, studio.manifest):
            print("Die lokale Video-KI wird eingerichtet.", flush=True)
            install(studio.engine, studio.data, studio.manifest, progress)
        if studio.preview_prompt(request)["prompt"] != request["scene"]:
            raise RuntimeError("Die Textvorschau weicht vom Originalprompt ab.")
        job = studio.create(request)["id"]
        atomic_json(receipt, {"recipe": fingerprint, "job": job})
        while studio.runner.busy:
            snapshot = studio.runner.snapshot()
            progress(snapshot["message"], snapshot.get("progress") or 0)
            time.sleep(2)
        status = studio.runner.snapshot()
        if status["state"] != "done":
            raise RuntimeError(f"{status['message']} (Auftragsordner: {jobs / job})")

    movie = jobs / job / "video.mp4"
    verify_video(studio.engine, movie)
    folder = studio.data.parent / "Ergebnisse" / job
    folder.mkdir(parents=True, exist_ok=True)
    target = folder / "EMBERHOUSE.mp4"
    temporary = target.with_suffix(".tmp")
    shutil.copyfile(movie, temporary)
    os.replace(temporary, target)
    print(f"Fertig: {target}", flush=True)
    return target
