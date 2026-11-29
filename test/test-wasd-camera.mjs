// The plugin WASD Camera (client/plugins/wasdCamera.js) without a page: its
// options, which keys unlock the chat, what a key stands for while the chat is
// locked, and the listener that passes a camera key on as its arrow.
import assert from "node:assert/strict";
import { installHooks } from "../tools/determinism/node-hooks.mjs";

installHooks();
globalThis.self ??= globalThis;
// Node has no KeyboardEvent: one with the fields the plugin reads.
globalThis.KeyboardEvent ??= class extends Event {
  constructor(type, init = {}) {
    super(type, init);
    for (const field of ["key", "code", "repeat", "shiftKey", "ctrlKey", "altKey", "metaKey", "isComposing"]) this[field] = init[field] ?? (field === "key" || field === "code" ? "" : false);
  }
};
const { wasdCameraStore, wasdCameraOptions, unlocksChat, remappedKey, isChatLocked, setChatTyping, listenForWasdCamera, LOCKED_CHAT_TEXT, LOCKED_CHAT_COLOR } =
  await import("../client/plugins/wasdCamera.js");

const key = (key, more = {}) => ({ key, code: more.code ?? "Key" + key.toUpperCase(), shiftKey: false, ctrlKey: false, altKey: false, metaKey: false, ...more });
const defaults = wasdCameraStore.defaults;

// Its options and defaults (Key Remapping's camera ones): off; WASD for the camera; nothing else.
assert.equal(wasdCameraStore.getState().enabled, false);
assert.deepEqual(wasdCameraOptions.map((option) => option.key), ["cameraRemap", "up", "down", "left", "right"]);
assert.deepEqual([defaults.up, defaults.down, defaults.left, defaults.right], ["W", "S", "A", "D"]);
assert.equal(defaults.cameraRemap, true);
assert.equal(LOCKED_CHAT_TEXT, "Press Enter to Chat...");
assert.equal(LOCKED_CHAT_COLOR, "#ffffff");

// Enter, "/" and ":" start typing; nothing else does, nor Enter with a modifier.
assert.equal(unlocksChat(key("Enter")), true);
assert.equal(unlocksChat(key("/")), true);
assert.equal(unlocksChat(key(":", { shiftKey: true })), true);
assert.equal(unlocksChat(key("w")), false);
assert.equal(unlocksChat(key("Enter", { shiftKey: true })), false);
assert.equal(unlocksChat(key("Enter", { ctrlKey: true })), false);

// Locked: WASD are the arrows; nothing while typing, with the option off, or for any other key.
assert.deepEqual(remappedKey(key("w"), defaults, true), { key: "ArrowUp", code: "ArrowUp" });
assert.deepEqual(remappedKey(key("a"), defaults, true), { key: "ArrowLeft", code: "ArrowLeft" });
assert.deepEqual(remappedKey(key("d"), defaults, true), { key: "ArrowRight", code: "ArrowRight" });
assert.equal(remappedKey(key("w"), defaults, false), null, "typing");
assert.equal(remappedKey(key("w"), { ...defaults, cameraRemap: false }, true), null);
assert.equal(remappedKey(key("1"), defaults, true), null, "no F-keys");
assert.equal(remappedKey(key("Escape"), defaults, true), null);
assert.equal(remappedKey(key("w", { ctrlKey: true }), defaults, true), null, "Ctrl+W is not W");
assert.deepEqual(remappedKey(key("i"), { ...defaults, up: "I" }, true), { key: "ArrowUp", code: "ArrowUp" }, "a key of the player's own");

// The lock: the plugin on and not typing.
wasdCameraStore.setEnabled(true);
assert.equal(isChatLocked(), true);
setChatTyping(true);
assert.equal(isChatLocked(), false);
setChatTyping(false);
assert.equal(isChatLocked(), true);

// The listener: W goes on as ArrowUp, and no further itself; its release releases ArrowUp even once typing.
const page = new EventTarget();
const seen = [];
const stop = listenForWasdCamera(page);
page.addEventListener("keydown", (event) => seen.push("down " + event.key), true);
page.addEventListener("keyup", (event) => seen.push("up " + event.key), true);
page.dispatchEvent(new KeyboardEvent("keydown", { key: "w", code: "KeyW", cancelable: true }));
setChatTyping(true);
page.dispatchEvent(new KeyboardEvent("keyup", { key: "w", code: "KeyW" }));
page.dispatchEvent(new KeyboardEvent("keydown", { key: "w", code: "KeyW", cancelable: true }));
assert.deepEqual(seen, ["down ArrowUp", "up ArrowUp", "up w", "down w"]);
stop();
setChatTyping(false);
wasdCameraStore.setEnabled(false);

console.log("wasd camera ok");
