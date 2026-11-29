# Paper transition assets

Generated 2026-11-25 with the built-in imagegen tool for the S01 to S02 bridge. The two incumbent Figma PNGs are unchanged. These generated poses are decorative artwork, not generated exam outputs or evidence of AI question quality.

References, both inspected before generation:
- s00-paper-spiral.png: starting sculpture.
- s02-pleated-accordion-fan.png: ending sculpture.

## Final assets

- s01-s02-paper-fold.png: 1573 x 1000 RGBA, generated output exec-a8f5ceb4-86d7-4a97-946a-e42102ebc273.png.
- s01-s02-paper-opening.png: 1774 x 887 RGBA, generated output exec-99379b0a-c015-400b-9b58-26609a7367c6.png, followed by a targeted algebra-only edit exec-2eb5dd0b-91c3-4a8d-a706-4940b98b3f9b.png. Only the edited result is shipped.

The transparent padding is normalized with CSS geometry at runtime. No generated image pixels were edited by scripts. Images are stored locally and embedded by the normal build. No additional license was supplied; do not invent a third-party license attribution.

## Generation prompts

Shared prompt, issued separately for each pose with both incumbent images as references and transparent_background=true:

Create ONE transparent-background 3D paper sculpture asset, not a UI or storyboard. Reference image 1 is the starting curled paper spiral, reference image 2 the ending accordion fan. This is intermediate pose [1 or 2] of 2 for a continuous collapsing paper fold transition between those exact sculptures.

Pose 1: About 40% through: upper loop lowered into a shallow half arch, ribbon tail drawing inward, fanned base compressed into layered accordion folds.

Pose 2: About 75% through: almost the ending low wide accordion fan, only one low curved strip still folding down, standing leaves at the left and spreading pleated fan to the right.

Match the warm ivory cotton paper, restrained sepia algebra marks, same camera angle viewing from slightly above, light from upper left, warm shading. Landscape image, whole sculpture centered with 8% transparent padding all around, base resting on one common horizontal baseline at 85% of canvas height, widest paper silhouette occupying 85% of width. Genuine transparent alpha background, soft contact shadow only, no opaque backdrop, no UI, no labels, no logo, no additional objects. Preserve coherent paper structure and physical folds.

Pose 2 correction prompt:

Edit this transparent paper sculpture asset. Change ONLY the mathematical ink on the small curved ribbon at the right: remove ALL integral symbols and calculus notation, replace them with sparse simple algebra such as x² − 5x + 6 = 0 and x + y = 7. Keep exactly the same paper geometry, camera, lighting, transparency, contact shadow, canvas framing, and all other paper folds. Genuine transparent background preserved. No added labels or UI.
