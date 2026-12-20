"""Evaluate the Android models on SIVD train.zip and test.zip."""
import hashlib
import io
import sys
import zipfile
from pathlib import Path

from ai_edge_litert.interpreter import Interpreter
import numpy as np
from PIL import Image

assets = Path(__file__).resolve().parents[1] / 'android/app/src/main/assets'


def load(name):
    net = Interpreter(model_path=str(assets / name), num_threads=3)
    net.allocate_tensors()
    return net


def run(net, data):
    net.set_tensor(net.get_input_details()[0]['index'], data[None])
    net.invoke()
    return [net.get_tensor(item['index'])[0] for item in net.get_output_details()]


def classify(image, mirror=False):
    rgb = np.asarray(image.resize((224, 224), Image.Resampling.BILINEAR)) / 255
    normalized = (rgb - [.485, .456, .406]) / [.229, .224, .225]
    scores, _ = run(classifier, normalized.astype(np.float32))
    if mirror:
        flipped, _ = run(classifier, normalized[:, ::-1].astype(np.float32))
        scores = (scores + flipped) / 2
    probs = np.exp(scores - scores.max())
    return scores.argmax(), probs.max() / probs.sum()


def locate(image):
    boxes, labels, scores, count = run(detector, np.asarray(image.resize((300, 300))))
    best = 0
    crop = None
    for i in range(int(count)):
        if labels[i] not in (2, 7) or scores[i] < .45:
            continue
        t, l, b, r = boxes[i].clip(0, 1)
        w, h = r-l, b-t
        if w*h < .035:
            continue
        rank = scores[i] * w*h / (1 + (l+r-1)**2 + (t+b-1)**2)
        if rank > best:
            best = rank
            crop = np.clip([l-.08*w, t-.08*h, r+.08*w, b+.08*h], 0, 1)
    if crop is not None:
        return image.crop(tuple((crop * (image.size * 2)).astype(int)))


def digest(data):
    return hashlib.sha256(data).digest()


classifier = load('sivd.tflite')
detector = load('detect.tflite')
with zipfile.ZipFile(sys.argv[1]) as training:
    seen = {digest(training.read(f)) for f in training.namelist() if f.endswith('.jpg')}
counts = np.zeros(6, dtype=int)
with zipfile.ZipFile(sys.argv[2]) as test:
    folders = sorted({f.split('/')[1] for f in test.namelist() if f.endswith('.jpg')}, key=str.lower)
    assert len(folders) == 29
    for f in test.namelist():
        if not f.endswith('.jpg'):
            continue
        raw = test.read(f)
        fingerprint = digest(raw)
        if fingerprint in seen:
            counts[5] += 1
            continue
        seen.add(fingerprint)
        image = Image.open(io.BytesIO(raw)).convert('RGB')
        label = folders.index(f.split('/')[1])
        counts[0] += 1
        counts[1] += classify(image)[0] == label
        crop = locate(image)
        if crop is not None:
            counts[2] += 1
            prediction, confidence = classify(crop, mirror=True)
            if confidence >= .80:
                counts[3] += 1
                counts[4] += prediction == label
        if counts[0] % 500 == 0:
            print(counts, flush=True)
print('Total, correct (full), located, accepted, correct (accepted), duplicates:', counts)

