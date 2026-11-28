"""
Guide video, steps 2 and 3: voice + frames + MP4.

Reads <build>/scenes.json and the scene PNGs written by server/prisma/guide-video.ts, then:
  - speaks each sentence, with Piper (offline, English) or Azure Neural TTS (e.g. Bengali, bn-BD),
  - draws one 1920x1080 frame per sentence: a title band (role, person, step) above the screen,
    with the sentence as a subtitle on the band below it,
  - joins frames and narration into an H.264/AAC MP4 with the ffmpeg that imageio-ffmpeg ships.

Run it with the tools venv (piper-tts, imageio-ffmpeg, pillow with raqm):

  English, offline:
    ~/.local/share/rg-guide-tools/venv/bin/python scripts/guide-video/build.py <build dir> docs/training/guide-video.mp4 \
      --piper ~/.local/share/rg-guide-tools/voices/en_US-lessac-medium.onnx

  Bengali, Azure (AZURE_SPEECH_KEY and AZURE_SPEECH_REGION in the environment, or in ~/.config/rg-guide/azure.env):
    ~/.local/share/rg-guide-tools/venv/bin/python scripts/guide-video/build.py <build dir> docs/training/guide-video-bn.mp4 \
      --azure bn-BD-NabanitaNeural --script docs/training/guide-video-bn.json

--script replaces each scene's role, title, person and narration with the translation (keyed by scene id).
Azure clips are cached in <build>/audio-<voice>/ by sentence, so a rebuild only pays for changed sentences.
"""
import argparse
import hashlib
import io
import json
import os
import re
import subprocess
import urllib.request
import wave
from pathlib import Path
from xml.sax.saxutils import escape

import imageio_ffmpeg
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ap = argparse.ArgumentParser()
ap.add_argument("build", type=Path)
ap.add_argument("out", type=Path)
voice_arg = ap.add_mutually_exclusive_group(required=True)
voice_arg.add_argument("--piper", type=Path, help="Piper voice .onnx (offline)")
voice_arg.add_argument("--azure", help="Azure neural voice name, e.g. bn-BD-NabanitaNeural")
ap.add_argument("--script", type=Path, help="translation JSON (role, title, person, narration per scene id)")
ap.add_argument("--rate", default="-6%", help="Azure speaking rate (SSML prosody), default -6%%")
args = ap.parse_args()

BUILD, OUT = args.build, args.out
REPO = Path(__file__).resolve().parents[2]
LOGO = REPO / "client/public/brand/rising-logo-white.png"
NOTO = "/usr/share/fonts/truetype/noto"

W, H = 1920, 1080
DEEP, SUN, INK, WHITE = (11, 79, 39), (252, 184, 19), (35, 31, 32), (255, 255, 255)
GAP_SENTENCE, GAP_SCENE, LEAD_IN, TAIL = 0.45, 1.1, 0.8, 2.0
SHOT_BOX = (280, 146, 1640, 911)  # 1360x765 (16:9); subtitles go on the band below it

frames_dir = BUILD / "frames"
audio_dir = BUILD / ("audio" if args.piper else f"audio-{args.azure}")
frames_dir.mkdir(exist_ok=True)
audio_dir.mkdir(exist_ok=True)
data = json.loads((BUILD / "scenes.json").read_text())
scenes = data["scenes"]
if args.script:
    tr = json.loads(args.script.read_text())
    people = tr.get("people", {})
    for s in scenes:
        t = tr["scenes"].get(s["id"])
        if not t:
            raise SystemExit(f"{args.script} has no entry for scene '{s['id']}'")
        s.update(role=t["role"], title=t["title"], narration=t["narration"], person=people.get(s["person"], s["person"]))


