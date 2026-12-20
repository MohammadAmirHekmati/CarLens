const test = require("node:test");
const assert = require("node:assert/strict");
const { parse, prices, urlFor } = require("./pricing");
const key = "peugeot/207i";
const card = (id, amount, title = "پژو") =>
  `<article><a href="/v/car/${id}"><h2>${title}</h2><div>${amount} تومان</div></a></article>`;
const html = [
  card("a", "۱,۰۰۰,۰۰۰,۰۰۰"),
  card("b", "٢٬٠٠٠٬٠٠٠٬٠٠٠"),
  card("c", "1500000000"),
  card("d", "1000000000", "حواله"),
  card("a", "۱,۰۰۰,۰۰۰,۰۰۰"),
  card("e", "1000"),
  card("f", "99000000000"),
].join("");
test("filters duplicate, nominal, transfer and outlying prices", () => {
  const data = parse(html, key);
  assert.deepEqual(
    data.items.map((a) => a.price),
    [1e9, 1.5e9, 2e9]
  );
  assert.equal(data.median, 1.5e9);
  assert.throws(() => parse("", key));
  assert.throws(() => urlFor("../"));
});
test("concurrent requests and cached prices use a single fetch", async (t) => {
  const request = t.mock.method(
    global,
    "fetch",
    async () => new Response(html)
  );
  await Promise.all([prices(key), prices(key)]);
  await prices(key);
  assert.equal(request.mock.callCount(), 1);
});
