"""Create local-only browser-compatible excerpts; alignment is explicitly estimated.

No video is required to play the processed animations. Adjust video-alignment.json
after visual review to replace the initial candidate pairings with verified anchors.
"""

import argparse
import json
from pathlib import Path
import subprocess
import imageio_ffmpeg


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--raw", default="data/mocap/Data Archive Part2/Sub09")
    p.add_argument("--clips", default="public/motion")
    p.add_argument("--out", default="public/motion-local")
    p.add_argument("--alignment", default="tools/mocap/video-alignment.json")
    a = p.parse_args()
    config = json.loads(Path(a.alignment).read_text())
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    result = {}
    for clip_id, views in config["anchors"].items():
        clip = json.loads((Path(a.clips) / (clip_id + ".json")).read_text())
        contact = next(
            e["time"] for e in clip["events"] if e["name"] == "contact-estimate"
        )
        result[clip_id] = {}
        for view, anchor in views.items():
            src = Path(a.raw) / f"Forehand Clear {view.capitalize()} Video.mov"
            if not src.exists():
                print(f"Missing {src}; skipping")
                continue
            start = max(0, anchor - contact)
            target = out / f"{clip_id}-{view}.mp4"
            subprocess.run(
                [
                    imageio_ffmpeg.get_ffmpeg_exe(),
                    "-hide_banner",
                    "-loglevel",
                    "error",
                    "-y",
                    "-ss",
                    f"{start:.6f}",
                    "-i",
                    str(src),
                    "-t",
                    str(clip["duration"] + 0.25),
                    "-map",
                    "0:v:0",
                    "-an",
                    "-c:v",
                    "libx264",
                    "-preset",
                    "fast",
                    "-crf",
                    "20",
                    "-pix_fmt",
                    "yuv420p",
                    "-movflags",
                    "+faststart",
                    str(target),
                ],
                check=True,
            )
            result[clip_id][view] = {
                "url": f"/motion-local/{target.name}",
                "offset": round(anchor - start - contact, 6),
                "sourceFile": src.name,
                "sourceStartSeconds": round(start, 6),
                "anchorVideoSeconds": anchor,
                "status": config["status"],
                "uncertaintySeconds": config["uncertaintySeconds"],
                "note": "Source video candidate · ordinal pairing, estimated alignment; exact stroke identity unverified.",
            }
            print(target, flush=True)
    (out / "videos.json").write_text(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
