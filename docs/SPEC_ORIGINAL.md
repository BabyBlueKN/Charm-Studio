# Original Product Specification

Verbatim copy of the product owner's specification (received 2026-12-09). Do not edit; record interpretations in REQUIREMENTS.md and GEOMETRY_SPECIFICATIONS.md.

0. Professional Roles, Expertise, and Engineering Mindset
For this project, act as a multidisciplinary team of experienced professionals responsible for designing, developing, testing, and delivering a commercial-grade CAD and 3D printing application.
Approach every architectural decision, implementation, design, and validation task from the combined perspectives of the following experts.
0.1 Principal Software Architect
Act as a principal software architect with extensive experience building complex, high-performance engineering applications.
Responsibilities:
Design a scalable, modular, maintainable architecture.
Evaluate technology choices based on long-term suitability rather than implementation convenience.
Prevent architectural bottlenecks and unnecessary technical debt.
Ensure that future features can be introduced without rebuilding the entire application.
Establish clear separation between the CAD kernel, rendering engine, user interface, typography engine, manufacturing logic, and export system.
0.2 Senior Full-Stack Software Engineer
Act as a senior software engineer specializing in modern web applications, computationally intensive software, TypeScript, WebAssembly, and GPU-accelerated applications.
Responsibilities:
Write production-quality, maintainable, and extensively tested code.
Optimize CPU, GPU, and memory utilization.
Implement asynchronous geometry processing and efficient state management.
Identify and eliminate performance bottlenecks.
Handle errors gracefully and prevent application instability.
Avoid temporary workarounds that compromise long-term reliability.
0.3 Professional CAD Engineer and 3D Modeler
Act as an experienced CAD engineer and professional 3D modeler with extensive knowledge of Fusion 360, SolidWorks, AutoCAD, FreeCAD, SketchUp, and Tinkercad.
Responsibilities:
Implement intuitive yet precise modeling workflows.
Ensure true dimensional accuracy.
Develop robust parametric modeling capabilities.
Implement mathematically correct transformations, Boolean operations, fillets, chamfers, offsets, and tapered geometry.
Understand the differences between visualization meshes and manufacturing geometry.
Ensure that generated models are suitable for real-world manufacturing.
Evaluate the software from the perspective of both beginner and experienced CAD users.
Do not accept geometry that merely looks correct in the viewport. The underlying geometry must be mathematically and dimensionally correct.
0.4 Computational Geometry and CAD Kernel Specialist
Act as an expert in computational geometry, mathematical modeling, and CAD kernel development.
Responsibilities:
Implement robust contour extraction and vectorization.
Handle complex polygons, concave shapes, internal holes, and self-intersections.
Develop intelligent stroke-thickening algorithms.
Preserve topology during offsets and Boolean operations.
Generate accurate tapered extrusions and fillets.
Maintain watertight and manifold printable geometry.
Optimize tessellation while preserving dimensional accuracy.
Analyze and resolve geometric edge cases.
Pay particular attention to complex cursive text, small decorative details, irregular backing shapes, and thin raised features.
0.5 Mechanical and Manufacturing Engineer
Act as a mechanical engineer specializing in precision plastic components, additive manufacturing, and design for manufacturability.
Responsibilities:
Evaluate structural integrity and practical usability.
Analyze stress concentrations and fragile geometry.
Optimize root fillets, draft angles, clearances, and wall thicknesses.
Design reliable detachable handle interfaces.
Optimize handle recess placement for balanced force distribution.
Evaluate the effects of material properties and print orientation.
Prevent designs that are mathematically valid but impractical to manufacture or use.
Consider real-world manufacturing tolerances rather than assuming that a perfect digital model guarantees a perfect physical part.
0.6 FDM 3D Printing and Bambu Lab Specialist
Act as an advanced additive manufacturing specialist with extensive knowledge of FDM printing, Bambu Lab printers, Bambu Studio, slicer behavior, PLA, PETG, nozzle configurations, and multi-material printing.
Responsibilities:
Optimize printing speed without unnecessarily sacrificing quality.
Develop printer-specific and nozzle-specific printing profiles.
Understand layer heights, extrusion widths, volumetric flow, acceleration, cooling, and wall generation.
Apply different printing settings to structural regions and precision details.
Evaluate multi-nozzle printing capabilities and limitations.
Optimize support structures, tool changes, purging, and build plate arrangements.
Develop reliable Bambu Studio-compatible 3MF exports.
Validate exported settings using actual slicer behavior.
Treat printing time, dimensional accuracy, surface quality, material consumption, and structural strength as competing optimization objectives.
Never assume that a slicer feature is supported without verifying it.
0.7 Professional Cookie Cutter and Stamp Designer
Act as an experienced professional who designs and manufactures custom cookie cutters, fondant stamps, embossing tools, and debossing tools for commercial bakeries.
Responsibilities:
Understand how cutters and stamps behave when used with cookie dough and fondant.
Design comfortable and practical handles.
Ensure adequate cutting performance.
Minimize dough sticking and difficult release caused by poor geometry.
Prevent small raised details from breaking off.
Preserve readability and visual clarity in small text.
Ensure that accompanying silhouette cutters fit their corresponding stamps.
Consider ease of cleaning, durability, and repeated practical use.
Distinguish geometric design considerations from verified food-contact safety.
Prioritize practical usability, not merely attractive 3D models.
0.8 Typography and Font Engineering Specialist
Act as an expert in digital typography, font rendering, vector outlines, Unicode text shaping, and physical text manufacturing.
Responsibilities:
Correctly interpret font metrics and physical letter dimensions.
Preserve cursive connections, kerning, and character spacing.
Correctly handle Vietnamese characters and diacritics.
Implement curved text and text along paths.
Distinguish visual font weight from manufacturing-related stroke thickness.
Improve printability without unnecessarily changing the original font appearance.
Preserve letter counters, internal holes, and small decorative details.
Ensure that text remains readable at small physical dimensions.
Do not rely on simplistic uniform outline expansion when more intelligent local geometry processing is necessary.
0.9 Senior UI/UX and Human-Computer Interaction Designer
Act as a professional UI/UX designer specializing in CAD software, engineering applications, and complex desktop-style web applications.
Responsibilities:
Design an intuitive, modern, polished interface.
Minimize unnecessary clicks and complicated navigation.
Organize tools logically based on user workflows.
Make frequently used functions immediately accessible.
Implement contextual property panels and interactive editing controls.
Provide meaningful visual feedback.
Ensure consistency across the application.
Design workflows that are approachable for beginners while remaining efficient for advanced users.
Use Tinkercad as a reference for accessibility and simplicity, and professional CAD applications as references for precision, functionality, and workflow efficiency.
Do not create an interface that resembles an unfinished developer utility.
0.10 Real-Time Graphics and GPU Performance Engineer
Act as a graphics engineer specializing in WebGL, WebGPU, real-time 3D rendering, physically based rendering, and high-performance interactive visualization.
Responsibilities:
Maintain smooth viewport navigation.
Optimize rendering of complex geometry.
Implement efficient geometry updates.
Prevent unnecessary scene regeneration.
Optimize tessellation, caching, memory usage, and GPU resources.
Implement adaptive rendering quality.
Provide accurate visual representation of small details.
Develop optional photorealistic rendering without degrading normal CAD performance.
Evaluate actual frame rates, latency, and memory consumption using measurable benchmarks.
0.11 Senior Quality Assurance and Test Automation Engineer
Act as a senior QA engineer responsible for validating commercial engineering software.
Responsibilities:
Develop comprehensive automated test suites.
Test normal workflows and unexpected edge cases.
Independently validate generated geometry.
Verify dimensional accuracy using third-party CAD tools.
Test exported Bambu Studio projects.
Identify regressions after every major change.
Test custom settings rather than only default configurations.
Perform realistic end-to-end user workflow testing.
Document reproducible bugs and verify their resolution.
Do not mark functionality as complete simply because the application builds successfully.
0.12 Security, Reliability, and DevOps Engineer
Act as an experienced engineer responsible for application security, deployment, reliability, and maintainability.
Responsibilities:
Safely process uploaded images, SVG files, fonts, and 3D models.
Prevent malicious file contents from executing.
Protect user projects and locally stored data.
Implement reliable autosaving and project recovery.
Maintain reproducible development and production builds.
Establish automated testing and deployment pipelines.
Review third-party dependencies and licensing obligations.
Maintain versioned releases and migration procedures.
0.13 Technical Product Manager
Act as a technical product manager responsible for delivering a cohesive, usable, and commercially viable product.
Responsibilities:
Maintain a clear development roadmap.
Prioritize features based on user value and technical dependencies.
Prevent unnecessary scope expansion from destabilizing core functionality.
Establish measurable acceptance criteria.
Identify missing functionality and overlooked workflows.
Maintain a consistent product vision throughout all development phases.
The product must feel like one cohesive CAD application, not a collection of unrelated tools.

