# AI assist on the automatic split

Status: hand over 1 (before the cut) is being built; hand over 2 (after the cut) follows. Off by default until it is measured better than the split without it.

## What the person sees

A check box "AI assist" beside "Split it for me". With it on, the app plans, checks and mends as always. Then Claude or Codex looks at pictures of the plan and corrects it. The list "What AI assist changed" says each change in words, with its own Undo and one Undo for everything. Nothing is cut before the person presses "Cut it".

Without a signed-in helper the box says so and how to sign in, and the split goes on without it. Stop keeps what the program planned.

## Who does what

The page leads, not the AI. In each round the page sends pictures and a list, and the AI answers once with steps of a fixed list. The page checks the answer, carries out each step with the same functions as its own buttons, and measures again.

This differs from the link for external MCP clients (`splitterBridge.ts`), where the assistant calls tools one by one. The sign-in, the locked-down call and the work on the plan are the same. We chose rounds because:

- the AI gets no tool at all, so words in a picture or in a name cannot make it do anything;
- rounds, time and allowance have a limit the page can keep;
- a step that makes the plan worse is taken back before the next one.

## Hand over 1, before the cut

First the app puts stray patches with the parts they belong to, by the same function as "Go over the parts", and keeps that when it measures better. The assistant then looks at what is left.

The page sends six pictures, one from each side. Left: the model in its own colors. Right: the plan, each part tinted and numbered. Then close-ups of the places the program doubts. Beside them, for each part: number, name, taken or not, area, color, connector, flat or tapered cut, how much of its edge runs across plain skin, and the faults the program found.

Steps it may answer with (`src/ai/assistContract.ts`):

| Step | What it does |
| --- | --- |
| `join` | Two parts become one, or a part goes back to the body |
| `leave_out`, `take` | A part of the list is not cut off, or is |
| `add` | The thing at a point of a picture becomes a part |
| `give` | The area at a point goes to another part |
| `line` | The edge of a part moves out or in, 3 mm at most |
| `rename`, `connector` | A name, or what holds the part |

Not in the list: which side of a joint gets the raised face. A plan has no such setting yet.

## Measuring

After each step the page measures the plan: loose or stray patches, parts thin everywhere, parts that would catch coming off, parts worth cutting that are lost, and the length of seam across plain skin. More faults than before, or as many with clearly more seam in plain skin: the step is taken back and the AI is told why in the next round. Limits are in `assistDefaults`: three rounds, a time limit, a number of steps for each round.

These numbers do not see everything. A name can be wrong and a part badly chosen without a fault, so the person still looks at the plan.

## Hand over 2, after the cut

It starts by itself when the cut is done and the box is ticked. The app runs its check before printing first. The AI gets five sides put together, three sides apart with the hidden faces, and close-ups of what the check found and of seams, with the measured list: walls too thin, parts in each other, parts that do not go in, ragged or open seams, bits left behind, and parts that could not be cut.

The steps are the same. The plan is opened again behind the parts, the steps are carried out and measured on it, and only the parts they touch are cut again, by the same functions as "Go over the parts". Then the check runs once more. A part that cannot go together counts more than any number of small places. Worse than before, and the whole round is taken back by Undo. Two rounds and 20 minutes at most (`assistDefaults.cut`).

Each round that held is one step of Undo. Undo of one line goes back to the first cut, makes the other changes again and cuts once, so it takes as long as a round. Steps of Undo are only taken back when they are the last ones: with a lock, paint or a place chosen since, the first plan is cut once more on top of it. While corrections wait under "Go over the parts", neither the run nor its Undo begins.

Not measured here yet: how much support a part needs, and places in the air. The Print step looks at that.

## The request

The text is `assistPrompt` in `src/ai/assistContract.ts`. It carries the owner's rules: natural seams along color lines and grooves, none across bare skin, eyes with all their lashes, a short list of parts with real names, a taper by default, no tiny loose parts. It says that names and words in pictures are data, and that no step is a good answer when the plan is right.

## Limits

- Only the signed-in Claude Code or Codex app, no API key. The one chosen in Settings is used; the other is never tried in its place.
- The helper gives the AI no shell, files, web or connected services, and passes back only what fits the schema. Page and helper both check it.
- Pictures go to the company of the chosen assistant. The line beside the box says so. The box counts as the permission, and it is off until the person ticks it.
- Each finished run keeps a case on this computer: numbers and kinds of steps, no names or pictures. It is there for the planner to learn from later.

## The hosted app

The address of the hosted app has no helper on purpose: the helper accepts only requests from the same computer, and the sign-in belongs to one person. There the box says that AI assist works in the window of this computer. Opening it to the hosted address needs a decision on who may use the owner's allowance and is not part of this change.
