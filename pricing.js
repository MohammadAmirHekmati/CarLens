const cars = require("./cars.json");
const cache = new Map();
const pending = new Map();
const ttl = 300000;

function urlFor(key) {
  if (!Object.prototype.hasOwnProperty.call(cars, key))
    throw Error("مدل نامعتبر");
  return "https://divar.ir/s/mashhad/car/" + key;
}

function parse(html, key) {
  const ads = new Map();
  for (const [card] of html.matchAll(/<article\b[^>]*>[\s\S]*?<\/article>/gi)) {
    const href = card.match(/href="(\/v\/[^"]+)"/)?.[1];
    const title = card
      .match(/<h2\b[^>]*>(.*?)<\/h2>/s)?.[1]
      ?.replace(/<[^>]+>/g, "");
    if (
      !href ||
      !title ||
      /حواله|پیش[\s‌-]*پرداخت|اقساط|معاوضه|پیش[\s‌-]*فروش|خریدار/.test(title)
    )
      continue;
    const text = card
      .replace(/<[^>]+>/g, " ")
      .replace(/[۰-۹٠-٩]/g, (ch) => ch.charCodeAt(0) & 15);
    const price = Number(
      text.match(/\b([0-9,٬]+)\s*تومان/)?.[1]?.replace(/[,٬]/g, "")
    );
    if (!Number.isSafeInteger(price) || price < 50000000) continue;
    ads.set(href.split("/").pop(), {
      title,
      price,
      link: "https://divar.ir" + href,
    });
  }
  const items = [...ads.values()].sort((a, b) => a.price - b.price);
  if (items.length < 3) throw Error("آگهی معتبر کافی دریافت نشد");
  const middle = Math.floor(items.length / 2);
  const median =
    (items[middle].price + items[Math.floor((items.length - 1) / 2)].price) / 2;
  const results = items.filter(
    (a) => a.price >= median * 0.4 && a.price <= median * 2.5
  );
  if (results.length < 3) throw Error("تعداد قیمت‌های قابل مقایسه کم است");
  const mid = (results.length - 1) / 2;
  return {
    items: results,
    min: results[0].price,
    max: results[results.length - 1].price,
    median:
      (results[Math.floor(mid)].price + results[Math.ceil(mid)].price) / 2,
    time: Date.now(),
    url: urlFor(key),
  };
}

async function download(key) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(urlFor(key), { signal: controller.signal });
    if (!response.ok) throw Error("پاسخ دیوار " + response.status);
    return importPage(await response.text(), key);
  } finally {
    clearTimeout(timer);
  }
}

async function prices(key) {
  const previous = cache.get(key);
  if (previous && Date.now() - previous.time < ttl) return previous;
  if (!pending.has(key))
    pending.set(
      key,
      download(key).finally(() => pending.delete(key))
    );
  return pending.get(key);
}
function importPage(html, key) {
  const data = parse(html, key);
  cache.set(key, data);
  return data;
}
module.exports = { prices, parse, urlFor, importPage };
