import { expect, test, type Page } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";
import type { Intent } from "../../contracts/src/index.ts";
import { addToChat } from "../../server/src/chat/index.ts";
import { UNKNOWN_USAGE, type Provider } from "../../server/src/providers/index.ts";
import { en } from "../src/i18n/en.ts";
import { createWorkspace } from "../../server/src/workspaces/index.ts";
import { startApp, testTool, TOOL_START, workspaceWith, type AppHost } from "./support/app-host.ts";
import { clickToolAction } from "./support/tool-actions.ts";
import { openWorkspaces, selectWorkspace } from "./support/workspace-actions.ts";

// Focus, floating and right-docked conversation (APP-01), without live model calls (ENG-19).
const clarify = {
  kind: "clarify",
  interfacePart: null,
  dataPart: null,
  behaviorChange: false,
  lookOnly: false,
  targetsCurrentTool: false,
  language: "en",
  features: [],
} as Intent;
const provider: Provider = {
  name: "scripted:layout",
  live: false,
  run: (spec) =>
    new Promise((done) =>
      setTimeout(
        () =>
          done({
            value: spec.schema.parse(clarify),
            usage: UNKNOWN_USAGE,
            raw: JSON.stringify(clarify),
          }),
        2000,
      ),
    ),
};
let app: AppHost;
test.beforeAll(async () => {
  app = await startApp(undefined, provider);
  const artifact = testTool("");
  artifact.code.html =
    '<label for="note">Note</label><input id="note"><div id="scroll" tabindex="0" style="height:200px;overflow:auto"><div style="height:1200px">Notes</div></div>';
  workspaceWith(app.folder, "Notes", artifact);
  workspaceWith(app.folder, "Wide board", { ...artifact, ui: { ...artifact.ui, width: "wide" } });
});
test.afterAll(() => app.close());
const frame = (page: Page) => page.locator(".tool-frame iframe");
const tool = (page: Page) =>
  page.frameLocator(".tool-frame iframe").frameLocator("iframe").frameLocator("iframe");
const divider = (page: Page) => page.getByRole("separator", { name: en["split.label"] });
const conversation = (page: Page) => page.getByRole("region", { name: en["chat.label"] });
const openChat = (page: Page) =>
  page.getByRole("button", { name: en["chat.open"], exact: true }).click();
async function open(page: Page) {
  await page.goto(app.url);
  await selectWorkspace(page, "Notes");
  await expect(tool(page).getByLabel("Note")).toBeVisible(TOOL_START);
}
/** Chooses in the conversation's position menu, then closes the menu. */
async function choose(page: Page, choice: string) {
  await page.getByRole("button", { name: en["chat.position"], exact: true }).click();
  await page.getByRole("radio", { name: choice, exact: true }).check();
  await page.keyboard.press("Escape");
}
const chosen = (page: Page, choice: string) =>
  page.getByRole("radio", { name: choice, exact: true, includeHidden: true });
async function dock(page: Page) {
  await openChat(page);
  await choose(page, en["chat.dock"]);
}

