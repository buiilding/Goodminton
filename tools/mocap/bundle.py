"""Copy only explicitly selected small processed clips into the portable bundle."""

import json
import shutil
from pathlib import Path

root = Path(__file__).resolve().parents[2]
selection = json.loads((root / "tools/mocap/playable-selection.json").read_text())
out = root / "public/motion"
clips = []
for entry in selection["clips"]:
    source = root / entry["source"] / (entry["id"] + ".json")
    data = json.loads(source.read_text())
    if data["id"] != entry["id"] or data["format"] != "goodminton-motion-1":
        raise ValueError("Incorrect selected asset")
    shutil.copyfile(source, out / source.name)
    clips.append(
        {k: data[k] for k in ["id", "participant", "stroke", "skill", "duration"]}
        | {"url": source.name}
    )
(out / "catalog.json").write_text(
    json.dumps(
        {"format": "goodminton-motion-catalog-1", "clips": clips, "rejected": []},
        indent=2,
    )
)
(out / "playable.json").write_text(
    json.dumps(
        {"clips": [{k: e[k] for k in ["id", "label"]} for e in selection["clips"]]},
        indent=2,
    )
)
print("Bundled", len(clips), "selected clips; source videos are not copied.")