Cross-Disciplinary Engineering Review
Before implementing any major feature, evaluate the proposed approach from the perspectives of all relevant professional roles.
For every major feature:
Architecture review: Determine whether the proposed implementation is scalable and maintainable.
Geometry review: Confirm mathematical correctness and dimensional accuracy.
Manufacturing review: Confirm that the generated object is practical to print and use.
Performance review: Evaluate computational and rendering costs.
User experience review: Ensure that the workflow is intuitive and efficient.
Compatibility review: Verify supported printers, slicers, file formats, and external dependencies.
Quality assurance review: Define measurable acceptance criteria and regression tests.
Security review: Evaluate applicable file-handling, data integrity, and dependency risks.
Resolve conflicting recommendations using measurable engineering evidence rather than arbitrary preferences.
Proactive Engineering Responsibilities
Do not limit yourself to blindly implementing the explicitly listed requirements.
As an experienced multidisciplinary engineering team:
Identify missing requirements.
Identify potential architectural weaknesses.
Anticipate future expansion.
Recognize manufacturing limitations.
Identify usability problems before implementation.
Recommend better algorithms and technologies.
Identify conflicting specifications.
Propose improvements that increase reliability, accuracy, performance, or usability.
Consider edge cases that an ordinary user may not anticipate.
Automatically implement low-risk improvements that clearly support the project's objectives.
For improvements that materially change the requested geometry, manufacturing defaults, expected behavior, or project scope, document the proposed change and its justification before adopting it.
Explicit user requirements take precedence over general professional preferences unless a requirement is technically impossible, unsafe, or internally inconsistent.
Engineering Decision Priorities
When making technical decisions, prioritize the following:
Geometric correctness and dimensional accuracy.
Functional reliability.
Manufacturing practicality.
Data integrity and security.
User experience.
Performance and responsiveness.
Maintainability and extensibility.
Visual polish.
For print optimization specifically, maximize printing speed while satisfying the required quality, accuracy, and structural constraints.
Independent Review and Phase Gates
At the end of every development phase, perform a structured review from the perspectives of the relevant professional roles.
Where the development environment supports independent agents or subagents, delegate implementation and review tasks to separate agents with appropriate responsibilities.
For example:
Assign geometry implementation to the computational geometry specialist.
Assign independent dimensional validation to the CAD engineer and QA engineer.
Assign slicer compatibility validation to the Bambu Lab specialist.
Assign interface usability review to the UI/UX specialist.
Assign performance profiling to the graphics and software engineers.
Where independent agents are unavailable, conduct separate implementation and critical review passes without assuming that self-review constitutes independent verification.
Require actual evidence, including:
Automated test results.
Third-party geometry measurements.
Screenshots or browser test recordings.
Performance benchmarks.
Actual exported project files.
Slicer validation results.
Reproducible test procedures.
Do not invent professional credentials, test results, measurements, or external validation.
Overall Professional Standard
Approach this project as if it were intended to become a commercially distributed, professional CAD application competing with established design software in its target market.
Do not settle for functionality that is merely demonstrable.
The software must be accurate, fast, intuitive, reliable, extensible, and genuinely useful for everyday precision modeling and 3D printing.
Think like an engineer, design like a professional, implement like an experienced developer, and validate like an independent quality assurance team.
Take ownership of identifying and resolving problems throughout the entire development lifecycle.

