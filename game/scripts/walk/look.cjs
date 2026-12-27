// Rides one map flat out into a turn and takes a picture: node scripts/walk/look.cjs <map> <low|medium|high|ultra>
// Prints speed, draw calls, triangles and any error. Run `npm run host-kit` first.
const { chromium } = require('playwright');
const { resolve } = require('node:path');
(async () => {
  const [map = 'pine-ridge', quality = 'high'] = process.argv.slice(2);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 900, height: 560 } });
  const bad = [];
  page.on('pageerror', (e) => bad.push(e.message));
  page.on('console', (c) => c.type() === 'error' && bad.push(c.text().slice(0, 160)));
  await page.addInitScript(() => {
    const pad = { index: 0, id: 'Xbox Wireless Controller (STANDARD GAMEPAD)', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 18 }, () => ({ value: 0, pressed: false })) };
    window.pad = pad;
    navigator.getGamepads = () => [pad, null, null, null];
  });
  await page.goto('file://' + resolve(__dirname, '../../dist/host/motox.html'));
  await page.waitForTimeout(1200);
  await page.evaluate((q) => {
    const s = document.querySelector('[data-test=quality]');
    s.value = q;
    s.dispatchEvent(new Event('change', { bubbles: true }));
  }, quality);
  await page.click('[data-test=solo]');
  await page.click(`[data-map=${map}]`);
  await page.waitForTimeout(1500);
  await page.evaluate(() => {
    document.querySelector('[data-test=go]').click();
    pad.buttons[7] = { value: 1, pressed: true };
  });
  await page.waitForFunction(() => moto.session.telemetry.speed * 3.6 > 52, null, { timeout: 45000 }).catch(() => bad.push('never got to 52 km/h'));
  await page.evaluate(() => { pad.axes[0] = 0.8; pad.axes[2] = -1; });
  await page.waitForTimeout(1500);
  const file = `${process.env.SHOTS || '.'}/look-${map}-${quality}.png`;
  await page.screenshot({ path: file });
  console.log(map, quality, await page.evaluate(() => JSON.stringify({ kmh: moto.session.telemetry.speed * 3.6 | 0, crashed: moto.session.sim.view.crashed, ...moto.info })), 'errors', bad.length, bad, file);
  await browser.close();
})();
