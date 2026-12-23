# Coding Agents UI

A custom interface for running coding agents such as Claude Code and Codex. It is an unofficial, personal version of the **T3 Code 0.1.17** interface.

> **Unofficial.** This project is not affiliated with, endorsed by, or maintained by T3 Tools, Inc. For the official app, go to [t3.codes](https://t3.codes) or [pingdotgg/t3code](https://github.com/pingdotgg/t3code).

![The interface with the Vivien theme. The sidebar shows a chat with three sub-chats and a color for each project. The conversation shows a blue line for a message sent to a sub-chat.](./docs/images/screenshot.png)

_The interface with the Vivien theme. The projects and chats are made up for the picture._

It only changes the interface. You keep the official desktop app, load this build into it, and can switch back at any time.

## What is different

### Sub-chat tree

- Chats that an agent starts appear under their parent in the sidebar, with connecting lines. You can fold a family, or drag it as one block.
- An arrow turns from gray to blue for three seconds when two chats of a family exchange a message.
- When an agent sends a message to another chat, the conversation shows a blue line. Click it to open the message in the other chat.
- `Ctrl+Shift+U` opens a sub-chat of the current chat. Its agent is told who its parent and siblings are.

### Project colors

Each project gets its own icon color, and every chat of that project uses it. Colors are given out oldest project first, so adding a project does not change the others. A color you pick yourself always wins.

### Vivien theme

[`themes/vivien.json`](./themes/vivien.json) is a dark theme with a blue accent. It also adjusts the layout:

- one-line drafts and pinned chats
- tighter spacing between prompts and answers
- browser tabs and address bar in the style of Chrome
- a clearer selected row in the command menus
- a white Stop button
- a disk gauge that turns red at 3 GB free or less
- no Pull requests and Issues links in the sidebar footer, and no Settle button on chat rows

The theme is separate from the build. You can use it in the official app without compiling anything.

## Before you start

- **Use the matching app version.** Check **About T3 Code**: this build is made for 0.1.17. Another version may break, because the app and the interface have to match.
- **Only load code you trust.** A custom frontend runs with your desktop permissions. It can read your conversations and run commands. Read the code before you use it.
- You need [Git](https://git-scm.com) and [Node.js](https://nodejs.org) 22.18 or later in the 22 line, 24.11 or later in the 24 line, or 26 and later.

## Build

```sh
git clone -c core.longpaths=true https://github.com/VivienP/coding-agents-ui.git
cd coding-agents-ui
npx -y pnpm@12.26.0 install --frozen-lockfile --filter "@t3tools/web..."
npx -y pnpm@12.26.0 --filter @t3tools/web exec vp build
```

The result is in `apps/web/dist`. It takes about 300 MB, on top of the dependencies.

## Load it

1. In the T3 Code desktop app, open **View → Use Custom Frontend…**. On Windows and Linux, press **Alt** to show the menu.
2. Choose **Browse…** and select the `apps/web/dist` folder, or paste its full path.
3. Choose **Trust and Use**. The window reloads.

To add the theme, open **Settings → Appearance → Add theme** and choose `themes/vivien.json`.

To go back to the official interface, choose **View → Restore Bundled Frontend**. The app owns this menu, so it works even if the custom interface does not load.

## Known limits

- The `Ctrl+Shift+U` shortcut cannot be changed in the settings.
- A sub-chat works in the same folder as its parent.
- The tree does not show when the sidebar lists chats inside project folders.
- Links for sub-chats opened with the shortcut are stored on the device where you opened them.
- Project colors get closer to each other from the 7th project, and repeat from the 12th.
- Built and tested on Windows only.

## What was left out

This repository holds what the web interface needs, not the whole of T3 Code. The mobile, marketing and docs apps, the user manual, the vendored reference repositories and the GitHub workflows are not here, so scripts that depend on them do not work. The T3 logos and icons are replaced, as the [trademark policy](./TRADEMARK.md) asks. The first commit is T3 Code 0.1.17 without those parts, and the later commits are the changes.

## Credits and license

- **T3 Code** is made by [T3 Tools, Inc.](https://github.com/pingdotgg/t3code) and its contributors. This repository starts from tag `v0.1.17`, commit [`7d83e0ca`](https://github.com/pingdotgg/t3code/commit/7d83e0cad934e53da313b1e4e410695d9706669d).
- **The Vivien theme** builds on the Claude Code theme from [Melvynx/t3code-custom](https://github.com/Melvynx/t3code-custom), also under the MIT License.

The source code is under the [MIT License](./LICENSE), Copyright (c) 2026 T3 Tools Inc. Notices for bundled packages are in [`third-party-licenses`](./third-party-licenses). The license does not cover the T3 Code name, logos or other branding.