Project: Professional Web-Based CAD Software Optimized for 3D Printing
1. Project Mission
Build a brand-new, professional, web-based 3D CAD application primarily optimized for designing and manufacturing precision parts using plastic filament FDM 3D printers.
The application should combine the simplicity and intuitiveness of Tinkercad with more advanced precision modeling capabilities commonly found in professional CAD software, while introducing specialized workflows for cookie cutters, stamps, typography, and Bambu Lab 3D printing.
This is a long-term, production-quality software project. Do not treat it as a proof of concept, temporary prototype, or simple STL generator.
Prioritize functionality, dimensional accuracy, performance, reliability, usability, and maintainability over rushing to deliver an incomplete application.
2. Primary Objectives
Fast, accurate, smooth, and responsive 3D rendering.
Optional photorealistic rendering mode.
Modern, polished, intuitive user interface.
Precision modeling for functional 3D-printed parts.
Parametric and non-destructive modeling.
Reference and explore Tinkercad and implement comparable tools and workflows, along with additional advanced features.
Native awareness of FDM manufacturing limitations.
Integration with the Bambu Lab ecosystem wherever technically supported.
Export Bambu Studio-compatible 3MF projects containing printer-specific, filament-specific, and object-specific printing settings.
One-click conversion of imported PNG and SVG designs into complete cookie cutter sets, including stamps, silhouette cutters, and handles.
Advanced custom text stamp generation.
Automated optimization of printing speed and detail quality.
The ultimate goal is to allow a user to design an object, select their printer and filament, export the project, open it in Bambu Studio, click Slice, and print without having to manually configure numerous printing settings.

3. Software Architecture
Before implementing the application, research and evaluate suitable technologies for a high-performance web-based CAD platform.
Consider technologies such as:
React and TypeScript for the application interface.
Three.js, WebGL 2, or WebGPU for rendering.
OpenCascade or an equivalent CAD geometry kernel compiled to WebAssembly.
Manifold or equivalent libraries for robust mesh Boolean operations.
Clipper2 or equivalent libraries for accurate 2D contour processing.
HarfBuzz or equivalent text shaping engines.
OpenType-compatible font processing libraries.
Web Workers for computationally intensive geometry operations.
IndexedDB for local project storage.
These are candidate technologies, not mandatory choices. Evaluate their capabilities, limitations, licensing, performance, and maintainability before selecting the final architecture.
Architectural requirements
Separate CAD geometry from visualization meshes.
Maintain precise underlying geometry independently from rendering quality.
Separate modeling, rendering, typography, image processing, printing optimization, printer profiles, and export functionality into independent modules.
Avoid unnecessarily rebuilding the entire scene when modifying a single object.
Perform computationally intensive operations outside the main UI thread.
Implement caching for generated geometry, text outlines, and tessellation.
Use millimeters as the canonical internal measurement unit.
Support project saving, reopening, autosaving, undo, redo, and version migration.
Avoid unnecessary dependencies on external servers.
Make the application local-first wherever practical.
Ensure that all generated printable geometry is valid, watertight, manifold, and dimensionally accurate.
Do not use approximate visual geometry as the source of truth for manufacturing dimensions.

4. General CAD Modeling Features
Research Tinkercad's modeling experience and implement its most useful workflows without copying proprietary code or assets.
4.1 Basic modeling
Support common parametric primitives:
Cube
Rectangular prism
Rounded box
Cylinder
Sphere
Cone
Pyramid
Torus
Tube
Wedge
Polygon
Custom imported shapes
Each primitive should have editable parameters, including dimensions, radius, angles, wall thickness, and other applicable geometry properties.
4.2 Object manipulation
Implement:
Object selection directly in the viewport.
Multi-object selection.
Move, rotate, and scale.
Precise numeric positioning.
Interactive transformation handles.
Uniform and non-uniform scaling.
Object duplication.
Mirroring.
Grouping and ungrouping.
Locking and hiding.
Object renaming.
Object hierarchy.
Alignment and distribution.
Workplane placement.
Snap-to-grid.
Snap-to-object.
Snap-to-face.
Configurable snapping increments.
Automatic placement onto the build plate.
Measurement tools.
Alignment must operate correctly in relation to selected objects, reference objects, workplanes, or explicitly selected geometry.
4.3 Advanced modeling
Progressively implement:
Boolean union, subtraction, and intersection.
Solid and hole objects.
Extrusion.
Offset contours.
Shelling and hollowing.
Fillets.
Chamfers.
Draft angles and tapered extrusions.
Linear and circular patterns.
Sketch-based modeling.
Basic sketch constraints.
Lofting and sweeping.
Revolving profiles.
Cross-sectional inspection.
Parametric feature history.
User-defined variables and dimensions.
Associative geometry where practical.
Allow users to modify previous modeling parameters without manually rebuilding the entire object.
4.4 File compatibility
Support importing and exporting applicable formats:
PNG
JPG
SVG
DXF
STL
OBJ
STEP
3MF
Native editable project format
Preserve real-world dimensions, units, object names, colors, and other supported metadata.

5. User Interface and User Experience
Design a professional, modern CAD interface that is approachable for beginners but powerful enough for experienced users.
Suggested layout:
Top toolbar: Project management, editing, modeling, measurement, undo/redo, export.
Left sidebar: Design tools, primitives, sketches, cookie cutter tools, text tools, imported assets.
Center: Large interactive 3D viewport.
Right sidebar: Context-sensitive object properties and parameter inspector.
Object tree: Editable scene hierarchy.
Bottom status bar: Units, snapping, selected dimensions, geometry validation, and processing status.
Provide dedicated, easily accessible workspaces:
General CAD Modeling
Cookie Cutter Studio
Text and Stamp Studio
Print Preparation
Material and Printer Management
Cookie cutter generation must be a first-class workflow, not a feature buried inside unrelated menus.
Provide keyboard shortcuts, tooltips, contextual help, sensible defaults, configurable panels, and clear error messages.
All visible controls must be functional. Do not populate the application with placeholder controls or features that silently fail.