# --- Text: Latin and Bengali in one line. Noto Sans Bengali has no Latin letters, so each run gets its own font.
class Face:
    def __init__(self, size: int, bold: bool = False):
        w = "Bold" if bold else "Regular"
        self.latin = ImageFont.truetype(f"{NOTO}/NotoSans-{w}.ttf", size, layout_engine=ImageFont.Layout.RAQM)
        self.bengali = ImageFont.truetype(f"{NOTO}/NotoSansBengali-{w}.ttf", size, layout_engine=ImageFont.Layout.RAQM)
        asc, desc = self.latin.getmetrics()
        self.middle = (asc - desc) / 2  # baseline sits this far below the visual middle

    def runs(self, text: str) -> list[tuple[str, ImageFont.FreeTypeFont]]:
        # Bengali block plus the danda; spaces and punctuation stay with the run they sit in.
        out: list[tuple[str, ImageFont.FreeTypeFont]] = []
        for part in re.findall(r"[ঀ-৿।॥‌‍]+|[^ঀ-৿।॥‌‍]+", text):
            out.append((part, self.bengali if re.match(r"[ঀ-৿।॥]", part) else self.latin))
        return out

    def length(self, d: ImageDraw.ImageDraw, text: str) -> float:
        return sum(d.textlength(p, font=f) for p, f in self.runs(text))

    def draw(self, d: ImageDraw.ImageDraw, xy: tuple[float, float], text: str, fill, align: str = "l") -> None:
        """xy is the left (align l), centre (m) or right (r) edge, at the line's visual middle."""
        width = self.length(d, text)
        x = xy[0] - (width / 2 if align == "m" else width if align == "r" else 0)
        y = xy[1] + self.middle
        for part, font in self.runs(text):
            d.text((x, y), part, font=font, fill=fill, anchor="ls")
            x += d.textlength(part, font=font)


f_title = Face(44, bold=True)
f_role = Face(26, bold=True)
f_person = Face(28)
f_step = Face(26)
f_sub = Face(34)
logo = Image.open(LOGO).convert("RGBA")
logo = logo.resize((int(logo.width * 70 / logo.height), 70), Image.LANCZOS)


def wrap(d: ImageDraw.ImageDraw, text: str, face: Face, width: int) -> list[str]:
    lines, line = [], ""
    for word in text.split():
        trial = f"{line} {word}".strip()
        if face.length(d, trial) <= width:
            line = trial
        else:
            lines.append(line)
            line = word
    lines.append(line)
    return lines


def base_frame(i: int, scene: dict) -> Image.Image:
    img = Image.new("RGB", (W, H), DEEP)
    d = ImageDraw.Draw(img)
    # Title band: role chip, person, title; step counter and logo on the right.
    x, y = SHOT_BOX[0], 30
    role = scene["role"].upper()
    rw = f_role.length(d, role) + 36
    d.rounded_rectangle((x, y + 4, x + rw, y + 46), radius=21, fill=SUN)
    f_role.draw(d, (x + 18, y + 25), role, INK)
    if scene["person"]:
        f_person.draw(d, (x + rw + 18, y + 25), scene["person"], (214, 232, 220))
    f_title.draw(d, (x, y + 86), scene["title"], WHITE)
    img.paste(logo, (SHOT_BOX[2] - logo.width, 40), logo)
    f_step.draw(d, (SHOT_BOX[2] - logo.width - 28, 75), f"{i + 1} / {len(scenes)}", (170, 205, 182), align="r")
    # The screen, fitted inside the box keeping its shape (a phone stands upright), rounded, with a soft shadow.
    raw = Image.open(BUILD / scene["shot"]).convert("RGB")
    bw, bh = SHOT_BOX[2] - SHOT_BOX[0], SHOT_BOX[3] - SHOT_BOX[1]
    k = min(bw / raw.width, bh / raw.height)
    shot = raw.resize((round(raw.width * k), round(raw.height * k)), Image.LANCZOS)
    x0, y0 = SHOT_BOX[0] + (bw - shot.width) // 2, SHOT_BOX[1] + (bh - shot.height) // 2
    radius = 36 if shot.height > shot.width else 18
    mask = Image.new("L", shot.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, shot.width - 1, shot.height - 1), radius=radius, fill=255)
    shadow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle((x0, y0 + 10, x0 + shot.width, y0 + shot.height + 10), radius=radius, fill=(0, 0, 0, 110))
    img = Image.alpha_composite(img.convert("RGBA"), shadow.filter(ImageFilter.GaussianBlur(14))).convert("RGB")
    img.paste(shot, (x0, y0), mask)
    return img


def with_subtitle(img: Image.Image, text: str) -> Image.Image:
    # On the green band under the screen, so it never hides what's on it.
    img = img.copy()
    d = ImageDraw.Draw(img)
    lines = wrap(d, text, f_sub, 1640)
    lh = 48 if len(lines) < 3 else 46
    area_top, area_bottom = SHOT_BOX[3] + 14, H - 8
    top = area_top + (area_bottom - area_top - lh * len(lines)) / 2
    for n, line in enumerate(lines):
        f_sub.draw(d, (W / 2, top + n * lh + lh / 2), line, WHITE, align="m")
    return img


