# S02 -> S03 paper transition

## Source and candidate matte

- `frames-v001/`: 300 existing RGB WebP frames, 1440x810, supplied in the
  workspace. Source files are never overwritten by matte processing.
- `frames-alpha-v001/`: lossless RGBA WebP on the same full canvas and with the
  same frame indices. The manifest maps each output to its source SHA256.
- `ui-alpha-v004/`:93lossless RGBA1440x350, common crop[0,428,1440,778], per-pose
  timestamps with a7000ms deadline. Opening ends1250ms, main rolling2513.889ms,
  deceleration4500ms, endpoint4600ms and stable hold2400ms. Distribution16/76/1;
  52existing binaries/timestamps unchanged;41new exact crops densify rolling.
  All source indices150..225 are used, with maximum rolling hold98.62ms.
  Packet10,133,086bytes; decoded RGBA estimate187,488,000bytes, not peak memory.
  These runtime files are imported by the application;
  raw300 and alpha300 full-canvas frames are not embedded.
Only ui-alpha-v004 is published as runtime. Earlier exports remain local and
are excluded from this commit series; source folders above remain current inputs.

This is artwork in a lower-left composition with the ribbon extending to the
right. Keep the full canvas; do not crop and independently center each pose.
Integration uses a shared bottom artwork layer, not a fixed contain box that
shrinks the extended S03 ribbon. S02 uses runtime frame0000; S03 holds frame0299.

## Processing

From the walkthrough root, using the existing Python environment with Pillow
and NumPy:

```text
python -B scripts/mask-s02-s03-frames.py --all
```

The tool validates source and PREVIEW against the saved baseline before
processing. Its local working review directory is
`reviews/s02-s03-alpha-20261129/`, excluded from this publication. Current
validation is in `reviews/publication-20261130/`. Do not rerun over a separately revised output
without reviewing its manifest and the current working tree first.

Source FPS/timestamps were not supplied alongside the frame folder. Index
order is preserved. Runtime sampling/retiming is specified separately by
sourcePaperTiming.js and its exported manifest. Do not infer a10-second/30fps
source merely from300files. Current manifests preserve selection, crop and
per-pose timing. See reviews/publication-20261130/ for93RGBA roundtrips and
600source hashes checked. Study exporters depending on earlier packs are not
published; building/verifying the latest UI does not require those packs.

## Limits

Authored silhouette masks and estimated soft shadows are a review candidate,
not physical inverse rendering. Opaque core RGB is preserved exactly. The
glass retains its baked source RGB rather than reconstructed transmission.
Very pale edges, thin distant ribbon, small openings and shadows need visual
acceptance at the intended UI size. Source motion/text/crop artifacts are not
repaired by background removal. Runtime is implemented, browser acceptance is pending.
