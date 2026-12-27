# Makes a stand-in for the speech model, a few kilobytes large, with the same way in and out. Whatever it is
# given, it answers "Good morning everyone." and marks two seconds. Run: python3 make.py (needs onnx).
import json
import os

import numpy as np
from onnx import TensorProto as T, helper as h, numpy_helper as n

os.chdir(os.path.dirname(os.path.abspath(__file__)))
END, ZERO, SIZE = 50257, 50364, 51865
SCRIPT = [ZERO, 3, 4, 5, 6, ZERO + 100, END, END]


def save(name, nodes, inputs, outputs, constants):
    value = lambda v: h.make_tensor_value_info(*v)
    graph = h.make_graph(nodes, name, [value(v) for v in inputs], [value(v) for v in outputs], [n.from_array(np.array(v), k) for k, v in constants.items()])
    return h.make_model(graph, opset_imports=[h.make_opsetid("", 17)], ir_version=8).SerializeToString()


encoder = save(
    "encoder",
    [h.make_node("ConstantOfShape", ["shape"], ["last_hidden_state"])],
    [("input_features", T.FLOAT, [1, 80, 3000])],
    [("last_hidden_state", T.FLOAT, [1, 1500, 4])],
    {"shape": np.array([1, 1500, 4], np.int64)},
)
i = lambda *v: np.array(v, np.int64)
decoder = save(
    "decoder",
    [
        h.make_node("Shape", ["input_ids"], ["id_shape"]),
        h.make_node("Slice", ["id_shape", "one", "two"], ["count"]),
        h.make_node("Concat", ["ones", "count", "one"], ["new_shape"], axis=0),
        h.make_node("ConstantOfShape", ["new_shape"], ["new"]),
        h.make_node("Concat", ["past_key_values.0.decoder.key", "new"], ["present.0.decoder.key"], axis=2),
        h.make_node("Shape", ["present.0.decoder.key"], ["seen"]),
        h.make_node("Slice", ["seen", "two", "three"], ["length"]),
        h.make_node("Sub", ["length", "three"], ["at"]),
        h.make_node("Gather", ["script", "at"], ["token"]),
        h.make_node("OneHot", ["token", "size", "values"], ["row"]),
        h.make_node("Unsqueeze", ["row", "zero"], ["rows"]),
        h.make_node("Concat", ["one", "count", "one"], ["wide"], axis=0),
        h.make_node("Expand", ["rows", "wide"], ["logits"]),
    ],
    [
        ("input_ids", T.INT64, [1, "s"]),
        ("encoder_hidden_states", T.FLOAT, [1, 1500, 4]),
        ("past_key_values.0.decoder.key", T.FLOAT, [1, 1, "p", 1]),
        ("use_cache_branch", T.BOOL, [1]),
    ],
    [("logits", T.FLOAT, [1, "s", SIZE]), ("present.0.decoder.key", T.FLOAT, [1, 1, "q", 1])],
    {"zero": i(0), "one": i(1), "two": i(2), "three": i(3), "ones": i(1, 1), "script": i(*SCRIPT), "size": i(SIZE), "values": np.array([0, 20], np.float32)},
)
half = len(decoder) // 2
files = {"encoder.bin": encoder, "decoder-1.bin": decoder[:half], "decoder-2.bin": decoder[half:], "words.json": json.dumps(["", "", "", "ĠGood", "Ġmorning", "Ġeveryone", "."], ensure_ascii=False).encode()}
for name, data in files.items():
    open(name, "wb").write(data)
json.dump({"bytes": sum(map(len, files.values())), "encoder": ["encoder.bin"], "decoder": ["decoder-1.bin", "decoder-2.bin"], "words": "words.json", "shape": [1, 1]}, open("list.json", "w"))
