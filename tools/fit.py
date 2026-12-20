"""Fit a small ridge classifier to normalized MobileNet reference embeddings."""
import json
from pathlib import Path

import numpy as np

assets = Path(__file__).resolve().parents[1] / 'android/app/src/main/assets'
samples = json.loads((assets / 'references.json').read_text())
features = np.vstack(list(samples.values())) / 10000
labels = np.repeat(np.eye(len(samples)), list(map(len, samples.values())), axis=0)
gram = features @ features.T
inverse = np.linalg.inv(gram + 0.2 * np.eye(len(features)))
weights = (inverse @ labels).T
(assets / 'weights.json').write_text(json.dumps(weights.round(7).tolist()))

# Leave each image out of its own prediction.
scores = labels - weights.T / np.diag(inverse)[:, None]
correct = scores.argmax(axis=1) == labels.argmax(axis=1)
gap = np.diff(np.sort(scores)[:, -2:]).ravel()
accepted = gap >= 0.2
print('Overall:', correct.sum(), '/', len(scores))
print('Above margin:', correct[accepted].sum(), '/', accepted.sum())

