---
name: LucidDiff
description: A calm, lightly layered workspace for reading agent-written PRs.
colors:
  bg: "#fdf6e3"
  surface: "#fefbf2"
  text: "#3d4a4f"
  muted: "#5f6562"
  stage: "#f8f2e0"
  current: "#dbe5e0"
  accent: "#1c679b"
  added: "#5a6800"
  changed: "#7b5d00"
  removed: "#bd2b28"
  on-accent: "#fdf6e3"
  current-text: "#3d4a4f"
  secondary: "#5a6465"
  sidebar: "#f3eedd"
  line: "#d7d4c5"
  hover: "#eaece1"
  outline: "#7e7f7a"
  connector: "#7a7e79"
  added-fill: "#efebc8"
  changed-fill: "#f4e9c8"
  removed-fill: "#f9decd"
  original: "#1d6d67"
  original-fill: "#e4ecda"
  danger: "#bd2b28"
  demo: "#e4ecda"
  demo-text: "#1d6d67"
  keyword: "#b12d6d"
typography:
  body:
    fontFamily: '"Public Sans Variable", system-ui, -apple-system, "Segoe UI", sans-serif'
    fontSize: "16px"
    lineHeight: 1.55
  headline:
    fontFamily: '"Public Sans Variable", system-ui, -apple-system, "Segoe UI", sans-serif'
    fontSize: "clamp(1.5rem, 2.6vw, 2.15rem)"
    lineHeight: 1.15
    letterSpacing: "-0.04em"
  label:
    fontSize: "0.85rem"
    lineHeight: 1.55
  citation:
    fontFamily: 'ui-monospace, "SFMono-Regular", Consolas, monospace'
    fontSize: "13px"
    lineHeight: 1.7
rounded:
  control: "6px"
  row: "0px"
  dialog: "10px"
  deck: "10px"
spacing:
  tight: "0.25rem"
  controls: "0.5rem"
  group: "1rem"
  section: "1.35rem"
  columns: "1.5rem"
components:
  button-default:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.control}"
    padding: "0.3rem 0.75rem"
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.control}"
    padding: "0.3rem 0.75rem"
  button-quiet:
    rounded: "{rounded.control}"
    padding: "0.3rem 0.75rem"
  button-danger:
    textColor: "{colors.danger}"
    rounded: "{rounded.control}"
    padding: "0.3rem 0.75rem"
  input:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.control}"
    padding: "0.3rem 0.5rem"
  demo:
    backgroundColor: "{colors.demo}"
    textColor: "{colors.demo-text}"
    rounded: "{rounded.control}"
    padding: "0.26rem 0.55rem"
  pr-current:
    backgroundColor: "{colors.current}"
    textColor: "{colors.current-text}"
    rounded: "{rounded.row}"
    padding: "0.9rem 1.05rem"
  risk-high:
    backgroundColor: "{colors.removed-fill}"
    textColor: "{colors.text}"
    padding: "{spacing.group}"
  diagram-mode:
    textColor: "{colors.accent}"
    padding: "0.35rem 0"
---

# Design System: LucidDiff

## Overview

**Creative North Star: "The Review Desk"**

Keep the desk calm and precise. The PR list holds the Reviewer's place while the open Explanation gets the widest uninterrupted space. A title and a short takeaway orient the reader before the first diagram.

The diagram is the raised focal point. Keep supporting evidence close to the claim it explains, ready to expand in place. Fine rules separate the rest of the page without the clutter of a dashboard.

**Key Characteristics:**

- A persistent place marker in the PR list
- One lightly raised diagram surrounded by flat reading sections
- Compact controls and line-level evidence on demand

## Colors

Solarized Light is the default. The top bar switches the entire interface, diagrams and syntax highlighting between iTerm2 presets. The tokens above describe the default scheme. Use the semantic roles from [themes.ts](src/client/themes.ts) for every scheme.

### Primary

