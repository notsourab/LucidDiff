import { useState, useSyncExternalStore, type CSSProperties } from "react";
import { ReviewQuiz, ReviewRisks, SampleFiles, VisualExplanation } from "./Reader.tsx";
import { fixture } from "./cache-review.js";
import { isLoopbackHost } from "./loopback.js";
import { schemeNames, schemes, theme, type Scheme } from "./themes.js";
import "./landing.css";

const repo = "https://github.com/notsourab/LucidDiff";
const install = `git clone ${repo}.git
cd LucidDiff
npm ci
npm run build
npm link`;

// Regenerate from the checked offline demo with npm run demo -- --landing-fixture.
const { revision, check } = fixture;
const lightSchemes = schemeNames.filter(name => !theme(name).dark);
const darkSchemes = schemeNames.filter(name => !lightSchemes.includes(name));

function branchPath(i: number) {
  const y = 42 + i * 20;
  const bend = 175 + i * 7;
  return `M-8 ${y} H${22+i*2} C${bend} ${y} ${bend-100} ${222+i*3} 222 ${222+i*3}
    C${345-i*4} ${222+i*3} ${190+i*6} 440 ${335+i*3} 506`;
}

function Branches({ right = false }: { right?: boolean }) {
  return (
    <svg className="ld-branches" data-right={right} viewBox="0 0 400 480"
      preserveAspectRatio="none" fill="none" stroke="currentColor" aria-hidden="true">
      {Array.from({ length: 19 }, (_, i) => (
        <path key={i} opacity={i === 9 ? 1 : .19} d={branchPath(i)} />
      ))}
      <g fill="var(--bg)" strokeWidth="2">
        <circle cx="222" cy="249" r="18" />
        <path d="M214 249h16"/>
        {right && <path d="M222 241v16"/>}
        <circle cx="38" cy="202" r="5"/>
        <circle cx="50" cy="322" r="5"/>
      </g>
    </svg>
  );
}

const diagrams = [
  ["Architecture", "Compare the search route before and after the filter was added."],
  ["Execution paths", "See which steps run on a cache miss and which ones a hit skips."],
  ["Sequence", "Follow both requests in order, from the first lookup to the second response."],
  ["State transitions", "Check what the cache stores after each search."],
];

function Preview({ dark }: { dark: boolean }) {
  const [lightScheme, setLightScheme] = useState<Scheme>("GitHub Light Default");
  const [darkScheme, setDarkScheme] = useState<Scheme>("GitHub Dark Default");
  const scheme = dark ? darkScheme : lightScheme;
  const setScheme = dark ? setDarkScheme : setLightScheme;
  const options = dark ? darkSchemes : lightSchemes;
  const { colors } = theme(scheme);
  const style: CSSProperties = {
    colorScheme: dark ? "dark" : "light",
    ...Object.fromEntries(Object.entries(colors).map(([key, value]) => ["--" + key, value])),
  };
  return (
    <SampleFiles.Provider value={fixture.files}>
      <section id="example" className="ld-feature">
        <div className="ld-copy">
          <h2>What happens on the second search?</h2>
          <p>This PR lets you filter learners by cohort. Search for “Zo” in the 2026 cohort, then switch to 2027. The diagrams show why both searches return Zoe.</p>
          <dl>
            {diagrams.map(([title, description]) => (
              <div key={title}>
                <dt>{title}</dt>
                <dd>{description}</dd>
              </div>
            ))}
          </dl>
        </div>
        <article aria-label="Interactive diagram example" style={style}>
          <div className="ld-toolbar">
            <span>Sample PR #101</span>
            <select aria-label="Demo iTerm2 color scheme" value={scheme}
              onChange={event => setScheme(event.target.value as Scheme)}>
              {options.map(name => <option key={name}>{name}</option>)}
            </select>
          </div>
          <h2>{revision.issue.title}</h2>
          <VisualExplanation revision={revision} check={check} repo="acme/pathways" path="demo" />
        </article>
      </section>
      <section id="evidence" className="ld-feature">
        <div className="ld-copy">
          <h2>Where the filter gets skipped</h2>
          <p>LucidDiff links each risk to the code that prompted it.</p>
          <p>Here, line 7 uses only the search text as the cache key. On line 8, the route returns the saved results before it reads the new cohort.</p>
        </div>
        <article aria-label="Risk and cited code" style={style}>
          <ReviewRisks path="demo" risks={revision.risks} expanded />
        </article>
      </section>
      <section id="quiz" className="ld-feature">
        <div className="ld-copy">
          <h2>Would the tests catch this?</h2>
          <p>The test in this PR starts with an empty cache and runs one search. What would you add?</p>
          <p>Choose an answer in the optional quiz to see the explanation and the test code.</p>
        </div>
        <article aria-label="Sample review question" style={style}>
          <ReviewQuiz path="demo" items={revision.quiz.filter(item => item.id === "regression")} expanded />
        </article>
      </section>
      <section id="themes" className="ld-feature">
        <div className="ld-copy">
          <h2>iTerm2 themes</h2>
          <p>LucidDiff includes {schemeNames.length} color schemes for diagrams, code, and review notes. You can also import your own <code>.itermcolors</code> file in the app.</p>
          <p>Choose a theme to preview it on this page. Switch to {dark ? "light" : "dark"} mode to see the other schemes.</p>
        </div>
        <div className="ld-palettes" role="group" aria-label="Preview iTerm2 themes">
          {options.map(name => {
            const palette = schemes[name];
            return (
              <button key={name} aria-pressed={scheme === name} onClick={() => setScheme(name)}
                style={{ background: palette[0], color: theme(name).colors.text }}>
                <span>{name}</span>
                <span className="ld-swatches" aria-hidden="true">
                  {palette.slice(2).map((color, index) => <i key={index} style={{ background: color }} />)}
                </span>
                <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor"
                  strokeWidth="2" aria-hidden="true">
                  {scheme === name && <path d="m3 9 4 4 8-8" />}
                </svg>
              </button>
            );
          })}
          <a href="#example">View the diagram in {scheme}</a>
        </div>
      </section>
    </SampleFiles.Provider>
  );
}

