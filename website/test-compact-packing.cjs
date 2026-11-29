const {test} = require("node:test");
const assert = require("node:assert/strict");
const {pack} = require("./packing.js");

function checkBoxes(selections, mode, player) {
  const result = pack(selections, player, undefined, mode);
  const ids = [];
  for (const command of result.commands) {
    const prefix = (mode === "chat" ? "/" : "") + "minecraft:give " + player + " shulker_box[container=";
    assert.ok(command.startsWith(prefix) && command.endsWith("]"));
    assert.ok(Buffer.byteLength(command) <= (mode === "chat" ? 256 : 2000));
    // This generator only uses JSON strings, bare identifiers, numbers, lists and compounds.
    const slots = JSON.parse(command.slice(prefix.length, -1).replace(
      /"(?:[^"\\]|\\.)*"|[a-zA-Z_][a-zA-Z_0-9]*/g, token => token.startsWith('"') ? token : JSON.stringify(token)
    ));
    assert.ok(slots.length > 0 && slots.length <= 27);
    for (const [index, {slot, item}] of slots.entries()) {
      assert.equal(slot, index);
      assert.equal(item.id, "bundle");
      let count = 0;
      for (const map of item.components.bundle_contents) {
        assert.equal(map.id, "filled_map");
        assert.deepEqual(Object.keys(map.components), ["map_id"]);
        const copies = map.count ?? 1;
        count += copies;
        ids.push(...Array(copies).fill(map.components.map_id));
      }
      assert.ok(count > 0 && count <= 64);
    }
  }
  assert.deepEqual(ids, selections.flatMap(s => s.tiles.map(t => t.id)));
  assert.equal(result.placements, ids.length);
  return result;
}

test("console and chat preserve placements across byte, slot and bundle boundaries", () => {
  const selections = [
    {title: 'Wide "wall" 🌊'.repeat(18), tiles: Array.from({length:150}, (_, i) => ({id:100100+i}))},
    {title: "Black", tiles: Array.from({length:129}, () => ({id:100000}))},
    ...Array.from({length:32}, (_, i) => ({title:"", tiles:[{id:100000+i}]}))
  ];
  for (const mode of ["chat", "console"]) checkBoxes(selections, mode, "SixteenCharName1");
});

test("bundle keeps the artwork name and combines adjacent identical maps only", () => {
  const title = 'A "wave"';
  const result = checkBoxes([{title, tiles:[{id:100042}, {id:100042}, {id:100043}, {id:100042}]}], "console", "Ali");
  assert.equal(result.bundles, 1);
  assert.ok(result.commands[0].includes("custom_name:" + JSON.stringify(title)));
  assert.ok(result.commands[0].includes("count:2"));
  checkBoxes([{title:"Fern", tiles:[{id:100042}]}], "chat", "@s");
  assert.throws(() => pack([], "@s"), /player name/);
  assert.match(pack([{tiles:[{id:1}]}], "Ali", {1:100042}).commands[0], /map_id:100042/);
});
