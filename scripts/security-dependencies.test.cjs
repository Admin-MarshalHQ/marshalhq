const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createRequire } = require("node:module");
const { packages } = require("../package-lock.json");

// Include nested copies. A top-level version alone cannot verify the adapter or framework.
test("resolved framework, authentication, CSS and queue packages meet the reviewed patch levels", () => {
  const floors = {
    next: [16, 5, 1],
    "next-auth": [5, 0, 0],
    "@auth/core": [0, 41, 3],
    postcss: [8, 5, 23],
    minimatch: [11, 0, 12],
  };
  for (const [name, floor] of Object.entries(floors)) {
    const matches = Object.entries(packages).filter(([key]) => key.split("node_modules/").pop() === name);
    assert.ok(matches.length, "Expected " + name + " in the lockfile");
    for (const [path, { version }] of matches) {
      if (name === "next-auth" && version.startsWith("5.0.0-beta.")) {
        assert.ok(Number(version.slice("5.0.0-beta.".length)) >= 32, path + " " + version);
        continue;
      }
      assert.match(version, /^\d+\.\d+\.\d+$/, path);
      const actual = version.split(".").map(Number);
      const firstDifference = actual.findIndex((part, index) => part !== floor[index]);
      assert.ok(firstDifference === -1 || actual[firstDifference] > floor[firstDifference], path + " " + version);
    }
  }
});

test("the queue SDK can load its scoped matcher and select only the configured mail consumer", async () => {
  const { functions } = require("../vercel.json");
  const fromQueue = createRequire(require.resolve("@vercel/queue"));
  const { minimatch } = fromQueue("minimatch");
  const consumers = file => Object.entries(functions)
    .filter(([pattern]) => minimatch(file, pattern))
    .flatMap(([, config]) => config.experimentalTriggers ?? []);
  assert.deepEqual(consumers("app/api/queues/shift-mail/route.ts"), [
    { type: "queue/v2beta", topic: "setru-shift-mail" },
  ]);
  assert.deepEqual(consumers("app/api/cron/mail/route.ts"), []);
  const sdk = await import("@vercel/queue");
  assert.equal(typeof sdk.handleCallback, "function");
  assert.equal(typeof sdk.send, "function");
});
