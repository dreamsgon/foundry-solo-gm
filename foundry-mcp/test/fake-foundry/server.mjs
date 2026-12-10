// Serves a fake Foundry join page and game page under /game (like a routePrefix of "game").
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";

const JOIN = `<!doctype html><html><body><form id="join" onsubmit="return false">
<select name="userid"><option value=""></option><option value="u1">AI GM</option><option value="u2">Dreams</option><option value="u3" disabled>Nell</option></select>
<input type="password" name="password"><button type="submit" name="join">Join</button></form>
<div id="notifications"></div>
<script>document.querySelector('button[name=join]').onclick = () => {
  const ok = document.querySelector('[name=password]').value === 'secret';
  if (ok) location.href = '/game/game';
  else document.getElementById('notifications').innerHTML = '<div class="notification error">Incorrect password</div>';
};</script></body></html>`;
const GAME = `<!doctype html><html><body><script src="/game/fake-game.js"></script></body></html>`;

export function startFakeFoundry(port = 0) {
  return new Promise((ok) => {
    const srv = createServer(async (req, res) => {
      const path = req.url.split("?")[0];
      if (path === "/game/join") return res.writeHead(200, { "content-type": "text/html" }).end(JOIN);
      if (path === "/game/game") return res.writeHead(200, { "content-type": "text/html" }).end(GAME);
      if (path === "/game/fake-game.js") return res.writeHead(200, { "content-type": "text/javascript" }).end(await readFile(new URL("./game.js", import.meta.url)));
      if (path === "/map.png") return res.writeHead(200, { "content-type": "image/png" }).end(await readFile(new URL("../fixtures/map.png", import.meta.url)));
      res.writeHead(404).end();
    });
    srv.listen(port, "127.0.0.1", () => ok(srv));
  });
}
