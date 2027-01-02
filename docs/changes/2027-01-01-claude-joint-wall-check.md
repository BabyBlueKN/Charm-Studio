## Changelog

### 2027-01-01: Check before printing finds a thin wall behind a joint

- **Less than 1.2 mm left behind a joint that tapers in is marked** as "Thin wall at a joint", with how much is left. It is the same number a new cut keeps, so a new cut passes; designs that were cut before with less are told. A thin strip along the rim of the joint is an edge and is not marked.

It says so and changes nothing. Not tested in print.

## Test results

### 2027-01-01: The wall behind a joint, made-up figures

A plate that keeps 0.8 mm behind the joint of a post is told; one that keeps what a cut has to leave is not, also with room behind the seams. A wall too thin for the nozzle is told once. The joint of a slanting limb, whose skin leans in under the rim of the flat face, is not told; without the rule for the rim it was. Computer sizes only.
