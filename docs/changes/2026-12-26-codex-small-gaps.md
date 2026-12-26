## Changelog

### 2026-12-26 · Small gaps in Prepare, engine only

Added a mesh operation for freeing a selected detail while keeping marked neighbours attached. Long and winding contacts get separate triangulated surfaces, a thin-plate solve with neighbouring skin and a local clearance correction. Simple shallow contacts keep their analytic cap. The operation works on a copy and leaves existing split plans and screens alone. Width starts at 0.6 mm. All sizes are NOT TESTED in print.

## Test results

### 2026-12-26 · Small gaps and limits of the fill

Two winding contacts over folds with at least 300 rim vertices failed in the original centre fan. Both passed with the new fill at 0.4 and 0.55 mm in 3.29 and 3.14 seconds. All ten focused tests passed, including a thin-fill refusal with diagnostic counts, the earlier planar and curved contacts, paint, volumes and unchanged input on refusal. The eight mesh and splitter files passed 107 tests in 115.89 seconds with one worker. Typecheck passed. Full lint picked up ignored local helpers and failed. ESLint on the public workspace excluding private helpers passed with ten unrelated warnings.

Self-review only. Diagnostic previews on dense inputs demonstrated clearance and local changes, but the normal operation still refuses the affected inputs. Existing crossings outside the editable band cannot be removed while keeping remote skin unchanged. Thickness samples also flagged narrow spots. Some folds flatten and a narrow fill can leave a visible rim. Other contacts still fail on pinched outlines or new crossings. No automatic Boolean fallback, UI, browser, slicer or physical verification. Independent review remains open.
