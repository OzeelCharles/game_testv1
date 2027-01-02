// Petit serveur statique local, sans dépendance : node server.mjs [port] [--jouer]
// --jouer : ouvre aussi le jeu dans Chrome (ou Edge) sur la carte graphique dédiée, avec un profil à part.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { spawn } from 'node:child_process'; import { fileURLToPath } from 'node:url';
const root = path.dirname(fileURLToPath(import.meta.url)), args = process.argv.slice(2), play = args.includes('--jouer'), first = +args.find(a => /^\d+$/.test(a)) || 8080;
const T = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.gltf': 'model/gltf+json', '.jpg': 'image/jpeg', '.png': 'image/png', '.avif': 'image/avif' };
const server = http.createServer((q, r) => {
  r.setHeader('X-Jeu', 'raspoutitsa');
  let p; try { p = path.normalize(path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname))); } catch { r.writeHead(400).end(); return; }
  if (p !== root && !p.startsWith(root + path.sep) || p.includes(`${path.sep}.git`)) { r.writeHead(403).end(); return; } if (p.endsWith(path.sep) || p === root) p = path.join(p, 'index.html');
  fs.stat(p, (e, s) => { if (e || !s.isFile()) { r.writeHead(404).end('introuvable'); return; } r.writeHead(200, { 'Content-Type': T[path.extname(p)] || 'application/octet-stream', 'Content-Length': s.size, 'Cache-Control': 'no-cache' }); fs.createReadStream(p).pipe(r); });
});

/**
 * Sur un portable, Chrome choisit souvent la puce intégrée : on le lui interdit par un drapeau.
 * Le drapeau est ignoré si Chrome tourne déjà avec le même profil, d'où un profil réservé au jeu.
 */
function launch(url) {
  const E = process.env, dirs = [E.ProgramFiles, E['ProgramFiles(x86)'], E.LOCALAPPDATA].filter(Boolean);
  const exe = ['Google/Chrome/Application/chrome.exe', 'Microsoft/Edge/Application/msedge.exe'].flatMap(n => dirs.map(d => path.join(d, n))).find(f => fs.existsSync(f));
  if (!exe) { console.log('Chrome et Edge sont introuvables : ouverture du navigateur par défaut.'); spawn('cmd', ['/c', 'start', '', url], { stdio: 'ignore', detached: true }).unref(); return; }
  const profile = path.join(E.LOCALAPPDATA || root, 'Raspoutitsa', path.basename(exe, '.exe'));
  spawn(exe, ['--force_high_performance_gpu', `--user-data-dir=${profile}`, `--app=${url}`, '--start-maximized', '--no-first-run', '--no-default-browser-check'], { stdio: 'ignore', detached: true }).unref();
}

/** Le jeu tourne-t-il déjà sur ce port ? */
const ours = port => new Promise(ok => { const q = http.get({ host: '127.0.0.1', port, timeout: 1500 }, r => { r.resume(); ok(r.headers['x-jeu'] === 'raspoutitsa'); }); q.on('error', () => ok(false)); q.on('timeout', () => { q.destroy(); ok(false); }); });
let port = first;
server.on('error', async e => {
  if (e.code !== 'EADDRINUSE' || !play) { console.error(e.code === 'EADDRINUSE' ? `Le port ${port} est déjà utilisé.` : e.message); process.exit(1); }
  if (await ours(port)) { console.log('Le jeu est déjà lancé : ouverture de sa page.'); launch(`http://localhost:${port}`); return; }
  if (++port > first + 20) { console.error('Aucun port libre.'); process.exit(1); } server.listen(port, '127.0.0.1');
});
server.on('listening', () => { const url = `http://localhost:${port}`; console.log(`Raspoutitsa : ${url}`); if (play) { console.log('Laissez cette fenêtre ouverte pendant la partie.'); launch(url); } });
server.listen(port, '127.0.0.1');
