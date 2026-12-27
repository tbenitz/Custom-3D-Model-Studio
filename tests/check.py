"""Check every shard in the published asset manifest with the standard library."""
import gzip
import io
import json
from collections import Counter
from pathlib import Path
from struct import unpack_from
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]


def read_json(name):
    return json.loads((ROOT / "src" / (name + ".json")).read_text())


def check_archives():
    seen, pieces, records = set(), set(), {}
    for name, (count, keys) in read_json("manifest").items():
        paths = [ROOT / "assets" / f"{name}{i}.bin" for i in range(count)]
        pieces.update(paths)
        raw = b"".join(p.read_bytes() for p in paths)
        if not keys:
            data = gzip.decompress(raw)
            if name == "wasm":
                assert data.startswith(b"\x00asm")
            else:
                with ZipFile(io.BytesIO(data)) as z:
                    assert z.testzip() is None
                    assert any(file.endswith(".tflite") for file in z.namelist())
            continue
        with ZipFile(io.BytesIO(raw)) as z:
            assert sorted(z.namelist()) == sorted(keys)
            for key in keys:
                assert key not in seen, key
                seen.add(key)
                data = z.read(key)
                if key.endswith(".webp"):
                    assert data[:4] == b"RIFF" and data[8:12] == b"WEBP", key
                    continue
                data = gzip.decompress(data)
                n = unpack_from("<I", data)[0]
                meta, layout = json.loads(data[4 : n + 4])
                for kind, start, size in layout.values():
                    width = {"<u2": 2, "<i2": 2, "|u1": 1, "<f4": 4}[kind]
                    assert (n+4+start) % width == 0
                    assert n+4+start+width*size <= len(data), key
                records[key[:-3]] = (meta, {k:v[2] for k,v in layout.items()})
    assert set((ROOT / "assets").glob("*.bin")) == pieces
    print(f"{len(pieces)} asset shards and {len(seen)} named resources verified")
    return records


def check_data(data):
    body, mesh = data["body"]
    bones = body["bones"]
    assert len(bones) == 55
    assert mesh["bw"] == mesh["bi"] == mesh["position"] // 3 * 4
    for name in bones:
        path = []
        while name:
            assert name not in path
            path.append(name)
            name = bones[name][0]
        assert path[-1] == "Hips"
    targets, shapes = data["targets"]
    assert len(targets) == 594
    assert sum(group == "faceunits" for group, _, _ in targets.values()) == 52
    for _, start, size in targets.values():
        assert (start + size) * 4 <= shapes["values"]
    items = read_json("items")
    groups = Counter(row[1] for row in items)
    assert groups["Hair"] >= 34
    assert sum(groups[k] for k in ["Outfit","Top","Bottom","Hat","Shoes","Glasses","Jewelry"]) >= 100
    for name, *_ in items:
        _, shape = data[name]
        assert shape["ref"] * 2 == shape["uv"]
        assert shape["index"] % 3 == 0
        assert shape["ids"] == shape["off"]
    # Rotations are stored in BVH traversal order. Dictionary insertion order
    # would instead send the left leg to the spine and the right arm to a foot.
    order, motion = read_json("motions")
    assert order == ("Hips LeftUpLeg LeftLeg LeftFoot LeftToeBase RightUpLeg RightLeg "
                     "RightFoot RightToeBase Spine Spine1 Spine2 Neck Head LeftShoulder "
                     "LeftArm LeftForeArm LeftHand RightShoulder RightArm RightForeArm RightHand").split()
    assert set(order) <= set(bones)
    assert len(set(m["id"] for m in motion)) >= 275
    for clip in motion:
        _, shape = data["mc" + clip["id"]]
        assert shape["r"] == len(order) * shape["p"]
        assert abs(shape["p"]/3 - 1 - clip["duration"] * 20) < .06
    hands = read_json("hands")
    assert len({t["id"] for t in hands}) == 64
    for take in hands:
        _, shape = data["hc" + take["id"]]
        assert shape["r"] % (15 * 3 * 2) == 0
    print(f"{len(bones)} joints, {len(targets)} morph targets, {len(items)} attachments, "
          f"{len(motion)} body clips, {len(hands)} two-sided hand takes verified")


if __name__ == "__main__":
    check_data(check_archives())
