"use strict";
/* Shared by the gallery and the offline importer. */
const Packing = (() => {
  const encoder = new TextEncoder();
  const bytes = value => encoder.encode(value).length;

  function mapStack(id, count) {
    return "{id:filled_map" + (count > 1 ? ",count:" + count : "") + ",components:{map_id:" + id + "}}";
  }

  function bundleSlot(slot, title, contents) {
    const name = title ? "custom_name:" + JSON.stringify(title) + "," : "";
    return "{slot:" + slot + ",item:{id:bundle,components:{" + name + "bundle_contents:[" + contents + "]}}}";
  }

  function pack(selections, player, remap, mode = "console") {
    const chat = mode === "chat";
    if (!(chat && player === "@s") && !/^[A-Za-z0-9_]{1,16}$/.test(player)) {
      throw Error("Enter an online Java player name (1–16 letters, digits or underscores).");
    }
    const limit = chat ? 256 : 2000;
    const prefix = (chat ? "/" : "") + "minecraft:give " + player + " shulker_box[container=[";
    const suffix = "]]";
    const commands = [];
    let slots = [], placements = 0, bundles = 0;
    function finishBox() {
      commands.push(prefix + slots.join(",") + suffix);
      slots = [];
    }
    for (const item of selections) {
      const title = item.title || item.tiles.find(tile => tile.name)?.name || "";
      const ids = item.tiles.map(tile => {
        const id = remap ? remap[tile.id] : tile.id;
        if (!Number.isInteger(id) || id < 0 || id > 2147483647) throw Error("Invalid destination map ID");
        return id;
      });
      let offset = 0, part = 1;
      while (offset < ids.length) {
        const partLabel = part > 1 ? " #" + part : "";
        let label = title + partLabel;
        const oneMap = mapStack(ids[offset], 1);
        // Keep a very long title from making even a single map impossible to give.
        if (bytes(prefix + bundleSlot(0, label, oneMap) + suffix) > limit) {
          let shortened = "";
          for (const character of title) {
            if (bytes(prefix + bundleSlot(0, shortened + character + "…" + partLabel, oneMap) + suffix) > limit) break;
            shortened += character;
          }
          label = shortened + "…" + partLabel;
        }
        const available = limit - bytes(prefix + bundleSlot(0, label, "") + suffix);
        const stacks = [];
        let size = 0, count = 0;
        while (count < 64 && offset + count < ids.length) {
          const id = ids[offset + count];
          let copies = 1;
          while (count + copies < 64 && ids[offset + count + copies] === id) copies++;
          let stack = mapStack(id, copies);
          if (size + stack.length > available && copies > 1) {
            copies = 1;
            stack = mapStack(id, copies);
          }
          if (size + stack.length > available) break;
          stacks.push(stack);
          size += stack.length + 1; // Comma before the next stack. Map stacks contain ASCII only.
          count += copies;
        }
        if (!count) throw Error("A map exceeds the command length budget.");
        const contents = stacks.join(",");
        let slot = bundleSlot(slots.length, label, contents);
        if (slots.length && (slots.length === 27 || bytes(prefix + [...slots, slot].join(",") + suffix) > limit)) {
          finishBox();
          slot = bundleSlot(0, label, contents);
        }
        slots.push(slot);
        offset += count;
        placements += count;
        part++;
        bundles++;
      }
    }
    if (slots.length) finishBox();
    return {commands, bundles, placements};
  }
  return {pack};
})();
if (typeof module !== "undefined") module.exports = Packing;
