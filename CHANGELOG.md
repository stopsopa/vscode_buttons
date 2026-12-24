# Changelog

## [1.0.0](https://github.com/stopsopa/vscode_buttons/compare/v0.0.1...v1.0.0) (2026-12-24)


### ⚠ BREAKING CHANGES

* **config:** when.exists is not supported anymore. Replace it with when.module pointing to an ES module whose default export async (projectRoot) => boolean does the check, e.g. fs.existsSync(path.join(projectRoot, "package.json")).
* **config:** local config file is now .vscode/vscode_buttons.yaml (was .vscode/buttons.yaml) and it replaces the global config instead of being merged by id. Rename the file and copy into it the global buttons the project still needs (or use "Migrate to local").

### Features

* **config:** local config replacing global one, condition module, ~/ in every path ([c79fdff](https://github.com/stopsopa/vscode_buttons/commit/c79fdff95b60e15d2c3bf3783a4d47575d4958aa))
* **config:** remove when.exists, when.module is the only condition ([e9b83e9](https://github.com/stopsopa/vscode_buttons/commit/e9b83e91e2be6089e9da324f44874023645c1144))
* **editor:** add color picker to the color field ([e316458](https://github.com/stopsopa/vscode_buttons/commit/e316458a3ccd2f545e7f756e677895e551270c26))
* **editor:** make buttons editor easy to find, add "Add button..." command ([6d7cce7](https://github.com/stopsopa/vscode_buttons/commit/6d7cce708bc19a436b755641f8f14ebf3052582d))
* **editor:** path of the config in the corner is a button opening that file ([bd046b1](https://github.com/stopsopa/vscode_buttons/commit/bd046b17d2ddf149a290d99a54b22a2d83805fe9))
* **editor:** say under each field which places it affects ([2e9dd10](https://github.com/stopsopa/vscode_buttons/commit/2e9dd10ac8e91912fee2b1e88804cf658e9760c6))
* **editor:** warn under icon and color fields about status bar limits of VS Code ([11c3130](https://github.com/stopsopa/vscode_buttons/commit/11c31303219486aa9192c382898167c024fa1114))
* **extension:** add vscode-buttons extension with yaml config, builtin editor and xx menu ([f87f0b0](https://github.com/stopsopa/vscode_buttons/commit/f87f0b00fc5f9daf3f90725ff1056a1c2a204fed))
* **extension:** offer "Restart extensions" when own bundle was rebuilt ([fdf8a4f](https://github.com/stopsopa/vscode_buttons/commit/fdf8a4fe1e1ac3f72f9581f151277cbfaf3469c9))
* **icons:** one svg is enough, recolor it automatically for light and dark themes ([c5d0955](https://github.com/stopsopa/vscode_buttons/commit/c5d09551df89526c419cece25c9ba5e3acaa5b55))
* **icon:** use streamline-ultimate command-button-keyboard as extension icon ([f61aa99](https://github.com/stopsopa/vscode_buttons/commit/f61aa99baf8eab7cfb0a13341fdef58800c924f3))
* **runner:** themed quick pick confirmation instead of native modal dialog ([0e03ae0](https://github.com/stopsopa/vscode_buttons/commit/0e03ae06f82c969d2aba9dac8bcb2d0e29dc3def))


### Bug Fixes

* **statusbar:** make position.align and position.priority changes take effect ([20f9412](https://github.com/stopsopa/vscode_buttons/commit/20f941209e1baa8debbf7f0bd13f4cc3b0f42997))
* **xx:** find VS Code cli outside of /Applications ([5ae9321](https://github.com/stopsopa/vscode_buttons/commit/5ae932147ac0ef59908bf6ca767880928d114ba2))
* **xx:** vsix uninstall does not fail when the extension is not installed ([cb526d5](https://github.com/stopsopa/vscode_buttons/commit/cb526d59ebb6977b04bc7ef9fdfc7a064abb5c99))
* **xx:** vsix uninstall reminds that opened windows need reload ([bdfd981](https://github.com/stopsopa/vscode_buttons/commit/bdfd9814e1f764385666d998213d5a0aaf5c0434))
