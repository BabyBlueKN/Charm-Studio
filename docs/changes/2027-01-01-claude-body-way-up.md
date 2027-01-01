## Changelog

### Fixed

- "Position for me" leaves a skirt on its wide flat hem. A strip 1 mm wide under the hem of the skirt over it was taken for a shelf of 10 mm, so the body was laid upside down on its small cut waist. Such a strip is now measured to the wall beside it. Shelves and pegs with nothing beside them count as before.
- A broad underside that bulges a little no longer counts as "May fall over". Since the joined foot is measured as large as it can be made, such a body was laid on its side. Support has to stand under all of it anyway and carries it, so it stays upright and the page says "Needs support".

## Test results

### Bodies stay on their hem, 2027-01-01

- New tests, each failed before its mend: a narrow strip beside a wall (`packages/mesh/test/wayUp.test.ts`), a skirt with a flat hem and a strip above it, and a skirt whose underside bulges (`position.test.ts`).
- The large parts of seven real figures, before and after: one body stands on its hem again (3,430 mm² in the first layer, where it lay upside down), one body and one upper skirt are upright again, the others lie as before. The body sliced in Bambu Studio: 1.0 h and 31 g on its hem without brim or support, 1.6 h and 35 g upside down. Nothing was printed.
