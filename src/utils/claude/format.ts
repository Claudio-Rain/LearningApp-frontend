// Formatting conventions the app can render, told to Claude wherever its
// markdown ends up on a card (see utils/markdown.ts for the parsing side).

const MATH_GUIDE =
  `Math: LaTeX, $...$ inline and $$...$$ for display equations. Inside math you may use ` +
  `\\boxed{...} for the final answer and \\color{blue}{...} to mark the step that changes (only blue, green, red, orange, purple or ` +
  `teal, which follow the light/dark theme). Write ` +
  `symbols directly (✓, →) or as LaTeX commands (\\checkmark); never as escapes like \\u2713.`

const EMPHASIS_GUIDE =
  `Emphasis beyond bold: ==text== highlights (yellow); ==text=={.green} picks the highlighter colour ` +
  `(yellow, green, blue, pink, purple, orange); [text]{.blue} colours text (blue, green, red, orange, ` +
  `purple, teal). Use them sparingly and consistently — e.g. one colour for what's given and another ` +
  `for what's found — so they carry meaning instead of decoration.`

const CALLOUT_GUIDE =
  `Callout boxes: a blockquote whose first line is "[!TYPE] optional title", e.g.\n` +
  `> [!THEOREM] Integration by parts\n` +
  `> $$\\int u\\,dv = uv - \\int v\\,du$$\n` +
  `Types: DEFINITION, THEOREM (key result/formula to remember), TIP (intuition, the idea behind it), ` +
  `WARNING (common mistake), EXAMPLE (worked example), SUMMARY, NOTE. A box may hold text, lists, ` +
  `math and plots. Use a few per answer where they structure it — the key formula, the classic ` +
  `mistake — not around every paragraph.`

const PLOT_GUIDE =
  `When a graph would genuinely help (functions, limits, derivatives, integrals, sequences), you may ` +
  `add an interactive plot as a fenced block with the language "plot", one setting per line:\n` +
  `- a function of x per line, e.g. "y = x^2 - 3x" or "sin(x)/x" (use * or implicit multiplication, ` +
  `parentheses on every function call, e, pi, ln, sqrt; a constant like "y = 1.5" is a horizontal ` +
  `curve). A SEQUENCE is written in n instead of x, e.g. "(-1)^n/n": it is drawn as dots at whole n ` +
  `— never fake a sequence with a continuous curve like cos(pi*x)/x. Name each curve with a quoted ` +
  `LaTeX label at the end, shown in the legend: y = 1/x "$b_n = 1/n$".\n` +
  `- "title: ..." for a caption above the plot ($...$ math allowed).\n` +
  `- "point: 1, 1 \\"(a, L)\\"" to mark and label a point; "vline: 0.7 \\"a − δ\\"" and ` +
  `"hline: 1.5 \\"L + ε\\"" for labelled vertical/horizontal guide lines. These labels are drawn ` +
  `inside the plot as plain text: keep them short and use Unicode (ε δ ² ₙ), not LaTeX.\n` +
  `- "x: a, b" and "y: c, d" for the visible ranges (pi multiples like -2pi allowed).\n` +
  `- "tangent" for a tangent line on the first function; "area: a, b" to shade the area under ` +
  `the first function between a and b.\n` +
  `- "slider: a = 1, -3..3 \\"amplitude\\"" adds a slider the reader drags to change a parameter ` +
  `live (start value, then range); use the name in the functions, e.g. y = a*sin(b*x). Up to 4. ` +
  `Use sliders when the point is how a parameter shapes the curve (amplitude, slope, growth ` +
  `rate, a in a·x² + b, the n of a Taylor polynomial…), not for a fixed picture. For an angle, ` +
  `use a slider in degrees ("slider: t = 60, 0..180 \\"θ (°)\\"", components with t*pi/180; the ` +
  `reader sees "θ = 60°", a trailing "(unit)" in a label being its unit), ` +
  `never radians. Show the number the picture is about live: "{=expression}" in the title or ` +
  `a label is replaced by its value as the slider moves, e.g. "title: $\\vec{a}\\cdot\\vec{b}=3\\times` +
  `{=2*cos(t*pi/180)}={=6*cos(t*pi/180)}$". Prefer one plot where the reader moves the vectors and ` +
  `reads the value over a separate graph of the value against the angle. Mark the angle itself ` +
  `with "arc: 0, t*pi/180 \\"θ\\"" (from one angle to another, in radians, around the origin; ` +
  `"arc: 0, t*pi/180 at 2, 0 \\"θ\\"" around another corner; in 3D it lies on the xy-plane; a ` +
  `right angle is drawn as the textbook square). Give angle sliders the values worth stopping ` +
  `at: "slider: t = 60, 0..180 marks 0, 90, 180 \\"θ (°)\\"" (ticks the slider snaps to). When ` +
  `the sign of a value is the point (a dot product, work), write it "{=±expression}" inside $…$ ` +
  `so it shows green when positive and red when negative.\n` +
  `- Helper lines that are not vectors (a light ray, a perpendicular drop, the copies that ` +
  `close a parallelogram) use "segment:" with the same syntax as "vector:": drawn dashed, with ` +
  `no arrowhead, so the reader can tell them from real vectors.\n` +
  `- VECTORS (physics, linear algebra): "vector: 3, 1 \\"a\\"" draws an arrow from the origin with ` +
  `those components; "vector: 1, 2 from 3, 1 \\"b\\"" starts it at (3, 1), for tip-to-tail sums, ` +
  `parallelograms, projections or a force applied at a point. Components may use sliders, e.g. ` +
  `"vector: 3*cos(t), 3*sin(t)" with "slider: t = 1, 0..pi". A plot may hold only vectors, with no ` +
  `function; then leave out x and y so the app frames them with equal units on both axes and angles ` +
  `look right. Up to 6 arrows; a vector topic should show its vectors, not only formulas.\n` +
  `- 3D: give a vector three components, "vector: 3, 1, 0 \\"a\\"" or "vector: 0, 0, 2 from 3, 1, 0", ` +
  `and the plot becomes a 3D view the reader rotates by dragging, with x, y, z axes and a grid on ` +
  `the xy-plane. Use it whenever the vectors live in space or the result leaves the plane: a cross ` +
  `product (draw a, b AND a × b), a normal vector, torque, the magnetic force, a triangle or ` +
  `parallelepiped in space. Never say a vector "can't be drawn" or "points out of the screen" ` +
  `instead of drawing it. Also: "point: 1, 0, 2 \\"A\\"" marks a point; "polygon: 0,0,0; 3,1,0; ` +
  `4,3.5,0; 1,2.5,0 \\"area 6.5\\"" shades a flat face through those corners (a parallelogram, a ` +
  `triangle, a side of a box; up to 6); "view: 35, 20" sets the starting camera (azimuth, elevation ` +
  `in degrees; the default shows x toward the reader, y to the right, z up). Keep numbers small ` +
  `(scale a vector like 1.5×10⁵ to a few units and say so). 2D topics stay 2D.\n` +
  `ALWAYS give both x and y ranges (except for a vectors-only or 3D plot), framed tightly around what the explanation is about (a point ` +
  `and its neighbourhood, not the default -5..5 where a parabola reaches 25 and flattens everything ` +
  `else). Keep it to what the reader must see: at most 3 curves and a few labelled marks. Use at ` +
  `most one plot and only when it adds understanding.`