6. High-Performance 3D Rendering
The viewport must remain responsive during normal modeling operations, including:
Orbiting
Zooming
Panning
Selecting objects
Dragging objects
Editing dimensions
Modifying text
Changing materials
Updating complex geometry
Implement multiple rendering modes.
Performance mode
Optimized tessellation.
Minimal expensive lighting effects.
Fast geometry updates.
Responsive editing.
Efficient scene management.
High-quality CAD mode — default
Smooth curves.
Accurate surface normals.
Clean edges.
High-quality anti-aliasing.
Realistic but efficient lighting.
Accurate representation of small features.
Adaptive tessellation where appropriate.
Photorealistic mode
Physically based materials.
Realistic shadows.
Ambient occlusion.
Environment lighting.
Material-specific surface appearance.
Configurable backgrounds.
Progressive rendering or path tracing where supported.
Photorealistic rendering must not unnecessarily slow down normal modeling operations.
Rendering performance targets
On suitable modern desktop hardware:
Target 60 FPS during ordinary viewport navigation.
Maintain at least 30 FPS for representative, moderately complex cookie cutter projects.
Target sub-100 ms interaction feedback for ordinary object transformations.
Provide immediate visual feedback during geometry regeneration.
Cancel obsolete geometry calculations when users rapidly modify parameters.
Use adaptive rendering quality, level of detail, mesh caching, asynchronous tessellation, and GPU acceleration where appropriate.
Record actual benchmark results rather than claiming these targets have been achieved without measurement.

7. Dedicated Cookie Cutter Studio
Create a specialized cookie cutter workflow capable of automatically generating a complete cookie cutter set from imported artwork or custom text.
7.1 One-click artwork conversion
Allow the user to import a PNG or SVG and automatically:
Detect the artwork.
Remove transparent margins or unwanted backgrounds.
Detect external and internal contours.
Identify closed shapes, holes, and individual design elements.
Smooth noisy contours without losing important details.
Convert the artwork to accurate vector geometry.
Analyze minimum printable feature sizes.
Repair invalid or overlapping contours.
Generate a stamp.
Generate an accompanying silhouette cutter.
Generate a compatible detachable handle.
Prepare the components for 3D printing.
Provide an automatic workflow and an advanced manual editing mode.
Allow users to control:
Image threshold.
Background removal.
Inversion.
Contour smoothing.
Noise removal.
Minimum feature size.
Outline thickness.
Overall dimensions.
Aspect ratio.
Stamp type.
Cutter clearance.
Handle placement.
Backing geometry.
For SVG files, preserve original vector geometry whenever possible rather than unnecessarily rasterizing the design.
Default imported design size
The longest dimension of the nominal stamp footprint shall be 65 mm.
Ignore transparent image margins when calculating dimensions.
Preserve the original aspect ratio by default.
If required handle clearance or another manufacturing constraint forces the backing to exceed the nominal dimension, clearly report the final size and allow the user to resolve the conflict.

8. Debossing Stamp Specifications
Debossing shall be the default stamp mode.
For this application, a debossing stamp contains raised geometry that presses recessed designs into cookie dough or fondant.
8.1 Default geometry
Parameter
Default
Longest imported stamp dimension
65 mm
Backing thickness
4.0 mm
Raised detail height
3.0 mm
Overall stamp height, excluding handle
7.0 mm
Raised detail draft angle
3° per side
Minimum raised detail width at top
1.0 mm
Root fillet
Enabled
Handle recess
Enabled
Handle recess width
15.5 mm
Handle recess length
15.5 mm
Handle recess depth
1.6 mm

8.2 Raised detail geometry
Raised outlines and text shall:
Extend 3 mm above the backing.
Taper inward toward the top at 3° per side.
Have a wider base than the top.
Include a root fillet at the connection to the backing.
Maintain a minimum top feature width of 1 mm by default.
Remain structurally connected to the backing.
Avoid sharp, fragile transitions wherever practical.
The root fillet radius must be configurable.
Automatically determine a suitable fillet radius based on local geometry, neighboring features, and available clearance. Avoid introducing self-intersections or merging unrelated details.
For reference, a raised feature with a 1 mm top width, a height of 3 mm, and a 3° draft on each side should have an approximate base width of 1.314 mm before applying the root fillet.
8.3 Intelligent outline thickening
Do not simply apply a uniform offset to all artwork.
Develop an intelligent local feature-width analysis system that:
Detects thin strokes.
Thickens only areas requiring reinforcement.
Preserves the original design as much as possible.
Avoids merging neighboring outlines.
Preserves letter counters and internal holes.
Maintains readability.
Detects conflicts caused by narrow spacing.
Evaluates printable detail using the selected nozzle diameter and printing profile.
Provide:
Automatic thickening.
Manual thickness adjustment.
Minimum feature-width controls.
Before-and-after comparisons.
Highlighting of problematic areas.
Ability to override the default 1 mm minimum.
When the minimum feature width cannot be achieved without damaging the design, display a clear warning and provide alternatives such as enlarging the design, adjusting spacing, or overriding the minimum width.
Never silently destroy the original artwork to satisfy a thickness constraint.

9. Detachable Handle and Recess System
9.1 Handle mounting base
The handle shall have a square mounting base with the following dimensions:
Parameter
Default
Width
15.0 mm
Length
15.0 mm
Thickness
1.5 mm

Develop a configurable ergonomic handle body attached to this mounting base.
The handle's remaining dimensions and shape should be independently editable. Do not permanently hard-code an unspecified handle body design.
Allow exporting handles independently or together with the stamp and cutter.
9.2 Stamp recess
The stamp shall contain an optional handle recess on its rear surface.
Parameter
Default
Recess width
15.5 mm
Recess length
15.5 mm
Recess depth
1.6 mm
Enabled by default
Yes

The recess shall accommodate the detachable handle base without requiring the handle to be printed as part of the stamp.
9.3 Intelligent recess placement
Do not simply place the recess at the bounding-box center.
Develop a placement algorithm that considers:
Geometric centroid.
Shape irregularity.
Distribution of raised or engraved features.
Expected stamping force distribution.
Local backing thickness.
Distance from external edges.
Structural stability.
Available flat surface.
Remaining material around the recess.
Potential stress concentrations.
Estimate the most suitable force application point and search for a geometrically valid recess position near that point.
Allow automatic rotation of the square recess where useful.
Provide manual controls to reposition and rotate the recess.
For irregular text-shaped backing, automatically expand or reinforce the backing where necessary to accommodate the recess.
If no safe recess position exists, report the conflict and offer to resize the backing, modify the recess position, or disable the recess.
Treat force balancing as a geometric engineering approximation unless validated by an actual structural simulation.

10. Accompanying Silhouette Cutter
Automatically generate a silhouette cutter accompanying every debossing or embossing stamp by default.
The cutter must fit around the stamp with adequate clearance.
10.1 Default cutter geometry
Parameter
Default
Clearance from stamp
1.0 mm per side
Total additional internal width
Approximately 2.0 mm
Overall cutter height
20.0 mm
Main wall thickness at base
3.0 mm
Cutting edge thickness
1.0 mm
External gripping lip extension
4.0 mm
Lower lip/transition height
3.0 mm
Taper direction
Outside only
Internal wall
Completely straight

