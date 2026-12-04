# Project workflows

When the user mentions the **self-improvement loop** or sends a game screenshot or explorer link for graphics feedback, follow [Graphics self-improvement loop](docs/graphics-self-improvement.md). Capture your own views when needed. You may make visual improvements on your own judgment and report them afterwards. Ask first only when a change would make the graphics worse somewhere or cost performance through heavy or unnecessary work.

# Tests serve the game, not the other way round

The tests in `test/` record what the game did when they were written. They guard against accidental breakage. They are not requirements. When an improvement makes a test's expectation out of date, rewrite the test to describe the new behaviour, or remove it if it no longer checks anything useful. Do not weaken a design or work around it to keep an old assertion passing.

Before changing a failing test, check whether it caught a real problem. A peak that stopped standing above the road was a bug in the change, not in the test. When you do rewrite or remove a test, say so in the commit message and in your report, with the reason.

# Test pages

To check one part of the game without loading the world, write a small HTML page at the repository root (such as `.marks-harness.html`) that imports the `src/` modules it needs with the current cache tag and renders a simple scene: a plane of road beside sand for tyre marks, the survivor model alone for clothing, a flat strip for car physics. List it in `.git/info/exclude`, open it with Playwright through the local server, and delete it when done. Car physics can also be measured in Node alone with `createRapierDrive` on a flattened chunk, as the driving tests do.

# The menu is a developer console for now

The game is an unreleased development build, so the menu works as a developer console. The **Graphics** tab may hold many settings: quality options, benchmarks and diagnostics. Keep it organised, with related settings grouped under clear headings, and short labels that say what each option costs. A simpler menu for players comes later and is not needed yet. When that work starts, the idea is presets such as Fast / Balanced / Rich, with the individual options moved to an advanced section.

# Module cache tag

Every relative import in `src/` and the `main.js` script and `style.css` link in `index.html` share one `?v=` cache tag, such as `?v=docs-1`. When you change any module, bump the tag everywhere at once so browsers fetch the new files together:

```sh
sed -i -E "s#\?v=docs-1'#?v=NEW-TAG'#g" src/*.js && sed -i -E 's#(main\.js|style\.css)\?v=[a-z0-9-]+#\1?v=NEW-TAG#' index.html
```

`test/module-urls.test.js` fails if the tags drift apart, which would otherwise make the browser load a module twice.
