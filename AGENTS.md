# Project workflows

When the user mentions the **self-improvement loop** or sends a game screenshot or explorer link for graphics feedback, follow [Graphics self-improvement loop](docs/graphics-self-improvement.md). Capture your own views when needed. You may make visual improvements on your own judgment and report them afterwards. Ask first only when a change would make the graphics worse somewhere or cost performance through heavy or unnecessary work.

# Module cache tag

Every relative import in `src/` and the `main.js` script and `style.css` link in `index.html` share one `?v=` cache tag, such as `?v=docs-1`. When you change any module, bump the tag everywhere at once so browsers fetch the new files together:

```sh
sed -i -E "s#\?v=docs-1'#?v=NEW-TAG'#g" src/*.js && sed -i -E 's#(main\.js|style\.css)\?v=[a-z0-9-]+#\1?v=NEW-TAG#' index.html
```

`test/module-urls.test.js` fails if the tags drift apart, which would otherwise make the browser load a module twice.
