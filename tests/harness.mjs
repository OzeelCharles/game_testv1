// Lance le jeu dans Chrome (GPU réel) pour les tests. Nécessite : npm install
import { chromium } from 'playwright-core'; import { spawn } from 'node:child_process'; import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('..', import.meta.url));
export async function open(port, { w = 1600, h = 900, quality = 'high', vsync = false, set = {} } = {}) {
  const server = spawn(process.execPath, [root + 'server.mjs', String(port)], { stdio: 'ignore' }); await new Promise(r => setTimeout(r, 400));
  const args = ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', ...(process.env.RASP_INTEL ? ['--force_low_power_gpu'] : ['--force_high_performance_gpu'])]; // RASP_INTEL=1 : puce intégrée
  if (!vsync) args.push('--disable-frame-rate-limit', '--disable-gpu-vsync');
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args }), page = await browser.newPage({ viewport: { width: w, height: h } }), errors = [];
  page.on('crash', () => errors.push('onglet planté')); page.on('pageerror', e => errors.push(e.stack || e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.addInitScript(q => { try { localStorage.setItem('rasp.settings', JSON.stringify(q)); } catch { /* ignoré */ } }, { quality, ...(process.env.RASP_SIZE ? { size: +process.env.RASP_SIZE } : {}), ...(process.env.RASP_METEO ? { weather: process.env.RASP_METEO } : {}), ...set }); // RASP_SIZE=32, RASP_METEO=pluie
  const close = async () => { await browser.close(); server.kill(); };
  try { await page.goto(`http://localhost:${port}/`); await page.waitForFunction(() => window.RASP?.ready, null, { timeout: 60000 }); } catch (e) { console.error(errors.join('\n')); await close(); throw e; }
  return { page, errors, close };
}