# --- Voices. Both return (sample rate, 16-bit mono PCM bytes).
def azure_settings() -> tuple[str, str]:
    key, region = os.environ.get("AZURE_SPEECH_KEY"), os.environ.get("AZURE_SPEECH_REGION")
    env = Path.home() / ".config/rg-guide/azure.env"
    if (not key or not region) and env.exists():
        for line in env.read_text().splitlines():
            k, _, v = line.partition("=")
            if k.strip() == "AZURE_SPEECH_KEY":
                key = key or v.strip()
            if k.strip() == "AZURE_SPEECH_REGION":
                region = region or v.strip()
    if not key or not region:
        raise SystemExit("Set AZURE_SPEECH_KEY and AZURE_SPEECH_REGION (or put them in ~/.config/rg-guide/azure.env).")
    return key, region


def read_wav(blob: bytes) -> tuple[int, bytes]:
    with wave.open(io.BytesIO(blob), "rb") as w:
        return w.getframerate(), w.readframes(w.getnframes())


if args.piper:
    from piper import PiperVoice, SynthesisConfig

    piper_voice = PiperVoice.load(str(args.piper))
    piper_config = SynthesisConfig(length_scale=1.12)

    def speak(text: str) -> tuple[int, bytes]:
        buf = io.BytesIO()
        with wave.open(buf, "wb") as w:
            piper_voice.synthesize_wav(text, w, syn_config=piper_config)
        return read_wav(buf.getvalue())
else:
    AZ_KEY, AZ_REGION = azure_settings()
    lang = "-".join(args.azure.split("-")[:2])

    def speak(text: str) -> tuple[int, bytes]:
        cached = audio_dir / f"{hashlib.sha1(f'{args.rate}|{text}'.encode()).hexdigest()[:16]}.wav"
        if not cached.exists():
            ssml = (f'<speak version="1.0" xml:lang="{lang}"><voice name="{args.azure}">'
                    f'<prosody rate="{args.rate}">{escape(text)}</prosody></voice></speak>')
            req = urllib.request.Request(
                f"https://{AZ_REGION}.tts.speech.microsoft.com/cognitiveservices/v1",
                data=ssml.encode("utf-8"), method="POST",
                headers={"Ocp-Apim-Subscription-Key": AZ_KEY, "Content-Type": "application/ssml+xml",
                         "X-Microsoft-OutputFormat": "riff-24khz-16bit-mono-pcm", "User-Agent": "rg-guide-video"})
            with urllib.request.urlopen(req, timeout=60) as r:
                cached.write_bytes(r.read())
        return read_wav(cached.read_bytes())


rate = None
pcm = bytearray()
concat = []


def silence(seconds: float) -> bytes:
    return b"\x00\x00" * int(rate * seconds)


for i, scene in enumerate(scenes):
    base = base_frame(i, scene)
    for j, sentence in enumerate(scene["narration"]):
        r, speech = speak(sentence)
        if rate and r != rate:
            raise SystemExit(f"sample rate changed mid-video ({rate} → {r})")
        rate = r
        lead = LEAD_IN if (i == 0 and j == 0) else 0
        after = GAP_SCENE if j == len(scene["narration"]) - 1 else GAP_SENTENCE
        if i == len(scenes) - 1 and j == len(scene["narration"]) - 1:
            after = TAIL
        chunk = silence(lead) + speech + silence(after)
        pcm += chunk
        frame = frames_dir / f"{i:02d}-{j}.png"
        with_subtitle(base, sentence).save(frame)
        concat.append((frame, len(chunk) / 2 / rate))
    print(f"scene {i + 1}/{len(scenes)} {scene['id']}")

narration = BUILD / "narration.wav"
with wave.open(str(narration), "wb") as w:
    w.setnchannels(1)
    w.setsampwidth(2)
    w.setframerate(rate)
    w.writeframes(bytes(pcm))

lines = []
for frame, secs in concat:
    lines += [f"file '{frame}'", f"duration {secs:.3f}"]
lines.append(f"file '{concat[-1][0]}'")  # the concat demuxer needs the last file twice to honour its duration
(BUILD / "frames.txt").write_text("\n".join(lines) + "\n")

subprocess.run([
    imageio_ffmpeg.get_ffmpeg_exe(), "-y", "-loglevel", "error",
    "-f", "concat", "-safe", "0", "-i", str(BUILD / "frames.txt"),
    "-i", str(narration),
    "-vf", "fps=30,format=yuv420p",
    "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-tune", "stillimage",
    "-c:a", "aac", "-b:a", "128k",
    "-movflags", "+faststart", "-shortest", str(OUT),
], check=True)
total = len(pcm) / 2 / rate
print(f"wrote {OUT} ({int(total // 60)}:{int(total % 60):02d}, {OUT.stat().st_size / 1e6:.1f} MB)")