function Workflow() {
  return (
    <section className="ld-workflow" id="workflow" aria-label="How LucidDiff runs">
      <div>
        <svg viewBox="0 0 40 40" aria-hidden="true">
          <rect x="6" y="7" width="28" height="22" rx="3" />
          <path d="M2 30h36l-3 4H5z" fill="currentColor" />
          <path d="M12 14l4 4-4 4m8 0h7" />
        </svg>
        <h2>Runs locally</h2>
        <p>Review PRs in your browser without switching branches. Each build uses a temporary Git worktree.</p>
      </div>
      <div>
        <svg viewBox="0 0 40 40" aria-hidden="true">
          <path d="M5 35l8-8m-3-3 6 6M21 10l4-4m5 13 4-4M13 27a9 9 0 0 0 13 0l7-7-13-13-7 7a9 9 0 0 0 0 13Z" />
          <path d="M10.5 20.5 19.5 29.5A9 9 0 0 1 10.5 20.5Z" fill="currentColor" />
        </svg>
        <h2>Bring your own agent</h2>
        <p>Use your Codex or Claude Code subscription, or connect another agent with a <a href={repo + "/blob/HEAD/docs/builder-presets.md"}>custom command</a>.</p>
      </div>
      <div>
        <svg viewBox="0 0 40 40" aria-hidden="true">
          <circle cx="9" cy="9" r="4" />
          <circle cx="9" cy="31" r="4" />
          <circle cx="31" cy="31" r="4" />
          <path d="M9 13v14m22 0V15a6 6 0 0 0-6-6h-6" />
          <path d="M23 4l-5 5 5 5z" fill="currentColor" />
        </svg>
        <h2>Works with GitHub</h2>
        <p>Browse open and merged PRs with your GitHub CLI login. Comment and approve on GitHub.</p>
      </div>
    </section>
  );
}

const preference = matchMedia("(prefers-color-scheme: dark)");
function subscribe(listener: () => void) {
  preference.addEventListener("change", listener);
  return () => preference.removeEventListener("change", listener);
}

export function Landing() {
  const systemDark = useSyncExternalStore(subscribe, () => preference.matches);
  const [override, setOverride] = useState<boolean>();
  const dark = override ?? systemDark;
  const [copy, setCopy] = useState("Copy commands");
  async function copyCommands() {
    try {
      await navigator.clipboard.writeText(install);
      setCopy("Copied");
      window.setTimeout(() => setCopy("Copy commands"), 2200);
    } catch {
      setCopy("Select the commands to copy manually");
    }
  }
  return <main className="landing" data-dark={dark}>
    <nav>
      <a className="wordmark" href="/">Lucid<span>Diff</span></a>
      <a href="#workflow">Workflow</a>
      <a href="#example">Diagrams</a>
      <a href="#themes">Themes</a>
      <a href={repo + "#readme"}>Docs</a>
      <a href={repo}>GitHub ↗</a>
      <button className="ld-mode" aria-label="Dark mode" aria-pressed={dark}
        onClick={() => setOverride(!dark)}>
        <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
          <circle cx="10" cy="10" r="8" stroke="currentColor" strokeWidth="1.6" fill="none"/>
          <path d="M10 2a8 8 0 0 1 0 16Z" fill="currentColor"/>
        </svg>
      </button>
    </nav>
    <header>
      <Branches />
      <Branches right />
      <h1>What changes<br/>if I merge this?</h1>
      <p>LucidDiff draws before-and-after diagrams for agent-written pull requests. Select a step to see the code behind it.</p>
      <div className="ld-actions">
        <a className="ld-primary" href="#install">
          <svg width="20" height="20" viewBox="0 0 20 20" stroke="currentColor" strokeWidth="1.8" fill="none"><path d="M10 1v12m-5-5 5 5 5-5M2 12v6h16v-6"/></svg>
          Install LucidDiff
        </a>
        <a className="ld-secondary" href="#example">
          <svg width="17" height="17" viewBox="0 0 18 18" fill="currentColor" aria-hidden="true"><path d="M4 2 16 9 4 16Z"/></svg>
          See example
        </a>
      </div>
    </header>
    <Workflow />
    <Preview dark={dark} />
    <section id="install">
      <div>
        <h2>Install LucidDiff</h2>
        <p>You’ll need Git and Node.js 22.13 or later.</p>
        <p>After installation, sign in to the <a href="https://cli.github.com/">GitHub CLI</a> with <code>gh auth login</code>. Run <code>luciddiff</code>, add a repository, and <a href={repo + "/blob/HEAD/docs/builder-presets.md"}>choose a builder</a>.</p>
        <p>Your provider may receive code, issue details, and review evidence during a build.</p>
        <p>To try the sample PRs without signing in, run <code>npm run demo</code> from the LucidDiff directory.</p>
        {isLoopbackHost(location.hostname) && <a href="/workspace">Open local workspace</a>}
      </div>
      <div className="ld-terminal">
        <div>Terminal <button onClick={copyCommands} aria-live="polite">{copy}</button></div>
        <pre><code>{install}</code></pre>
      </div>
    </section>
    <footer>
      <a className="wordmark" href="/">Lucid<span>Diff</span></a>
      <a href={repo + "/blob/HEAD/LICENSE"}>MIT license</a>
      <a href={repo}>GitHub ↗</a>
    </footer>
  </main>;
}