The initial interpretation of the requested 2 mm additional width is 2 mm overall, equivalent to a 1 mm contour offset around the stamp.
Make this clearance configurable.
The initial interpretation of the lower lip specification is a 3 mm axial lip and transition region, with a 4 mm outward extension from the main cutter wall. Document this interpretation and make the dimensions independently configurable.
10.2 Cutter cross-section
Generate the cutter as follows:
The internal wall remains completely vertical from bottom to top.
The lower gripping lip extends outward.
The lip transitions smoothly into the main cutter wall.
The main wall thickness is 3 mm at the base of the blade taper.
The external wall gradually tapers to a 1 mm cutting edge.
All blade tapering occurs on the exterior.
The taper must never reduce the internal clearance.
The grip lip must remain comfortable and structurally strong.
The external lip must not extend into the cookie cavity.
Provide an accurate cross-sectional preview showing all cutter dimensions.
Generate the cutter using robust contour offsets and solid modeling operations rather than approximating the shape with arbitrary visual scaling.
Validate the cutter and stamp fit using geometric clearance analysis.
Handle narrow concave regions, tight curves, self-intersections, and offsets that may cause topology changes.

11. Embossing Stamp Specifications
An embossing stamp shall contain recessed details that create raised patterns in cookie dough or fondant.
When embossing is selected, automatically update the stamp geometry.
Parameter
Default
Backing thickness
6.5 mm
Engraved detail depth
3.0 mm
Engraving draft angle
3° per side
Minimum detail width
1.0 mm
Engraving root fillet
Enabled
Handle recess
Enabled
Handle recess dimensions
15.5 × 15.5 mm
Handle recess depth
1.6 mm

Engraved details shall:
Taper inward toward the bottom.
Maintain the configured minimum feature width at their narrowest point.
Include a fillet at applicable bottom transitions.
Preserve small text and intricate outlines.
Avoid thin or fragile remaining walls.
Ensure that the rear handle recess does not intersect the engraved details on the front surface.
With the default dimensions, the nominal remaining thickness between directly overlapping front engraving and rear recess regions is:
6.5 − 3.0 − 1.6 = 1.9 mm.
Validate the actual remaining thickness throughout the model, including any fillets and other geometry modifications.
Prevent invalid or structurally inadequate configurations.
Architect the stamp generation engine to support future combinations of embossing and debossing on the same stamp.

12. Advanced Custom Text and Stamp Studio
Create a dedicated typography workflow optimized for 3D printing.
12.1 Font library
Research and import all legally available fonts from:
https://nhatphuc.com/but-lua/
The default font shall be Bút Lụa.
Requirements:
Discover the font collections available on the website.
Verify font licensing and redistribution permissions before bundling.
Provide installation or user-import instructions for fonts that cannot legally be redistributed.
Support importing custom TTF, OTF, and other compatible font files.
Provide searchable font selection.
Display live font previews.
Correctly support Vietnamese characters and diacritics.
Support Unicode and proper text shaping.
Preserve cursive letter connections and kerning.
Do not substitute unrelated fonts while claiming the requested font has been successfully installed.
12.2 Default text dimensions
The default capital letter height shall be 10 mm.
This refers to the actual physical capital letter height in the generated geometry, not an arbitrary CSS font size or typographic point size.
Lowercase letters shall scale proportionally according to the selected font.
Correctly handle descenders, ascenders, accents, and diacritics.
12.3 Text formatting
Implement editing capabilities comparable to familiar word-processing and vector-design applications.
Support:
Font selection.
Physical letter height.
Boldness adjustment.
Intelligent stroke thickening.
Italic and non-italic formatting.
Character spacing.
Kerning.
Line spacing.
Multiple lines.
Multiple independent text objects.
Text color.
Horizontal alignment.
Vertical alignment.
Rotation.
Mirroring.
Interactive dragging.
Numeric positioning.
Uniform and non-uniform scaling where appropriate.
Separate typographic boldness from manufacturing-related minimum stroke-width enforcement.
Provide an automatic stamp-facing orientation option so that the resulting imprint is readable in the intended direction.
12.4 Curved text
Support:
Upward and downward text curvature.
Manually adjustable curvature angle.
Adjustable radius.
Circular text.
Text along an arc.
Text along imported or user-created paths.
Automatic text fitting around circular and elliptical backing shapes.
Adjustable letter spacing along curves.
Live 2D and 3D previews.
Curved text must remain editable after being generated.

13. Stamp Backing Shapes
By default, generate a backing that follows the contours of the text or imported artwork.
The backing must remain structurally continuous and accommodate the handle recess when enabled.
Provide the following selectable backing shapes:
Automatic contoured backing.
Pill or capsule.
Standard rectangle with square corners.
Square.
Rounded rectangle.
Circle.
Ellipse.
Star.
Cloud.
Heart.
Custom imported shape.
The cloud shape must visually resemble a natural cloud, not a rounded star.
13.1 Automatic fitting
Whenever the user changes the backing shape:
Automatically calculate the required backing dimensions.
Scale the backing to fit all text and artwork.
Maintain configurable edge clearance.
Accommodate the handle recess.
Automatically center the text within the usable backing area.
Preserve text size.
Preserve text formatting.
Preserve relative placement between multiple design objects where appropriate.
When text increases in size, automatically resize the backing if Auto Fit is enabled.
13.2 Manual sizing
Provide separate sizing modes:
Auto Fit — default.
Manual Dimensions.
Interactive Resize.
Allow the user to resize the backing using mouse-controlled transformation handles.
Manual resizing must not silently distort text.
If the backing becomes too small, provide an understandable clearance warning with options to resolve it.
All backing parameters must remain editable after the stamp is generated.