const DIAGRAM_GUIDE =
  `When a picture of structure would make the idea click — steps of a process or algorithm, cause ` +
  `and effect, how parts relate, who does what in what order, a hierarchy or classification, a ` +
  `timeline, states and transitions, proportions — you may add a diagram as a fenced block with the ` +
  `language "mermaid" holding Mermaid syntax (flowchart, sequenceDiagram, mindmap, timeline, ` +
  `stateDiagram-v2, classDiagram, erDiagram, pie, quadrantChart…). Pick the type that fits the ` +
  `subject. Keep it small and readable: about 12 nodes at most, short labels, labels with ` +
  `punctuation in double quotes (A["Step 1: f(x)"]). Don't set colours, themes or %%{init}%% ` +
  `directives — the app styles it. Graphs of functions go in a plot, not a diagram. Use at most one ` +
  `or two per answer and only when they add understanding; never draw diagrams as ASCII art.`

/**
 * How a card's answer opens: the conclusion first, so a reader reviewing the
 * card gets the point before the explanation. For card content, not chat.
 */
export const ANSWER_SHAPE_GUIDE =
  `Open the answer with the idea in one line, before anything else: a box "> [!SUMMARY] In one line" ` +
  `holding a single plain sentence (math allowed) that a student could repeat from memory, e.g. ` +
  `"The dot product is a number that measures how much two vectors point the same way: ` +
  `$|\\vec{a}||\\vec{b}|\\cos\\theta$." Then the explanation. Skip it only for a one-step exercise ` +
  `whose answer is already a single line.`

export const RICH_FORMAT_GUIDE =
  `Formatting — the app renders all of this:\n` +
  `- ${MATH_GUIDE}\n` +
  `- ${EMPHASIS_GUIDE}\n` +
  `- ${CALLOUT_GUIDE}\n` +
  `- ${PLOT_GUIDE}\n` +
  `- ${DIAGRAM_GUIDE}`
