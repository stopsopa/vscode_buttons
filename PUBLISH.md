# Publishing

**Normally nothing here is done by hand**: merging the release pull request publishes to GitHub release, Open VSX and
VS Code Marketplace, see [RELEASE.md](RELEASE.md). This file is the manual way and the background (accounts, tokens,
what the registries expect).

How to get the extension to other people. Three ways, from the least to the most ceremony. Nothing here is
done automatically: `xx publish` is the only command which sends anything out, and it asks before running.

| way                          | who can install it                         | account needed          |
| ---------------------------- | ------------------------------------------ | ----------------------- |
| A. `.vsix` file              | anybody you give the file to               | none                    |
| B. VS Code Marketplace       | everybody, from the Extensions view        | Microsoft / Azure DevOps |
| C. Open VSX                  | VSCodium, Cursor, Windsurf, Gitpod, Theia  | Eclipse / GitHub        |

## Before any of them

1. Working tree committed, `xx typecheck` and `xx test` green.
2. Version in `package.json` (`"version"`) raised. The Marketplace refuses a version it has already seen.
   `0.0.1` is the current one. Rule used in this repository: bump follows the commits since the last release
   (`feat!` / `BREAKING CHANGE` = major, `feat` = minor, `fix` / `perf` = patch).
3. Try exactly what will be shipped:

   ```sh
   xx package            # builds vscode-buttons.vsix
   xx "vsix install"     # installs that file into your VS Code
   ```

   then `Developer: Restart Extension Host` and click through [DEV.md](DEV.md).

4. Look what is inside of the package, only `dist/`, `media/`, `examples/`, `package.json`, `README.md`,
   `LICENSE` should be there (controlled by `.vscodeignore`):

   ```sh
   NODE_OPTIONS= npx vsce ls --no-dependencies
   ```

## A. Give somebody the `.vsix`

The release page of GitHub gets the `.vsix` automatically, see [RELEASE.md](RELEASE.md). By hand:

```sh
xx package
```

Send `vscode-buttons.vsix`. They install it with either:

- Extensions view -> `...` menu -> `Install from VSIX...`
- `code --install-extension vscode-buttons.vsix`

Good place to keep the file: a GitHub release of the repository
(`gh release create v0.0.1 vscode-buttons.vsix --title v0.0.1 --notes "..."`). No updates are delivered
this way, people have to install the next file themselves.

## B. VS Code Marketplace

### One time setup

1. **Publisher.** `package.json` says `"publisher": "stopsopa"`. That publisher has to exist and belong to you:
   https://marketplace.visualstudio.com/manage -> sign in with a Microsoft account -> `Create publisher`, ID `stopsopa`.
   If the ID is taken by somebody else, pick another one and change `"publisher"` in `package.json`
   (it is part of the extension id: `<publisher>.vscode-buttons`, also used by `xx "vsix uninstall"` in `xx.ts`).
2. **Personal Access Token.** https://dev.azure.com -> create an organization if you have none -> user settings
   (top right) -> `Personal access tokens` -> `New Token`:
   - Organization: **All accessible organizations** (a token of one organization is rejected with 401)
   - Scopes: `Custom defined` -> `Show all scopes` -> **Marketplace: Manage**
   - copy the token, it is shown once. It expires (max 1 year): publishing fails with 401 when it does
3. **Log in** (stores the token in the keychain of the system):

   ```sh
   NODE_OPTIONS= npx vsce login stopsopa
   ```

### What the Marketplace wants from `package.json`

Checked for this repository:

| field                         | state                                                                                   |
| ----------------------------- | --------------------------------------------------------------------------------------- |
| `name`, `publisher`, `version`, `engines.vscode` | present                                                              |
| `repository`                  | present, also makes relative links of `README.md` work on the Marketplace page          |
| `license` + `LICENSE` file    | present (MIT)                                                                           |
| `README.md`                   | present, it becomes the page of the extension                                           |
| `icon`                        | **missing.** Has to be a **PNG**, at least 128x128 (256x256 advised). svg is refused. The svg in `media/` is only the activity bar icon. Without `icon` the page shows a default placeholder, publishing still works |
| `CHANGELOG.md`                | missing, optional. When present it is shown as a tab on the page                        |
| `categories`, `keywords`      | present (`Other`; at most 30 keywords)                                                  |

To add the icon: put a PNG to `media/icon.png` and add `"icon": "media/icon.png"` to `package.json`.

Rules of the Marketplace for `README.md`: images only over `https`, no svg images (except trusted badge
providers). The current README has none.

Attribution: the activity bar icon is CC BY 4.0, the credit in `README.md` ("Credits") has to stay.

### Publish

```sh
xx publish
```

It asks for confirmation, builds the production bundle and runs `vsce publish --no-dependencies`, which uploads the
version written in `package.json`. To let vsce raise the version, commit and tag it in one go instead:

```sh
node esbuild.ts --production
NODE_OPTIONS= npx vsce publish patch --no-dependencies     # or minor / major / exact version like 1.2.0
```

After a few minutes of verification the extension is at
https://marketplace.visualstudio.com/items?itemName=stopsopa.vscode-buttons and installable from the Extensions view.
Status and statistics: https://marketplace.visualstudio.com/manage/publishers/stopsopa

Every next release: raise the version, `xx publish`. Users get it as a normal update.

Take a version back: `NODE_OPTIONS= npx vsce unpublish stopsopa.vscode-buttons` removes the whole extension
(with its statistics), so normally publish a fixed higher version instead.

## C. Open VSX (optional)

Forks of VS Code can not use Microsoft's Marketplace, they read https://open-vsx.org. The same `.vsix` goes there.

1. Account: https://open-vsx.org -> log in with GitHub, sign the Eclipse publisher agreement in the profile.
2. Token: profile -> `Access Tokens` -> generate.
3. Once: `npx ovsx create-namespace stopsopa -p <token>`
4. Every release:

   ```sh
   xx package
   npx ovsx publish vscode-buttons.vsix -p <token>
   ```

## What users should know

- The extension runs bash scripts and node modules the user configured (`command`, `script`, `when.module`): it does
  only what the config says, but the config is code. Worth one sentence on the Marketplace page.
- Scripts are executed with `/bin/bash`: macOS and Linux. On Windows `bash` has to be in `PATH` (Git Bash, WSL);
  this was never tested.
- Minimal VS Code: `engines.vscode` (`^1.90.0`).
