# Foundry GM MCP server

An [MCP](https://modelcontextprotocol.io) server that lets an AI GM (Claude, or any MCP client) run a Foundry VTT game directly: read new play-by-post posts, reply in chat or in journal threads, upload maps as scenes, place and move tokens, read actors and roll dice. Part of the Dungeon Turn solo-play kit, next to the Foundry modules in this repository.

Built for Foundry v14 (scene levels), with fallbacks for v13. It uses only Foundry's core API, so it works with any game system (dnd5e, PF2e, the ME5e, Delvebound and Wands & Wizards layers) and needs **no module installed in the world**.

## How it works

Foundry has no server-side API: everything goes through a logged-in client. So this server keeps its own **headless GM client**: a hidden Chromium that joins the world as a dedicated Foundry user (for example "AI GM") and runs the tools there. Nobody's browser has to be open, and the AI GM shows up in the player list like any other user.

```
Claude (Desktop / Code / claude.ai)  ──MCP──▶  foundry-mcp  ──headless browser──▶  Foundry world (/game)
```

The "already read" marker for play-by-post is kept in the world itself, as a flag on the AI GM's Foundry user. When another AI (or another chat) takes over GMing and logs in as the same user, it starts from exactly where the last one stopped.

## Tools

| Tool | What it does |
| --- | --- |
| `foundry_status` | World, system, users and who is online, active scene, pause, unread post count. Call first. |
| `foundry_get_new_posts` | Chat messages and changed journal pages since the AI GM last read (`markRead` moves the marker). |
| `foundry_wait_for_posts` | Waits up to N seconds for a player to post, then returns it. For live play. |
| `foundry_mark_read` | Moves the read marker without fetching. |
| `foundry_read_chat` | Recent chat history, read or not. |
| `foundry_post` | Posts to chat as the GM, a narrator, an actor or a token: in-character, OOC, emote, whisper, or a reply that quotes a player's post. Markdown. |
| `foundry_list_journals` / `foundry_read_journal` | Journal entries and their pages as plain text (play-by-post threads, handouts, notes). |
| `foundry_write_journal` | Appends a reply to a journal thread, replaces a page or adds one; creates the journal if needed. |
| `foundry_upload_map` | Uploads an image or webm (from a local path, a URL or base64) and makes a scene sized to it, with the grid given as pixels per square or squares across. Can activate it. |
| `foundry_upload_file` | Uploads token art, handouts, audio or PDFs and returns the Foundry path. |
| `foundry_list_scenes` / `foundry_get_scene` / `foundry_set_scene` | Scenes, their tokens by grid square, levels, notes; activate, rename, fix the grid. |
| `foundry_place_token` / `foundry_move_token` / `foundry_remove_token` | Tokens by grid square (col, row from the top-left), hidden or shown. |
| `foundry_list_actors` / `foundry_get_actor` | PCs and NPCs: HP, AC, level, abilities, conditions, effects, items. |
| `foundry_roll` | Foundry's own dice, public, GM-only, blind or self. |
| `foundry_table` | Pause or unpause, advance the world clock. |
| `foundry_run_script` | Off by default. Runs JavaScript in the GM client, for anything else, such as the `SoloDM` helpers. Turn on with `FOUNDRY_ALLOW_SCRIPTS=true`. |

## Setup

### 1. In Foundry: a user for the AI GM

In the world, open **User Management**, add a user named `AI GM` (any name works), give it the **Gamemaster** role (or Assistant GM) and a password. A Foundry user can only be logged in once, so the AI needs its own user and does not share yours.

### 2a. Run it on your computer (Claude Desktop or Claude Code)

Needs Node.js 20.12 or later.

```sh
git clone https://github.com/dreamsgon/foundry-solo-gm.git
cd foundry-solo-gm/foundry-mcp
npm install
npm run install-browser      # downloads Chromium for Playwright (skip if you set FOUNDRY_BROWSER_CHANNEL=chrome)
```

**Claude Desktop**: Settings → Developer → Edit Config, and add:

```json
{
  "mcpServers": {
    "foundry": {
      "command": "node",
      "args": ["/full/path/to/foundry-solo-gm/foundry-mcp/src/index.mjs"],
      "env": {
        "FOUNDRY_URL": "https://enigma.dreamsgon.com/game",
        "FOUNDRY_USER": "AI GM",
        "FOUNDRY_PASSWORD": "the AI GM user's password"
      }
    }
  }
}
```

**Claude Code**:

```sh
claude mcp add foundry -e FOUNDRY_URL=https://enigma.dreamsgon.com/game -e FOUNDRY_USER="AI GM" -e FOUNDRY_PASSWORD=... -- node /full/path/to/foundry-mcp/src/index.mjs
```

Instead of `env`, the settings can go in a `.env` file in this folder (copy `.env.example`). It is git-ignored.

### 2b. Or run it on the Foundry server, for several AIs

On the VPS, run it in HTTP mode behind your HTTPS reverse proxy, and connect any MCP client to it (for example as a custom connector in claude.ai):

```sh
MCP_TRANSPORT=http MCP_TOKEN=$(openssl rand -hex 32) MCP_PORT=8765 \
FOUNDRY_URL=https://enigma.dreamsgon.com/game FOUNDRY_USER="AI GM" FOUNDRY_PASSWORD=... \
node src/index.mjs
```

It listens on `127.0.0.1:8765/mcp` and every request needs `Authorization: Bearer <MCP_TOKEN>`. Put it behind the same proxy as Foundry (for example `https://enigma.dreamsgon.com/mcp` → `127.0.0.1:8765`), and keep the token secret: anyone with it can act as the GM. On a Linux server without a desktop, `npx playwright-core install --with-deps chromium` installs the browser and its libraries.

## Settings

| Variable | Default | Meaning |
| --- | --- | --- |
| `FOUNDRY_URL` | (required) | The address you open Foundry at, with its route prefix, e.g. `https://enigma.dreamsgon.com/game`. A pasted `/join` or `/game` page is trimmed off. |
| `FOUNDRY_USER` / `FOUNDRY_PASSWORD` | (required) | The AI GM's Foundry user. |
| `FOUNDRY_PBP_FOLDER` | all journals | Only journals in this folder count as play-by-post for new-post checks. |
| `FOUNDRY_MAP_DIR` | `worlds/<world>/maps` | Where uploaded maps are stored in Foundry's data. |
| `FOUNDRY_UPLOAD_DIRS` | anywhere | Comma-separated local folders that `file` uploads may read from. |
| `FOUNDRY_ALLOW_SCRIPTS` | `false` | Adds `foundry_run_script`. |
| `FOUNDRY_BROWSER_CHANNEL` / `FOUNDRY_BROWSER_PATH` | Playwright's Chromium | Use installed Chrome (`chrome`) or a given browser binary. Falls back to Chrome if Chromium is not installed. |
| `FOUNDRY_HEADLESS` | `true` | `false` shows the GM client's window, for watching what it does. |
| `FOUNDRY_NO_CANVAS` | `true` | Turns on Foundry's "Disable Game Canvas" in the headless client, so it does not draw maps. |
| `FOUNDRY_TIMEOUT_MS` / `FOUNDRY_READY_TIMEOUT_MS` | 30000 / 120000 | Page and world-load timeouts. |
| `MCP_TRANSPORT` | `stdio` | `http` for the network mode, with `MCP_TOKEN`, `MCP_HOST`, `MCP_PORT`, `MCP_PATH`. |

## A play-by-post turn

1. `foundry_get_new_posts` → what the players wrote since last time (chat and journal threads).
2. Roll what needs rolling with `foundry_roll`, so the dice are in Foundry for everyone to see.
3. Reply with `foundry_post` (`as` an NPC, `replyTo` a player's post) or `foundry_write_journal` for a journal thread.
4. `foundry_mark_read` (or `markRead` on step 1) so the next AI starts after this.

## Status and limits

Version 0.1.0 has **not been run against a live Foundry world yet**. It was checked against the Foundry v14 API documentation, and `npm test` runs the real server, headless browser and every tool against a stand-in Foundry (`test/fake-foundry`), but the first session on the real world will likely need small fixes. Things to know:

- Uploaded maps go on the scene's first level (v14) or its background (v13). Scene thumbnails are made by Foundry the first time a GM views the scene.
- Token positions are grid squares from the top-left of the map; gridless and hex scenes work but positions are approximate there.
- If the world is not launched (Foundry on its setup screen), every tool says so; launching worlds is left to you.

## Developing

```sh
npm test      # end-to-end tests against the stand-in Foundry; needs a Playwright Chromium
```

`src/page-api.js` is the code that runs inside Foundry, `src/tools.mjs` the MCP tools, `src/foundry-client.mjs` the headless login.
