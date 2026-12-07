# Helping Reviewers comprehend a PR quickly: what the evidence says

Research compiled 2026-12-04 for the design of the agentWatch **Explanation**. Terms follow [GLOSSARY.md](../../GLOSSARY.md): a **PR** is authored by an **Agent** to fulfil an **Issue**; a **Reviewer** is any **Teammate** reading the Explanation; the **Explanation** is what agentWatch shows that Reviewer.

## How to read this document

- Each section has two parts. **What studies found** reports results and links to the source. **Inference** is our reading of those results for agentWatch; no study says it.
- Every claim links to the page that was opened when the source was checked. Markers after a link:
  - **†** only the abstract, a bibliographic record, or a summary of the page was read, so treat details as lower-confidence.
  - **‡** not peer reviewed (arXiv preprint, vendor or first-party industry report, design guidance).
  - No marker: the finding was read in the paper's own text.
- Numbers keep their context (sample, setting, what was measured). Most learning-science results come from students learning new material; most code-review results come from Reviewers who do read the diff. Neither population is the Reviewer agentWatch is designed for, who skims and does not read the diff. That gap runs through every section.
- Some well-known sources could not be opened and are left out or listed under [Sources not used](#sources-checked-but-not-used). Examples: Green & Petre's cognitive-dimensions papers, Paivio's dual-coding papers, and Wickens & Dixon's reliability threshold.

## Summary

1. **Understanding the change is the bottleneck, and the hardest part is its reach.** Reviewers say *why* the change exists matters most and is easy to supply. What is hard to obtain is completeness ("did it miss a place?") and the risk to other components. ([Tao et al. 2012][tao2012]; [Bacchelli & Bird 2013][bacchelli2013])
2. **Review finds what is on screen and misses what is not.** Systematically missed:
   - security flaws without an obvious attack pattern;
   - defects whose evidence is spread across files;
   - test, build and config files;
   - anything shown last.

   Bigger changes are reviewed less effectively. ([Braz et al. 2021][braz2021]; [Baum et al. 2019][baum2019]; [Spadini et al. 2018][spadini2018]; [Nejati et al. 2023][nejati2023]; [Fregnan et al. 2022][fregnan2022])
3. **No study shows that an explanation of a change, textual or visual, improves Reviewers' defect detection.** The nearest experiments found no gain:
   - splitting a tangled change ([di Biase et al. 2019][dibiase2019]);
   - an AI-written review as a starting point ([Tufano et al. 2025][tufano2025]).

   The Explanation is an untested intervention and should be evaluated as one.
4. **Visuals help under narrow conditions.** Diagrams help when they:
   - show the design level close to the code;
   - stay small, at a few dozen elements;
   - are laid out well;
   - fit a concrete task the reader already has.

   Otherwise text ties or wins. Animation helps for short transitions between two states of one view. It hurts as the main carrier of an explanation. ([Scanniello et al. 2018][scanniello2018]; [Störrle 2014][storrle2014]; [Heijstek et al. 2011][heijstek2011]; [Heer & Robertson 2007][heer2007]; [Robertson et al. 2008][robertson2008])
5. **Position and salience decide what gets attention, and readers do not notice it.** First items get most attention. Severity tiers raise compliance only when the lower tiers stop interrupting. False alarms and alarms the reader does not understand erode trust in the true ones. ([Joachims et al. 2005][joachims2005]; [Paterno et al. 2009][paterno2009]; [Sadowski et al. 2018][sadowski2018sa]; [Bessey et al. 2010][bessey2010])
6. **AI explanations raise acceptance whether or not they are right.** Longer and more polished explanations raise confidence without improving discrimination. Measures with experimental support:
   - make verification cheaper than trusting;
   - attach checkable sources;
   - state uncertainty on specific claims in the first person;
   - show the case against;
   - mark the parts most likely to be wrong.

   ([Bansal et al. 2021][bansal2021]; [Steyvers et al. 2025][steyvers2025]; [Vasconcelos et al. 2023][vasconcelos2023]; [Kim et al. 2025][kim2025]; [Kim et al. 2024][kim2024]; [Si et al. 2024][si2024])
7. **Different kinds of change fail in different places.** Logic changes fail along call and data paths. Configuration changes fail through bad values, scale effects and values that must agree across files. Schema changes fail through existing data and the window when old and new code run together. Much of this lies outside the diff. ([LaToza & Myers 2010][latoza2010reach]; [Tang et al. 2015][tang2015]; [Yin et al. 2011][yin2011]; [Yang et al. 2020][yang2020]; [Rae et al. 2013][rae2013])

---

## 1. What Reviewers need to judge a change, what they miss, and how size and effort matter

### What studies found

**Understanding is the main obstacle.**
- At Microsoft, "no other code review challenge emerged as clearly as understanding the submitted change" ([Bacchelli & Bird 2013][bacchelli2013]).
  - Data: 17 interviews, 570 comments, 873 programmers surveyed.
  - Reviewers who do not own the files rely on the description, which is "deemed good when it states 'what was changed and why.'"
  - 91% said unfamiliar files take longer to review.
- Google's case study likewise names understanding the code as "a major hurdle". It reports that misunderstandings arise from "not knowing what gave rise to the change" ([Sadowski et al. 2018][sadowski2018review]).
- In a Microsoft survey, fewer than a third of developers said they write descriptions of their changes ([MacLeod et al. 2018][macleod2018]).
- Across 3,148 logged hours, 78 professionals spent about 58% of their time on program comprehension ([Xia et al. 2018][xia2018]†).

**What Reviewers say they need.** [Tao et al. 2012][tao2012] surveyed 180 Microsoft engineers on 15 information needs. Reviewing others' changes was the most common situation that needed change understanding.
- Rated very important:
  - rationale;
  - completeness ("Did it miss any place that should also be changed?");
  - correctness;
  - design impact;
  - "Does this change break any code elsewhere?"
- Rationale is "the most important information … Fortunately, it is one of the easiest to acquire if an informative change description … is provided."
- Hardest to acquire: consistency ("are there any other places that need similar changes"), completeness, "and especially the risk imposed by it on other software components."
- Composite changes, which mix several fixes, features or refactorings, make understanding "significantly difficult".

Other studies agree:
- **Open-source review questions.** [Pascarella et al. 2018][pascarella2018] card-sorted 900 such questions. The most frequent asked whether an alternative solution would be better, then whether the Reviewer had understood the change correctly, then why the change was made.
- **Confusion.** Missing rationale is the most frequent reason for confusion in review ([Ebert et al. 2019][ebert2019], small survey). LaToza & Myers' survey of 179 professionals also found rationale ("why was it done this way?") the most often reported hard-to-answer question ([LaToza & Myers 2010a][latoza2010hard]†, workshop slides).
- **Reviewer order.** In a think-aloud study of 10 experienced Reviewers on 25 real PRs, the PR title and description were the first source in 21 of 25 reviews ([Wurzel Gonçalves et al. 2025][goncalves2025]‡).
  - Larger changes were read opportunistically, not top to bottom.
  - Reviewers "scoped" effort down to "shallow" reviews that leaned on CI.
- **Reachability questions.** Developers ask what code reaches what "more than 9 times a day". Half of the bugs developers inserted in a lab study were associated with such questions ([LaToza & Myers 2010b][latoza2010reach]).

**What review actually produces.**
- About three quarters of what review finds concerns maintainability, not visible behaviour:
  - a 75:25 ratio in two open-source projects ([Beller et al. 2014][beller2014]);
  - about 75% in industrial and student inspections ([Mäntylä & Lassenius 2009][mantyla2009]†).
- At Microsoft only 14% of comments were about defects, mostly "small logical low-level issues" ([Bacchelli & Bird 2013][bacchelli2013]). Microsoft's own position paper puts possible-defect comments at about 15% ([Czerwonka et al. 2015][czerwonka2015]‡).
- In three Mozilla systems, 54% of reviewed changes still introduced bugs. "The larger the code changes, the easier it is for reviewers to miss bugs" ([Kononenko et al. 2015][kononenko2015]).

**Classes of defect that are systematically missed.**
- *Security without a visible attack pattern.*
  - In an experiment with 146 participants, 65% found a SQL injection but only 18% found an input-validation flaw with no visible attack scenario. Even after being told a vulnerability existed, 41% still missed it ([Braz et al. 2021][braz2021]).
  - 30 hired developers auditing a small web app found on average 2.33 of 7 known vulnerabilities, and none found all. Self-reported experience did not predict success ([Edmundson et al. 2013][edmundson2013]).
  - In Chromium OS, input-validation, access-control and type-conversion defects escaped review 88–95% of the time ([Paul et al. 2021][paul2021]†).
  - When asked, developers say they always consider security, but they rarely raise it unprompted ([Braz & Bacchelli 2022][brazbacchelli2022]†).
- *Defects spread across locations.*
  - Working-memory capacity predicted finding "delocalized" defects (Kendall τ = 0.24, p = 0.019), which need knowledge from another location. It did not predict finding local ones ([Baum et al. 2019][baum2019]).
  - Engineers rate consistency and cross-component risk as the hardest information to obtain ([Tao et al. 2012][tao2012]).
- *Non-production files.*
  - In mixed reviews, test files are "almost 2 times less likely to be discussed" than production files ([Spadini et al. 2018][spadini2018]).
  - Build specifications are "at least two times less frequently discussed" even when the change touches only build files ([Nejati et al. 2023][nejati2023]).
  - At Microsoft, build files had the lowest density of useful comments; make files were at 53%. The authors conclude that "review of configuration files and build files are given less attention" ([Bosu et al. 2015][bosu2015]).

**Change size and the number of files.**
- In a controlled experiment, mean effectiveness was 59% on a small change and 35% on large ones ([Baum et al. 2019][baum2019]). Setup: 50 participants, 46 of them professionals; defects were seeded.
- Across about 1.5 million Microsoft comments, "as number of files in the change increases, the proportion of comments that are useful drops." The authors attribute this to cursory review of large changesets ([Bosu et al. 2015][bosu2015]).
- Google's guidance treats about 100 lines as a reasonable change and 1,000 as usually too large ([Google eng-practices][googlesmallcls]‡, guidance with no data). Its logs show a median of 24 changed lines ([Sadowski et al. 2018][sadowski2018review]).
- Review rate: individual reviews at 200 LOC/hour or less were more effective in Personal Software Process data ([Kemerer & Paulk 2009][kemerer2009]†). The often-quoted 200–400 LOC and 60–90-minute figures come from a vendor page with no published data ([SmartBear][smartbear]‡). No peer-reviewed dose-response study for pull-request review was found.

**Tangled changes and decomposition.**
- Over 40% of Microsoft changes could be split into more than one partition. Authors annotate their changes for Reviewers less than 5% of the time ([Barnett et al. 2015][barnett2015]).
- In 18 students, partitioned changes were understood better in similar time ([Tao & Kim 2015][taokim2015]).
- The one controlled experiment with developers found splitting a tangled PR into two had these effects ([di Biase et al. 2019][dibiase2019]):
  - fewer false positives (6 vs 1, p = 0.03);
  - no difference in defects found, review time or understanding of the rationale.
  - Setup: 28 developers.

**Position, attention and instructions.**
- Across 219,476 GitHub PRs, files shown later received fewer comments, after controlling for size and test-file status ([Fregnan et al. 2022][fregnan2022]).
  - In the experiment (106 participants), a defect that required comprehension had 64% lower odds of being found when its file was last.
  - A pattern-like defect showed no position effect.
  - About three quarters of participants believed position had not affected them.
- In an experiment with 150 participants, a one-line instruction to focus on security raised the odds of detecting a vulnerability eightfold. A checklist, even one tailored to the change, added nothing beyond the instruction ([Braz et al. 2022][braz2022]).
- An existing review comment about an unusual bug type made Reviewers more likely to find another instance of that type, without reducing detection of other types ([Spadini et al. 2020][spadini2020]).
- Guided checklists showed no strong relationship with review performance ([Wurzel Gonçalves et al. 2022][goncalves2022]†).

**Familiarity.**
- Reviewers who had reviewed a file before wrote useful comments 65–71% of the time, against 32–37% for first-time Reviewers. Same-team versus cross-team made no difference ([Bosu et al. 2015][bosu2015]).
- Components whose changes lack a subject-matter expert as author or Reviewer are more defect-prone ([McIntosh et al. 2016][mcintosh2016]).

**Agent-authored PRs (2025–2026).** This evidence is early: almost all of it is repository mining, mostly of one dataset (AIDev), and much of it is short or preprint papers.
- In 33,596 agent PRs, 61% received no recorded review and 15.9% had any human participation ([Duma et al. 2026][duma2026]‡).
- In one study, Claude Code PRs differed from matched human PRs ([Watanabe et al. 2025][watanabe2025]‡):
  - more often multi-purpose (39.9% vs 12.2%);
  - larger (median 48 vs 24 lines added);
  - much longer descriptions (median 355 vs 56 words).
- 1.7% of agent PRs had descriptions strongly inconsistent with the code ([Gong et al. 2026][gong2026]‡).
  - The most common type, 45%, was "phantom changes": the description claims changes that are not in the diff.
  - These PRs were accepted far less often (28.3% vs 80.0%).
- An extra Reviewer comment lowers the odds that an agent PR is merged but raises them for a human PR ([Yoshioka et al. 2026][yoshioka2026]‡). The authors warn against letting the same entity author and merge.
- After developers adopted agents, their reviews became faster and more permissive. The same drift appeared in control repositories, so the authors do not attribute it to agents ([Hamza et al. 2026][hamza2026]).
- Given an LLM-generated review to start from, Reviewers in a controlled experiment ([Tufano et al. 2025][tufano2025]†, 29 developers):
  - kept 89% of its issues;
  - "focus[ed] on the code locations indicated by the LLM";
  - found the same median 50% of injected issues as manual Reviewers;
  - reported more low-severity issues, saved no time, and gained no confidence.
- In code-review fMRI and eye-tracking work, student Reviewers accepted identical code less often when it was labelled machine-written ([Huang et al. 2020][huang2020]). This predates LLM agents.

### Inference

- The Reviewer's questions, in the order the evidence supports:
  1. Why does this PR exist?
  2. Is my reading of what it does right?
  3. What else does it touch, or should it have touched?
  4. What could break?

  Items 1 and 2 are cheap. Items 3 and 4 are where people fail, so they are where agentWatch can add most.
- The defects review misses share one trait: the evidence is not on the screen. It sits in another file, in a non-code file, at the bottom of the list, or in a security property with no visible pattern. An Explanation that only summarises the diff inherits these blind spots. One that brings off-screen evidence on screen targets them directly.
- Agent PRs combine the worst measured conditions: large, multi-purpose, little human review, and long, fluent descriptions that are sometimes wrong. Reviewers anchor on AI-provided material. The Explanation's independence from the PR author is therefore a requirement, not a nicety.

---

## 2. Which visual representations help, and which are decorative or harmful

### What studies found

**Diagrams versus text.** No verified source shows diagrams winning unconditionally.
- **Theory.** Diagrams can make the information needed for an inference "present and explicit at a single location". The benefit depends on the reader knowing how to read them ([Larkin & Simon 1987][larkin1987]†).
- **Petre.** Text and graphics differ less by being textual or visual than by how well a representation "support[s] the conventions experts expect" ([Petre 1995][petre1995]†).
- **Architecture questions.** 47 participants answered questions about an architecture ([Heijstek et al. 2011][heijstek2011]†).
  - Neither diagrams nor text was more efficient.
  - Participants who mainly used text scored better.
- **Requirements models.** 28 participants showed equal accuracy, but more time and effort with graphical models ([Sharafi et al. 2013][sharafi2013]†).
- **Design communication.** In 240 students, graphical design descriptions improved recall of details and active discussion but not understanding ([Jolak et al. 2020][jolak2020]). A better-organised text closed some of the gap.

**UML, architecture and component diagrams.**
- **Measured benefit is correctness, not speed.**
  - Professionals maintaining a real system with UML made changes with 54% higher functional correctness (p = 0.03). Their time rose by a non-significant 14% ([Dzidek et al. 2008][dzidek2008]†).
  - Earlier experiments found gains only "for complex tasks and past a certain learning curve", with no time saving ([Arisholm et al. 2006][arisholm2006]†).
- **The kind of model matters.** A meta-analysis of 12 experiments (333 observations) found that design-level models, which are close to the implementation, improved code comprehension. Analysis-level (domain) models "might reduce source-code comprehensibility" and cost time ([Scanniello et al. 2018][scanniello2018]†).
- **Level of detail showed no significant effect** across four experiments with 81 students, and participants often ignored the diagrams ([Fernández-Sáez et al. 2016][fernandezsaez2016]†).
- **Size and layout.** These come from a re-analysis of three experiments with 78 participants ([Störrle 2014][storrle2014]):
  - "strong negative correlation between diagram size and modeler performance";
  - a recommended size of roughly 20–60 elements;
  - good layout helps most on large diagrams and for novices, and experts benefit less ([Störrle 2012][storrle2012]†).
- **Edge crossings** are "by far the most important aesthetic" to reduce ([Purchase 1997][purchase1997]†).
- **Canonical placement.** Classes placed in their canonical pattern layout act as "visual beacons" ([Sharif & Maletic 2010][sharif2010]†).
- **Stale diagrams.** Evidence is survey-only. Engineers do not keep documentation current, yet "out-of-date software documentation remains useful in many circumstances" ([Lethbridge et al. 2003][lethbridge2003]†). No experiment measures the harm of an *incorrect* diagram.

**Call graphs, traces and sequence-style views.**
- **EXTRAVIS** gave 43% higher correctness and 22% less time on eight comprehension tasks ([Cornelissen et al. 2011][cornelissen2011]). Setup: 34 subjects, mostly academic; the tool authors ran the study.
  - On one open-ended task it lost.
  - The authors conclude trace visualization needs "a goal-oriented strategy … one must know what to look for."
- **Sequence versus collaboration diagrams.** A cognitive-dimensions analysis predicted sequence diagrams would be easier. An empirical study of 124 students found "no evidence to support this" ([Kutar et al. 2002][kutar2002]).

**Structure views and graph scalability.**
- **CodeCity.** The 3D city view gave 24% higher correctness and 12% less time than an IDE plus spreadsheet on whole-system tasks ([Wettel et al. 2011][wettel2011]). Setup: 41 subjects, half from industry; the tool authors ran the study.
- **Node-link versus matrix.** Matrices beat node-link diagrams on most tasks once graphs exceed about 20 vertices, except path following ([Ghoniem et al. 2004][ghoniem2004]†). On a real sparse network, node-link did better on topology questions ([Okoe et al. 2017][okoe2017]).
- **Path tasks break down** in dense node-link diagrams above about 50 nodes, and in sparse ones above about 100 ([Yoghourdjian et al. 2020][yoghourdjian2020]). Global clutter such as crossings mattered more than the path itself.

**Visualizing changes.** The best-supported interventions are structural, not pictorial.
- Splitting tangled changes cut false positives but not missed defects ([di Biase et al. 2019][dibiase2019]).
- Smaller changes are reviewed better ([Baum et al. 2019][baum2019]).
- **Refactoring-aware views** report reductions in what must be reviewed, not measured review outcomes:
  - median lines to review fell from 14.5 to 2 for moves and from 113 to 55 for extractions ([Brito & Valente 2021][brito2021]; 8 professionals, no control group);
  - a related tool detected refactorings in 39% of commits ([Ge et al. 2017][ge2017]†).
- **Critics**, a tool for systematic edits, gave 47.3% more correct answers in 12 participants ([Zhang et al. 2015][zhang2015critics]†, truncated abstract).
- **srcDiff**, a syntactic diff, was judged more accurate and understandable than line diffs by about 70 subjects ([Decker et al. 2020][decker2020]†).
- **Split versus unified diff.** The only head-to-head study (12 participants, eye tracking) found no significant differences ([Sandoval Alcocer et al. 2023][sandoval2023]†).
- **Graph views of a merge request** (ReviewVis) were perceived as helpful by 9 + 37 + 31 developers. Correctness and time were not measured ([Fregnan et al. 2023][fregnan2023]†).
- **CG-Diff** organises a PR around its call graph ([Gyawali et al. 2026][gyawali2026]‡†):
  - in about 40% of PRs, more than half of the changed functions were connected;
  - users found it helped orientation;
  - nodes appearing in several sub-graphs disoriented them, and non-function changes were less visible.
- **Before/after layouts in general charts.**
  - Overlaid views and animated transitions beat plain side-by-side small multiples on change-detection tasks ([Ondov et al. 2019][ondov2019]†).
  - For hierarchical diagram diffs, naive dual views were "undesirable". A difference layer and animation both helped where node positions moved ([Zaman et al. 2011][zaman2011]†). This is the closest study to a "diagram of a change", and it is not about code.

**Data-schema diagrams.**
- In student experiments, UML class diagrams were at least as comprehensible as ER diagrams ([De Lucia et al. 2010][delucia2010]†; [Bavota et al. 2011][bavota2011]).
- ER notation was weakest on multi-valued and composite attributes and weak entities.
- Nothing was found on diagrams of schema *changes*.

**Animation.**
- **Narrative review.** Research on animated versus static graphics "is not encouraging" ([Tversky et al. 2002][tversky2002]).
  - Apparent wins were confounded with extra information or interactivity.
  - Animations are "often too complex or too fast to be accurately perceived".
- **Meta-analyses find small average gains:**
  - d = 0.37 over 76 comparisons, largest for procedural-motor content (d = 1.06) and representational rather than decorative animation ([Höffler & Leutner 2007][hoffler2007]†);
  - g = 0.23 over 140 comparisons ([Berney & Bétrancourt 2016][berney2016]†).
- **Where it helps:**
  - Animated transitions between two states of one chart improved object tracking and change estimation in 24 professionals ([Heer & Robertson 2007][heer2007]). Staged animation raised tracking error in one condition.
  - Animated viewpoint changes helped users rebuild a spatial layout at no time cost ([Bederson & Boltman 1999][bederson1999]†).
- **Where it loses:**
  - As the medium for analysing trends, animation was the slowest and least accurate; small multiples were more accurate ([Robertson et al. 2008][robertson2008]).
  - Small multiples were faster on seven of nine trend tasks on phones ([Brehmer et al. 2020][brehmer2020]).
  - Small multiples were faster on all five dynamic-graph tasks. Animation was more accurate only for spotting simultaneous additions ([Archambault et al. 2011][archambault2011]†).
  - Staggering object motion did not help tracking ([Chevalier et al. 2014][chevalier2014]†).
- **Mitigations:**
  - Segmenting into learner-paced parts has small-to-medium effects ([Rey et al. 2019][rey2019]†).
  - Learner control helped on difficult questions even when stop/play was rarely used ([Hasler et al. 2007][hasler2007]†).
  - In algorithm visualization, "how students use AV technology has a greater impact … than what AV technology shows them" ([Hundhausen et al. 2002][hundhausen2002]).

**Decoration.**
- **Seductive details.** Interesting but irrelevant additions reduce recall and transfer, and highlighting does not rescue them ([Harp & Mayer 1998][harp1998]†; [Rey 2012][rey2012]†; [Sundararajan & Adesope 2020][sundararajan2020]†).
- **Message-related embellishment** can improve recall weeks later without hurting accuracy ([Bateman et al. 2010][bateman2010]†), but it slows visual search ([Borgo et al. 2012][borgo2012]†).
- **Pictographs** carry no cost when the images *are* the data ([Haroz et al. 2015][haroz2015]†).
- **Colour and recognisable objects** make a chart memorable, which is not the same as understood ([Borkin et al. 2013][borkin2013]†).
- **3D depth cues** lower accuracy slightly; neighbouring elements distort reading about ten times more ([Zacks et al. 1998][zacks1998]†).

**State of the field.**
- 62% of software-visualization approaches have no evaluation or only anecdotal evidence. Of the experiments, 70% used only students and academics ([Merino et al. 2018][merino2018]).
- An earlier mapping study of 752 papers reached the same conclusion ([Seriai et al. 2014][seriai2014]†).
- Early evaluations of LLM-generated architecture views found that they "consistently operate at the code level rather than at the architectural level". Best-case clarity failures were 22.6% ([Sathvika et al. 2026][sathvika2026]‡†).
- A review of 64 LLM-for-UML/ER studies lists "hallucinated diagram elements" as a recurring problem ([Rahmanian et al. 2026][rahmanian2026]‡†).
- No study of CodeBoarding-style maps was found.

### Inference

- **What earns its place:** a small, design-level diagram of the changed neighbourhood.
  - Size: roughly 20–60 elements.
  - Layout: few edge crossings, a stable position for familiar components.
  - Content: the changed parts marked by an explicit difference encoding rather than two side-by-side pictures.

  A whole-system map belongs in the **Codebase map**, not the Explanation. No evidence supports it for judging a change.
- **Diagrams improve correctness when the reader has a concrete question to answer.** The Explanation should hand the Reviewer that question, for example "does anything else call `X`?", rather than present a picture to admire.
- **Animation:** use it only for a short transition between the before and after states of the same diagram, under the reader's control. Do not use narrated or auto-playing walkthroughs as the main carrier. Video remains unevidenced either way.
- **Remove decoration that is not data:** illustrative icons, 3D, ornamental motion. It costs attention the low-effort Reviewer does not have.
- **The largest untested risk is a plausible but wrong diagram.** LLM-generated views are known to contain invented elements. No study measures what a wrong diagram does to a Reviewer's judgement.

---

## 3. Layering information for a low-effort Reviewer

### What studies found

**Working memory and load.**
- Working memory holds about four chunks (three to five) when chunking is prevented ([Cowan 2001][cowan2001]†). Experts chunk, so a familiar codebase raises the effective limit.
- The limits apply to novel information. Once schemas exist in long-term memory, "the capacity and duration limits of working memory disappear" ([Sweller et al. 2019][sweller2019]†).

**Design principles with effect sizes.** Mayer's own summary of his lab's experiments gives median d on transfer tests ([Mayer 2023][mayer2023]):

| Principle | Median d | Boundary conditions stated by Mayer |
|---|---|---|
| Multimedia: words plus graphics | 1.35 | none stated |
| Coherence: cut extraneous material | 0.86 | strongest under system pacing |
| Spatial contiguity: words next to the part they describe | 0.82 | none stated |
| Signalling: cues to organisation | 0.70 | strongest for low-knowledge readers, complex material, and sparing use |
| Segmenting | 0.67 | none stated |
| Pre-training | 0.78 | "may not apply to high prior knowledge learners" |
| Redundancy | 0.10 | none stated |

Independent meta-analyses give smaller but consistent effects:
- **Spatial contiguity:** g = 0.63 over 58 comparisons ([Schroeder & Cenkci 2018][schroeder2018]†). Contiguity gains are especially large for complex material ([Ginns 2006][ginns2006]†).
- **Signalling:** d = 0.38 over 44 effect sizes ([Alpizar et al. 2020][alpizar2020]†). The largest signalling meta-analysis, covering 103 studies, reports ([Schneider et al. 2018][schneider2018]†, read via a university summary):
  - g = 0.53 for retention and 0.33 for transfer;
  - colour cues worked; flashing cues did not;
  - higher-knowledge learners gained *as much or more*.
- **Signals linking text to pictures:** r = 0.17, mainly for low-knowledge learners ([Richter et al. 2016][richter2016]†). In a field study they hurt high-knowledge pupils ([Richter et al. 2018][richter2018]†).
- **Redundancy:** learners *prefer* on-screen text identical to narration even though slightly reworded text gives better recall and transfer ([Yue et al. 2013][yue2013]).
- **Expertise reversal:** techniques that help novices can "lose their effectiveness and even have negative consequences" for experienced learners ([Kalyuga et al. 2003][kalyuga2003]†). Segmenting, by contrast, helped high-knowledge learners more ([Rey et al. 2019][rey2019]†).

**Overview first and progressive disclosure are mostly design lore.**
- Shneiderman's "overview first, zoom and filter, then details on demand" is a taxonomy, not a tested result ([Shneiderman 1996][shneiderman1996]‡). A later review found "no reasonably obvious studies that have validated" it ([Craft & Cairns 2005][craft2005]).
- Across controlled comparisons of overview interfaces, the strongest support was user preference ([Hornbæk & Hertzum 2011][hornbaek2011]):
  - overviews were faster in half of the time comparisons;
  - they were more accurate in only 2 of 17 error-rate comparisons, and less accurate in 3.
- Advance organisers do help learning and retention ([Luiten et al. 1980][luiten1980]†, 135 studies).
- The empirical root closest to progressive disclosure is one novice-training study: blocking advanced states sped learning ([Carroll & Carrithers 1984][carroll1984]†). The rest is industry guidance, such as "more than two disclosure levels typically have low usability" ([Nielsen 2006][nielsen2006]‡).

**How people read on screen.**
- **Search results.** The first two search results receive most attention, after which it "drops faster". Users click top-ranked results even when they are less relevant ([Joachims et al. 2005][joachims2005]).
- **Skimming.** Skimmers satisfice: they read a section until information gain drops, then skip. When they direct attention well, they retain the important points ([Duggan & Payne 2011][duggan2011]†).
- **Scanning.** On the web, 15 of 19 participants scanned before reading. A concise, scannable, objective version of a site measured 124% more usable ([Morkes & Nielsen 1997][morkes1997]‡). Without strong formatting cues readers fall into an F-pattern that favours first lines ([Pernice 2017][pernice2017]‡).
- **Screen versus paper.** Comprehension is slightly worse on screens than on paper (g = −0.21), and more so under time pressure ([Delgado et al. 2018][delgado2018]†).
- **Code review.** Position effects carry over, and Reviewers do not notice them ([Fregnan et al. 2022][fregnan2022]).

**How programmers approach code.**
- Developers start from a focus point, expand to its direct relations, and then to a connected subgraph ([Sillito et al. 2006][sillito2006]).
- They try to *avoid* comprehension, preferring structured strategies and asking colleagues ([Roehm et al. 2012][roehm2012]).
- The most often deferred questions are about design rationale and program behaviour ([Ko et al. 2007][ko2007]).
- Experts read code less linearly than novices do ([Busjahn et al. 2015][busjahn2015]†).
- Textual size drives attention, and vocabulary size loads working memory ([Peitek et al. 2021][peitek2021]).
- Review tools sort change parts alphabetically. A better order groups them "by relatedness" ([Baum et al. 2017][baum2017]†).

**Effortless consumption and the illusion of understanding.**
- People feel they understand mechanisms far better than they do. The illusion is "most robust where the environment supports real-time explanations with visible mechanisms", and it collapses when they must explain ([Rozenblit & Keil 2002][rozenblit2002]).
- Merely watching a skill performed raises confidence without raising ability ([Kardas & O'Brien 2018][kardas2018]†).
- Making material look harder lowers confidence but does not improve learning (d ≈ 0) ([Xie et al. 2018][xie2018]†).
- Self-explanation prompts help (g = 0.55) ([Bisra et al. 2018][bisra2018]†). Predicting before seeing an answer may strengthen encoding, though the evidence is initial ([Brod 2021][brod2021]†).
- Cognitive forcing reduced over-reliance on AI but was the least-liked design and helped most those high in need for cognition ([Buçinca et al. 2021][bucinca2021]).
- Explanation without a recommendation produced better decisions and learning than recommendation plus explanation ([Gajos & Mamykina 2022][gajos2022]).

### Inference

Three layers, set by position, by what Reviewers ask first, and by what experts do not need.

- **First ten seconds** (a view that needs no scrolling or clicking). Position effects are the strongest evidence here.
  - **Rationale:** what the Issue asked for and whether the PR does that.
  - **The one or two highest-ranked risks**, each with where it is.
  - **Any Out-of-scope change.**
  - **A single coverage line**, for example "3 of 11 changed files not explained" (see section 5).

  Keep it to about four items, the chunk limit before expertise helps. Risk must never sit at the bottom.
- **The next minute.**
  - The diagram of the changed neighbourhood with labels on the parts, not in a legend or a separate paragraph.
  - The before/after states.
  - The remaining ranked risks.
  - The change split by purpose and grouped by relatedness, not by file path.

  Use colour signals sparingly. Never flash.
- **On demand** (one level of disclosure, not more).
  - Background on how the subsystem works, which is the material most likely to be useless or harmful to an expert.
  - Full file list.
  - Each claim's code evidence.
  - Test and CI detail.
  - Count of Unapplied suggestions.
- **Do not say the same thing twice.** Prose that repeats the diagram has near-zero benefit, and readers prefer it anyway.
- **Do not rely on overview-first.** The overview is justified because it tells the Reviewer where to look (Sillito), not by evidence that overviews make people more accurate.
- **A fully passive, fluent Explanation is the configuration most likely to produce false confidence.** The cheapest active step with support is one prediction or confirmation on the riskiest item. That specific design is untested in code review.

---

## 4. Communicating risk so a Reviewer who skips the diff still registers it

### What studies found

**Where the finding appears matters more than how good the analysis is.**
- The same Facebook analysis had a 70% fix rate as comments at review time and a 0% fix rate as an offline bug list ([Distefano et al. 2019][distefano2019]).
- Google's nightly bug dashboard "saw little use because [it] was outside the developers' usual workflow" ([Sadowski et al. 2018][sadowski2018sa]).
- In a 2009 Fixit, 16% of reviewed FindBugs warnings were fixed (same source).
- An inline code suggestion was the strongest predictor that an agent's review comment would be resolved. Long, complex comments were less likely to be acted on ([Cynthia et al. 2026][cynthia2026]‡).
- A prominent "Show ML-edit" button roughly doubled previews of suggested edits ([Frömmgen & Kharatyan 2023][frommgen2023]‡).

**Tolerance for noise is low, and a finding the reader does not understand counts as noise.**
- Google defines an "effective false positive" as any report developers did not act on, including true ones they did not understand ([Sadowski et al. 2018][sadowski2018sa]).
  - Review-time analyzers are disabled when "not useful" clicks exceed 10% ([Sadowski et al. 2015][sadowski2015]).
  - One correct check kept drawing complaints until its message stated the constraint directly.
- Coverity's experience ([Bessey et al. 2010][bessey2010]‡):
  - "more than 30% easily cause problems. People ignore the tool";
  - "If people don't understand an error, they label it false";
  - "explaining errors is often more difficult than finding them."
- Google held back its LLM review commenter at 54–60% useful against an 80% target ([Vijayvergiya et al. 2024][vijayvergiya2024]).
- Noise is the central complaint about bots on PRs ([Wessel et al. 2021][wessel2021]†).
- The most common developer question about static-analysis alerts is how to suppress them ([Imtiaz et al. 2019][imtiaz2019msr]†).

**Salience, interruption and habituation.**
- Active, interrupting phishing warnings were heeded by 79% of 60 participants, against one participant for passive ones. Those who ignored warnings cited habituation ([Egelman et al. 2008][egelman2008]).
- In 25 million field impressions, click-through varied widely by warning design, and frequent warnings were clicked through faster, a sign of fatigue ([Akhawe & Felt 2013][akhawe2013]).
- Chrome's redesigned SSL warning failed its goal of being understood. Adherence still rose from 37% to 62% through "opinionated design" that made the safe choice visually prominent ([Felt et al. 2015][felt2015]).
- Attractors that force attention to the one critical field cut unsafe choices by up to 50%, and inhibitive ones survived deliberate habituation ([Bravo-Lillo et al. 2013][bravolillo2013]).
- Neural response to a warning drops after its second exposure. Warnings that change appearance resist this ([Anderson et al. 2015][anderson2015]†; [Vance et al. 2018][vance2018]†).

**Tiering and volume (clinical alerts).**
- Unfiltered drug-safety alerts are overridden 49–96% of the time. Low signal-to-noise is the leading cause, and the review recommends showing only serious alerts intrusively ([van der Sijs et al. 2006][vandersijs2006]).
- Tiering by severity, with the lowest tier shown without interruption, raised acceptance of moderate alerts from about 10% to 29% ([Paterno et al. 2009][paterno2009]).
- Each additional reminder per encounter was associated with 30% lower acceptance. Once a clinician overrode the first instance, repeats were overridden 87.9% of the time ([Ancker et al. 2017][ancker2017]).

**Alarm reliability.**
- About 90% of people match their response rate to an alarm's perceived reliability ([Bliss et al. 1995][bliss1995]†).
- False-alarm-prone automation degrades both responding to its alerts and trusting its silence. Miss-prone automation affects only the latter ([Dixon et al. 2007][dixon2007]†).
- Graded "likelihood" alarms improved performance and attention allocation ([Sorkin et al. 1988][sorkin1988]†).
- False alarms are a common cause of disuse ([Parasuraman & Riley 1997][parasuraman1997]†).

**Format of risk statements.**
- Readers' numeric readings of probability words diverge from intended meanings, even with a guide at hand ([Budescu et al. 2009][budescu2009]†).
- Frequencies and absolute risks are recommended over single-event probabilities and relative risks ([Gigerenzer et al. 2007][gigerenzer2007]†).

**Pointing Reviewers at a risk works, but narrows their search.**
- A generic security instruction raised detection eightfold ([Braz et al. 2022][braz2022]).
- An existing comment about an unusual bug type primed Reviewers for that type without hurting other types ([Spadini et al. 2020][spadini2020]).
- When Reviewers started from an LLM review, they focused on the locations it named and found no more of the injected issues ([Tufano et al. 2025][tufano2025]†).

### Inference

- **Put each risk where the Reviewer already looks:** in the first-view layer, with the risky lines shown inline. The deployment evidence (70% versus 0%, dashboards unused) is about placement, and an offline list is the worst case.
- **Few, tiered, and honest.**
  - Show at most a couple of high-tier risks prominently.
  - Show lower tiers without interruption.
  - Show nothing that the team would mostly mark "not useful".

  A concrete budget to set and measure: Google's 10% not-useful ceiling at review time.
- **Write each risk as a concrete consequence** ("if `retries` is 0 the job never runs") rather than a category ("error-handling risk"). An unexplained risk behaves as a false alarm and drags down trust in the true ones.
- **Make the highest tier look different, and keep it rare.** Warnings that look the same every time habituate.
- **Avoid bare verbal probability labels** such as "likely" or "high". Where possible, state what was checked and the observed basis.
- **Expect tunnel vision.** Flagging three risks implies the rest is fine. The Explanation should say what was *not* examined, which ties to coverage in section 5.

---

## 5. Over-trust in AI-generated explanations of code, and what reduces it

### What studies found

**Explanations raise acceptance regardless of correctness.**
- Explanations "increased the chance that humans will accept the AI's recommendation, regardless of its correctness" ([Bansal et al. 2021][bansal2021]).
- A meta-analysis found no performance benefit of explanations over AI predictions alone ([Schemmer et al. 2022][schemmer2022]).
- Across 106 studies, human-AI teams on average did worse than the better of the two alone (g = −0.23) ([Vaccaro et al. 2024][vaccaro2024]†).
- Placebic explanations produced trust similar to real ones in a small study ([Eiband et al. 2019][eiband2019]).
- A clearer, more transparent model made people *less* able to detect its large mistakes, apparently through information overload ([Poursabzi-Sangdeh et al. 2021][poursabzi2021], N = 3,800).
- Data scientists "over-trust and misuse" visual interpretability tools, and few could describe what the visuals showed ([Kaur et al. 2020][kaur2020]).
- Longer LLM explanations raised user confidence without improving their ability to tell right answers from wrong ones ([Steyvers et al. 2025][steyvers2025]).
- Stated trust and preference did not predict objective performance ([Buçinca et al. 2020][bucinca2020]).

**Code-specific evidence.**
- 52% of ChatGPT answers to 517 Stack Overflow questions contained incorrect information. In a 12-person user study, participants missed the misinformation 39% of the time and still preferred the answers for their style ([Kabir et al. 2024][kabir2024]).
- Participants with an AI assistant wrote less secure code and believed it more secure ([Perry et al. 2023][perry2023], N = 47).
- Copilot users preferred the tool even when it did not improve completion ([Vaithilingam et al. 2022][vaithilingam2022]).
- Telling developers code was LLM-generated raised their search effort and performance ([Tang et al. 2024][tang2024]‡, N = 28).
- Verifying suggestions was the largest single activity in Copilot sessions, at 22.4% of time ([Mozannar et al. 2024][mozannar2024]).
- PRs with Copilot-generated description content were reviewed faster and merged more often. The study did not measure whether the descriptions were accurate ([Xiao et al. 2024][xiao2024]).
- Hallucination in code summaries is an active detection problem; one entity-tracing method reaches 73% F1. No natural prevalence rate for PR summaries was found ([Maharaj et al. 2025][maharaj2025]).
- Agent PR descriptions sometimes describe changes that do not exist ([Gong et al. 2026][gong2026]‡).
- Practitioners *say* they demand more evidence for AI-authored PRs ([Rahman et al. 2026][rahman2026]‡, survey of 239), but stated intentions are not behaviour.
- LLM review feedback is described as too detailed and lacking context ([Alami & Ernst 2025][alami2025]‡). AI-led summaries were preferred conditional on code familiarity and PR severity ([Aðalsteinsson et al. 2025][adalsteinsson2025]‡).

**Automation bias fundamentals.**
- In a systematic review of 74 studies, erroneous advice raised the risk of a wrong decision by 26% ([Goddard et al. 2012][goddard2012]).
  - Mediators: inexperience, high trust, workload, time pressure.
  - Reported mitigators: accountability, per-item confidence, information rather than directives, and *less* prominent advice.
- Automation bias occurs in experts as well as novices ([Parasuraman & Manzey 2010][parasuraman2010]†).
- Pilots who felt accountable cross-checked automation more ([Mosier et al. 1997][mosier1997]†).

**Measures with experimental support.**
- **Make verification cheaper than trusting.**
  - Over-reliance falls when an explanation lowers the cost of checking the AI ([Vasconcelos et al. 2023][vasconcelos2023], N = 731).
  - Live programming, which lowers the cost of checking by running code, mitigated both over- and under-reliance on AI code ([Ferdowsi et al. 2024][ferdowsi2024], N = 17).
  - Explanations help only to the extent they let the human verify the prediction ([Fok & Weld 2024][fok2024], position paper).
- **Sources and visible inconsistencies.**
  - Clickable sources and explanations with visible inconsistencies reduced reliance on wrong answers ([Kim et al. 2025][kim2025], N = 308).
  - Showing the retrieved source passage supported accurate judgements, whereas LLM explanations "fostered inappropriate reliance" ([Irons et al. 2026][irons2026]‡).
- **First-person uncertainty.** "I'm not sure, but…" lowered agreement with wrong answers and raised accuracy. Impersonal phrasing did not ([Kim et al. 2024][kim2024], N = 404).
- **Confidence scores.** Per-prediction confidence helped calibrate trust, but calibration alone did not raise joint accuracy ([Zhang et al. 2020][zhang2020]). Observed accuracy in use overrides stated accuracy ([Yin et al. 2019][yin2019]).
- **Highlight likely errors, not raw probabilities.**
  - Highlighting the tokens most likely to need editing helped programmers. Highlighting by raw generation probability gave no benefit ([Vasconcelos et al. 2025][vasconcelos2025], N = 30).
  - In a consumer task where the LLM erred, accuracy rose from 26% to 53–58% with confidence highlighting ([Spatharioti et al. 2023][spatharioti2023]‡).
- **Contrastive explanations.** Arguments for and against a claim reduced over-reliance but did not beat showing retrieved evidence ([Si et al. 2024][si2024]).
- **Cognitive forcing** works but is disliked ([Buçinca et al. 2021][bucinca2021]).

**Citations cut both ways.**
- Citations raised trust even when they were random; trust fell when people checked them ([Ding et al. 2025][ding2025]‡).
- In deployed generative search engines, only 51.5% of sentences were fully supported and 74.5% of citations supported their sentence ([Liu et al. 2023][liu2023]).
- Source lists that were not really used gave "an impression of thoroughness without substance". Hover-to-see-source was easier to understand than numbered citations ([Narayanan Venkit et al. 2024][venkit2024]‡).

**Coverage indicators.** No study was found that tests a statement like "this explanation covers N of M changed files" and measures its effect on reliance. The adjacent evidence:
- tunnel vision on what the AI pointed at ([Tufano et al. 2025][tufano2025]†);
- visible gaps and inconsistencies reducing over-reliance ([Kim et al. 2025][kim2025]);
- false thoroughness from unused sources ([Narayanan Venkit et al. 2024][venkit2024]‡).

### Inference

- **A richer, more polished Explanation should be expected to raise approval rates by itself**, including approvals of wrong PRs. This is the central design risk, because agentWatch's Reviewers will not read the diff to correct it.
- **Every claim should carry its evidence inline:** the lines of code, shown on hover or in place rather than as a footnote. The claims should be generated so they can be checked mechanically against the code.
  - Citations the Reviewer can see and that are actually correct reduce over-reliance.
  - Citations that merely exist raise trust indiscriminately.
- **State uncertainty about specific claims, in the first person, where it applies.** Use observed hit rates rather than a global confidence score.
- **Show what the Explanation did not cover, and where it might be wrong**, in the first-view layer. This is untested as a coverage indicator but is the direct counter to the measured tunnel-vision effect.
- **Prefer evidence over verdicts.** Presenting information rather than a recommendation reduced automation bias and produced learning (Goddard; Gajos & Mamykina). The Explanation should show what changed and what it touches, and avoid a single "safe to approve" signal.
- **Do not evaluate the Explanation by Reviewer satisfaction.** Measure whether Reviewers catch seeded problems.

---

## 6. Do different kinds of change need different representations?

### What studies found

No study directly compares Reviewer comprehension across application-logic, configuration and schema changes. The evidence describes how each kind *fails*.

**Application logic.**
- **Reachability.** Questions about what code reaches what underlie half of inserted bugs and 9 of the 10 longest developer activities ([LaToza & Myers 2010b][latoza2010reach]).
- **Information needs.** Reviewers need rationale and the risk to other components ([Tao et al. 2012][tao2012]).
- **Diagrams.** Design-level models improve correctness of changes ([Dzidek et al. 2008][dzidek2008]†; [Scanniello et al. 2018][scanniello2018]†).
- **Trace views** help when the reader has a goal ([Cornelissen et al. 2011][cornelissen2011]).

**Configuration and infrastructure.**
- **Facebook.** 16% of high-impact incidents over one quarter were related to configuration ([Tang et al. 2015][tang2015], first-party data in a peer-reviewed paper):
  - 42% were common errors such as typos, out-of-range values and wrong clusters;
  - 36% were subtle errors involving load, failure handling and "butterfly effects";
  - 22% were valid config changes that exposed code bugs.

  In one incident an engineer overrode a canary rejection because the change "seemed such a trivial and innocent change".
- **Google** reports that "roughly 70% of outages are due to changes in a live system". This covers all changes, not configuration alone, and no dataset is published ([Beyer et al. 2016][sre2016]‡).
- **Misconfigurations** across 546 real cases ([Yin et al. 2011][yin2011]):
  - 70–86% were parameter mistakes;
  - 12–30% of those were inconsistencies between parameters;
  - 22–57% involved configuration external to the system, sometimes on other hosts.
- **Operator error and misconfiguration.** Operator error led failures in two of three internet services, and it was mostly misconfiguration ([Oppenheimer et al. 2003][oppenheimer2003]).
- **Public outages.** Configuration was the cause in 10% of public outage reports with a known cause, and upgrades in 16%. 59% of causes were unknown ([Gunawi et al. 2016][gunawi2016]).
- **Correlated changes.** Code and config often must change together, engineers "often miss making them", and mining co-change rules helped in 4,926 changes ([Mehta et al. 2020][mehta2020], Microsoft).
- **IaC defects.** The most frequent category in infrastructure-as-code is erroneous configuration data. Idempotency defects are specific to IaC ([Rahman et al. 2020][rahman2020]).
- **IaC secrets.** Hard-coded secrets in IaC persist with a median lifetime of 20 months ([Rahman et al. 2019][rahman2019]).
- **IaC review in OpenStack** drew slightly *more* discussion (1.1×) than other code, concentrated among a few specialists ([Bessghaier et al. 2025][bessghaier2025]).
- **Build files** draw half the discussion of production code ([Nejati et al. 2023][nejati2023]).
- **Speculative plans.** Terraform documents speculative plans as a way to verify a change's effect before review. It warns that the final effect may differ ([HashiCorp][terraform]‡, vendor documentation).

**Data schema and migrations.**
- **Coupling to application code.** Each atomic schema change required about 10–100 lines of application change. 80% of schema changes hit 20–30% of tables ([Qiu et al. 2013][qiu2013]).
- **Constraint changes.** Rails applications show these rates ([Yang et al. 2020][yang2020]):
  - 49% of versions contain constraint changes;
  - over 25% of constraint changes tighten rules on existing fields;
  - tightening a constraint against data that already violates it breaks upgrades. One example is a GitLab upgrade failing on a new NOT NULL constraint.
- **Mixed-version windows.** When servers move to a new schema at different times, "many common schema changes can cause anomalies and database corruption"; the fix passes through intermediate states ([Rae et al. 2013][rae2013], Google).
- **Table locks.** Some changes need a full table lock ([de Jong et al. 2017][dejong2017]†).
- **ORM effects.** Small application diffs can have large data-layer effects; fixes under five lines gave a median 2× speedup ([Yang et al. 2018][yang2018]).
- **No comprehension study of schema diagrams of a change** was found (see section 2 for static notations).

### Inference

| Kind of change | Where it fails, per the sources above | What the Explanation should therefore show |
|---|---|---|
| Application logic | Missed callers and paths; unclear rationale; mixed-purpose changes | The changed neighbourhood as a design-level call or data-flow diagram, built outward from the changed point. A before/after of observable behaviour, using tests where they exist. The change split by purpose. |
| Configuration and infrastructure | Plain value errors; scale and load effects; values that must agree across files or hosts; "innocent-looking" small changes; non-idempotent scripts | The before → after value in context with its valid range. What consumes the value: its reach, or "blast radius". Files that usually change with it but did not. The rollout and rollback path. A plan or preview where the tool provides one. |
| Schema and migration | Hidden coupling to application code; new constraints against existing data; corruption or failure while old and new code run together; table locks; irreversibility | The structural before/after. The code that reads and writes the affected tables. Whether existing rows satisfy any new constraint. The order of deploy steps and whether old and new code can coexist. Whether the step can be undone. |

- **A call-graph diagram suits logic changes but shows almost none of what makes config and schema changes fail.** The representation must change with the kind of change, which supports the existing decision to vary sections by kind.
- **For config and schema changes, a large share of failures cannot be settled by review at all.** At Facebook, the subtle and code-exposing classes made up 58% of config incidents. The honest Explanation says so: canary, staged rollout and data checks decide these, not approval.
- **Non-production files need special handling.** Tests, build files and config sit at the bottom of alphabetical lists and get roughly half the attention. The Explanation should rank them by risk, not by path.

---

## 7. Design recommendations for the Explanation

Each recommendation names the evidence it rests on. "Untested" marks recommendations that go beyond any study.

1. **Open with rationale and Issue fit.** Say what the Issue asked for, whether the PR does it, and any Out-of-scope change. Rationale is the need Reviewers rate highest and the cheapest to supply, and missing rationale is the top cause of confusion. *Evidence:* [Tao 2012][tao2012]; [Bacchelli & Bird 2013][bacchelli2013]; [Ebert 2019][ebert2019]; [Pascarella 2018][pascarella2018]; [LaToza & Myers 2010a][latoza2010hard].
2. **Put the riskiest items first and keep the first view to about four items.** Position governs attention, Reviewers are unaware of it, and working memory holds about four chunks of novel material. *Evidence:* [Fregnan 2022][fregnan2022]; [Joachims 2005][joachims2005]; [Cowan 2001][cowan2001].
3. **Spend most of the Explanation on what is off screen.** That means callers and dependents of changed code, places that usually change together but did not, tests, build and config files, and the security properties touched. These are the classes review misses and engineers find hardest to obtain. *Evidence:* [Tao 2012][tao2012]; [Baum 2019][baum2019]; [Braz 2021][braz2021]; [Spadini 2018][spadini2018]; [Nejati 2023][nejati2023]; [Mehta 2020][mehta2020].
4. **Show risks inline at the code, few and tiered, each stated as a concrete consequence.**
   - Lower tiers should not interrupt.
   - Hold a measured "not useful" rate near 10%.
   - Make the top tier rare and visually distinct.

   *Evidence:* [Distefano 2019][distefano2019]; [Sadowski 2018][sadowski2018sa]; [Sadowski 2015][sadowski2015]; [Bessey 2010][bessey2010]; [Paterno 2009][paterno2009]; [Ancker 2017][ancker2017]; [Egelman 2008][egelman2008]; [Anderson 2015][anderson2015].
5. **Use one small design-level diagram of the changed neighbourhood.**
   - Size: about 20–60 elements.
   - Layout: minimal edge crossings, stable positions.
   - Labels: directly on the parts.
   - Difference: an explicit encoding (added, removed, changed) rather than side-by-side before/after pictures.

   Keep the whole-system picture in the Codebase map. *Evidence:* [Störrle 2014][storrle2014]; [Purchase 1997][purchase1997]; [Scanniello 2018][scanniello2018]; [Ghoniem 2004][ghoniem2004]; [Yoghourdjian 2020][yoghourdjian2020]; [Schroeder & Cenkci 2018][schroeder2018]; [Ondov 2019][ondov2019]; [Zaman 2011][zaman2011].
6. **Attach a concrete question to each visual.** Example: "These two services now both write `orders`. Is that intended?" Visualizations improved correctness when the reader knew what to look for and lost when the task was open-ended. *Evidence:* [Cornelissen 2011][cornelissen2011]; [Braz 2022][braz2022]; [Hundhausen 2002][hundhausen2002].
7. **Use animation only for a short, Reviewer-controlled before → after transition of the same diagram.** No auto-playing walkthroughs as the main carrier, no staggered motion, and no decorative graphics or 3D. *Evidence:* [Heer & Robertson 2007][heer2007]; [Robertson 2008][robertson2008]; [Archambault 2011][archambault2011]; [Chevalier 2014][chevalier2014]; [Tversky 2002][tversky2002]; [Harp & Mayer 1998][harp1998]; [Zacks 1998][zacks1998].
8. **Change the representation with the kind of change.** Use flow diagrams for logic; value-in-context, consumers and rollout for config; data, ordering and reversibility for schema. Say plainly when review cannot settle a risk. *Evidence:* [LaToza & Myers 2010b][latoza2010reach]; [Tang 2015][tang2015]; [Yin 2011][yin2011]; [Qiu 2013][qiu2013]; [Yang 2020][yang2020]; [Rae 2013][rae2013].
9. **Ground every claim in the code it describes, shown in place.** Generate claims so they can be mechanically checked against the commits, and drop any claim that fails the check. *Evidence:* [Kim 2025][kim2025]; [Vasconcelos 2023][vasconcelos2023]; [Irons 2026][irons2026]; [Liu 2023][liu2023]; [Ding 2025][ding2025]; [Gong 2026][gong2026]; [Maharaj 2025][maharaj2025].
10. **Show coverage and uncertainty in the first view.** For example: "Not explained: 3 of 11 changed files." "I'm not sure this handles the empty-list case." Mark the specific parts most likely to be wrong, rather than a global confidence score. *Evidence:* [Tufano 2025][tufano2025]; [Kim 2024][kim2024]; [Vasconcelos 2025][vasconcelos2025]; [Spatharioti 2023][spatharioti2023]; [Goddard 2012][goddard2012]. The coverage indicator itself is untested.
11. **Present evidence, not a verdict.** No "safe to approve" badge. Show what changed, what it reaches and what is unverified, and let the Reviewer decide. Where one step of effort is acceptable, ask the Reviewer to confirm or predict one thing about the top risk before revealing the detail. *Evidence:* [Gajos & Mamykina 2022][gajos2022]; [Goddard 2012][goddard2012]; [Bansal 2021][bansal2021]; [Buçinca 2021][bucinca2021]; [Rozenblit & Keil 2002][rozenblit2002]. The single-step prompt is untested in code review.
12. **Keep it short and say nothing twice.** Length and polish raise confidence without improving discrimination, and prose that repeats a diagram adds nothing. Put subsystem background behind a single disclosure level. *Evidence:* [Steyvers 2025][steyvers2025]; [Kabir 2024][kabir2024]; [Mayer 2023][mayer2023]; [Yue 2013][yue2013]; [Kalyuga 2003][kalyuga2003]; [Nielsen 2006][nielsen2006].
13. **Group and order by purpose and relatedness, not file path.** Flag when a PR mixes purposes, since agent PRs often do. Splitting reduces false alarms even though it did not raise defects found. *Evidence:* [Baum 2017][baum2017]; [Barnett 2015][barnett2015]; [di Biase 2019][dibiase2019]; [Watanabe 2025][watanabe2025].
14. **Evaluate with seeded defects, not satisfaction.** Measure whether Reviewers using the Explanation catch planted problems and wrong claims, compared with the diff alone. Preference and stated trust do not predict performance. *Evidence:* [Buçinca 2020][bucinca2020]; [Hornbæk & Hertzum 2011][hornbaek2011]; [Merino 2018][merino2018]; [Tufano 2025][tufano2025].

## 8. Open questions the evidence does not settle

1. Does any explanation of a PR, visual or textual, improve a Reviewer's catch rate or approve/reject accuracy compared with the diff alone? No controlled study exists.
2. What does a plausible but wrong diagram or claim do to a Reviewer who does not read the diff? How often do Reviewers catch planted errors in an AI-generated Explanation?
3. Does a coverage indicator ("not explained: N files") reduce tunnel vision, or is it ignored or read as false thoroughness?
4. How many risks will a skimming Reviewer act on, and does ranking them help or merely move the blind spot down the list?
5. Do Reviewers habituate to a fixed "unverified" or uncertainty marker over weeks, as they do to security warnings? Would varying its appearance help?
6. Which diagram types help for a *change*, as opposed to a static structure: call-flow, component, sequence, data-flow? Does that differ for config and schema changes? No study compares them.
7. Is a narrated or animated video walkthrough of a PR worth its cost? There is no evidence either way in software settings, and the general animation evidence is weak.
8. Does a one-step prompt (predict, confirm) improve review accuracy enough to justify the friction, for an unmotivated Reviewer specifically?
9. How do Reviewers' familiarity with the code and the Explanation interact? Expertise-reversal findings conflict across meta-analyses, and no study covers experts skimming a change.
10. What fraction of agent PR risk is reviewable at all? For config and schema changes, a majority of failures may depend on scale, existing data or rollout order, so it may be better routed to rollout safeguards than to the Explanation.
11. Does the Explanation shift Teammates toward the "shallow review" pattern already observed? Does the general drift toward lighter review, seen even without agents, continue?

---

## Method

Four parallel searches covered:
- code-review evidence;
- software visualization;
- layering and change kinds;
- risk communication and AI over-trust.

Each opened every source it reports and recorded the URL and whether full text or only an abstract was read. Many publisher pages (ACM, IEEE, Elsevier, Springer, APA, Wiley) refused automated access. In those cases author-hosted copies, arXiv, PMC, ERIC or bibliographic records were used, and those entries carry †. Links were then checked: every DOI resolves (HTTP 302 from doi.org). Publisher pages behind bot protection return 403 or 202 to scripts but open in a browser.

### Sources checked but not used

These were opened only as bibliographic records, or their key finding could not be confirmed on a primary page, so no claim above rests on them:
- Green & Petre 1992 and 1996 (cognitive dimensions);
- Whitley 1997;
- Paivio 1991 and Clark & Paivio 1991 (dual coding);
- Brooks 1983, Pennington 1987 and Wiedenbeck 1986 (comprehension models, beacons);
- Maalej et al. 2014;
- Otero & Dolado 2004 and Glezer et al. 2005 (sequence vs collaboration diagrams);
- Purchase et al. 2004 and Batra et al. 1990 (ER notations);
- Skitka, Mosier & Burdick 1999;
- Wickens & Dixon 2007 (the ~0.70 reliability crossover);
- Wogalter's C-HIP model;
- Wallsten et al. 1986;
- Gigerenzer & Hoffrage 1995;
- Adesope & Nesbit 2012;
- Sjøberg 1993;
- Jiang & Adams 2015;
- Maurer 2015 ("Fail at Scale").

## Sources

† abstract, record or summary only. ‡ not peer reviewed (preprint, industry report, guidance).

**Code review and comprehension**
- [Bacchelli & Bird 2013. Expectations, Outcomes, and Challenges of Modern Code Review. ICSE.][bacchelli2013]
- [Tao, Dang, Xie, Zhang, Kim 2012. How Do Software Engineers Understand Code Changes? FSE.][tao2012]
- [Pascarella et al. 2018. Information Needs in Contemporary Code Review. CSCW.][pascarella2018]
- [Ebert et al. 2019. Confusion in Code Reviews. SANER.][ebert2019]
- [MacLeod et al. 2018. Code Reviewing in the Trenches. IEEE Software (preprint read).][macleod2018]
- [Sadowski et al. 2018. Modern Code Review: A Case Study at Google. ICSE-SEIP.][sadowski2018review]
- [Wurzel Gonçalves et al. 2025. Code Review Comprehension. arXiv.][goncalves2025] ‡
- [Mäntylä & Lassenius 2009. What Types of Defects Are Really Discovered in Code Reviews? TSE.][mantyla2009] †
- [Beller et al. 2014. Modern Code Reviews in Open-Source Projects: Which Problems Do They Fix? MSR.][beller2014]
- [Czerwonka, Greiler, Tilford 2015. Code Reviews Do Not Find Bugs. ICSE-SEIP talk abstract.][czerwonka2015] ‡
- [Kononenko et al. 2015. Investigating Code Review Quality. ICSME.][kononenko2015]
- [Edmundson et al. 2013. An Empirical Study on the Effectiveness of Security Code Review. ESSoS.][edmundson2013]
- [Braz et al. 2021. Why Don't Developers Detect Improper Input Validation? arXiv (venue unconfirmed).][braz2021]
- [Braz, Aeberhard, Çalikli, Bacchelli 2022. Less is More. ICSE.][braz2022]
- [Paul, Turzo, Bosu 2021. Why Security Defects Go Unnoticed during Code Reviews?][paul2021] †
- [Braz & Bacchelli 2022. Software Security during Modern Code Review. ESEC/FSE.][brazbacchelli2022] †
- [Spadini et al. 2018. When Testing Meets Code Review. ICSE.][spadini2018]
- [Bosu, Greiler, Bird 2015. Characteristics of Useful Code Reviews. MSR.][bosu2015]
- [Baum, Schneider, Bacchelli 2019. Working Memory Capacity and Code Change Ordering. EMSE.][baum2019]
- [Baum, Schneider, Bacchelli 2017. On the Optimal Order of Reading Source Code Changes for Review. ICSME.][baum2017] †
- [Google Engineering Practices: Small CLs.][googlesmallcls] ‡
- [SmartBear: Best Practices for Peer Code Review.][smartbear] ‡
- [Kemerer & Paulk 2009. The Impact of Design and Code Reviews on Software Quality. TSE.][kemerer2009] †
- [McIntosh et al. 2016. Impact of Modern Code Review Practices on Software Quality. EMSE.][mcintosh2016]
- [Barnett et al. 2015. Automatic Decomposition of Code Review Changesets. ICSE.][barnett2015]
- [Tao & Kim 2015. Partitioning Composite Code Changes to Facilitate Code Review. MSR.][taokim2015]
- [di Biase et al. 2019. The effects of change decomposition on code review. PeerJ CS.][dibiase2019]
- [Fregnan et al. 2022. First Come First Served: The Impact of File Position on Code Review. ESEC/FSE.][fregnan2022]
- [Wurzel Gonçalves et al. 2022. Do explicit review strategies improve code review performance? EMSE.][goncalves2022] †
- [Spadini, Çalikli, Bacchelli 2020. Primers or Reminders? ICSE.][spadini2020]
- [Huang et al. 2020. Biases and Differences in Code Review using Medical Imaging and Eye-Tracking. ESEC/FSE.][huang2020]
- [Tufano et al. 2025. Deep Learning-based Code Reviews: A Paradigm Shift or a Double-Edged Sword? ICSE.][tufano2025] †
- [Watanabe et al. 2025. On the Use of Agentic Coding. arXiv (accepted TOSEM per page).][watanabe2025] ‡
- [Duma et al. 2026. How Humans Review AI-Generated Pull Requests. arXiv (EASE 2026 per page).][duma2026] ‡
- [Gong et al. 2026. Message-Code Inconsistency in Agent-Authored PRs. arXiv (MSR 2026 per page).][gong2026] ‡
- [Yoshioka et al. 2026. Let's Make Every Pull Request Meaningful. arXiv (MSR 2026 per page).][yoshioka2026] ‡
- [Hamza et al. 2026. Does Working with AI Agents Change How Developers Code, Test, and Review? ESEM.][hamza2026]
- [Xia et al. 2018. Measuring Program Comprehension. TSE.][xia2018] †
- [Sillito, Murphy, De Volder 2006. Questions Programmers Ask During Software Evolution Tasks. FSE.][sillito2006]
- [LaToza & Myers 2010a. Hard-to-answer questions about code. PLATEAU (slides).][latoza2010hard] †
- [LaToza & Myers 2010b. Developers Ask Reachability Questions. ICSE.][latoza2010reach]
- [Ko, DeLine, Venolia 2007. Information Needs in Collocated Software Development Teams. ICSE.][ko2007]
- [Roehm et al. 2012. How Do Professional Developers Comprehend Software? ICSE.][roehm2012]
- [Busjahn et al. 2015. Eye Movements in Code Reading. ICPC.][busjahn2015] †
- [Peitek et al. 2021. Program Comprehension and Code Complexity Metrics: An fMRI Study. ICSE.][peitek2021]

**Visualization**
- [Larkin & Simon 1987. Why a Diagram is (Sometimes) Worth Ten Thousand Words. Cognitive Science.][larkin1987] †
- [Petre 1995. Why looking isn't always seeing. CACM.][petre1995] †
- [Heijstek, Kühne, Chaudron 2011. Textual and Graphical Representations for Software Architecture Design. ESEM.][heijstek2011] †
- [Sharafi et al. 2013. Graphical vs. textual representations in requirements comprehension. ICPC.][sharafi2013] †
- [Jolak et al. 2020. Software engineering whispers. EMSE.][jolak2020]
- [Arisholm et al. 2006. The impact of UML documentation on software maintenance. TSE.][arisholm2006] †
- [Dzidek, Arisholm, Briand 2008. Costs and Benefits of UML in Software Maintenance. TSE.][dzidek2008] †
- [Scanniello et al. 2018. Do software models based on the UML aid in source-code comprehensibility? EMSE.][scanniello2018] †
- [Fernández-Sáez et al. 2016. Does the level of detail of UML diagrams affect maintainability? EMSE.][fernandezsaez2016] †
- [Störrle 2014. On the Impact of Layout Quality to Understanding UML Diagrams: Size Matters. MODELS.][storrle2014]
- [Störrle 2012. Layout Quality and UML Diagrams: Diagram Type and Expertise. VL/HCC.][storrle2012] †
- [Purchase 1997. Which aesthetic has the greatest effect on human understanding? GD.][purchase1997] †
- [Sharif & Maletic 2010. Effects of layout in understanding design patterns. ICSM.][sharif2010] †
- [Lethbridge, Singer, Forward 2003. How software engineers use documentation. IEEE Software.][lethbridge2003] †
- [Cornelissen, Zaidman, van Deursen 2011. Program Comprehension through Trace Visualization. TSE.][cornelissen2011]
- [Kutar, Britton, Barker 2002. Empirical study and cognitive dimensions analysis of UML diagrams. PPIG.][kutar2002]
- [Wettel, Lanza, Robbes 2011. Software systems as cities: a controlled experiment. ICSE.][wettel2011]
- [Ghoniem, Fekete, Castagliola 2004. Node-Link and Matrix-Based Representations. InfoVis.][ghoniem2004] †
- [Okoe, Jianu, Kobourov 2017. Revisited Experimental Comparison of Node-Link and Matrix Representations. GD.][okoe2017]
- [Yoghourdjian et al. 2020. Scalability of Network Visualisation from a Cognitive Load Perspective. TVCG.][yoghourdjian2020]
- [Brito & Valente 2021. RAID: Refactoring-Aware Code Reviews. ICPC.][brito2021]
- [Ge et al. 2017. Refactoring-aware code review. VL/HCC.][ge2017] †
- [Zhang et al. 2015. Interactive Code Review for Systematic Changes. ICSE.][zhang2015critics] †
- [Decker et al. 2020. srcDiff. JSEP.][decker2020] †
- [Sandoval Alcocer et al. 2023. Split/Unified Code Change Views for Bug Detection. IEEE Access.][sandoval2023] †
- [Fregnan et al. 2023. Graph-based visualization of merge requests for code review. JSS.][fregnan2023] †
- [Gyawali, Hayatpur, Polikarpova 2026. CG-Diff. arXiv.][gyawali2026] ‡ †
- [Ondov et al. 2019. Face to Face: Evaluating Visual Comparison. TVCG.][ondov2019] †
- [Zaman, Kalra, Stuerzlinger 2011. Animation, dual view, difference layers in hierarchical diagram differencing. GI.][zaman2011] †
- [De Lucia et al. 2010. ER and UML class diagrams for data modelling. EMSE.][delucia2010] †
- [Bavota et al. 2011. Weaknesses of UML Class Diagrams during Data Model Comprehension. MODELS.][bavota2011]
- [Tversky, Morrison, Bétrancourt 2002. Animation: can it facilitate? IJHCS.][tversky2002]
- [Höffler & Leutner 2007. Instructional animation versus static pictures: a meta-analysis.][hoffler2007] †
- [Berney & Bétrancourt 2016. Does animation enhance learning? A meta-analysis.][berney2016] †
- [Rey et al. 2019. A Meta-analysis of the Segmenting Effect. EPR.][rey2019] †
- [Hasler, Kersten, Sweller 2007. Learner control, cognitive load and instructional animation.][hasler2007] †
- [Hundhausen, Douglas, Stasko 2002. A Meta-Study of Algorithm Visualization Effectiveness. JVLC.][hundhausen2002]
- [Heer & Robertson 2007. Animated Transitions in Statistical Data Graphics. TVCG.][heer2007]
- [Robertson et al. 2008. Effectiveness of Animation in Trend Visualization. TVCG.][robertson2008]
- [Brehmer et al. 2020. Animation and Small Multiples for Trend Visualization on Mobile Phones. TVCG.][brehmer2020]
- [Archambault, Purchase, Pinaud 2011. Animation, Small Multiples, and Mental Map Preservation in Dynamic Graphs. TVCG.][archambault2011] †
- [Chevalier, Dragicevic, Franconeri 2014. Staggered Animated Transitions. TVCG.][chevalier2014] †
- [Bederson & Boltman 1999. Does animation help users build mental maps? InfoVis.][bederson1999] †
- [Harp & Mayer 1998. How seductive details do their damage. J. Educ. Psych.][harp1998] †
- [Rey 2012. A meta-analysis of the seductive detail effect.][rey2012] †
- [Sundararajan & Adesope 2020. Keep it Coherent. EPR.][sundararajan2020] †
- [Bateman et al. 2010. Useful junk? CHI.][bateman2010] †
- [Borgo et al. 2012. Visual Embellishments in Visualization. TVCG.][borgo2012] †
- [Haroz, Kosara, Franconeri 2015. ISOTYPE Visualization. CHI.][haroz2015] †
- [Borkin et al. 2013. What Makes a Visualization Memorable? TVCG.][borkin2013] †
- [Zacks et al. 1998. Reading bar graphs: extraneous depth cues. JEP: Applied.][zacks1998] †
- [Merino et al. 2018. A systematic literature review of software visualization evaluation. JSS.][merino2018]
- [Seriai et al. 2014. Validation of Software Visualization Tools. VISSOFT.][seriai2014] †
- [Sathvika, Dhar, Vaidhyanathan 2026. LLM-based Automated Architecture View Generation. arXiv.][sathvika2026] ‡ †
- [Rahmanian, Sami, Yu 2026. LLMs for Software Engineering Diagrams: A Systematic Review. arXiv.][rahmanian2026] ‡ †

**Learning science and reading**
- [Cowan 2001. The magical number 4 in short-term memory. BBS.][cowan2001] †
- [Sweller, van Merriënboer, Paas 2019. Cognitive Architecture and Instructional Design: 20 Years Later. EPR.][sweller2019] †
- [Mayer 2023. Research-Based Principles for Designing Multimedia Instruction.][mayer2023]
- [Schneider et al. 2018. A meta-analysis of how signaling affects learning with media (via TUM summary).][schneider2018] †
- [Richter, Scheiter, Eitel 2016. Signaling text-picture relations: meta-analysis.][richter2016] †
- [Richter, Scheiter, Eitel 2018. Signaling text-picture relations: prior knowledge.][richter2018] †
- [Alpizar, Adesope, Wong 2020. A meta-analysis of signaling principle.][alpizar2020] †
- [Schroeder & Cenkci 2018. Spatial Contiguity and Split-Attention: a Meta-Analysis. EPR.][schroeder2018] †
- [Ginns 2006. Integrating information: spatial and temporal contiguity meta-analysis.][ginns2006] †
- [Yue, Bjork, Bjork 2013. Reducing Verbal Redundancy in Multimedia Learning. J. Educ. Psych.][yue2013]
- [Kalyuga et al. 2003. The Expertise Reversal Effect. Educ. Psychologist.][kalyuga2003] †
- [Luiten, Ames, Ackerson 1980. A Meta-analysis of the Effects of Advance Organizers. AERJ.][luiten1980] †
- [Shneiderman 1996. The Eyes Have It.][shneiderman1996] ‡
- [Craft & Cairns 2005. Beyond Guidelines: the Visual Information Seeking Mantra. IV.][craft2005]
- [Hornbæk & Hertzum 2011. The notion of overview in information visualization. IJHCS.][hornbaek2011]
- [Carroll & Carrithers 1984. Training wheels in a user interface. CACM.][carroll1984] †
- [Nielsen 2006. Progressive Disclosure. Nielsen Norman Group.][nielsen2006] ‡
- [Duggan & Payne 2011. Skim reading by satisficing. CHI.][duggan2011] †
- [Joachims et al. 2005. Accurately Interpreting Clickthrough Data as Implicit Feedback. SIGIR.][joachims2005]
- [Delgado et al. 2018. Reading media and comprehension: a meta-analysis. ERR.][delgado2018] †
- [Pernice 2017. F-Shaped Pattern of Reading on the Web. Nielsen Norman Group.][pernice2017] ‡
- [Morkes & Nielsen 1997. Concise, SCANNABLE, and Objective. Nielsen Norman Group.][morkes1997] ‡
- [Rozenblit & Keil 2002. The illusion of explanatory depth. Cognitive Science.][rozenblit2002]
- [Kardas & O'Brien 2018. Easier Seen Than Done. Psych. Science.][kardas2018] †
- [Xie, Zhou, Liu 2018. Null Effects of Perceptual Disfluency: a Meta-analysis. EPR.][xie2018] †
- [Bisra et al. 2018. Inducing Self-Explanation: a Meta-Analysis. EPR.][bisra2018] †
- [Brod 2021. Predicting as a learning strategy. PB&R.][brod2021] †

**Risk communication and alerts**
- [Sadowski et al. 2018. Lessons from Building Static Analysis Tools at Google. CACM.][sadowski2018sa]
- [Sadowski et al. 2015. Tricorder. ICSE.][sadowski2015]
- [Distefano et al. 2019. Scaling Static Analyses at Facebook. CACM (accepted manuscript).][distefano2019]
- [Bessey et al. 2010. A Few Billion Lines of Code Later. CACM.][bessey2010] ‡
- [Vijayvergiya et al. 2024. AI-Assisted Assessment of Coding Practices in Modern Code Review. AIware.][vijayvergiya2024]
- [Frömmgen & Kharatyan 2023. Resolving code review comments with ML. Google Research blog.][frommgen2023] ‡
- [Cynthia et al. 2026. Developer Responses to Agent-Generated Code Review Comments. arXiv.][cynthia2026] ‡
- [Wessel et al. 2021. Don't Disturb Me: Challenges of Interacting with Software Bots. CSCW.][wessel2021] †
- [Imtiaz et al. 2019. Challenges with Responding to Static Analysis Tool Alerts. MSR.][imtiaz2019msr] †
- [Egelman, Cranor, Hong 2008. You've Been Warned. CHI.][egelman2008]
- [Akhawe & Felt 2013. Alice in Warningland. USENIX Security.][akhawe2013]
- [Felt et al. 2015. Improving SSL Warnings: Comprehension and Adherence. CHI.][felt2015]
- [Bravo-Lillo et al. 2013. Your Attention Please. SOUPS.][bravolillo2013]
- [Anderson et al. 2015. How Polymorphic Warnings Reduce Habituation in the Brain. CHI.][anderson2015] †
- [Vance et al. 2018. Tuning Out Security Warnings. MIS Quarterly.][vance2018] †
- [van der Sijs et al. 2006. Overriding of Drug Safety Alerts in CPOE. JAMIA.][vandersijs2006]
- [Paterno et al. 2009. Tiering Drug-Drug Interaction Alerts by Severity. JAMIA.][paterno2009]
- [Ancker et al. 2017. Workload, complexity and repeated alerts on alert fatigue. BMC MIDM.][ancker2017]
- [Bliss, Gilson, Deaton 1995. Human probability matching behaviour in response to alarms. Ergonomics.][bliss1995] †
- [Dixon, Wickens, McCarley 2007. Are automation false alarms worse than misses? Human Factors.][dixon2007] †
- [Sorkin, Kantowitz, Kantowitz 1988. Likelihood Alarm Displays. Human Factors.][sorkin1988] †
- [Parasuraman & Riley 1997. Humans and Automation: Use, Misuse, Disuse, Abuse. Human Factors.][parasuraman1997] †
- [Budescu, Broomell, Por 2009. Improving communication of uncertainty in IPCC reports. Psych. Science.][budescu2009] †
- [Gigerenzer et al. 2007. Helping Doctors and Patients Make Sense of Health Statistics. PSPI.][gigerenzer2007] †

**Over-trust in AI**
- [Bansal et al. 2021. Does the Whole Exceed its Parts? CHI.][bansal2021]
- [Buçinca, Malaya, Gajos 2021. To Trust or to Think. CSCW.][bucinca2021]
- [Buçinca et al. 2020. Proxy Tasks and Subjective Measures Can Be Misleading. IUI.][bucinca2020]
- [Gajos & Mamykina 2022. Do People Engage Cognitively with AI? IUI.][gajos2022]
- [Vasconcelos et al. 2023. Explanations Can Reduce Overreliance on AI Systems. CSCW.][vasconcelos2023]
- [Kaur et al. 2020. Interpreting Interpretability. CHI.][kaur2020]
- [Eiband et al. 2019. The Impact of Placebic Explanations on Trust. CHI EA.][eiband2019]
- [Poursabzi-Sangdeh et al. 2021. Manipulating and Measuring Model Interpretability. CHI.][poursabzi2021]
- [Fok & Weld 2024. In Search of Verifiability. AI Magazine (arXiv read).][fok2024]
- [Schemmer et al. 2022. A Meta-Analysis of the Utility of Explainable AI. AIES.][schemmer2022]
- [Vaccaro, Almaatouq, Malone 2024. When combinations of humans and AI are useful. Nature Human Behaviour.][vaccaro2024] †
- [Zhang, Liao, Bellamy 2020. Effect of Confidence and Explanation on Accuracy and Trust Calibration. FAT*.][zhang2020]
- [Yin, Wortman Vaughan, Wallach 2019. Understanding the Effect of Accuracy on Trust. CHI.][yin2019]
- [Kim et al. 2024. "I'm Not Sure, But...". FAccT.][kim2024]
- [Steyvers et al. 2025. What Large Language Models Know and What People Think They Know. Nature MI (arXiv read).][steyvers2025]
- [Vasconcelos et al. 2025. Generation Probabilities Are Not Enough: Uncertainty Highlighting in AI Code Completions. TOCHI (arXiv read).][vasconcelos2025]
- [Spatharioti et al. 2023. Comparing Traditional and LLM-based Search for Consumer Choice. arXiv.][spatharioti2023] ‡
- [Perry et al. 2023. Do Users Write More Insecure Code with AI Assistants? CCS.][perry2023]
- [Kabir et al. 2024. Is Stack Overflow Obsolete? CHI.][kabir2024]
- [Vaithilingam, Zhang, Glassman 2022. Expectation vs. Experience. CHI EA.][vaithilingam2022]
- [Tang et al. 2024. Validating and Repairing LLM-Generated Code. arXiv.][tang2024] ‡
- [Ferdowsi et al. 2024. Validating AI-Generated Code with Live Programming. CHI.][ferdowsi2024]
- [Mozannar et al. 2024. Reading Between the Lines. CHI.][mozannar2024]
- [Maharaj et al. 2025. ETF: Hallucination Detection in Code Summaries. ACL (arXiv read).][maharaj2025]
- [Xiao et al. 2024. Generative AI for Pull Request Descriptions. FSE.][xiao2024]
- [Rahman, Alam, Roy, Roy 2026. Plausible Is Not Enough. arXiv.][rahman2026] ‡
- [Alami & Ernst 2025. Human and Machine: AI-Assisted Code Reviews. arXiv.][alami2025] ‡
- [Aðalsteinsson et al. 2025. Rethinking Code Review Workflows with LLM Assistance. arXiv.][adalsteinsson2025] ‡
- [Liu, Zhang, Liang 2023. Evaluating Verifiability in Generative Search Engines. EMNLP Findings.][liu2023]
- [Kim et al. 2025. Fostering Appropriate Reliance on LLMs. CHI.][kim2025]
- [Ding et al. 2025. Citations and Trust in LLM Generated Answers. arXiv.][ding2025] ‡
- [Si et al. 2024. LLMs Help Humans Verify Truthfulness, Except When They Are Convincingly Wrong. NAACL.][si2024]
- [Irons et al. 2026. Comparing Supporting Information Tools to Aid Human Judgments of AI Veracity. arXiv.][irons2026] ‡
- [Narayanan Venkit et al. 2024. The False Promise of Factual and Verifiable Source-Cited Responses. arXiv.][venkit2024] ‡
- [Goddard, Roudsari, Wyatt 2012. Automation bias: a systematic review. JAMIA.][goddard2012]
- [Parasuraman & Manzey 2010. Complacency and bias in human use of automation. Human Factors.][parasuraman2010] †
- [Mosier, Skitka, Heers, Burdick 1997. NASA Technical Reports Server record (pilots, accountability and automation bias).][mosier1997] †

**Kinds of change**
- [Beyer et al. (eds.) 2016. Site Reliability Engineering, Introduction. Google.][sre2016] ‡
- [Tang et al. 2015. Holistic Configuration Management at Facebook. SOSP (first-party industry data).][tang2015]
- [Gunawi et al. 2016. Why Does the Cloud Stop Computing? SoCC.][gunawi2016]
- [Oppenheimer, Ganapathi, Patterson 2003. Why Do Internet Services Fail? USITS.][oppenheimer2003]
- [Yin et al. 2011. An Empirical Study on Configuration Errors. SOSP.][yin2011]
- [Mehta et al. 2020. Rex: Correlated Change Analysis. NSDI (Microsoft).][mehta2020]
- [Rahman, Farhana, Parnin, Williams 2020. Gang of Eight: A Defect Taxonomy for IaC. ICSE.][rahman2020]
- [Rahman et al. 2019. Security Smells in Infrastructure as Code Scripts (replication). arXiv.][rahman2019]
- [Bessghaier et al. 2025. Code review practices for infrastructure-as-code. EMSE.][bessghaier2025]
- [HashiCorp. terraform plan command reference.][terraform] ‡
- [Qiu, Li, Su 2013. Co-evolution of Schema and Code in Database Applications. ESEC/FSE.][qiu2013]
- [Rae et al. 2013. Online, Asynchronous Schema Change in F1. VLDB (Google).][rae2013]
- [Yang et al. 2020. Managing data constraints in database-backed web applications. ICSE.][yang2020]
- [Yang et al. 2018. How not to structure your database-backed web applications. ICSE.][yang2018]
- [de Jong, van Deursen, Cleve 2017. Zero-Downtime SQL Database Schema Evolution. ICSE-SEIP.][dejong2017] †
- [Nejati, Alfadel, McIntosh 2023. Code Review of Build System Specifications. ICSE.][nejati2023]

[bacchelli2013]: https://sback.it/publications/icse2013.pdf
[tao2012]: https://www.microsoft.com/en-us/research/wp-content/uploads/2016/07/howdosoftwareengineersunderstandcodechanges_fse2012.pdf
[pascarella2018]: https://sback.it/publications/cscw2018.pdf
[ebert2019]: https://felipeebert.github.io/publication/ebert-saner-2019/ebert-saner-2019.pdf
[macleod2018]: https://www.michaelagreiler.com/wp-content/uploads/2019/03/Code-Reviewing-in-the-Trenches-Understanding-Challenges-Best-Practices-and-Tool-Needs.pdf
[sadowski2018review]: https://sback.it/publications/icse2018seip.pdf
[goncalves2025]: https://arxiv.org/abs/2503.21455
[mantyla2009]: https://mmantyla.github.io/wiki/What+Types+of+Defects+Are+Really+Discovered+in+Code+Reviews%253F.html
[beller2014]: https://repository.tudelft.nl/file/File_9eb1b79b-a0f2-4631-9e2c-d71d4081a138
[czerwonka2015]: https://www.microsoft.com/en-us/research/publication/code-reviews-do-not-find-bugs-how-the-current-code-review-best-practice-slows-us-down/
[kononenko2015]: https://plg.uwaterloo.ca/~migod/papers/2015/icsme15-OleksiiOlgaLatifa.pdf
[edmundson2013]: https://people.eecs.berkeley.edu/~daw/papers/coderev-essos13.pdf
[braz2021]: https://arxiv.org/abs/2102.06251
[braz2022]: https://arxiv.org/abs/2202.04586
[paul2021]: https://arxiv.org/abs/2102.06909
[brazbacchelli2022]: https://arxiv.org/abs/2208.04261
[spadini2018]: https://sback.it/publications/icse2018b.pdf
[bosu2015]: https://www.microsoft.com/en-us/research/wp-content/uploads/2016/02/bosu2015useful.pdf
[baum2019]: https://zenodo.org/records/2001923/files/article.pdf
[baum2017]: https://doi.org/10.1109/ICSME.2017.28
[googlesmallcls]: https://google.github.io/eng-practices/review/developer/small-cls.html
[smartbear]: https://smartbear.com/learn/code-review/best-practices-for-peer-code-review/
[kemerer2009]: https://doi.org/10.1109/TSE.2009.27
[mcintosh2016]: https://rebels.cs.uwaterloo.ca/papers/emse2016_mcintosh.pdf
[barnett2015]: https://www.microsoft.com/en-us/research/wp-content/uploads/2016/02/barnett2015hdh.pdf
[taokim2015]: https://hunkim.cse.ust.hk/papers/tao-msr2015.pdf
[dibiase2019]: https://doi.org/10.7717/peerj-cs.193
[fregnan2022]: https://arxiv.org/abs/2208.04259
[goncalves2022]: https://doi.org/10.1007/s10664-022-10123-8
[spadini2020]: https://research.chalmers.se/publication/524536/file/524536_Fulltext.pdf
[huang2020]: https://maiziezhoulab.github.io/paper/huang-fse2020-bias.pdf
[tufano2025]: https://arxiv.org/abs/2411.11401
[watanabe2025]: https://arxiv.org/abs/2509.14745
[duma2026]: https://arxiv.org/abs/2605.02273
[gong2026]: https://arxiv.org/abs/2601.04886
[yoshioka2026]: https://arxiv.org/abs/2601.18749
[hamza2026]: https://drops.dagstuhl.de/storage/00lipics/lipics-vol394-esem2026/LIPIcs.ESEM.2026.67/LIPIcs.ESEM.2026.67.pdf
[xia2018]: https://doi.org/10.1145/3180155.3182538
[sillito2006]: https://www.cs.ubc.ca/~murphy/papers/other/asking-answering-fse06.pdf
[latoza2010hard]: https://ecs.wgtn.ac.nz/foswiki/pub/Events/PLATEAU/2010Program/plateau10-latoza-slides.pdf
[latoza2010reach]: https://memphis-cs.github.io/comp-7085-8085-2012-fall/papers/LaToza2010ICSE.pdf
[ko2007]: https://faculty.washington.edu/ajko/papers/Ko2007InformationNeeds.pdf
[roehm2012]: https://memphis-cs.github.io/comp-7085-8085-2012-fall/papers/Roehm2012ICSE.pdf
[busjahn2015]: https://doi.org/10.1109/ICPC.2015.36
[peitek2021]: https://www.se.cs.uni-saarland.de/publications/docs/PAP+21.pdf
[larkin1987]: https://doi.org/10.1111/j.1551-6708.1987.tb00863.x
[petre1995]: https://doi.org/10.1145/203241.203251
[heijstek2011]: https://doi.org/10.1109/ESEM.2011.25
[sharafi2013]: https://doi.org/10.1109/ICPC.2013.6613831
[jolak2020]: https://link.springer.com/article/10.1007/s10664-020-09835-6
[arisholm2006]: https://doi.org/10.1109/TSE.2006.59
[dzidek2008]: https://doi.org/10.1109/TSE.2008.15
[scanniello2018]: https://link.springer.com/article/10.1007/s10664-017-9591-4
[fernandezsaez2016]: https://link.springer.com/article/10.1007/s10664-014-9354-4
[storrle2014]: https://backend.orbit.dtu.dk/ws/files/120654649/VL_4d_Size.pdf
[storrle2012]: https://doi.org/10.1109/VLHCC.2012.6344480
[purchase1997]: https://link.springer.com/chapter/10.1007/3-540-63938-1_67
[sharif2010]: https://doi.org/10.1109/ICSM.2010.5609582
[lethbridge2003]: https://doi.org/10.1109/MS.2003.1241364
[cornelissen2011]: https://azaidman.github.io/publications/cornelissenTSE2010.pdf
[kutar2002]: https://uhra.herts.ac.uk/id/eprint/13201/1/901776.pdf
[wettel2011]: https://wettel.github.io/download/Wettel11a-icse.pdf
[ghoniem2004]: https://doi.org/10.1109/INFVIS.2004.1
[okoe2017]: https://arxiv.org/abs/1709.00293
[yoghourdjian2020]: https://arxiv.org/abs/2008.07944
[brito2021]: https://arxiv.org/abs/2103.11453
[ge2017]: https://doi.org/10.1109/VLHCC.2017.8103453
[zhang2015critics]: https://doi.org/10.1109/ICSE.2015.33
[decker2020]: https://doi.org/10.1002/smr.2226
[sandoval2023]: https://doi.org/10.1109/ACCESS.2023.3336859
[fregnan2023]: https://doi.org/10.1016/j.jss.2022.111506
[gyawali2026]: https://arxiv.org/abs/2609.32057
[ondov2019]: https://doi.org/10.1109/TVCG.2018.2864884
[zaman2011]: https://vvise.iat.sfu.ca/pubs/zaman2011effect
[delucia2010]: https://link.springer.com/article/10.1007/s10664-009-9127-7
[bavota2011]: https://people.lu.usi.ch/bavotg/papers/models2011.pdf
[tversky2002]: https://hci.stanford.edu/courses/cs448b/papers/Tversky_AnimationFacilitate_IJHCS02.pdf
[hoffler2007]: https://www.leibniz-ipn.de/en/research/publications/instructional-animation-versus-static-pictures-a-meta-analysis
[berney2016]: https://archive-ouverte.unige.ch/unige:92234
[rey2019]: https://link.springer.com/article/10.1007/s10648-018-9456-4
[hasler2007]: https://doi.org/10.1002/acp.1345
[hundhausen2002]: https://faculty.cc.gatech.edu/~stasko/papers/jvlc02.pdf
[heer2007]: https://idl.cs.washington.edu/files/2007-AnimatedTransitions-InfoVis.pdf
[robertson2008]: https://faculty.cc.gatech.edu/~stasko/papers/infovis08-anim.pdf
[brehmer2020]: https://arxiv.org/abs/1907.03919
[archambault2011]: https://doi.org/10.1109/TVCG.2010.78
[chevalier2014]: https://doi.org/10.1109/TVCG.2014.2346424
[bederson1999]: https://doi.org/10.1109/INFVIS.1999.801854
[harp1998]: https://doi.org/10.1037/0022-0663.90.3.414
[rey2012]: https://eric.ed.gov/?id=EJ986386
[sundararajan2020]: https://eric.ed.gov/?id=EJ1263249
[bateman2010]: https://doi.org/10.1145/1753326.1753716
[borgo2012]: https://doi.org/10.1109/TVCG.2012.197
[haroz2015]: https://doi.org/10.1145/2702123.2702275
[borkin2013]: https://doi.org/10.1109/TVCG.2013.234
[zacks1998]: https://doi.org/10.1037/1076-898X.4.2.119
[merino2018]: https://scg.unibe.ch/archive/papers/Meri18a.pdf
[seriai2014]: https://doi.org/10.1109/VISSOFT.2014.19
[sathvika2026]: https://arxiv.org/abs/2603.21178
[rahmanian2026]: https://arxiv.org/abs/2607.26100
[cowan2001]: https://doi.org/10.1017/S0140525X01003922
[sweller2019]: https://doi.org/10.1007/s10648-019-09465-5
[mayer2023]: https://www.unh.edu/teaching-learning-resource-hub/sites/default/files/media/2023-06/itow-research-based-principles-for-designing-multimedia-instruction-mayer.pdf
[schneider2018]: https://www.clearinghouse.edu.tum.de/wp-content/uploads/2018/12/CHU_KR-22_-Schneider_2017_Lernmaterial_Hervorhebungen.pdf
[richter2016]: https://psycharchives.org/handle/20.500.12034/2019
[richter2018]: https://eric.ed.gov/?id=EJ1178409
[alpizar2020]: https://rex.libraries.wsu.edu/esploro/outputs/journalArticle/A-meta-analysis-of-signaling-principle-in/99900601052901842
[schroeder2018]: https://eric.ed.gov/?id=EJ1186641
[ginns2006]: https://eric.ed.gov/?id=EJ747512
[yue2013]: https://sites.lifesci.ucla.edu/psych-bjorklab/wp-content/uploads/sites/13/2016/07/YueBjorkBjork2013_redundancy.pdf
[kalyuga2003]: https://doi.org/10.1207/S15326985EP3801_4
[luiten1980]: https://doi.org/10.3102/00028312017002211
[shneiderman1996]: https://www.cs.umd.edu/~ben/papers/Shneiderman1996eyes.pdf
[craft2005]: https://www-users.york.ac.uk/~pc530/pubs/craft_cairns.pdf
[hornbaek2011]: https://www.kasperhornbaek.dk/papers/IJHCS2011_Overview.pdf
[carroll1984]: https://doi.org/10.1145/358198.358218
[nielsen2006]: https://www.nngroup.com/articles/progressive-disclosure/
[duggan2011]: https://doi.org/10.1145/1978942.1979114
[joachims2005]: https://www.cs.cornell.edu/people/tj/publications/joachims_etal_05a.pdf
[delgado2018]: https://doi.org/10.1016/j.edurev.2018.09.003
[pernice2017]: https://www.nngroup.com/articles/f-shaped-pattern-reading-web-content/
[morkes1997]: https://www.nngroup.com/articles/concise-scannable-and-objective-how-to-write-for-the-web/
[rozenblit2002]: https://pmc.ncbi.nlm.nih.gov/articles/PMC3062901/
[kardas2018]: https://doi.org/10.1177/0956797617740646
[xie2018]: https://eric.ed.gov/?id=EJ1186638
[bisra2018]: https://eric.ed.gov/?id=EJ1186664
[brod2021]: https://doi.org/10.3758/s13423-021-01904-1
[sadowski2018sa]: https://research.google/pubs/lessons-from-building-static-analysis-tools-at-google/
[sadowski2015]: https://research.google/pubs/tricorder-building-a-program-analysis-ecosystem/
[distefano2019]: https://discovery.ucl.ac.uk/10084236/1/O%27Hearn%20AAM%20scaling-static-analysis-at-facebook.pdf
[bessey2010]: https://www.cs.columbia.edu/~junfeng/17sp-e6121/papers/coverity.pdf
[vijayvergiya2024]: https://arxiv.org/abs/2405.13565
[frommgen2023]: https://research.google/blog/resolving-code-review-comments-with-ml/
[cynthia2026]: https://arxiv.org/abs/2607.21997
[wessel2021]: https://arxiv.org/abs/2103.13950
[imtiaz2019msr]: https://akondrahman.github.io/publication/msr2019-sast
[egelman2008]: https://css.csail.mit.edu/6.566/2018/readings/youve-been-warned.pdf
[akhawe2013]: https://files.usenix.org/s3fs-public/cdn/sec13-paper_akhawe.pdf
[felt2015]: https://static.googleusercontent.com/media/research.google.com/en//pubs/archive/43265.pdf
[bravolillo2013]: https://cups.cs.cmu.edu/soups/2013/proceedings/a6_Bravo-Lillo.pdf
[anderson2015]: https://scholarsarchive.byu.edu/facpub/9306
[vance2018]: https://aisel.aisnet.org/misq/vol42/iss2/3
[vandersijs2006]: https://pmc.ncbi.nlm.nih.gov/articles/PMC1447540/
[paterno2009]: https://pmc.ncbi.nlm.nih.gov/articles/PMC2605599/
[ancker2017]: https://pmc.ncbi.nlm.nih.gov/articles/PMC5387195/
[bliss1995]: https://pubmed.ncbi.nlm.nih.gov/7498189/
[dixon2007]: https://pubmed.ncbi.nlm.nih.gov/17702209/
[sorkin1988]: https://doi.org/10.1177/001872088803000406
[parasuraman1997]: https://doi.org/10.1518/001872097778543886
[budescu2009]: https://doi.org/10.1111/j.1467-9280.2009.02284.x
[gigerenzer2007]: https://doi.org/10.1111/j.1539-6053.2008.00033.x
[bansal2021]: https://arxiv.org/abs/2006.14779
[bucinca2021]: https://arxiv.org/abs/2102.09692
[bucinca2020]: https://arxiv.org/abs/2001.08298
[gajos2022]: https://arxiv.org/abs/2202.05402
[vasconcelos2023]: https://arxiv.org/abs/2212.06823
[kaur2020]: http://www.jennwv.com/papers/interp-ds.pdf
[eiband2019]: https://www.mmi.ifi.lmu.de/pubdb/publications/pub/eiband2019chiea/eiband2019chiea.pdf
[poursabzi2021]: https://arxiv.org/abs/1802.07810
[fok2024]: https://arxiv.org/abs/2305.07722
[schemmer2022]: https://arxiv.org/abs/2205.05126
[vaccaro2024]: https://doi.org/10.1038/s41562-024-02024-1
[zhang2020]: https://arxiv.org/abs/2001.02114
[yin2019]: https://par.nsf.gov/servlets/purl/10142468
[kim2024]: https://arxiv.org/abs/2405.00623
[steyvers2025]: https://arxiv.org/abs/2401.13835
[vasconcelos2025]: https://arxiv.org/abs/2302.07248
[spatharioti2023]: https://arxiv.org/abs/2307.03744
[perry2023]: https://arxiv.org/abs/2211.03622
[kabir2024]: https://arxiv.org/abs/2308.02312
[vaithilingam2022]: https://par.nsf.gov/servlets/purl/10366304
[tang2024]: https://arxiv.org/abs/2405.16081
[ferdowsi2024]: https://arxiv.org/abs/2306.09541
[mozannar2024]: https://arxiv.org/abs/2210.14306
[maharaj2025]: https://arxiv.org/abs/2410.14748
[xiao2024]: https://arxiv.org/abs/2402.08967
[rahman2026]: https://arxiv.org/abs/2610.21144
[alami2025]: https://arxiv.org/abs/2501.02092
[adalsteinsson2025]: https://arxiv.org/abs/2505.16339
[liu2023]: https://arxiv.org/abs/2304.09848
[kim2025]: https://arxiv.org/abs/2502.08554
[ding2025]: https://arxiv.org/abs/2501.01303
[si2024]: https://arxiv.org/abs/2310.12558
[irons2026]: https://arxiv.org/abs/2603.11393
[venkit2024]: https://arxiv.org/abs/2410.22349
[goddard2012]: https://pmc.ncbi.nlm.nih.gov/articles/PMC3240751/
[parasuraman2010]: https://doi.org/10.1177/0018720810376055
[mosier1997]: https://ntrs.nasa.gov/citations/20020043179
[sre2016]: https://sre.google/sre-book/introduction/
[tang2015]: https://sigops.org/s/conferences/sosp/2015/current/2015-Monterey/printable/008-tang.pdf
[gunawi2016]: https://ucare.cs.uchicago.edu/pdf/socc16-cos.pdf
[oppenheimer2003]: https://www.usenix.org/legacy/events/usits03/tech/full_papers/oppenheimer/oppenheimer_html/index.html
[yin2011]: https://www.sigops.org/s/conferences/sosp/2011/current/2011-Cascais/printable/12-yin.pdf
[mehta2020]: https://www.usenix.org/system/files/nsdi20-paper-mehta.pdf
[rahman2020]: https://akondrahman.github.io/files/papers/icse20_acid.pdf
[rahman2019]: https://arxiv.org/abs/1907.07159
[bessghaier2025]: https://narjesbessghaier.github.io/files/Towards_understanding_code_review_practices_for_in.pdf
[terraform]: https://developer.hashicorp.com/terraform/cli/commands/plan
[qiu2013]: https://www.cs.ucdavis.edu/~su/publications/fse13-db-study.pdf
[rae2013]: https://static.googleusercontent.com/media/research.google.com/en//pubs/archive/41376.pdf
[yang2020]: https://par.nsf.gov/servlets/purl/10162185
[yang2018]: https://par.nsf.gov/servlets/purl/10067547
[dejong2017]: https://doi.org/10.1109/ICSE-SEIP.2017.5
[nejati2023]: https://rebels.cs.uwaterloo.ca/papers/icse2023_nejati.pdf