test.describe("desktop", () => {
  test.use({ viewport: { width: 1280, height: 900 } });
  test("APP-01: Focus has one footer ask bar; typing changes no layout and sending opens conversation", async ({
    page,
  }) => {
    await open(page);
    await expect(conversation(page)).toBeHidden();
    await page.screenshot({ path: test.info().outputPath("focus.png") });
    const before = await frame(page).boundingBox();
    const request = page.getByRole("textbox", { name: en["request.label"] });
    await request.fill("Something");
    expect(await frame(page).boundingBox()).toEqual(before);
    await expect(conversation(page)).toBeHidden();
    expect(await request.count()).toBe(1);
    const pane = (await page.locator(".split-second").boundingBox())!;
    const footer = (await page.locator(".ask-footer").boundingBox())!;
    expect(pane.y + pane.height).toBeLessThanOrEqual(footer.y);
    await request.press("Enter");
    await expect(conversation(page)).toBeVisible();
    await expect(request).toBeDisabled();
    await expect(conversation(page)).toContainText(en["request.clarify"], { timeout: 30_000 });
    await expect(request).toBeEnabled();
  });

  test("APP-01: one ask bar holds the field, Open conversation and Send, and asks for a change while a tool is open", async ({
    page,
  }) => {
    await open(page);
    const bar = page.locator(".ask-footer .ask-bar");
    await expect(bar).toHaveCount(1);
    const field = bar.getByRole("textbox", { name: en["request.label"] });
    await expect(field).toHaveAttribute("placeholder", en["request.placeholderChange"]);
    await expect(bar.getByRole("button", { name: en["chat.open"], exact: true })).toBeVisible();
    await expect(bar.getByRole("button", { name: en["request.send"], exact: true })).toBeVisible();
    // The bar is centred, at most about 790 px wide as in the a-focus mockup.
    const box = (await bar.boundingBox())!;
    expect(box.width).toBeLessThanOrEqual(791);
    // The footer is 88 px, as in the mockups, and ends at the window's edge (a-focus).
    const footer = (await page.locator(".ask-footer").boundingBox())!;
    expect(footer.height).toBe(88);
    expect(footer.y + footer.height).toBe(900);
    const send = (await bar
      .getByRole("button", { name: en["request.send"], exact: true })
      .boundingBox())!;
    expect(send.width).toBeGreaterThanOrEqual(44);
    expect(send.height).toBeGreaterThanOrEqual(44);
    expect(Math.abs(box.x + box.width / 2 - 640)).toBeLessThanOrEqual(2);
    const drawer = await openWorkspaces(page);
    await drawer.getByRole("button", { name: en["workspaces.new"], exact: true }).click();
    await expect(field).toHaveAttribute("placeholder", en["request.placeholder"]);
  });

  test("APP-01, APP-05, APP-11: the conversation panel has its Conversation and History tabs, a position menu, a close button and a hint", async ({
    page,
  }) => {
    await open(page);
    await openChat(page);
    const panel = page.locator(".split-first");
    // Where the title was, the panel's two tabs, on Conversation (A105).
    await expect(panel.getByRole("tab", { name: en["chat.label"] })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(panel.getByRole("tab", { name: en["history.heading"] })).toHaveAttribute(
      "aria-selected",
      "false",
    );
    await expect(panel.getByText(en["chat.hint"])).toBeVisible();
    // Floating, as in b-chat-floating: about 380 px wide, nearly the tool area's height.
    const box = (await panel.boundingBox())!;
    expect(box.width).toBeLessThanOrEqual(381);
    // 24 px in from the right and 24 px below the 64 px header.
    expect(Math.round(1280 - (box.x + box.width))).toBe(24);
    expect(Math.round(box.y)).toBe(88);
    await expect(panel.locator(".conversation-head")).toHaveCSS("padding-right", "12px");
    // 688 px in a 900 px window.
    expect(box.height).toBe(688);
    await expect(panel.locator(".chat")).toHaveCSS("padding", "9px 24px 26px");
    for (const control of await panel.locator(".conversation-head button").all()) {
      const size = (await control.boundingBox())!;
      expect(size.width).toBeGreaterThanOrEqual(44);
      expect(size.height).toBeGreaterThanOrEqual(44);
    }
    const position = panel.getByRole("button", { name: en["chat.position"], exact: true });
    await position.click();
    await expect(chosen(page, en["chat.float"])).toBeChecked();
    // No corners: the menu says how to move it instead (A106).
    await expect(page.locator(".conversation-menu")).toContainText(en["chat.corner"]);
    // Escape closes the menu first, then the conversation.
    await page.keyboard.press("Escape");
    await expect(page.locator(".conversation-menu")).toBeHidden();
    await expect(panel).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    await openChat(page);
    await panel.getByRole("button", { name: en["chat.close"], exact: true }).click();
    await expect(panel).toBeHidden();
    await expect(page.getByRole("button", { name: en["chat.open"], exact: true })).toBeFocused();
  });

  test("APP-01, APP-02: New tool keeps the ask bar inside the viewport", async ({ page }) => {
    await open(page);
    const drawer = await openWorkspaces(page);
    await drawer.getByRole("button", { name: en["workspaces.new"], exact: true }).click();
    await expect(page.locator(".tool-panel")).toHaveCount(0);
    const footer = (await page.locator(".ask-footer").boundingBox())!;
    expect(footer.y + footer.height).toBeLessThanOrEqual(900);
    await expect(page.getByRole("textbox", { name: en["request.label"] })).toBeInViewport();
  });

  test("APP-01, APP-11: dock is on the right, keyboard resizes it, preference survives reload while Focus resets", async ({
    page,
  }) => {
    await open(page);
    await dock(page);
    // The tool's body keeps clear of the conversation, which sits under the full-width header
    // (c-chat-docked).
    const body = (await page.locator(".tool-body").boundingBox())!;
    const chat = (await page.locator(".split-first").boundingBox())!;
    const header = (await page.locator(".tool-header").boundingBox())!;
    expect(chat.x).toBeGreaterThanOrEqual(body.x + body.width);
    expect(header.x + header.width).toBeGreaterThanOrEqual(chat.x + chat.width);
    expect(chat.y).toBeGreaterThanOrEqual(header.y + header.height);
    // It opens 380 px wide, as in c-chat-docked, which is 30% of 1280 px.
    expect(chat.width).toBe(380);
    // Its resize handle shows on the edge, 36 px tall, with 3:1 contrast on both sides of it, as
    // it is the only sign of the divider at rest (A99).
    const handle = await divider(page).evaluate((node) => {
      const style = getComputedStyle(node, "::after");
      const color = (element: Element) => getComputedStyle(element).backgroundColor;
      const luminance = (rgb: string) => {
        const [r, g, b] = rgb.match(/[0-9.]+/g)!.map((part) => {
          const value = Number(part) / 255;
          return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
      };
      const contrast = (one: string, other: string) => {
        const [low, high] = [luminance(one), luminance(other)].sort((a, b) => a - b);
        return (high! + 0.05) / (low! + 0.05);
      };
      const sides = [".app > main", ".split-first"].map((name) =>
        contrast(style.backgroundColor, color(document.querySelector(name)!)),
      );
      return { size: [style.content, style.width, style.height], sides };
    });
    expect(handle.size).toEqual(['""', "3px", "36px"]);
    for (const side of handle.sides) expect(side).toBeGreaterThanOrEqual(3);
    // The divider and 12 px make the card's 24 px beside it, past the scrollbar's room (A97).
    const card = (await page.locator(".tool-frame").boundingBox())!;
    expect(chat.x - (card.x + card.width)).toBeLessThanOrEqual(24 + 15);
    await expect(divider(page)).toHaveAttribute("aria-valuenow", "30");
    await divider(page).focus();
    await page.keyboard.press("ArrowLeft");
    await expect(divider(page)).toHaveAttribute("aria-valuenow", "35");
    await page.keyboard.press("End");
    await expect(divider(page)).toHaveAttribute("aria-valuenow", "60");
    await page.keyboard.press("Home");
    await expect(divider(page)).toHaveAttribute("aria-valuenow", "25");
    await page.reload();
    await expect(frame(page)).toBeVisible(TOOL_START);
    await expect(conversation(page)).toBeHidden();
    await openChat(page);
    await expect(chosen(page, en["chat.dock"])).toBeChecked();
    await expect(divider(page)).toHaveAttribute("aria-valuenow", "25");
  });

  test("APP-01: pointer resizing respects the right pane's limits", async ({ page }) => {
    await open(page);
    await dock(page);
    const handle = (await divider(page).boundingBox())!;
    const y = handle.y + handle.height / 2;
    await page.mouse.move(handle.x + handle.width / 2, y);
    await page.mouse.down();
    await page.mouse.move(handle.x - 180, y, { steps: 5 });
    await page.mouse.up();
    expect(Number(await divider(page).getAttribute("aria-valuenow"))).toBeGreaterThan(30);
    const next = (await divider(page).boundingBox())!;
    await page.mouse.move(next.x + next.width / 2, y);
    await page.mouse.down();
    await page.mouse.move(5000, y, { steps: 5 });
    await page.mouse.up();
    await expect(divider(page)).toHaveAttribute("aria-valuenow", "25");
  });

  test("APP-01, APP-11: the floating panel follows the pointer, stays where it is dropped, inside the window, and is remembered (A106)", async ({
    page,
  }) => {
    await open(page);
    await openChat(page);
    const panel = page.locator(".split-first");
    const head = panel.locator(".conversation-head");
    const start = (await panel.boundingBox())!;
    // Dragged by its header: here by its Conversation tab, which a drag doesn't choose.
    const tab = (await panel.getByRole("tab", { name: en["chat.label"] }).boundingBox())!;
    const grab = { x: tab.x + tab.width / 2, y: tab.y + tab.height / 2 };
    await page.mouse.move(grab.x, grab.y);
    await page.mouse.down();
    await page.mouse.move(grab.x - 150, grab.y + 30, { steps: 3 });
    // It follows the pointer while it moves, lifted, before it is dropped.
    await expect(page.locator(".split")).toHaveClass(/moving/);
    const during = (await panel.boundingBox())!;
    expect(during.x).toBeLessThan(start.x - 100);
    await page.mouse.move(grab.x - 300, grab.y + 30, { steps: 3 });
    await page.mouse.up();
    await expect(page.locator(".split")).not.toHaveClass(/moving/);
    const dropped = (await panel.boundingBox())!;
    expect(dropped.x).toBeLessThan(during.x - 100);
    expect(dropped.x).toBeGreaterThan(24);
    await expect(head).toHaveCSS("cursor", "grab");
    // Dragged far past the window's edge, it stays inside it.
    // Started on the History tab, a drag doesn't choose it.
    const again = (await panel.getByRole("tab", { name: en["history.heading"] }).boundingBox())!;
    await page.mouse.move(again.x + again.width / 2, again.y + again.height / 2);
    await page.mouse.down();
    await page.mouse.move(-500, 2000, { steps: 4 });
    await page.mouse.up();
    await expect(panel.getByRole("tab", { name: en["chat.label"] })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    const edge = (await panel.boundingBox())!;
    expect(Math.round(edge.x)).toBe(24);
    // As low as it goes: 0.75rem from the top plus the 6.25rem it moves down, in the tool's area.
    const area = (await page.locator(".split-second").boundingBox())!;
    expect(Math.round(edge.y - area.y)).toBe(112);
    // Remembered after a reload.
    await page.reload();
    await openChat(page);
    expect(Math.round((await panel.boundingBox())!.x)).toBe(24);
    // The keyboard says where it moved.
    await page.getByRole("button", { name: en["chat.move"] }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByText(/^Conversation moved: 5% across, 100% down\.$/)).toBeAttached();
    // Closed mid-drag, it stops following the pointer and its place isn't kept (#467 review).
    const held = (await panel.getByRole("tab", { name: en["chat.label"] }).boundingBox())!;
    const before = (await panel.boundingBox())!;
    await page.mouse.move(held.x + held.width / 2, held.y + held.height / 2);
    await page.mouse.down();
    await page.mouse.move(held.x + 200, held.y + held.height / 2, { steps: 3 });
    await expect(page.locator(".split")).toHaveClass(/moving/);
    await page.keyboard.press("Escape");
    await expect(page.locator(".split")).not.toHaveClass(/moving|pressed/);
    await page.mouse.move(held.x + 400, held.y + held.height / 2, { steps: 3 });
    await page.mouse.up();
    await expect(page.locator(".split")).not.toHaveClass(/moving|pressed/);
    await openChat(page);
    expect(Math.round((await panel.boundingBox())!.x)).toBe(Math.round(before.x));
  });

  test("APP-01: a place kept in a wide window stays inside a smaller one (A106)", async ({
    browser,
  }) => {
    // A window of its own, its size set when it opens (ENG-14).
    const context = await browser.newContext({ viewport: { width: 900, height: 700 } });
    try {
      const page = await context.newPage();
      await page.goto(app.url);
      await page.evaluate(() => localStorage.setItem("tessera.chatPlace", '{"x":1,"y":1}'));
      await open(page);
      await openChat(page);
      const box = (await page.locator(".split-first").boundingBox())!;
      const area = (await page.locator(".split-second").boundingBox())!;
      expect(Math.round(area.x + area.width - (box.x + box.width))).toBe(24);
      expect(box.y + box.height).toBeLessThanOrEqual(area.y + area.height);
    } finally {
      await context.close();
    }
  });

  test("APP-01, A108: a workspace with no tool says so in the middle of what the panel leaves, floating on either side or docked, never under it", async ({
    page,
  }) => {
    const name = `Blank ${Math.random().toString(36).slice(2, 7)}`;
    createWorkspace(app.folder, name);
    await page.goto(app.url);
    // The panel at its usual place.
    await page.evaluate(() => {
      localStorage.removeItem("tessera.chatPlace");
      localStorage.removeItem("tessera.chatPosition");
    });
    await page.reload();
    await selectWorkspace(page, name);
    const text = page.locator(".tool-body.quiet .tool-status");
    await expect(text).toHaveText(en["tool.noTool"].replace("{name}", name));
    await openChat(page);
    const panel = page.locator(".split-first");
    /**
     * The text clear of the panel and centred in the space beside it: the tool area's content box,
     * whose edge on the panel's side ends 1.5rem short of the panel when it floats.
     */
    // 1.5rem, and on the right the scrollbar space the area keeps.
    const GAP = 24 + 16;
    async function clearOfPanel() {
      const box = (await text.boundingBox())!;
      const beside = (await panel.boundingBox())!;
      const content = await page.locator(".tool-body.quiet").evaluate((node) => {
        const rect = node.getBoundingClientRect();
        const style = getComputedStyle(node);
        const left = rect.x + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft);
        // clientWidth leaves out the scrollbar space the area keeps.
        const right = rect.x + node.clientLeft + node.clientWidth - parseFloat(style.paddingRight);
        const top = rect.y + parseFloat(style.borderTopWidth) + parseFloat(style.paddingTop);
        const bottom =
          rect.y + node.clientTop + node.clientHeight - parseFloat(style.paddingBottom);
        return { left, right, top, bottom };
      });
      expect(
        Math.abs(box.x + box.width / 2 - (content.left + content.right) / 2),
      ).toBeLessThanOrEqual(1);
      // In the middle of its height too.
      expect(
        Math.abs(box.y + box.height / 2 - (content.top + content.bottom) / 2),
      ).toBeLessThanOrEqual(1);
      const panelRight = beside.x > (content.left + content.right) / 2 + box.width / 2;
      if (panelRight) {
        expect(box.x + box.width).toBeLessThanOrEqual(beside.x);
        expect(Math.round(beside.x - content.right)).toBeGreaterThanOrEqual(0);
        expect(Math.round(beside.x - content.right)).toBeLessThanOrEqual(GAP);
      } else {
        expect(box.x).toBeGreaterThanOrEqual(beside.x + beside.width);
        expect(Math.round(content.left - (beside.x + beside.width))).toBeGreaterThanOrEqual(0);
        expect(Math.round(content.left - (beside.x + beside.width))).toBeLessThanOrEqual(GAP);
      }
    }
    // Floating at its usual place, on the right.
    await clearOfPanel();
    // Dragged to the left: the text moves to the right of it.
    // A workspace with no tool has no History tab: the panel is dragged by its title.
    const tab = (await panel.locator(".conversation-head h2").boundingBox())!;
    await page.mouse.move(tab.x + tab.width / 2, tab.y + tab.height / 2);
    await page.mouse.down();
    await page.mouse.move(0, tab.y + tab.height / 2, { steps: 4 });
    await page.mouse.up();
    await clearOfPanel();
    // Docked: the tool's area is beside the panel, and the text centred in it.
    await choose(page, en["chat.dock"]);
    await clearOfPanel();
    await page.screenshot({ path: test.info().outputPath("empty-docked.png") });
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });

  test("GEN-01, A108: while a request runs, Stop takes Send's place in the ask bar", async ({
    page,
  }) => {
    // A workspace of its own, so its turn doesn't lengthen the chat the other tests use.
    const name = `Stop ${Math.random().toString(36).slice(2, 7)}`;
    workspaceWith(app.folder, name, testTool(name));
    await page.goto(app.url);
    await selectWorkspace(page, name);
    const box = page.getByRole("textbox", { name: en["request.label"] });
    const send = page.getByRole("button", { name: en["request.send"] });
    await box.fill("Do the thing");
    await send.click();
    const stop = page.getByRole("button", { name: en["request.cancel"] });
    await expect(stop).toBeVisible();
    await expect(send).toHaveCount(0);
    // In Send's place, the bar's last control, and the only way to stop it there.
    await expect(page.locator(".ask-bar > button").last()).toHaveAccessibleName(
      en["request.cancel"],
    );
    await expect(stop.locator("svg")).toHaveCount(1);
    await expect(
      page.locator(".ask-bar").getByRole("button", { name: en["request.cancel"] }),
    ).toHaveCount(1);
    await page.screenshot({ path: test.info().outputPath("stop.png") });
    // Back to Send once the request is over; stopping it is request-cancel.spec's.
    await expect(page.getByRole("button", { name: en["request.send"] })).toBeVisible({
      timeout: 30_000,
    });
  });

  test("APP-01: a corner kept before free movement opens at that corner's place (A106)", async ({
    page,
  }) => {
    await page.goto(app.url);
    await page.evaluate(() => {
      localStorage.removeItem("tessera.chatPlace");
      localStorage.setItem("tessera.chatCorner", "bottom-left");
    });
    await page.reload();
    await open(page);
    await openChat(page);
    const box = (await page.locator(".split-first").boundingBox())!;
    const area = (await page.locator(".split-second").boundingBox())!;
    expect(Math.round(box.x - area.x)).toBe(24);
    // The lower corner: 0.75rem from the top plus the 6.25rem it moves down, as low as it goes.
    expect(Math.round(box.y - area.y)).toBe(112);
  });

  test("APP-01, APP-11, RUN-02: chat toggles, moving the panel and docking preserve runtime, input and scroll", async ({
    page,
  }) => {
    await open(page);
    await tool(page).getByLabel("Note").fill("Unfinished");
    await tool(page)
      .locator("#scroll")
      .evaluate((node) => {
        node.scrollTop = 150;
      });
    await frame(page).evaluate((node) => {
      node.dataset["kept"] = "same";
    });
    await openChat(page);
    // Moved by keyboard, then dragged back by its grip (A106).
    const move = page.getByRole("button", { name: en["chat.move"] });
    const panel = page.locator(".split-first");
    const start = (await panel.boundingBox())!;
    await move.focus();
    await page.keyboard.press("ArrowLeft");
    expect((await panel.boundingBox())!.x).toBeLessThan(start.x);
    const from = (await move.boundingBox())!;
    await page.mouse.move(from.x + 10, from.y + 10);
    await page.mouse.down();
    await page.mouse.move(from.x + 400, from.y + 10, { steps: 5 });
    await page.mouse.up();
    await page.screenshot({ path: test.info().outputPath("floating.png") });
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await choose(page, en["chat.dock"]);
    await page.screenshot({ path: test.info().outputPath("docked.png") });
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.getByRole("button", { name: en["chat.close"] }).click();
    await expect(page.getByRole("button", { name: en["chat.open"] })).toBeFocused();
    await openChat(page);
    await page.keyboard.press("Escape");
    await expect(conversation(page)).toBeHidden();
    await expect(frame(page)).toHaveAttribute("data-kept", "same");
    await expect(tool(page).getByLabel("Note")).toHaveValue("Unfinished");
    expect(
      await tool(page)
        .locator("#scroll")
        .evaluate((node) => node.scrollTop),
    ).toBe(150);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });

  test("APP-01: declared widths and Expand control the tool frame", async ({ page }) => {
    await open(page);
    const comfortable = (await frame(page).boundingBox())!.width;
    expect(comfortable).toBeLessThanOrEqual(1100);
    await clickToolAction(page, en["tool.expand"]);
    expect((await frame(page).boundingBox())!.width).toBeGreaterThan(comfortable);
    await selectWorkspace(page, "Wide board");
    await expect(page.locator(".tool-panel")).toHaveAttribute("data-width", "wide");
    expect((await frame(page).boundingBox())!.width).toBeGreaterThan(comfortable);
    await expect(conversation(page)).toBeHidden();
    await openChat(page);
    await clickToolAction(page, en["tool.fullScreen"]);
    await expect(conversation(page)).toBeHidden();
    const full = (await page.locator(".tool-panel.full-screen").boundingBox())!;
    expect(full.width).toBe(1280);
    expect(full.height).toBe(900);
    await clickToolAction(page, en["tool.leaveFullScreen"]);
    await expect(conversation(page)).toBeVisible();
  });

  test("APP-01, GEN-08: a reply reaches the notice if the conversation is closed while waiting", async ({
    page,
  }) => {
    await open(page);
    const earlier = await page.getByText(en["request.clarify"], { exact: true }).count();
    await page.getByRole("textbox", { name: en["request.label"] }).fill("Something");
    await page.getByRole("button", { name: en["request.send"] }).click();
    await page.getByRole("button", { name: en["chat.close"] }).click();
    await expect(page.locator(".notice [role=status]").first()).toHaveText(en["request.clarify"], {
      timeout: 30_000,
    });
    await openChat(page);
    await expect(page.getByText(en["request.clarify"])).toHaveCount(earlier + 1);
  });
});

test.describe("phone: the conversation as a bottom sheet (f-mobile-chat)", () => {
  test.use({ viewport: { width: 320, height: 900 } });
  test("APP-01, APP-11, RUN-02: the sheet is modal: the tool is inert, Tab stays in the sheet and the ask bar, Escape and the scrim close it", async ({
    page,
  }) => {
    await open(page);
    await tool(page).getByLabel("Note").fill("Unfinished");
    await frame(page).evaluate((node) => {
      node.dataset["kept"] = "same";
    });
    await openChat(page);
    const sheet = page.getByRole("dialog", { name: en["chat.label"] });
    await expect(sheet).toBeVisible();
    await expect(page.locator(".split-second")).toHaveAttribute("inert", "");
    const close = sheet.getByRole("button", { name: en["chat.close"] });
    await expect(close).toBeFocused();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    // Only the title and close in the sheet's header, as in the mockup.
    await expect(sheet.getByRole("button", { name: en["chat.position"] })).toBeHidden();
    // Tab wraps: back from the sheet's first control, its Conversation tab (A105), to the ask
    // bar's last, and on round again.
    const first = sheet.getByRole("tab", { name: en["chat.label"] });
    const send = page.getByRole("button", { name: en["request.send"], exact: true });
    await page.keyboard.press("Shift+Tab");
    await expect(first).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(send).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(first).toBeFocused();
    // The ask bar stays usable under the sheet.
    await page.getByRole("textbox", { name: en["request.label"] }).fill("Draft");
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(page.getByRole("button", { name: en["chat.open"], exact: true })).toBeFocused();
    await expect(page.locator(".split-second")).not.toHaveAttribute("inert", "");
    // The scrim closes it too.
    await openChat(page);
    await page.locator(".sheet-scrim").click({ position: { x: 20, y: 20 } });
    await expect(sheet).toBeHidden();
    await expect(frame(page)).toHaveAttribute("data-kept", "same");
    await expect(tool(page).getByLabel("Note")).toHaveValue("Unfinished");
    await expect(page.getByRole("textbox", { name: en["request.label"] })).toHaveValue("Draft");
  });
  test("APP-11: a conversation longer than the sheet takes the keyboard's focus and scrolls with it; a short one adds no stop", async ({
    page,
  }) => {
    const name = `Long ${Math.random().toString(36).slice(2, 7)}`;
    const id = workspaceWith(app.folder, name, testTool(name));
    addToChat(
      app.folder,
      id,
      Array.from({ length: 12 }, (_, at) => [
        { from: "person" as const, text: `Request number ${at + 1}` },
        { from: "tessera" as const, text: `Reply number ${at + 1}, said in a few words.` },
      ]).flat(),
    );
    await page.goto(app.url);
    await selectWorkspace(page, name);
    await openChat(page);
    const sheet = page.getByRole("dialog", { name: en["chat.panelLabel"] });
    const log = sheet.locator("section.chat");
    await expect(log).toHaveAttribute("tabindex", "0");
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    // Reached with Tab, and scrolled with the keys.
    await log.evaluate((node) => {
      node.scrollTop = 0;
    });
    await log.focus();
    await expect(log).toBeFocused();
    await page.keyboard.press("End");
    await expect.poll(() => log.evaluate((node) => node.scrollTop)).toBeGreaterThan(0);
    // A conversation that fits adds no stop to the sheet.
    await page.keyboard.press("Escape");
    const short = `Short ${Math.random().toString(36).slice(2, 7)}`;
    addToChat(app.folder, workspaceWith(app.folder, short, testTool(short)), [
      { from: "person", text: "One request" },
      { from: "tessera", text: "One reply." },
    ]);
    await page.goto(app.url);
    await selectWorkspace(page, short);
    await openChat(page);
    await expect(page.locator("section.chat")).not.toHaveAttribute("tabindex", /.*/);
  });

  test("APP-01, TEST-06: Focus and conversation controls remain reachable without horizontal overflow", async ({
    page,
  }) => {
    await open(page);
    await expect(conversation(page)).toBeHidden();
    await openChat(page);
    await expect(page.getByRole("button", { name: en["chat.close"] })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      320,
    );
    await page.getByRole("button", { name: en["chat.close"] }).click();
    await expect(page.getByRole("textbox", { name: en["request.label"] })).toBeVisible();
  });
  test("APP-01, APP-11: with Dock saved, the sheet still sits above its scrim and keeps 16 px gutters", async ({
    page,
  }) => {
    await page.addInitScript(() => localStorage.setItem("tessera.chatPosition", "docked"));
    await open(page);
    await openChat(page);
    const sheet = page.getByRole("dialog", { name: en["chat.label"] });
    await expect(sheet).toBeVisible();
    const box = (await sheet.boundingBox())!;
    const onTop = await page.evaluate(
      ({ x, y }) => document.elementFromPoint(x, y)?.closest(".split-first") !== null,
      { x: box.x + box.width / 2, y: box.y + box.height / 2 },
    );
    expect(onTop).toBe(true);
    // A click inside the sheet stays in it.
    await sheet.getByText(en["chat.hint"]).click();
    await expect(sheet).toBeVisible();
    // 16 px on each side, as the mockup's final phone rules.
    await expect(sheet.locator(".conversation-head")).toHaveCSS("padding-left", "16px");
    await expect(sheet.locator(".conversation-head")).toHaveCSS("padding-right", "16px");
    await expect(sheet.locator(".chat")).toHaveCSS("padding", "2px 16px 26px");
    // The footer ends at the window's edge and Send keeps a 44 px target (e-mobile).
    const footer = (await page.locator(".ask-footer").boundingBox())!;
    expect(footer.y + footer.height).toBe(900);
    expect((await page.locator(".ask-send").boundingBox())!.height).toBeGreaterThanOrEqual(44);
  });
  test("APP-10, APP-11: while a request runs, Cancel stays reachable by keyboard with the sheet open", async ({
    page,
  }) => {
    await open(page);
    const request = page.getByRole("textbox", { name: en["request.label"] });
    await request.fill("Something");
    await request.press("Enter");
    const sheet = page.getByRole("dialog", { name: en["chat.label"] });
    await expect(sheet).toBeVisible();
    const cancel = page.getByRole("button", { name: en["request.cancel"] });
    await expect(cancel).toBeVisible();
    // The notices, with Cancel, are the last stop: Shift+Tab from the sheet's first control, its
    // Conversation tab (A105).
    const first = sheet.getByRole("tab", { name: en["chat.label"] });
    await first.focus();
    await page.keyboard.press("Shift+Tab");
    await expect(cancel).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(first).toBeFocused();
  });
  test("APP-01, APP-02: New tool keeps its entire ask bar in a narrow viewport", async ({
    page,
  }) => {
    await open(page);
    const drawer = await openWorkspaces(page);
    await drawer.getByRole("button", { name: en["workspaces.new"], exact: true }).click();
    const footer = (await page.locator(".ask-footer").boundingBox())!;
    expect(footer.y + footer.height).toBeLessThanOrEqual(900);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      320,
    );
  });
});
