// An encounter's own scene object with a menu (`data.menu` of a scene object spec: rendering.js,
// SceneObjectRenderer.menuObjects; Grid.js, sceneObjectLocs) is picked as a map object is, on any level: hovered it
// shows its first option and name, a left click does that option (a click on its tile) and the right-click menu
// lists every option (a red click) above "Walk here", with "Examine". The object is the fixture's gap
// (test/fixtures/training-ground/presentation.js): "Gap", one option "Jump", on level 1.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { browserOptions } from "../tools/browser.mjs";
import { serveFixture } from "./fixtures/register.mjs";

const origin = process.env.TEST_ORIGIN;
const gapTile = [31, 40]; // the fixture's gapTile
const screenshot = process.env.SCENE_OBJECT_MENU_SCREENSHOT; // a path: the right-click menu, for a pull request
const browser = await chromium.launch(browserOptions);

try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 850 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.stack));
  await serveFixture(page);
  // Probes: the fixture's engine, its scene, and where a point of the world is in the page.
  for (const [path, marker, probe] of [
    ["**/engine/SimulationEngine.js*", "this.encounter = options.encounter;", "if (options.encounter.kind === 'training_ground') window.engine = this;"],
    ["**/encounters/shared/buildScene.js*", "const scene = new Scene();", "window.scene = scene;"],
    ["**/assets/rendering.js*", "  const Et = (0, pn.useCallback)(",
      "  window.projectTile = (tile) => { const canvas = Le.current; const point = canvas && Dt.current.tileToScreen(tile); return point && eq(canvas, point.x, point.y); };\n"],
  ]) {
    await page.route(path, async (route) => {
      const response = await route.fetch();
      const body = await response.text();
      assert.equal(body.split(marker).length, 2, path);
      await route.fulfill({ response, body: path.includes("rendering") ? body.replace(marker, probe + marker) : body.replace(marker, marker + probe) });
    });
  }

  await page.goto(origin + "/training-ground/");
  await page.waitForFunction(() => window.engine && window.scene, null, { timeout: 60000 });
  await page.locator(".loading-screen").waitFor({ state: "hidden", timeout: 60000 });
  // The partner stays where it is and does no harm, so that the fight does not end while the menus are tried.
  await page.evaluate(() => {
    engine.setMechanicsConfig({ ...engine.mechanicsConfig, infiniteHealth: true });
    engine.worldState.actors.get("sparring-partner").combat.nextActionTick = Infinity;
  });

  // The scene has drawn the gap and gives it to the menus: its name, options, footprint and level.
  await page.waitForFunction(() => scene.getSceneObjectMenus().length > 0 && window.projectTile, null, { timeout: 60000 });
  const objects = await page.evaluate(() => scene.getSceneObjectMenus().map(({ baseZ, ...rest }) => ({ ...rest, ground: Number.isFinite(baseZ) })));
  assert.deepEqual(objects, [{ id: "training-ground-gap", locId: 56264, name: "Gap", actions: ["Jump"], level: 1, x: gapTile[0], y: gapTile[1], sizeX: 1, sizeY: 1, ground: true }]);

  // Over the middle of the gap, a little above the ground.
  const at = await page.evaluate(([x, y]) => {
    const { baseZ } = scene.getSceneObjectMenus()[0];
    const point = window.projectTile({ x: x + 0.5, y: y + 0.5, level: baseZ + 0.2 });
    return { x: point.clientX, y: point.clientY };
  }, gapTile);

  // Hover: "Jump Gap".
  const tooltip = () => page.evaluate(() => document.body.innerText);
  await page.mouse.move(at.x - 40, at.y - 40);
  await page.mouse.move(at.x, at.y);
  await page.waitForFunction(() => document.body.innerText.includes("Jump Gap"), null, { timeout: 10000 }).catch(async () => {
    assert.fail("no tooltip \"Jump Gap\" over the gap: " + (await tooltip()).slice(0, 400));
  });

  // Right click: "Jump Gap" above "Walk here", and "Examine Gap"; the option is a red click.
  const items = page.locator('[role="menuitem"]');
  await page.mouse.click(at.x, at.y, { button: "right" });
  await items.first().waitFor();
  const menu = await items.evaluateAll((els) => els.map((el) => [...el.querySelectorAll("span")].map((s) => s.textContent).join(" ")));
  const jump = menu.indexOf("Jump Gap");
  assert.ok(jump >= 0 && jump < menu.indexOf("Walk here"), "Jump Gap above Walk here: " + JSON.stringify(menu));
  assert.ok(menu.indexOf("Examine Gap") > menu.indexOf("Walk here"), "Examine Gap after Walk here: " + JSON.stringify(menu));
  if (screenshot) await page.screenshot({ path: screenshot });
  // Choosing it is a click on the gap's tile: the player walks there.
  const box = await items.nth(jump).boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await items.first().waitFor({ state: "detached" });
  await page.waitForFunction(([x, y]) => { const [px, py] = engine.player().position; return px === x && py === y; }, gapTile, { timeout: 30000 });

  // A left click on it, from elsewhere, does its first option: a click on its tile again.
  const back = await page.evaluate(() => {
    const point = window.projectTile({ x: 31.5, y: 37.5 });
    return { x: point.clientX, y: point.clientY };
  });
  await page.mouse.click(back.x, back.y);
  await page.waitForFunction(() => { const [px, py] = engine.player().position; return px === 31 && py === 37; }, null, { timeout: 30000 });
  const again = await page.evaluate(([x, y]) => {
    const { baseZ } = scene.getSceneObjectMenus()[0];
    const point = window.projectTile({ x: x + 0.5, y: y + 0.5, level: baseZ + 0.2 });
    return { x: point.clientX, y: point.clientY };
  }, gapTile);
  await page.mouse.click(again.x, again.y);
  await page.waitForFunction(([x, y]) => { const [px, py] = engine.player().position; return px === x && py === y; }, gapTile, { timeout: 30000 });

  assert.deepEqual(errors, []);
  console.log("A scene object with a menu: \"Jump Gap\" on hover, its option on a left click and in the right-click menu above Walk here, with Examine Gap");
} finally {
  await browser.close();
}
