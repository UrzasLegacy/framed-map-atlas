const {test} = require("node:test");
const assert = require("node:assert/strict");
const {pack} = require("./packing.js");

function readItem(command, prefix) {
  assert.ok(command.startsWith(prefix));
  const [, id, fields, count] = /^(\w+)\[(.*)\](?: (\d+))?$/.exec(command.slice(prefix.length));
  const json = fields.replace(/"(?:[^"\\]|\\.)*"|[a-zA-Z_][a-zA-Z_0-9]*|=/g, token => {
    if (token.startsWith('"')) return token;
    return token === "=" ? ":" : JSON.stringify(token);
  });
  return {id, components:JSON.parse("{" + json + "}"), count:Number(count || 1)};
}

function check(selections, mode = "console", player = "SixteenCharName1") {
  const result = pack(selections, player, undefined, mode);
  const ids = [], roots = [];
  let bundles = 0;
  function visit(item) {
    const fields = item.components;
    if (item.id === "filled_map") {
      const count = item.count ?? 1;
      assert.ok(count >= 1 && count <= 64);
      ids.push(...Array(count).fill(fields.map_id));
    } else if (item.id === "bundle") {
      bundles++;
      const start = ids.length;
      for (const map of fields.bundle_contents) {
        assert.equal(map.id, "filled_map");
        visit(map);
      }
      assert.ok(ids.length - start <= 64 && ids.length > start);
    } else {
      assert.equal(item.id, "shulker_box");
      assert.ok(fields.container.length >= 2 && fields.container.length <= 27);
      fields.container.forEach((entry, i) => {
        assert.equal(entry.slot, i);
        visit(entry.item);
      });
    }
  }
  for (const cmd of result.commands) {
    assert.ok(Buffer.byteLength(cmd) <= (mode === "chat" ? 256 : 2000));
    const root = readItem(cmd, (mode === "chat" ? "/" : "") + "minecraft:give " + player + " ");
    roots.push(root);
    visit(root);
  }
  assert.deepEqual(ids, selections.flatMap(s => s.tiles.map(t => t.id)));
  assert.equal(result.placements, ids.length);
  assert.equal(result.bundles, bundles);
  return roots;
}

const art = (title, ids) => ({title, tiles:ids.map(id => ({id}))});
const repeated = id => Array(32).fill(id);

test("gives a loose named map, a stack or a full direct bundle", () => {
  const [map] = check([art('A "wave"', [100042])], "chat", "@s");
  assert.equal(map.id, "filled_map");
  assert.equal(map.components.custom_name, 'A "wave"');
  const [stack] = check([art("Wall", Array(64).fill(100042))]);
  assert.equal(stack.count, 64);
  const [bundle] = check([art("Sky", [...repeated(100042), ...repeated(100043)])]);
  assert.equal(bundle.id, "bundle");
  assert.equal(bundle.components.custom_name, "Sky");
});

test("neighboring singles keep distinct names inside a shared bundle", () => {
  const names = ["A=B","B","C"];
  const [bundle] = check(names.map(name => art(name, [100001])));
  assert.equal(bundle.id, "bundle");
  assert.deepEqual(bundle.components.bundle_contents.map(m => m.components.custom_name), names);
});

test("packs distinct artwork bundles together; direct tail and oversized selections fit", () => {
  const works = Array.from({length:28}, (_, i) => art("Art " + i,[100001,100002]));
  const [box] = check(works);
  assert.equal(box.id, "shulker_box");
  assert.deepEqual(box.components.container.map(s => s.item.components.custom_name),
    works.slice(0,box.components.container.length).map(s => s.title));
  const many = [
    art('Large "🌊"'.repeat(40), Array.from({length:150}, (_, i) => 100100+i)),
    art("Black", Array(129).fill(100000)), ...works
  ];
  for (const mode of ["chat","console"]) check(many, mode);
  assert.deepEqual(check([]), []);
  assert.throws(() => pack([], "@s"), /player name/);
  assert.match(pack([art("Fern",[1])], "Ali", {1:100042}).commands[0], /map_id=100042/);
});

