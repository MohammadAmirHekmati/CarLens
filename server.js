const express = require("express");
const { prices } = require("./pricing");
const cars = require("./cars.json");
const app = express();
app.get("/prices", async (req, res) => {
  const key = req.query.model;
  if (typeof key !== "string" || !Object.hasOwn(cars, key))
    return res.status(400).json({ models: Object.keys(cars) });
  try {
    res.json(await prices(key));
  } catch (error) {
    res.status(503).json({ error: error.message });
  }
});
app.listen(process.env.PORT || 3000);
