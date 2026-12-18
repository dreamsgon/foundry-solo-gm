/**
 * Chat log export as Markdown. The chat log's Export button (the floppy disk, GM only) saves a .md file: a heading for
 * the world and date, then each message with its speaker, time, whisper or roll mode, flavor, text and rolls. A client
 * setting switches back to Foundry's plain text export.
 *
 * The file is shared, word for word, by the ME5e and Delvebound modules. Whichever loads first adds the export.
 */

const KEY = Symbol.for("chatMarkdownExport.registered");

let MODULE_ID = "";
let PREFIX = "";
const L = (key, data) => data ? game.i18n.format(`${PREFIX}.ChatExport.${key}`, data) : game.i18n.localize(`${PREFIX}.ChatExport.${key}`);

/* -------------------------------------------- */
/*  HTML to Markdown                            */
/* -------------------------------------------- */

/** Parts of chat HTML that mean nothing in a text log. */
const SKIP = [
  "script", "style", "button", "input", "select", "textarea", "template", "[hidden]", ".hidden",
  ".dice-tooltip", ".dice-roll", ".card-buttons", ".chat-card-buttons", "menu", "[data-visibility=\"gm\"]"
].join(", ");

const BLOCK = new Set(["P", "DIV", "SECTION", "HEADER", "FOOTER", "ARTICLE", "ASIDE", "FIGURE", "FIGCAPTION", "DL", "DT", "DD",
  "FORM", "FIELDSET", "LEGEND", "DETAILS", "SUMMARY", "NAV", "MAIN"]);

const collapse = text => text.replace(/[ \t\r\n\f]+/g, " ");

/** Turn a piece of chat HTML into Markdown. */
export function htmlToMarkdown(html) {
  const root = document.createElement("div");
  root.innerHTML = String(html ?? "");
  return tidy(convert(root)).replaceAll(HARD_BREAK, "  ");
}

/** Stands in for a line break's two trailing spaces until the text is tidied. */
const HARD_BREAK = "\u0000BR";