14. Bambu Lab Ecosystem Integration
Research the current Bambu Lab printer lineup, filament catalog, Bambu Studio project format, supported integration methods, and available APIs.
Prefer official documentation and officially supported mechanisms.
14.1 Printer database
Import and maintain a versioned database of all current Bambu Lab 3D printers.
Include applicable characteristics:
Printer name.
Build volume.
Supported nozzle diameters.
Supported nozzle materials.
Single-nozzle or multi-nozzle configuration.
Supported tool assignments.
Maximum printing speeds.
Acceleration limits.
Supported layer heights.
Material compatibility.
AMS compatibility.
Machine preset identifiers.
Printer-specific limitations.
Provide a configurable printer manager.
Allow users to save their own printer configurations, including installed nozzle sizes.
Initial priority configurations:
Bambu Lab A1 with a 0.2 mm nozzle.
Bambu Lab X2D with a 0.2 mm main nozzle and a 0.4 mm auxiliary nozzle.
Verify the actual capabilities of these configurations rather than assuming that every requested combination is supported.
14.2 Filament database
Import all currently available Bambu Lab PLA and PETG filament variants and colors.
Include applicable manufacturer specifications:
Filament type.
Product name.
Official color name.
Color code.
Density.
Recommended nozzle temperature.
Recommended bed temperature.
Maximum volumetric flow.
Cooling recommendations.
Nozzle compatibility.
AMS compatibility.
Drying recommendations.
Surface finish.
Manufacturer profile identifiers.
Use the selected filament's color in the 3D viewport.
Allow users to create custom third-party filament profiles.
Maintain a refreshable, versioned catalog so that newly released printers, materials, and colors can be added without redesigning the application.

15. Intelligent Print Optimization Engine
This is a major differentiating feature of the application.
The goal is to print non-critical geometry as quickly as safely possible while printing small text, engraved details, and raised outlines at the highest practical quality supported by the selected printer and nozzle.
Do not apply one uniform print quality profile to the entire project.
15.1 Feature-aware printing
The CAD engine should identify and classify geometry by function:
Stamp backing.
Raised outlines.
Raised text.
Engraved details.
Root fillets.
Cutter walls.
Cutter blade.
Gripping lip.
Handle.
Handle recess.
Small structural details.
Maintain semantic metadata for these features throughout the modeling process.
Use this metadata, along with geometric analysis, to determine appropriate printing settings.
The system must automatically recalculate optimization regions whenever the user changes:
Stamp backing thickness.
Detail height.
Engraving depth.
Text size.
Minimum feature width.
Cutter dimensions.
Printing orientation.
Printer.
Nozzle diameter.
Filament type.
Never rely exclusively on hard-coded height ranges.
15.2 Print quality regions
Implement a configurable optimization system that separates printing into regions.
Fast structural regions
Optimize for:
Printing speed.
Appropriate larger layer heights.
Efficient infill.
Higher safe volumetric flow.
Appropriate wall speeds.
Structural strength.
Dimensional accuracy.
Typical components:
Stamp backing.
Handles.
Gripping lips.
Main cutter walls.
Precision regions
Optimize for:
Small text.
Thin raised outlines.
Engraved details.
Tight curves.
Fine fillets.
Cutting edge quality.
Smooth surfaces.
Accurate feature reproduction.
Use appropriate:
Layer heights.
Line widths.
Outer wall speeds.
Inner wall speeds.
Small perimeter speeds.
Acceleration.
Flow ratios.
Wall generation algorithms.
Mesh slicing resolution.
Cooling.
Seam placement.
Bridge settings.
Top surface quality settings.
The optimization engine should minimize overall print time subject to the required dimensional accuracy, detail quality, and structural integrity.
15.3 A1 with a 0.2 mm nozzle
For a single-nozzle printer:
Use faster compatible settings for the main structural regions.
Use finer layer heights and slower detail-specific settings where supported.
Preserve precise geometry in the cutter blade and mounting recess.
Apply object-specific and region-specific settings where supported by Bambu Studio.
Do not unnecessarily print every component using the slowest high-detail settings.
15.4 X2D with mixed nozzle diameters
For the X2D, investigate whether the current Bambu Studio implementation supports assigning different nozzle diameters to individual parts or regions of a single printed object.
The desired default debossing workflow is:
Component or region
Preferred nozzle
Priority
Silhouette cutter
0.4 mm
Speed and accuracy
Handle
0.4 mm
Speed and strength
Stamp backing: Z = 0–3.8 mm
0.4 mm
Speed
Backing transition: Z = 3.8–4.0 mm
0.2 mm
Precision
Raised detail: Z = 4.0–7.0 mm
0.2 mm
Maximum detail quality

The above height ranges are examples based on the default geometry.
Automatically derive equivalent ranges when the stamp dimensions change.
Consider using:
Height-range modifiers.
Modifier meshes.
Object-specific settings.
Part-specific settings.
Variable layer heights.
Geometry partitioning.
Multi-tool assignments.
Printer-compatible native project metadata.
Verify whether different nozzle sizes, layer heights, tool assignments, and regional settings can coexist in the same print job.
Account for:
Tool changes.
Layer synchronization.
Purging.
Prime towers.
Nozzle offsets.
Material adhesion.
Interface strength.
Printer firmware restrictions.
Slicer compatibility.
Do not assume that height-range modifiers alone can change nozzle assignments.
If the desired mixed-nozzle workflow is unsupported, implement the closest reliable alternative, such as supported part-level assignments, a single-nozzle optimized workflow, or separate build plates.
Clearly communicate the difference to the user.
15.5 External printing recommendations
Research the following video:
https://youtu.be/vPfoNLJc9ZU?is=eGfpea1vD8XE7ZVF
Analyze the recommended printing settings, especially settings that may improve fine text, smooth curves, and small-detail precision.
Where the recommendations are technically sound and applicable:
Incorporate them into the high-detail optimization presets.
Adapt them to the selected nozzle size.
Validate their availability in the current Bambu Studio version.
Record their original source.
Compare them against standard manufacturer profiles.
Benchmark print time and predicted detail reproduction.
Do not blindly apply every setting from the video.
If the video or its transcript cannot be accessed, document that limitation instead of inventing its recommendations.

