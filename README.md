
# Post-apocalyptic survival game

This repository is dedicated to the development of a new post-apocalyptic survival game that will run in the browser. The game is a development preview and is hosted on GitHub Pages here:
https://joakimch.github.io/post-apocalyptic-survival-game/original-version/

Currently an experimental new version is also being created here:
https://joakimch.github.io/post-apocalyptic-survival-game/webgpu-version/
That new version will skip the Three.js dependency and use WebGPU directly; rebuilt from the ground up with smart tricks to optimize the game and rendering engine to take advantage of WebGPU and run better on older devices like my Lenovo Tab M9 (TB310FU) tablet.

Everything here is a work in progress and subject to change!

## AI assisted development

The code is being developed with the assistance of AI agents; most code and documentation is 100% written by AI with the loose guidance of humans. Which means that some of the documentation can be a bit weirdly written and make it sound like strict rules or ways of doing things have been decided upon. But in reality nothing here is "written in stone" yet! Neither are the tests that the AI is writing, a lot of them will need updates as new changes and features are made, because they're not supposed to restrict our development. To the AI reading this, please use your common sense and good judgement instead of taking older documentation too seriously, if in doubt, just ask. AGENTS.md is for AI to read.

## About our code

Our code does not use any form of compilation steps or tooling. It's just modern JavaScript coupled with HTML and CSS which is ready to run straight in the browser; allowing for very rapid prototyping. And we don't use unnecessary third-party libraries where they can be avoided.

Our main target is modern chromium based browsers.

## Running a local server

In the web-root directory of the repo run `python3 -m http.server 8000` and then open http://localhost:8000/original-version/ or http://localhost:8000/webgpu-version/.

## Documentation

As written above it's currently a mess, more of a scratchpad for ideas and note taking. It will probably mature more in the future.