function tidy(md) {
  return md
    .split("\n").map(l => l.replace(/[ \t]+$/g, "")).join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function convertChildren(node, ctx) {
  let out = "";
  for ( const child of node.childNodes ) out += convert(child, ctx);
  return out;
}

const wrap = (text, mark) => {
  const t = text.trim();
  if ( !t ) return text;
  const lead = text.match(/^\s*/)[0] ? " " : "";
  const trail = text.match(/\s*$/)[0] ? " " : "";
  return `${lead}${mark}${t}${mark}${trail}`;
};

function convert(node, ctx = { list: [] }) {
  if ( node.nodeType === 3 ) return ctx.pre ? node.textContent : collapse(node.textContent);
  if ( node.nodeType !== 1 ) return "";
  const el = node;
  if ( el.matches?.(SKIP) ) return "";
  const tag = el.tagName;
  switch ( tag ) {
    case "BR": return `${HARD_BREAK}\n`;
    case "HR": return "\n\n---\n\n";
    case "STRONG": case "B": return wrap(convertChildren(el, ctx), "**");
    case "EM": case "I": {
      // Font Awesome icons are <i> with no text.
      if ( !el.textContent.trim() ) return "";
      return wrap(convertChildren(el, ctx), "*");
    }
    case "S": case "DEL": case "STRIKE": return wrap(convertChildren(el, ctx), "~~");
    case "CODE": return ctx.pre ? el.textContent : `\`${el.textContent.trim()}\``;
    case "PRE": return `\n\n\`\`\`\n${convertChildren(el, { ...ctx, pre: true }).replace(/\n+$/, "")}\n\`\`\`\n\n`;
    case "H1": case "H2": case "H3": case "H4": case "H5": case "H6": {
      const text = collapse(convertChildren(el, ctx)).trim();
      return text ? `\n\n${"#".repeat(Math.min(6, Number(tag[1]) + 3))} ${text}\n\n` : "";
    }
    case "BLOCKQUOTE": {
      const inner = tidy(convertChildren(el, ctx));
      return inner ? `\n\n${inner.split("\n").map(l => `> ${l}`).join("\n")}\n\n` : "";
    }
    case "UL": case "OL": {
      const items = Array.from(el.children).filter(c => c.tagName === "LI");
      const depth = ctx.list.length;
      const lines = items.map((li, i) => {
        const bullet = tag === "OL" ? `${i + 1}.` : "-";
        const body = tidy(convertChildren(li, { ...ctx, list: [...ctx.list, tag] }));
        const pad = "  ".repeat(depth);
        return `${pad}${bullet} ${body.split("\n").join(`\n${pad}  `)}`;
      });
      return lines.length ? `\n${depth ? "" : "\n"}${lines.join("\n")}\n${depth ? "" : "\n"}` : "";
    }
    case "LI": return `\n- ${tidy(convertChildren(el, ctx))}\n`;
    case "A": {
      const text = collapse(convertChildren(el, ctx)).trim();
      if ( !text ) return "";
      // Inline rolls and links to documents read best as their text.
      if ( el.classList.contains("inline-roll") ) return ` \`${text}\` `;
      if ( el.classList.contains("content-link") || el.dataset.uuid ) return wrap(text, "**");
      const href = el.getAttribute("href");
      return (href && /^https?:/i.test(href)) ? `[${text}](${href})` : text;
    }
    case "IMG": {
      const src = el.getAttribute("src");
      if ( !src || el.closest(".message-header, .card-header") ) return "";
      return `![${el.getAttribute("alt") || el.getAttribute("title") || ""}](${src})`;
    }
    case "TABLE": return tableToMarkdown(el, ctx);
    default: {
      const inner = convertChildren(el, ctx);
      return BLOCK.has(tag) ? `\n\n${inner}\n\n` : inner;
    }
  }
}

function tableToMarkdown(table, ctx) {
  const rows = Array.from(table.querySelectorAll("tr"));
  if ( !rows.length ) return "";
  const cells = rows.map(r => Array.from(r.children).map(c => collapse(convertChildren(c, ctx)).trim().replace(/\|/g, "\\|")));
  const width = Math.max(...cells.map(r => r.length));
  const line = r => `| ${Array.from({ length: width }, (_, i) => r[i] ?? "").join(" | ")} |`;
  return `\n\n${line(cells[0])}\n| ${Array(width).fill("---").join(" | ")} |\n${cells.slice(1).map(line).join("\n")}\n\n`;
}

/* -------------------------------------------- */
/*  Messages                                    */
/* -------------------------------------------- */

const userNames = ids => (ids ?? []).map(id => game.users.get(id)?.name).filter(Boolean);

/** One roll as a line of Markdown. */
function rollLine(roll, hidden) {
  const flavor = roll.options?.flavor ? `${roll.options.flavor}: ` : "";
  if ( hidden ) return `- 🎲 ${flavor}\`${roll.formula}\` = **?**`;
  let result = "";
  try { result = roll.result && (String(roll.result) !== String(roll.total)) ? ` (${roll.result})` : ""; } catch(err) { result = ""; }
  const tags = [];
  if ( roll.isCritical ) tags.push(L("Critical"));
  if ( roll.isFumble ) tags.push(L("Fumble"));
  return `- 🎲 ${flavor}\`${roll.formula}\` = **${roll.total}**${result}${tags.length ? ` *${tags.join(", ")}*` : ""}`;
}

/** One chat message as Markdown. */
export function messageToMarkdown(message) {
  const time = new Date(message.timestamp);
  const when = Number.isFinite(time.getTime()) ? time.toLocaleTimeString(game.i18n.lang, { hour: "numeric", minute: "2-digit" }) : "";
  const speaker = message.alias || message.author?.name || L("Unknown");
  const lines = [`### ${speaker}${when ? ` · ${when}` : ""}`];

  const notes = [];
  const whisper = userNames(message.whisper);
  if ( message.blind ) notes.push(L("Blind"));
  else if ( whisper.length ) notes.push(L("Whisper", { names: whisper.join(", ") }));
  if ( notes.length ) lines.push(`*${notes.join(" · ")}*`);

  const visible = message.isContentVisible ?? true;
  const flavor = visible && message.flavor ? htmlToMarkdown(message.flavor) : "";
  if ( flavor ) lines.push(`*${flavor.replace(/\n+/g, " ")}*`);

  const content = visible ? htmlToMarkdown(message.content) : `*${L("Hidden")}*`;
  if ( content && (content !== flavor) ) lines.push(content);

  const rolls = message.rolls ?? [];
  if ( rolls.length ) lines.push(rolls.map(r => rollLine(r, !visible)).join("\n"));
  return lines.join("\n\n");
}

/** The whole chat log, as this user can see it, in Markdown. */
export function chatLogToMarkdown(messages = game.messages.contents) {
  const now = new Date();
  const header = [
    `# ${L("Title", { world: game.world?.title ?? "" })}`,
    `*${L("Exported", { date: now.toLocaleString(game.i18n.lang, { dateStyle: "long", timeStyle: "short" }) })}*`
  ].join("\n\n");
  const body = messages.filter(m => m.visible !== false).map(messageToMarkdown);
  return `${header}\n\n---\n\n${body.join("\n\n---\n\n")}\n`;
}

function exportMarkdown(collection) {
  const date = new Date().toISOString().slice(0, 10);
  const world = (game.world?.id ?? "world").replace(/[^a-z0-9-]+/gi, "-");
  foundry.utils.saveDataToFile(chatLogToMarkdown(collection.contents), "text/markdown", `chat-log-${world}-${date}.md`);
}

/* -------------------------------------------- */
/*  Registration                                */
/* -------------------------------------------- */

export function registerChatExport({ moduleId, prefix }) {
  MODULE_ID = moduleId;
  PREFIX = prefix;
  if ( globalThis[KEY] ) return;
  globalThis[KEY] = moduleId;

  game.settings.register(moduleId, "chatExportFormat", {
    name: `${prefix}.ChatExport.Setting.Name`,
    hint: `${prefix}.ChatExport.Setting.Hint`,
    scope: "client",
    config: true,
    type: String,
    choices: { markdown: `${prefix}.ChatExport.Setting.Markdown`, text: `${prefix}.ChatExport.Setting.Text` },
    default: "markdown"
  });

  Hooks.once("setup", () => {
    const Collection = CONFIG.ChatMessage?.collection ?? foundry.documents.collections.ChatMessages;
    const original = Collection.prototype.export;
    Collection.prototype.export = function(...args) {
      let format = "markdown";
      try { format = game.settings.get(moduleId, "chatExportFormat"); } catch(err) { /* default */ }
      if ( format === "text" ) return original.apply(this, args);
      try { return exportMarkdown(this); }
      catch(err) {
        console.error(`${moduleId} | Markdown chat export`, err);
        ui.notifications?.error(L("Failed"));
        return original.apply(this, args);
      }
    };
  });

  const module = game.modules.get(moduleId);
  if ( module ) module.api = Object.assign(module.api ?? {}, { chatLogToMarkdown, exportChatLog: () => exportMarkdown(game.messages) });
}
