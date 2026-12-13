"""見本の3Dモデル models/sample-equipment.glb を作る（標準ライブラリだけ使用）。

箱を組み合わせた架空の「ポンプ設備」。単位はメートル（glTFの決まり）。
使い方: python tools/make_sample_model.py
"""
import json
import struct
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "models" / "sample-equipment.glb"

# (名前, 中心x, 底面y, 中心z, 幅x, 高さy, 奥行z, 色RGB)
PARTS = [
    ("base", 0.0, 0.0, 0.0, 0.80, 0.05, 0.45, (0.45, 0.47, 0.50)),
    ("motor", -0.20, 0.05, 0.0, 0.32, 0.24, 0.24, (0.15, 0.35, 0.75)),
    ("motor-fan-cover", -0.39, 0.07, 0.0, 0.06, 0.20, 0.20, (0.10, 0.10, 0.12)),
    ("coupling", -0.01, 0.13, 0.0, 0.06, 0.08, 0.08, (0.85, 0.75, 0.10)),
    ("pump", 0.17, 0.05, 0.0, 0.28, 0.28, 0.28, (0.90, 0.45, 0.10)),
    ("inlet-pipe", 0.36, 0.12, 0.0, 0.14, 0.10, 0.10, (0.70, 0.70, 0.72)),
    ("outlet-pipe", 0.17, 0.33, 0.0, 0.10, 0.20, 0.10, (0.70, 0.70, 0.72)),
    ("outlet-flange", 0.17, 0.53, 0.0, 0.16, 0.02, 0.16, (0.55, 0.55, 0.58)),
]

# 箱の6面（法線, 4頂点の符号）
FACES = [
    ((1, 0, 0), [(1, -1, -1), (1, 1, -1), (1, 1, 1), (1, -1, 1)]),
    ((-1, 0, 0), [(-1, -1, 1), (-1, 1, 1), (-1, 1, -1), (-1, -1, -1)]),
    ((0, 1, 0), [(-1, 1, -1), (-1, 1, 1), (1, 1, 1), (1, 1, -1)]),
    ((0, -1, 0), [(-1, -1, 1), (-1, -1, -1), (1, -1, -1), (1, -1, 1)]),
    ((0, 0, 1), [(-1, -1, 1), (1, -1, 1), (1, 1, 1), (-1, 1, 1)]),
    ((0, 0, -1), [(1, -1, -1), (-1, -1, -1), (-1, 1, -1), (1, 1, -1)]),
]


def box(cx, by, cz, w, h, d):
    pos, nrm, idx = [], [], []
    hx, hy, hz = w / 2, h / 2, d / 2
    cy = by + hy
    for n, quad in FACES:
        base = len(pos)
        for sx, sy, sz in quad:
            pos.append((cx + sx * hx, cy + sy * hy, cz + sz * hz))
            nrm.append(n)
        idx += [base, base + 1, base + 2, base, base + 2, base + 3]
    return pos, nrm, idx


def main():
    blob = bytearray()
    views, accessors, meshes, nodes, materials = [], [], [], [], []

    def add_view(data, target):
        while len(blob) % 4:
            blob.append(0)
        views.append({"buffer": 0, "byteOffset": len(blob), "byteLength": len(data), "target": target})
        blob.extend(data)
        return len(views) - 1

    for name, cx, by, cz, w, h, d, rgb in PARTS:
        pos, nrm, idx = box(cx, by, cz, w, h, d)
        pv = add_view(b"".join(struct.pack("<3f", *p) for p in pos), 34962)
        nv = add_view(b"".join(struct.pack("<3f", *n) for n in nrm), 34962)
        iv = add_view(struct.pack(f"<{len(idx)}H", *idx), 34963)
        xs, ys, zs = zip(*pos)
        accessors.append({"bufferView": pv, "componentType": 5126, "count": len(pos), "type": "VEC3",
                          "min": [min(xs), min(ys), min(zs)], "max": [max(xs), max(ys), max(zs)]})
        accessors.append({"bufferView": nv, "componentType": 5126, "count": len(nrm), "type": "VEC3"})
        accessors.append({"bufferView": iv, "componentType": 5123, "count": len(idx), "type": "SCALAR"})
        materials.append({"name": name, "pbrMetallicRoughness": {
            "baseColorFactor": [*rgb, 1.0], "metallicFactor": 0.1, "roughnessFactor": 0.6}})
        a = len(accessors) - 3
        meshes.append({"name": name, "primitives": [{
            "attributes": {"POSITION": a, "NORMAL": a + 1}, "indices": a + 2, "material": len(materials) - 1}]})
        nodes.append({"name": name, "mesh": len(meshes) - 1})

    while len(blob) % 4:
        blob.append(0)
    gltf = {
        "asset": {"version": "2.0", "generator": "marker-ar make_sample_model.py"},
        "scene": 0, "scenes": [{"nodes": list(range(len(nodes)))}],
        "nodes": nodes, "meshes": meshes, "materials": materials,
        "accessors": accessors, "bufferViews": views, "buffers": [{"byteLength": len(blob)}],
    }
    js = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    js += b" " * (-len(js) % 4)
    total = 12 + 8 + len(js) + 8 + len(blob)
    out = struct.pack("<4sII", b"glTF", 2, total)
    out += struct.pack("<I4s", len(js), b"JSON") + js
    out += struct.pack("<I4s", len(blob), b"BIN\0") + bytes(blob)
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_bytes(out)
    print(f"wrote {OUT.name} ({len(out)} bytes)")


if __name__ == "__main__":
    main()
