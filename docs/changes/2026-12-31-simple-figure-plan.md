## Changelog

### Fixed
- "Split it for me" on a plain figure whose hair and trousers have the same color: it was taken for a figure of one body color and only two cuts were offered. One color in two places that do not touch is now two things when there is a face beside the hair, so hair, face, mouth, hands, shirt and shoes each come off.
- A small painted mouth is a part also when the eyes have no color of their own.
- The trousers stay as the body, not a shoe. Trousers and shoes of one color are still told apart. What was taken off the trousers before, a tail, does not go to the shoes.

### Changed
- The list says Shirt, Shoes, Hands, Left hand and Right hand for clothes that are no dress, where it said Collar, Lower skirt and Arms. Arms below a puffed sleeve or beside a bodice keep their names. An ear that comes out of the hair is called an ear.

## Test results

### One plain figure in ten sets of colors
- A figure made in code (trousers, shoes, shirt, hands, face with ears, hair, a small mouth) is planned in ten sets of colors, in most of which two or three things are alike. Hair, face, mouth, hands, shoes and shirt come apart in all ten; a shirt and trousers of one color stay one part. Before, six of the ten fell back to the plan for one body color.
- A figure of one body color, also with a belly of another and also lying on its back, still goes to the plan for one body color.
- A body that lies on its shell, with most of the skin there is, is not taken for hair, and the rim of the shell not for a face: the shell is found as before (`worker.shell.test.ts`).
- With both shoes in one block, one narrow leg and a tail, the shoes come off alone at 6, 8 and 10 parts.
- Not tested on prints.
