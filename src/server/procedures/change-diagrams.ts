import { SPECIALIZED_DIAGRAMS_PROCEDURE } from "./specialized-diagrams.js";

export const CHANGE_DIAGRAMS_PROCEDURE = `
When the input includes a Codebase map, derive the changed neighbourhood of the application-code Block from
that map plus the committed PR. Do not build a second map. The Block's optional "diagrams" field is an array.
Each entry has {"mapCommit":"<map.commit>","levelId":"<component ID or null>","question":"<one concrete question>",
"componentIds":["<IDs to draw>"],"changes":[],"claimIdsByElement":{"<component ID>":["<claim ID in this Block>"]}}.

Use the lowest map level containing the change. A change inside a service shows only the relevant children
of that level and neighbouring top-level services. Where the PR changes details inside several services,
give an app-level slide (levelId null) and a separate focused slide for each affected service's implementation.
Use about 20–60 elements where available, keeping smaller neighbourhoods small. A relation drawn between
visible nodes counts as an element. Omit unrelated components.

Express what the PR adds, changes or removes with changes. Use:
- {"kind":"add-component","component":{"id":"<file#qualifiedName>","name":"<display name>","kind":"application-code",
  "parentId":"<component ID or null>","references":[<CodeReference in the PR>]}}
- {"kind":"update-component","componentId":"<existing ID>","references":[<CodeReference in the PR>]}
  Include "values":{"before":"old behavior","after":"new behavior"} when the same component changes behavior
  or configuration. Use distinct concrete labels of at most 22 characters each. Ground each state in the Base
  map and PR evidence. Omit values when the difference is unknown. Label changed relations with the new action.
- {"kind":"remove-component","componentId":"<existing ID>"}
- {"kind":"add-relation","relation":{"sourceId":"<component ID>","targetId":"<component ID>","kind":"calls",
  "references":[<CodeReference in the PR>],"label":"<optional label>"}}
- {"kind":"remove-relation","relation":{"sourceId":"<component ID>","targetId":"<component ID>","kind":"calls"}}.

Use the map's component and relation kinds. A relation ID for claimIdsByElement is the compact JSON string of
[sourceId,targetId,kind]. Associate each directly visible change with a claim in the same Block. Keep the original map
IDs and names. A stable component's changed code is an update. A moved component is a removal plus an addition.
For a sequence of actions, set the optional "actionOrder" to the IDs of the relevant visible relations in the order
they occur. Use the source and target IDs as drawn on this slide. List each relation at most once and omit context
relations that are not actions in the sequence.
For a cited two-way decision in the proposed code, add an optional "branch" to the slide:
{"decision":"<visible component ID>","paths":[{"label":"Hit","steps":[],"stop":"Return cached results","claimId":"hit"},
{"label":"Miss","steps":["<component ID>"],"stop":"Return fresh results","claimId":"miss"}]}.
Use exactly two distinct short labels (48 characters max). List only the exclusive visible components executed
on each path in order, each ID once. For a shared continuation omit both stops and set branch.join to its component ID.
Otherwise name each terminal outcome in stop (100 characters max). Attach both supporting claims to the decision
in claimIdsByElement. Cite the condition, skipped work and outcome from PR code. Never infer branching from topology
or actionOrder. Omit branch if uncertain. Use separate slides for independent decisions.
Only when answering a distinct review question, add "sequence" (two or more messages in proven runtime order,
each {"from":"component ID","to":"component ID","label":"message","claimId":"participant claim ID"})
or "transitions" (each {"componentId":"ID","from":"state","to":"state","label":"event","claimId":"component claim ID"}).
Use visible after-state components and attach each claim via claimIdsByElement. Cite code proving each call,
return, event and state effect. Do not infer runtime order from actionOrder. Omit uncertain or redundant views.
One patch applies across all slides. Put each change on the most specific slide that shows it; the app-level slide
automatically marks affected services from their detail changes.` + SPECIALIZED_DIAGRAMS_PROCEDURE;
