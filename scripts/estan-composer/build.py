"""Build a local, offline Composer from explicitly supplied private media."""
import argparse
import json
import re
from pathlib import Path
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parent
LIMIT = 64 * 1024 * 1024
MEDIA_TAG = re.compile(r'<script type="application/json" id="media">(.*?)</script>', re.S)
SAFE_URI = re.compile(r"data:image/webp;base64,[A-Za-z0-9+/]+={0,2}")
SAFE_ID = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")


def read_bundle(path: Path) -> str:
    # Read only the expected entry. Do not extract or execute any archive path.
    with ZipFile(path) as bundle:
        member = bundle.getinfo("Estan-Composer.html")
        if member.file_size > LIMIT:
            raise ValueError("Private bundle exceeds the supported size.")
        source = bundle.read(member).decode("utf-8")
    matches = MEDIA_TAG.findall(source)
    if len(matches) != 1:
        raise ValueError("Bundle does not contain one Composer media block.")
    return matches[0]


def media_json(text: str) -> str:
    data = json.loads(text)
    if data.get("schema") != "estan-composer-media/1":
        raise ValueError("Unsupported Composer media schema.")
    images, clips = data.get("images"), data.get("clips")
    if not isinstance(images, dict) or not 1 <= len(images) <= 1600:
        raise ValueError("Invalid source image inventory.")
    if not isinstance(clips, list) or not 1 <= len(clips) <= 24:
        raise ValueError("Invalid portrait inventory for this edition.")
    for key, image in images.items():
        if not key.isascii() or not key.isdecimal() or not SAFE_URI.fullmatch(image.get("uri", "")):
            raise ValueError("Source images must be embedded WebP data.")
    seen = set()
    for clip in clips:
        cid, events = clip.get("id"), clip.get("events")
        if not isinstance(cid, str) or not SAFE_ID.fullmatch(cid) or cid in seen:
            raise ValueError("Invalid or repeated portrait ID.")
        seen.add(cid)
        size = clip.get("size")
        if not isinstance(size, list) or len(size) != 2 or any(type(n) is not int or not 1 <= n <= 2048 for n in size):
            raise ValueError("Invalid portrait dimensions.")
        if not isinstance(clip.get("name"), str) or len(clip["name"]) > 100:
            raise ValueError("Invalid portrait name.")
        if not isinstance(events, list) or not 1 <= len(events) <= 1600 or not any(e.get("hit") is True for e in events):
            raise ValueError("A portrait must have a nonempty event plan with matches.")
        encountered = set()
        for event in events:
            index = event.get("i")
            if type(index) is not int or str(index) not in images or index in encountered or type(event.get("hit")) is not bool:
                raise ValueError("Invalid image encounter.")
            encountered.add(index)
            if event["hit"]:
                source, dest = event.get("src"), event.get("dst")
                if not SAFE_URI.fullmatch(event.get("patch", "")):
                    raise ValueError("A match needs an embedded crop.")
                if not isinstance(source, list) or len(source) != 4 or any(type(v) not in (float, int) or not 0 <= v <= 1 for v in source):
                    raise ValueError("Invalid source rectangle.")
                x, y, w, h = source
                if min(w, h) <= 0 or x + w > 1.000001 or y + h > 1.000001:
                    raise ValueError("Source rectangle outside photograph.")
                if not isinstance(dest, list) or len(dest) != 4 or any(type(v) is not int or v < 0 for v in dest):
                    raise ValueError("Invalid destination rectangle.")
                x, y, w, h = dest
                if min(w, h) <= 0 or x + w > size[0] or y + h > size[1]:
                    raise ValueError("Destination rectangle outside portrait.")
    # Prevent a file-supplied string from breaking out of the inert script tag.
    return json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--from-bundle", type=Path, help="private Estan-Composer.zip delivered separately")
    source.add_argument("--media", type=Path, help="local media JSON made from approved photographs")
    parser.add_argument("--out", type=Path, default=Path("outputs/composer/Estan-Composer.html"))
    p = parser.parse_args()
    try:
        if p.media and p.media.stat().st_size > LIMIT:
            raise ValueError("Private media exceeds the supported size.")
        media = media_json(read_bundle(p.from_bundle) if p.from_bundle else p.media.read_text(encoding="utf-8"))
        html = (ROOT / "shell.html").read_text(encoding="utf-8")
        script = (ROOT / "app.js").read_text(encoding="utf-8")
        if html.count("__MEDIA__") != 1 or html.count("__JS__") != 1 or "</script" in script.lower():
            raise ValueError("Invalid Composer template.")
        # Substitute in one pass: marker-looking text inside private names stays as data.
        out = re.sub(r"__MEDIA__|__JS__", lambda m: media if m[0] == "__MEDIA__" else script, html)
        p.out.parent.mkdir(parents=True, exist_ok=True)
        p.out.write_text(out, encoding="utf-8")
    except (KeyError, TypeError, AttributeError, ValueError, OSError) as e:
        parser.exit(2, f"Composer build: {e}\n")
    print(p.out)


if __name__ == "__main__":
    main()
