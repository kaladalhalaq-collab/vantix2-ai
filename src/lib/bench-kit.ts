/**
 * What is installed in a member's private machine: the packages, the fonts and `vx`, a small Python module that does
 * the things a model most often gets wrong by hand (Arabic text on a picture, frames of a video, what is said in it).
 * Raise KIT when anything here changes: machines set up earlier then update themselves.
 */
export const KIT = "1";
const FONTS_AT = "d50d12f162efc7bde4ce60f64b03949c56c9f317";
const FONTS: Record<string, string> = {
  "Cairo.ttf": "cairo/Cairo%5Bslnt%2Cwght%5D.ttf", "Tajawal-Regular.ttf": "tajawal/Tajawal-Regular.ttf", "Tajawal-Bold.ttf": "tajawal/Tajawal-Bold.ttf", "Amiri-Regular.ttf": "amiri/Amiri-Regular.ttf", "Amiri-Bold.ttf": "amiri/Amiri-Bold.ttf",
  "ArefRuqaa-Regular.ttf": "arefruqaa/ArefRuqaa-Regular.ttf", "ReemKufi.ttf": "reemkufi/ReemKufi%5Bwght%5D.ttf", "Lalezar-Regular.ttf": "lalezar/Lalezar-Regular.ttf", "Montserrat.ttf": "montserrat/Montserrat%5Bwght%5D.ttf", "PlayfairDisplay.ttf": "playfairdisplay/PlayfairDisplay%5Bwght%5D.ttf",
};
const PIP = "pillow numpy opencv-python-headless imageio-ffmpeg arabic-reshaper python-bidi pandas openpyxl python-docx python-pptx pypdf pypdfium2 matplotlib reportlab fonttools";
export const HOSTS = ["pypi.org", "files.pythonhosted.org", "*.githubusercontent.com", "huggingface.co", "*.huggingface.co", "*.hf.co", "registry.npmjs.org"];

/** Runs once per machine, in the home folder. Safe to repeat; two requests at once wait for each other. */
export const SETUP = `set -e
mkdir -p "$HOME/.vx/fonts" "$HOME/c"; cd "$HOME/.vx"
exec 9>lock; flock 9
[ "$(cat kit 2>/dev/null)" = "${KIT}" ] && exit 0
[ -x env/bin/python ] || python3 -m venv env
if command -v uv >/dev/null; then uv pip install -q --python env/bin/python ${PIP}; else env/bin/python -m pip install -q --disable-pip-version-check ${PIP}; fi
ln -sf "$(env/bin/python -c 'import imageio_ffmpeg as f; print(f.get_ffmpeg_exe())')" env/bin/ffmpeg
base=https://raw.githubusercontent.com/google/fonts/${FONTS_AT}/ofl
${Object.entries(FONTS).map(([f, u]) => `( [ -s "fonts/${f}" ] || { curl -fsSL --retry 3 -m 60 -o "fonts/${f}.part" "$base/${u}" && mv "fonts/${f}.part" "fonts/${f}"; } ) &`).join("\n")}
wait
[ -s fonts/Cairo.ttf ] || { echo "fonts could not be downloaded" >&2; exit 1; }
printf %s "${KIT}" > kit
`;