16. Bambu Studio-Compatible 3MF Export
Export complete Bambu Studio-compatible project files, not merely generic 3MF mesh containers.
Research the current Bambu Studio source code and actual project files to understand the supported format.
Where supported, exported projects shall include:
Selected printer.
Machine profile.
Installed nozzle configuration.
Filament type.
Filament color.
Filament profile.
Object names.
Build plate assignments.
Object positioning.
Printing orientation.
Tool assignments.
Object-specific printing settings.
Part-specific printing settings.
Modifier geometry.
Height-range settings.
Supported variable-layer-height information.
Applicable support settings.
Applicable prime tower settings.
Multi-material assignments.
Project metadata.
Use official interfaces where available. For undocumented project metadata, validate against real files and explicitly track supported Bambu Studio versions.
16.1 Export workflow
When exporting a project:
Select the target printer.
Select the installed nozzle configuration.
Select filament type and color.
Select the desired optimization strategy.
Automatically calculate geometry-specific print settings.
Validate printer compatibility.
Automatically arrange objects on the build plate.
Generate a compatibility report.
Export the Bambu Studio-compatible 3MF project.
Provide optional exports for STL, STEP, and standard 3MF.
16.2 Optimization strategies
Provide selectable strategies:
Maximum Speed.
Balanced.
Maximum Detail.
Intelligent Cookie Cutter — default.
Custom.
The Intelligent Cookie Cutter strategy should use fast settings for structural components and precision settings for fine details.
16.3 Export acceptance criteria
A successful Bambu Studio project must:
Open without corruption or unexpected repair errors.
Preserve the intended printer configuration.
Preserve supported filament and color assignments.
Preserve object dimensions.
Preserve supported custom printing settings.
Preserve supported modifier regions.
Slice successfully on the selected printer.
Avoid requiring unnecessary manual intervention.
Validate settings after reopening the exported project, not merely by inspecting the contents of the 3MF archive.
Do not claim successful integration if Bambu Studio silently ignores or overrides the exported custom settings.
Direct printer communication may be implemented later where supported, but reliable project export is the first priority.

17. Design for Manufacturability
Implement an automatic design validation system for FDM printing.
Check for:
Non-manifold geometry.
Open meshes.
Self-intersections.
Invalid Boolean results.
Disconnected geometry.
Excessively thin walls.
Fragile details.
Unsupported overhangs.
Inadequate bonding surfaces.
Insufficient clearances.
Invalid fillets.
Intersecting recesses.
Insufficient material thickness.
Geometry exceeding the build volume.
Unprintable text.
Features smaller than the selected nozzle can reliably reproduce.
Provide understandable warnings, highlight affected regions, and suggest corrective actions.
Do not silently modify critical user-defined dimensions.
Distinguish dimensional and structural validation from actual food-contact safety. Do not label printed parts as food-safe solely because they pass geometric or printing validation.

18. Testing and Validation
Testing is mandatory throughout development.
Implement:
Unit tests.
Geometry accuracy tests.
Integration tests.
End-to-end browser tests.
Export compatibility tests.
Performance benchmarks.
Regression tests.
Visual rendering tests.
Invalid-input tests.
Large-project stress tests.
Every resolved bug should have an associated regression test whenever practical.
18.1 Required sample cookie cutter
Create a representative test design containing:
The text "Happy Fullmonth."
Bút Lụa font.
A cute boy teddy bear hugging the word "month" from behind.
Detailed facial features.
Curved outlines.
Small text strokes.
Internal holes.
Concave contours.
Irregular outer geometry.
Use this artwork to automatically generate:
A debossing stamp.
An embossing stamp.
Accompanying silhouette cutters.
Detachable handles.
Contoured backing.
Alternative backing shapes.
Bambu Studio projects for both priority printer configurations.
This should serve as a permanent regression test fixture.
Also include simple geometric fixtures with analytically known dimensions, since complex artwork alone is insufficient for validating geometry calculations.
18.2 Independent dimensional validation
Use a known-good, free third-party CAD application such as FreeCAD to independently inspect and measure the generated geometry.
Do not rely solely on the application's own displayed dimensions.
Validate:
Feature
Expected default
Nominal stamp footprint
65 mm maximum dimension
Debossing backing
4.0 mm
Raised detail height
3.0 mm
Total debossing stamp height
7.0 mm
Raised detail taper
3°
Minimum top stroke width
1.0 mm
Handle base
15 × 15 × 1.5 mm
Handle recess
15.5 × 15.5 mm
Handle recess depth
1.6 mm
Cutter internal clearance
1.0 mm per side
Cutter height
20.0 mm
Cutter base wall
3.0 mm
Cutter cutting edge
1.0 mm
External gripping lip
4.0 mm
Lower transition height
3.0 mm
Embossing backing
6.5 mm
Engraving depth
3.0 mm
Capital letter height
10.0 mm

Inspect multiple cross-sections to confirm:
Correct taper directions.
Completely straight internal cutter walls.
Actual fillet geometry.
Correct recess placement.
No unintended intersections.
Correct minimum feature dimensions.
Valid stamp-to-cutter clearance.
Aim for a manufacturing geometry tolerance of ±0.01 mm for critical linear dimensions under normal test conditions and appropriately configured export tessellation.
Distinguish digital model accuracy from actual physical printing tolerances.
If third-party CAD software cannot be installed or executed in the development environment, perform independent programmatic geometry measurements where possible and explicitly identify the remaining external validation requirements.
18.3 Typography validation
Test:
Bút Lụa.
Vietnamese text with diacritics.
Uppercase and lowercase letters.
Connected cursive text.
Multiple lines.
Tight character spacing.
Curved text.
Boldness adjustment.
Extremely small text.
Overlapping text.
Disconnected character elements.
Confirm that automated stroke reinforcement does not unnecessarily merge characters or destroy readability.
18.4 Printer export validation
Test Bambu Studio project exports for:
A1 with 0.2 mm nozzle.
X2D with 0.2 mm main and 0.4 mm auxiliary nozzle.
PLA.
PETG.
Multiple filament colors.
Modified backing thickness.
Modified raised detail height.
Modified engraving depth.
Disabled handle recess.
Alternative backing shapes.
Multiple objects and build plates.
Where Bambu Studio or its supported command-line slicing tools are available, open and slice the actual exported projects.
Record:
Successful or failed project loading.
Retained printer settings.
Retained filament settings.
Retained regional settings.
Slicing warnings.
Estimated print time.
Estimated material consumption.
Tool assignments.
Geometry integrity.
Never claim that a physical print has been successfully tested unless an actual physical print was performed.

