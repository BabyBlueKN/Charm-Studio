## Changelog

### Quick preview of a split

- "Split it for me" shows the parts of the plan at once as pieces that can be pulled apart, before anything is cut. The view says that edges and pegs are not final.
- Corrections in "Go over the parts" renew only the pieces they touch.
- "Cut it" makes the exact parts. Each takes the place of its preview as soon as it is ready, with a count such as "4 of 12 parts ready".
- Stop during the cut brings the plan and its preview back, and nothing is cut. It takes effect once the part being cut is done. Before, the parts cut so far stayed and the plan was gone.
- A preview cannot be saved or printed, and the app says why.

## Test results

### Quick preview of a split

- Unit tests of the pieces (10), the preview job (4), Stop with a real cut and the split state (31) pass; type check and lint pass.
- Measured in the app on four private figures of 440,000 to 740,000 triangles, one run each on a busy computer: the plan stands 70 to 124 s after the click, the preview 2.1 to 2.7 s after the plan. The page used 165 to 219 MB. A correction shows in the preview after 4.3 to 5.7 s the first time and 2.4 to 2.6 s the second time.
- Not reached: under a minute from the click, and corrections in 1 to 2 s. The time from the click goes into planning.
- Not measured yet: two of the six private figures. The browser tests of this change run on GitHub.