export const VX = String.raw`"""Helpers for the assistant's workspace. import vx"""
import glob, json, math, os, re, subprocess, sys
from PIL import Image, ImageCms, ImageDraw, ImageFilter, ImageFont, ImageOps, features

HOME = os.path.dirname(os.path.abspath(__file__))
FONTS = os.path.join(HOME, "fonts")
RAQM = features.check("raqm") and bool(features.check("fribidi"))
RTL = re.compile(r"[\u0590-\u08ff\ufb1d-\ufefc]")
PICS = (".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp", ".tif", ".tiff")

def fonts():
    "Names that text() accepts."
    return sorted({os.path.basename(f).split(".")[0].split("-")[0] for f in glob.glob(FONTS + "/*.ttf")})

def load(path):
    "Opens a picture upright and in sRGB."
    im = ImageOps.exif_transpose(Image.open(path))
    icc = im.info.get("icc_profile")
    if icc and im.mode in ("RGB", "RGBA"):
        try:
            import io
            alpha = im.getchannel("A") if im.mode == "RGBA" else None
            im = ImageCms.profileToProfile(im.convert("RGB"), ImageCms.ImageCmsProfile(io.BytesIO(icc)), ImageCms.createProfile("sRGB"), outputMode="RGB")
            if alpha: im.putalpha(alpha)
        except Exception: pass
        im.info.pop("icc_profile", None)
    return im if im.mode in ("RGB", "RGBA") else im.convert("RGBA" if "transparency" in im.info else "RGB")

def save(im, path, quality=94):
    if path.lower().endswith((".jpg", ".jpeg")): im.convert("RGB").save(path, quality=quality, subsampling=0)
    else: im.save(path)
    print(f"saved {path} {im.width}x{im.height}")
    return path

def font(name="Cairo", size=48, bold=False):
    files = {os.path.basename(f).lower(): f for f in glob.glob(FONTS + "/*.ttf")}
    n = str(name).lower().replace(" ", "").replace(".ttf", "")
    f = os.path.exists(str(name)) and name or files.get(f"{n}-{'bold' if bold else 'regular'}.ttf") or files.get(f"{n}.ttf") or files.get(f"{n}-regular.ttf") or files["cairo.ttf"]
    ft = ImageFont.truetype(f, max(4, int(size)), layout_engine=ImageFont.Layout.RAQM if RAQM else ImageFont.Layout.BASIC)
    try:
        axes = ft.get_variation_axes()
        ft.set_variation_by_axes([(700 if bold else 500) if a["maximum"] >= 700 else 0 for a in axes])
    except Exception: pass
    return ft

def _shape(line):
    "(text to draw, options): right-to-left lines joined and ordered correctly with or without the shaping library."
    if not RTL.search(line): return line, {}
    if RAQM: return line, {"direction": "rtl", "language": "ar"}
    import arabic_reshaper
    from bidi.algorithm import get_display
    return get_display(arabic_reshaper.ArabicReshaper({"delete_harakat": False}).reshape(line), base_dir="R"), {}

def _wrap(txt, ft, width):
    out = []
    for para in str(txt).split("\n"):
        cur = ""
        for w in para.split():
            t = f"{cur} {w}".strip(); s, o = _shape(t)
            if cur and ft.getlength(s, **o) > width: out.append(cur); cur = w
            else: cur = t
        out.append(cur)
    return out

def text(im, txt, box, font_name="Cairo", bold=False, size=None, color=None, align="center", valign="middle", shadow=True, spacing=1.45):
    """Writes text inside box = (left, top, right, bottom), in pixels or as fractions 0..1 of the picture. Arabic, English and
    mixed text are shaped, wrapped and fitted. size=None picks the largest size that fits (at most 6% of the picture's
    shorter side). color=None picks white or near-black from what is behind. Returns a new picture."""
    W, H = im.size
    l, t, r, b = [v * (W if i % 2 == 0 else H) if all(0 <= x <= 1 for x in box) else v for i, v in enumerate(box)]
    w, h = r - l, b - t
    if w < 8 or h < 8: raise ValueError("box is empty: use (left, top, right, bottom)")
    def lay(s):
        ft = font(font_name, s, bold); ls = _wrap(txt, ft, w)
        wide = max((ft.getlength(a, **o) for a, o in map(_shape, ls)), default=0)
        return ft, ls, wide <= w and len(ls) * s * spacing <= h
    if size: ft, lines, ok = lay(size)
    else:
        lo, hi = 8, max(9, int(min(W, H) * .06))
        while lo < hi:
            m = (lo + hi + 1) // 2
            if lay(m)[2]: lo = m
            else: hi = m - 1
        size = lo; ft, lines, ok = lay(size)
    if not ok: print(f"warning: the text does not fit the box at size {size}")
    tall = len(lines) * size * spacing
    y = t if valign == "top" else b - tall if valign == "bottom" else t + (h - tall) / 2
    if color is None:
        c = im.convert("L").crop((int(max(0, l)), int(max(0, y)), int(min(W, r)), int(min(H, y + tall + 1)))).resize((1, 1), Image.BOX).getpixel((0, 0))
        color = (255, 255, 255) if c < 165 else (18, 20, 26)
    layer = Image.new("L", im.size, 0); d = ImageDraw.Draw(layer)
    for i, ln in enumerate(lines):
        s, o = _shape(ln)
        if not s: continue
        a = align if align != "start" else ("right" if o or RTL.search(ln) else "left")
        x, an = {"center": ((l + r) / 2, "ms"), "right": (r, "rs"), "left": (l, "ls")}[a]
        d.text((x, y + size * spacing * i + size * spacing * .72), s, font=ft, fill=255, anchor=an, **o)
    out = im.convert("RGBA")
    if shadow:
        dark = sum(Image.new("RGB", (1, 1), color).getpixel((0, 0))) > 380
        soft = layer.filter(ImageFilter.GaussianBlur(max(1, size * .14))).point(lambda v: min(255, int(v * .75)))
        out.paste(Image.new("RGBA", im.size, (0, 0, 0, 255) if dark else (255, 255, 255, 255)), (0, 0), soft)
    out.paste(Image.new("RGBA", im.size, Image.new("RGB", (1, 1), color).getpixel((0, 0)) + (255,)), (0, 0), layer)
    if im.mode == "RGBA": out.putalpha(im.getchannel("A").point(lambda v: v) if im.getchannel("A").getextrema()[0] < 255 else 255)
    print(f"text: size {size}, {len(lines)} lines, x {int(l)}-{int(r)}, y {int(y)}-{int(y + tall)} of {W}x{H}")
    return out if im.mode == "RGBA" else out.convert("RGB")

def info(path):
    "Length, size and sound of a video or audio file."
    e = subprocess.run(["ffmpeg", "-hide_banner", "-i", path], capture_output=True, text=True, stdin=subprocess.DEVNULL).stderr
    m = re.search(r"Duration: (\d+):(\d+):([\d.]+)", e); v = re.search(r"Video: (\w+).*?(\d{2,5})x(\d{2,5})", e); f = re.search(r"([\d.]+) fps", e)
    rot = re.search(r"rotation of (-?[\d.]+)", e)
    wh = [int(v[2]), int(v[3])] if v else None
    if wh and rot and abs(round(float(rot[1]))) % 180 == 90: wh.reverse()
    return {"seconds": round(int(m[1]) * 3600 + int(m[2]) * 60 + float(m[3]), 2) if m else None, "size": wh, "codec": v and v[1], "fps": f and float(f[1]), "sound": " Audio: " in e}

def clock(s): return f"{int(s // 60)}:{int(s % 60):02d}" + (f".{int(s * 10 % 10)}" if s < 60 else "")

def sheets(path, out, start=0, end=None, n=18, per=9):
    "Frames of a video on numbered contact sheets (JPEG). Each frame shows its time."
    i = info(path); dur = i["seconds"] or 0
    if not i["size"]: raise ValueError("no picture in this file")
    a, b = max(0, float(start or 0)), min(dur, float(end) if end else dur)
    if b <= a: a, b = 0, dur
    W, H = i["size"]; k = 512 / max(W, H); w, h = int(W * k) // 2 * 2, int(H * k) // 2 * 2
    ts = [a + (b - a) * (j + .5) / n for j in range(n)]; made = []; cells = []
    for t in ts:
        p = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{t:.3f}", "-i", path, "-frames:v", "1", "-vf", f"scale={w}:{h}", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True, stdin=subprocess.DEVNULL).stdout
        if len(p) >= w * h * 3: cells.append((t, Image.frombytes("RGB", (w, h), p[:w * h * 3])))
    ft = font("Montserrat", 22, True)
    for s in range(0, len(cells), per):
        part = cells[s:s + per]; cols = min(3, len(part)); rows = math.ceil(len(part) / cols)
        im = Image.new("RGB", (cols * w, rows * h), "black"); d = ImageDraw.Draw(im)
        for j, (t, c) in enumerate(part):
            x, y = j % cols * w, j // cols * h; im.paste(c, (x, y)); lab = clock(t)
            d.rectangle((x, y, x + d.textlength(lab, font=ft) + 14, y + 30), fill="black"); d.text((x + 7, y + 3), lab, font=ft, fill="white")
        f = f"{out}-{s // per}.jpg"; im.save(f, quality=85); made.append(f)
    return made

def transcribe(path, language=None, start=0, end=None, model="small"):
    "What is said in a video or audio file, with times. language: 'ar', 'en'... or None to detect. About a minute of work per 2 to 3 minutes of sound."
    if not info(path)["sound"]: print("this file has no sound"); return []
    try: from faster_whisper import WhisperModel
    except ImportError:
        cmd = ["uv", "pip", "install", "-q", "--python", sys.executable, "faster-whisper"] if subprocess.run("command -v uv", shell=True, capture_output=True).returncode == 0 else [sys.executable, "-m", "pip", "install", "-q", "faster-whisper"]
        subprocess.run(cmd, check=True); from faster_whisper import WhisperModel
    wav = "/tmp/vx-sound.wav"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(start or 0), *(["-to", str(end)] if end else []), "-i", path, "-vn", "-ac", "1", "-ar", "16000", wav], check=True, stdin=subprocess.DEVNULL)
    import wave, numpy as np
    with wave.open(wav) as f: sound = np.frombuffer(f.readframes(f.getnframes()), np.int16).astype(np.float32) / 32768 # read here: the library's own reader breaks between versions
    segs, about = WhisperModel(model, device="cpu", compute_type="int8").transcribe(sound, language=language, vad_filter=True, beam_size=3)
    out = [(round(s.start + float(start or 0), 1), round(s.end + float(start or 0), 1), s.text.strip()) for s in segs]
    print(f"language: {about.language} ({about.language_probability:.0%})")
    for a, b, t in out: print(f"[{clock(a)} - {clock(b)}] {t}")
    if not out: print("no speech found")
    return out

def _view(out, start, end, paths):
    "Pictures the model can look at, made from any file it names. Prints them as JSON."
    made, notes = [], []
    for n, p in enumerate(paths):
        o = f"{out}/v{n}"; e = p.lower()
        try:
            if not os.path.exists(p): notes.append(f"{p}: no such file"); continue
            if e.endswith(PICS):
                im = load(p); size = im.size; im.thumbnail((1568, 1568))
                if im.mode == "RGBA": bg = Image.new("RGB", im.size, (128, 128, 128)); bg.paste(im, (0, 0), im); im = bg
                im.convert("RGB").save(o + ".jpg", quality=88); made.append([o + ".jpg", f"{p} ({size[0]}x{size[1]})"])
            elif e.endswith(".pdf"):
                import pypdfium2
                pdf = pypdfium2.PdfDocument(p); first = max(1, int(start or 1)); last = min(len(pdf), int(end or first + 3), first + 3)
                for q in range(first, last + 1): pdf[q - 1].render(scale=1.6).to_pil().convert("RGB").save(f"{o}-{q}.jpg", quality=85); made.append([f"{o}-{q}.jpg", f"{p} page {q} of {len(pdf)}"])
            else:
                i = info(p)
                if not i["size"]: notes.append(f"{p}: not a picture, PDF or video. {json.dumps(i)}"); continue
                for f in sheets(p, o, start, end): made.append([f, f"{p} frames, {json.dumps(i)}"])
        except Exception as x: notes.append(f"{p}: {str(x)[:200]}")
    print(json.dumps({"made": made[:6], "notes": notes}))

if __name__ == "__main__" and len(sys.argv) > 4 and sys.argv[1] == "view": _view(sys.argv[2], float(sys.argv[3] or 0), float(sys.argv[4] or 0), sys.argv[5:])
`;
