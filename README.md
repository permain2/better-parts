# Better Parts

Interface components your coding agent can actually use.

23 React components for product interfaces, free under the MIT license, with an MCP server so your agent can find, read and check them.

```sh
npx https://betterparts.dev/cli.tgz init
npx https://betterparts.dev/cli.tgz add kpi-strip
```

React 19 and Tailwind CSS v4. Token names follow the shadcn/ui convention, so `init` keeps the theme you have and adds what is missing.

## Give it to your agent

```json
{ "mcpServers": { "betterparts": { "command": "npx", "args": ["-y", "https://betterparts.dev/mcp.tgz"] } } }
```

## Components

| Name | What it does |
| --- | --- |
| [`kpi-strip`](packages/registry/src/components/kpi-strip.tsx) | Two to six headline metrics in one hairline-divided strip, with inline deltas and a period switch. |
| [`source-freshness`](packages/registry/src/components/source-freshness.tsx) | One line that says how current the data is. Opens to per-source sync times and refresh buttons. |
| [`command-palette`](packages/registry/src/components/command-palette.tsx) | Cmd+K search with fuzzy matching, groups, shortcuts and full keyboard control, built on the native dialog. |
| [`status-picker`](packages/registry/src/components/status-picker.tsx) | A compact pill or icon that opens a listbox. Number keys pick instantly, letters jump. |
| [`selection-toolbar`](packages/registry/src/components/selection-toolbar.tsx) | Select words and a small bar appears above them for bold, italic, underline, code and links. It shows when only part of the selection has a style. |
| [`shortcut-hints`](packages/registry/src/components/shortcut-hints.tsx) | Hold Command or Control and every button on the page shows the shortcut that presses it. Add Shift and the badges narrow. |
| [`mention-picker`](packages/registry/src/components/mention-picker.tsx) | Type @ in running text to mention a person, team or file. Each row says who will be alerted before you pick. |
| [`action-panel`](packages/registry/src/components/action-panel.tsx) | Every action for the selected row behind Cmd+K, each with working keys. Pick one by hand and it shows the keys to use next time. |
| [`slash-menu`](packages/registry/src/components/slash-menu.tsx) | A text field that opens a menu of blocks at the caret. Type to filter, press Enter to insert, and see which alias matched. |
| [`presence-cursors`](packages/registry/src/components/presence-cursors.tsx) | Shows who is here and where they point. Names fade near your own pointer and while you type, and the pointers stay. |
| [`deploy-timeline`](packages/registry/src/components/deploy-timeline.tsx) | Stages with live timers and expandable logs. Failed stages open themselves. |
| [`code-tabs`](packages/registry/src/components/code-tabs.tsx) | npm, pnpm, bun and yarn in one box. The choice is remembered and synced across the page. |
| [`bento-grid`](packages/registry/src/components/bento-grid.tsx) | Asymmetric six-column grid whose hairlines light up near the pointer. |
| [`scrub-field`](packages/registry/src/components/scrub-field.tsx) | Change a number by dragging its label, with fine and coarse steps and sums you can type. The answer shows before you commit. |
| [`sign-in-card`](packages/registry/src/components/sign-in-card.tsx) | Email link and passkey in one card, with inline errors and a resend timer. |
| [`toast-stack`](packages/registry/src/components/toast-stack.tsx) | Stacks quietly, opens on hover, pauses while read. Undo, promise tracking and swipe to dismiss. |
| [`slide-over`](packages/registry/src/components/slide-over.tsx) | A side panel on desktop and a bottom sheet on phones, with native focus handling. |
| [`sparkline-card`](packages/registry/src/components/sparkline-card.tsx) | One metric with its history. Hover, drag or use the arrow keys to read any day. |
| [`danger-confirm`](packages/registry/src/components/danger-confirm.tsx) | Destructive settings with a typed confirmation, plain consequences and errors that keep the dialog open. |
| [`reaction-bar`](packages/registry/src/components/reaction-bar.tsx) | Add, count and take back reactions in a row that never changes height. A second click undoes the first. |
| [`wheel-picker`](packages/registry/src/components/wheel-picker.tsx) | Pick a time or an amount on a wheel that snaps, by touch, scroll or arrow keys. Tap the centre row to type. |
| [`price-histogram`](packages/registry/src/components/price-histogram.tsx) | A price range set on the prices it filters, with a live count and the smallest stretch that adds more results. |
| [`status-island`](packages/registry/src/components/status-island.tsx) | One pill that grows to show a running task or a choice, waits while people type, then shrinks out of the way. |

## What is here

- `packages/registry/src`: the components, one example each, and the design tokens
- `packages/mcp-server`: the MCP server
- `packages/cli`: the command line tool

`pnpm install && pnpm build` writes both npm packages to `dist-npm/`.

There are also 23 Pro parts and 4 page templates. They are not in this repository. The MCP server and the CLI fetch them with a key in `BETTERPARTS_LICENSE_KEY`. See https://betterparts.dev/pricing
