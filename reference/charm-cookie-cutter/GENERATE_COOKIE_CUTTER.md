# Charm — Universal image-to-cookie-cutter job entry point

**Audience:** GPT/ChatGPT, Codex, Claude, Charm-Studio and any capable CAD agent.  
**Purpose:** Generate consistent cookie cutters and stamps with minimal owner input, using the same versioned manufacturing authority regardless of tool.

This is a job procedure, not a competing dimensional standard. Its first publication is a proposal on the R24.0 standards branch. Use [CURRENT_STANDARD.md](CURRENT_STANDARD.md) and its linked approved specifications for all numerical requirements. [R24.0](R24.0/PROPOSED_STANDARD.md) is a pending engineering target, not an activated production profile; use it for explicitly requested R24.0 design trials with documented limitations until the implementation and review gates permit activation.

## Everyday request

> Convert the attached image into a Charm cookie cutter and stamp. Follow the latest approved Charm manufacturing standard in BabyBlueKN/Charm-Studio. Use standard defaults and show me the actual CAD design for approval.

Optional overrides: finished cutter size, artwork changes, text/name, impression type, or printer/material. Normally the owner needs to provide only the image.

## 1. Resolve the standard

Read CURRENT_STANDARD.md and all referenced approved dimensional and P1 release documents in full at the start of the job. Check repository branch/commit and relevant approved amendments, not simply the latest timestamp or an experimental branch. Pin the revision for the job; record the branch, commit, manufacturing profile, mechanical references and actual printer profiles used. Respect explicit job overrides and preserve all compatible current requirements. Do not use obsolete values from memories, earlier prompts or archived examples.

If the private repository is inaccessible, use an exact supplied versioned copy if available, state its revision and inability to check for newer changes, and request access or the required files only when needed. Never invent the current standard. Do not require Charm-Studio to be installed; use available deterministic CAD tools or the application and common standards. If actual geometry generation is unavailable, label the output a design plan, not CAD or a printable file.

## 2. Autonomous decisions

Use the standard's current size convention and default. At proposal creation, an unspecified size is 65 mm longest stamp footprint; explicit cutter size means inside bore, before baking. Preserve aspect ratio and report stamp, bore and outer cutter dimensions separately. Infer a sensible design name. Identify independent designs in a multi-image request.

Select the applicable approved stamp profile, included artwork, relief treatment, hardware, backing margin and manufacturing configuration automatically. After R24 activation, choose multi-level/transfer when practical contrasting decorations warrant it; prefer conventional relief for simple artwork. For explicitly requested R24 trials before activation, use the R24 proposal's 4 mm primary/2 mm transfer targets and mark unqualified status. Do not force every color region into a transfer cavity. Use manufacturing-aware simplification, preserve character-defining features and actual requested lettering, and make proposed exclusions visible. Use the current standard for printer/nozzle/material/plate assignments and support-free geometry. Do not ask for dimensions and preferences already specified there.

## 3. Design and approval

Reconstruct smooth editable artwork from the original reference, correct orientation/perspective where supported by evidence, and disclose uncertain or approximated features. Classify each meaningful region. Generate exact CAD with individual feature parameters, correct draft, true offsets, minimum material thickness and compatible hardware. Preserve source artwork and do not silently rescale it to resolve fit.

Show the actual CAD-based readable impression, mirrored contact face, backing/cutter dimensions, mechanical interfaces and relevant sections. For mixed relief/transfer jobs include height/transfer/exclusion maps, nominal pressing/contact proof and release-risk warnings. State decisions and any deviations. A decorative concept render is not evidence of actual geometry.

Consolidate necessary artistic or dimensional choices at the design approval checkpoint. Ask earlier only for a missing essential source, genuinely ambiguous target or blocking engineering conflict that cannot safely be resolved. Obtain approval of the actual proposed geometry before final manufacturing export and slicing. Re-review substantive changes.

## 4. Manufacture and deliver

After approval, proceed through independent dimension and topology checks, mechanical fit/collision checks, mirror proof, export, native profile verification and actual slicing where available. Use the current standard's prescribed plates, material assignments, print orientations and validation tools. Never send a physical print automatically.

Provide versioned editable CAD and artwork, individual STL files, geometry-derived previews and decorating instructions where relevant, native 3MF projects and validated pre-sliced G-code 3MF files only where applicable gates pass. Package with the standard revision/commit, actual dimensions, explicit overrides, print estimates from real slicing and a PASS/FAIL/NOT RUN release report. Geometry-only fallback remains mandatory when native verification cannot be completed. Do not imply physical qualification without evidence.

## 5. Charm-Studio consumes the same authority

The application is an implementation of the shared standard, not an alternative standard. All image, text, shape, manual/offline, AI-assisted and MCP generation paths must resolve the same versioned manufacturing defaults and rule set. The app's embedded AI uses the same job procedure and deterministic CAD operations as manual controls. External GPT, Codex and Claude agents use the same published standard when generating outside the app.

Keep the repository's active standard index and normative rule definitions as the canonical authority. Introduce a machine-readable, versioned profile/manifest for normative defaults where needed, under the existing manufacturing reference/defaults architecture; use the integration lead's existing contracts rather than a parallel schema. Clearly define which file is normative for each parameter, keep human-readable documentation and runtime constants in parity, and add automated checks that fail on drift. Do not maintain independently editable duplicate values in provider prompts, frontend components, kernel code or slicing recipes. Keep deterministic constraints and tests alongside the versioned profile; human-readable rules and testable geometry requirements remain binding.

Bundle or compile the approved profile and rule implementation into the application for fully local offline generation; do not require live GitHub access for each job. Expose the installed standard revision and supported capabilities, and pin each project's effective revision, explicit overrides and resolved values. A newly published specification must not silently change saved projects, or be advertised as available in an older installed build. Optional update detection may identify newer releases, but do not execute remote text or auto-activate unimplemented specifications. Adopt revisions only after application implementation, schema compatibility, independent review and regression evidence meet AGENTS.md. Record pending implementation separately from pending physical qualification.

Cross-path acceptance: given the same approved canonical artwork, explicit dimensions, treatment assignments and effective profile, all supported generation paths must satisfy the same geometry and manufacturing rules. Compare actual dimensions, offsets, heights, cavity and mirror behavior, mechanical interfaces and release gates; do not require independent AI image interpretations to be pixel-identical. Differences in artistic interpretation must be visible at approval. Maintain shared regression fixtures and profile conformance tests. For an unavailable feature, clearly identify the limitation rather than silently substituting obsolete geometry.

## 6. Standard maintenance

Codex and Claude follow the existing parallel ownership agreement in docs/RELIEF_HANDOFF.md. The integration lead incorporates this procedure and the proposed R24.0 amendment into the same implementation PR that updates defaults, schema, geometry, UI and export as applicable. Link this entry point from CURRENT_STANDARD.md and AGENTS.md/CLAUDE.md at promotion. Keep [R23.5 with Handle V6.0](CURRENT_STANDARD.md) active until implementation, independent review and regression tests agree. Use the [V6.0 supplement](V6.0/STANDARD.md) for new matched sets. Exports remain geometry-only until printer validation passes. Fondant transfer requires separate physical qualification. Update the universal generation prompt, traceability, tests and changelog in that PR. No production or physical claims from documentation alone.
