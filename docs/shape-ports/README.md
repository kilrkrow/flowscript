# Shape-aware ports: before and after

Renderings of the `#io` and `#manual` plus-sign (N/S/E/W neighbors, plus a second east neighbor) and of `test/fixtures/shape-ports/shape-ports-golden.flow`.

- `*-before.svg` is the same source routed and drawn with master's rectangular ports.
- `*-after.svg` is this change.

`#manual` is the clear visual: east and west edges used to end on the bounding box, floating off the slanted sides. `#io` at mid-height already met the outline (the slants cross the box there); the io fix is for ports with a vertical offset along those slants.