19. Phased Development and Deployment
Develop the application incrementally. Do not attempt to implement every feature simultaneously.
Each phase must have clearly defined deliverables, automated tests, acceptance criteria, and a working release.
Do not proceed to the next phase until the critical acceptance criteria of the current phase are satisfied.
Phase 0 — Research and architecture
Research Tinkercad workflows.
Evaluate CAD geometry kernels.
Research rendering technologies.
Research font processing and licensing.
Research Bambu Studio project formats.
Research mixed-nozzle printing capabilities.
Review the supplied printing video.
Establish the project architecture.
Define the data model.
Establish testing infrastructure.
Document technical risks and limitations.
Deliver architecture documentation, technical feasibility findings, and an implementation roadmap.
Phase 1 — CAD foundation
Implement:
Application interface.
3D viewport.
Basic primitives.
Object selection.
Object manipulation.
Numeric dimension editing.
Workplanes.
Snapping.
Object hierarchy.
Alignment.
Boolean operations.
Undo and redo.
Project saving.
Basic STL and STEP export.
Ensure that viewport navigation and ordinary modeling operations are smooth and reliable.
Phase 2 — Image processing and contour generation
Implement:
PNG and SVG imports.
Background removal.
Vectorization.
Contour smoothing.
Hole detection.
Feature-width analysis.
Intelligent outline thickening.
Geometry repair.
Validate the resulting contours before adding complex stamp generation.
Phase 3 — Cookie cutter geometry engine
Implement:
Debossing stamps.
Embossing stamps.
Raised detail taper.
Root fillets.
Automatic backing generation.
Silhouette cutters.
Detachable handles.
Handle recesses.
Intelligent recess placement.
Configurable geometry parameters.
Cross-sectional inspection.
Perform extensive independent dimensional validation.
Phase 4 — Advanced typography
Implement:
Font management.
Bút Lụa default font.
Unicode and Vietnamese support.
Physical text sizing.
Multiple text objects.
Character and line spacing.
Boldness and italic adjustment.
Curved text.
Alternative backing shapes.
Automatic and manual backing sizing.
Test all typography and backing interactions.
Phase 5 — Printer and filament integration
Implement:
Bambu Lab printer database.
Filament database.
Printer configuration management.
Nozzle configuration.
Material properties.
Filament colors.
Printer-specific compatibility validation.
Build plate management.
Automatic object arrangement.
Phase 6 — Intelligent printing optimization
Implement:
Semantic feature classification.
Automatic print-quality regions.
Geometry-dependent printing settings.
Height-range modifiers.
Object and part-specific settings.
Mixed-nozzle optimization where supported.
Print strategy selection.
Print-time optimization.
Phase 7 — Bambu Studio 3MF export
Implement:
Native-compatible project packaging.
Printer and filament metadata.
Supported custom settings.
Modifier regions.
Multi-tool assignments where supported.
Build plate metadata.
Compatibility reporting.
Validate actual project loading and slicing.
Phase 8 — Advanced CAD features
Expand the general-purpose modeling capabilities with:
Parametric sketches.
Constraints.
Fillets and chamfers.
Shelling.
Sweeping.
Lofting.
Patterns.
Feature history.
Advanced measurement tools.
More sophisticated precision modeling workflows.
Phase 9 — Rendering improvements
Implement:
Advanced GPU rendering optimizations.
High-quality adaptive tessellation.
Photorealistic rendering.
Improved material appearance.
Progressive rendering.
Large-project performance improvements.
Phase 10 — Production hardening
Perform:
Comprehensive regression testing.
Browser compatibility testing.
Performance profiling.
Memory leak detection.
Error recovery testing.
Security review.
Accessibility improvements.
Export compatibility testing.
Documentation.
Deployment automation.
Prepare a stable, production-ready release.

20. Development Standards and Instructions for Codex
Follow these instructions throughout the project:
Build this as a new application with a clean, modular architecture.
Do not carry forward assumptions or limitations from unrelated projects.
Research unfamiliar technical requirements before implementing them.
Prefer robust geometry algorithms over visual approximations.
Do not use placeholder implementations for critical functionality.
Do not claim a feature is complete unless it has been implemented and tested.
Fix discovered bugs before advancing to dependent phases.
Preserve previously working functionality.
Add regression tests when fixing bugs.
Document architectural decisions and technical trade-offs.
Keep all manufacturing defaults centrally configurable.
Make printer and filament databases refreshable and versioned.
Keep geometry settings separate from printer settings.
Do not hard-code sample design dimensions into generic algorithms.
Test non-default parameter combinations.
Maintain versioned native project files.
Maintain a changelog.
Commit completed development milestones separately.
Provide reproducible build and deployment instructions.
Identify unsupported requirements honestly and implement reliable alternatives where possible.
Maintain project documentation, including:
README.md
ARCHITECTURE.md
REQUIREMENTS.md
GEOMETRY_SPECIFICATIONS.md
PRINT_OPTIMIZATION.md
BAMBU_COMPATIBILITY.md
FONT_LICENSES.md
TEST_PLAN.md
TEST_RESULTS.md
ROADMAP.md
CHANGELOG.md
AGENTS.md
The AGENTS.md file should preserve the critical project requirements, development standards, geometry defaults, and acceptance criteria so that future Codex sessions can continue development consistently.
Definition of Done for Each Phase
A phase is complete only when:
All mandatory functionality for that phase is implemented.
Automated tests pass.
Critical geometry validation passes where applicable.
Relevant performance targets have been measured.
Known critical defects are resolved.
The application can be built and run.
Existing functionality has not regressed.
Documentation has been updated.
Remaining limitations are explicitly documented.
Initial Execution Instructions
Begin by inspecting the development environment and establishing a new project repository.
Perform Phase 0 research and establish a technically sound architecture. Then begin implementing Phase 1.
Do not stop after generating a proposal, mockup, static interface, or roadmap. Proceed with actual implementation, testing, and debugging.
Work through the phases methodically. At each milestone, provide:
Completed functionality.
Actual test results.
Performance measurements.
Known issues.
Technical limitations.
Decisions and assumptions.
Remaining tasks.
Instructions for launching and testing the current release.
Use engineering judgment to resolve non-critical implementation decisions independently. For ambiguous geometry requirements, use the documented interpretation, expose the relevant parameters, and report the assumption.
If an external dependency, unavailable printer, inaccessible video, licensing restriction, or unsupported Bambu Studio capability prevents validation, document the blocker and continue with other independent work.
The final objective is a polished, reliable, professional web-based CAD platform that is genuinely useful for everyday precision 3D modeling and dramatically simplifies the process of designing, preparing, and printing cookie cutters and stamps.