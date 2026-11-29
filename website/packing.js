"use strict";
/* Shared by the gallery and the offline importer. */
const Packing = (() => {
  const encoder = new TextEncoder();
  const bytes = text => encoder.encode(text).length;

  function positionName({row, col}) {
    if (!Number.isSafeInteger(row) || row < 1 || !Number.isSafeInteger(col) || col < 1) {
      throw Error("Artwork tile has an invalid row or column.");
    }
    return (row - 1) + "-" + (col - 1);
  }

  // Item arguments use "=" between components and values; nested item stacks use ":".
  function stack(id, name, component, value, count = 1) {
    const label = name ? JSON.stringify(name) : "";
    const direct = id + "[" + (label ? "custom_name=" + label + "," : "") +
      component + "=" + value + "]" + (count > 1 ? " " + count : "");
    const nested = "{id:" + id + (count > 1 ? ",count:" + count : "") + ",components:{" +
      (label ? "custom_name:" + label + "," : "") + component + ":" + value + "}}";
    return {id, direct, nested};
  }

  function packedItem(runs, label) {
    if (runs.length === 1) {
      const {id, name, count} = runs[0];
      return stack("filled_map", name || label, "map_id", id, count);
    }
    const contents = runs.map(r => stack("filled_map", r.name, "map_id", r.id, r.count).nested);
    return stack("bundle", label, "bundle_contents", "[" + contents.join(",") + "]");
  }

  function pack(selections, player, remap, mode = "console") {
    const chat = mode === "chat";
    if (!(chat && player === "@s") && !/^[A-Za-z0-9_]{1,16}$/.test(player)) {
      throw Error("Enter an online Java player name (1–16 letters, digits or underscores).");
    }
    const limit = chat ? 256 : 2000;
    const give = (chat ? "/" : "") + "minecraft:give " + player + " ";
    const available = limit - bytes(give);
    const boxPrefix = "shulker_box[container=[";
    const boxOverhead = bytes(boxPrefix + "]]");
    const commands = [];
    let pending = [], slots = [], boxSize = boxOverhead, bundles = 0, placements = 0;
    function flush() {
      if (pending.length === 1) commands.push(give + pending[0].direct);
      if (pending.length > 1) commands.push(give + boxPrefix + slots.join(",") + "]]");
      pending = [];
      slots = [];
      boxSize = boxOverhead;
    }
    function addItem(item) {
      const slot = index => "{slot:" + index + ",item:" + item.nested + "}";
      let entry = slot(pending.length);
      if (pending.length && (pending.length === 27 || boxSize + 1 + bytes(entry) > available)) {
        flush();
        entry = slot(0);
      }
      boxSize += bytes(entry) + (pending.length ? 1 : 0);
      pending.push(item);
      slots.push(entry);
      if (item.id === "bundle") bundles++;
    }
    function emitGroup(tiles, title) {
      let start = 0, part = 1;
      while (start < tiles.length) {
        const partLabel = title && part > 1 ? " #" + part : "";
        const label = title + partLabel;
        const runs = [];
        let item, end = start;
        while (end < tiles.length && end - start < 64) {
          const tile = tiles[end];
          const last = runs[runs.length - 1];
          if (last && last.id === tile.id && last.name === tile.name) last.count++;
          else runs.push({...tile, count: 1});
          const candidate = packedItem(runs, label);
          if (bytes(candidate.direct) > available) break;
          item = candidate;
          end++;
        }
        if (!item) {
          // Only shorten the display name when even one loose map cannot fit.
          const tile = tiles[start], name = title || tile.name;
          let shortened = "";
          for (const char of name) {
            const candidate = stack("filled_map", shortened + char + "…" + partLabel, "map_id", tile.id);
            if (bytes(candidate.direct) > available) break;
            shortened += char;
          }
          item = stack("filled_map", shortened + "…" + partLabel, "map_id", tile.id);
          end++;
        }
        addItem(item);
        placements += end - start;
        start = end;
        part++;
      }
    }

    let singles = [];
    for (const selection of selections) {
      if (!selection.tiles.length) continue;
      const title = selection.title || selection.tiles.find(t => t.name)?.name || "";
      const tiles = selection.tiles.map(tile => {
        const id = remap ? remap[tile.id] : tile.id;
        if (!Number.isInteger(id) || id < 0 || id > 2147483647) throw Error("Invalid destination map ID");
        const positioned = selection.kind === "art" || selection.artworkKey ||
          (selection.tiles.length > 1 && (tile.row !== undefined || tile.col !== undefined));
        return {id, name: positioned ? positionName(tile) : ""};
      });
      if (tiles.length === 1) {
        singles.push({id: tiles[0].id, name: tiles[0].name || title});
      } else {
        emitGroup(singles, "");
        singles = [];
        emitGroup(tiles, title);
      }
    }
    emitGroup(singles, "");
    flush();
    return {commands, bundles, placements};
  }
  return {pack, positionName};
})();
if (typeof module !== "undefined") module.exports = Packing;
