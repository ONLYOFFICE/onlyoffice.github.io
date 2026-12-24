# AGENTS.md

This repository is the ONLYOFFICE plugin marketplace, published as `onlyoffice.github.io`.

## Layout

- `sdkjs-plugins/content/<name>/` - one folder per plugin: `config.json`, `index.html`, its scripts, `CHANGELOG.md`, `translations/`, `resources/`.
- `sdkjs-plugins/v1/` - the plugin runtime (`plugins.js`, `plugins-ui.js`, styles). Plugins load it from `https://onlyoffice.github.io/sdkjs-plugins/v1/`, so a change here reaches every one of them.
- `store/` - the Plugin Manager. `store/config.json` lists the plugins it shows.
- `packer/pack.py` - packs each plugin into a `.plugin` archive for the release that the `pack-plugins` workflow publishes.

## Working on a plugin

Before building, fixing, reviewing or adding a plugin - one finished in another repository included - read the skill [`.agents/skills/doceditor-plugins/SKILL.md`](.agents/skills/doceditor-plugins/SKILL.md) and the references it points to. Then check the plugin:

```sh
node .agents/skills/doceditor-plugins/scripts/validate-plugin.mjs sdkjs-plugins/content/<name>
```

- Keep a change inside the plugin it is about. Every plugin in `content/` has its own maintainer; findings in plugins you were not asked about go to the person who asked, not into the diff.
- A release of a plugin raises `version` in its `config.json` and adds an entry to its `CHANGELOG.md`; the Plugin Manager's updates depend on both.
- A plugin's folder name does not contain `onlyoffice`: it would pass for an official plugin.
- A new plugin is also added to `store/config.json`.
- Third-party code in a plugin brings its license into the plugin's `licenses/` folder and a line in its `3rd-Party.txt`.

## The skill

`.agents/skills/doceditor-plugins` is the skill's source: change it here, next to the plugins it describes. The `onlyoffice-devtools` agent plugin (agent-skills repository) carries a copy. After a change to the validator, run its self-test:

```sh
node .agents/skills/doceditor-plugins/scripts/test-validator.mjs
```