Use the adjusted ANSI blue for links, selected controls, keyboard focus, progress and the current PR stripe. On solid accents use the scheme background for text.

**The Selection Rule.** Pair the accent with a persistent stripe, underline or filled path control.

### Secondary

Reserve red for errors, destructive actions, high Risks and removals. Use green for additions, yellow for changes and medium Risks, and cyan for the original state. Keep written status labels.

### Neutral

Use the scheme background for reading. Tint the queue and diagram stage toward its foreground and separate sections with fine rules.

**Execution paths.** Fill the chosen branch with the accent. Use a dashed outline and a Skipped label for bypassed operations.

## Typography

Public Sans Variable carries the interface and prose. The hierarchy uses small changes in weight and tracking. Only the PR headline scales fluidly in the reader.

- **Headline.** Balance the PR title across lines. Section headings step down to 1.14rem with −0.02em tracking.
- **Body.** Keep the takeaway at 1.08rem within 72ch and most claims within 76ch. An open source disclosure can use the full column.
- **Labels.** Use muted form labels and slightly larger metadata (0.87rem, weight 450). Main disclosure titles use 1rem at 620.
- **Code.** Use the citation monospace stack for source lines. Keep file and line references distinct from the 12px system-sans citation bar.

## Layout

Center the workspace within 1440px. From 761px up, a sticky, independently scrolling queue takes clamp(268px, 23vw, 330px). The reader takes the remaining space. Hiding the queue gives the reader a single column. Articles and settings stay within 1000px, the Codebase map within 1120px.

Group controls half a rem apart and give related groups a full rem. Separate article sections with a single top rule and 1.35rem vertical padding. At desktop heights up to 800px, tighten the lead-in to the diagram.

At 760px or narrower, show the queue and reading view in sequence. Put repository controls behind Workspace and expose the return action. The diagram responds to its own width. At 560px the route takes a full row and mode controls center. At 500px slide padding tightens further.

## Elevation & Depth

The queue and reader meet at a 1px divider. Keep the reader flat. The diagram deck has a soft shadow (0 4px 14px #00000010). Use underlines for layout modes.

## Shapes

Keep PR rows flat. Use 6px corners on controls and 10px on panels. Inside diagrams, use familiar architecture, sequence and UML conventions. A diamond marks a decision and a terminal marker ends a branch. Let diagram notation determine node shapes independently of the surrounding UI.

## Components

- **Buttons.** Use a filled primary for Start Build, a bordered surface for secondary actions and transparent quiet buttons for lower emphasis. Stop watching uses danger text. Enabled buttons gain an accent border on hover. Disabled controls use half opacity. Keyboard focus uses a 2px accent outline with 2px offset.
- **Inputs and selects.** Align labels above compact bordered fields. Queue search spans the rail with 0.6rem by 0.75rem padding. Place errors in danger text.
- **Navigation.** Open and Merged use equal widths and a 2px pressed underline. The current PR carries a 3px inset stripe. Keep the PR number, title and metadata together.
- **Demo badge.** Keep Offline demo beside the product name in a small tinted rectangle (0.75rem, weight 600).
- **Diagram deck.** Frame the question and layout switch above the stage. Slideshow uses one column and Side by side uses two equal columns. Route markers and step controls sit below. Fade nodes and edges over 240ms, transition marks over 320ms and trace the focused connector over 560ms. Suppress these effects for reduced motion.
- **Risks and evidence.** Open high Risks by default. Keep the tier beside the summary. Expand cited code in place with a line-number gutter and wrapped text.

## Do's and Don'ts

### Do:

- **Do** keep the 3px current PR stripe visible while scanning the queue.
- **Do** let open evidence exceed the 76ch claim measure.
- **Do** preserve the 2px focus outline and its 2px offset.

### Don't:

- **Don't** repeat the 10px diagram frame and shadow around every reading section.
- **Don't** rely on a colored 3px edge alone to communicate Risk severity.
- **Don't** use the 760px workspace breakpoint to decide when diagram controls wrap.
