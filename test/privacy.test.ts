import { expect, it } from "vite-plus/test";
import { Browser } from "./support/browser";
import { brokenDb, setOwner } from "./support/db";
import { HOST, OWNER_EMAIL, testEnv, textOf } from "./support/worker";

it("shows everyone the same self-contained policy, whatever the state of the server", async () => {
  await setOwner({ state: "pinned", generation: 1, email: OWNER_EMAIL });
  const visitor = new Browser();
  const pages = [];
  for (const env of [
    testEnv(),
    testEnv({ ACCESS_AUDIENCE: undefined }),
    testEnv({ OWNER_EMAIL: "alex.new@example.com" }),
    testEnv({ DB: brokenDb() }),
  ]) {
    const response = await visitor.get("/privacy", { env });
    expect(response.status).toBe(200);
    pages.push(await response.text());
  }
  expect(new Set(pages).size).toBe(1);
  const html = pages[0]!;
  expect(textOf(html)).toContain("Privacy policy");
  for (const hidden of [OWNER_EMAIL, HOST, "/assets/", "/src/", "<script"])
    expect(html).not.toContain(hidden);
  expect(html).toMatch(/<style>[^<]*\.max-w-2xl/);
});

it("answers paths under /privacy without naming a missing setting", async () => {
  const response = await new Browser().get("/privacy/anything", {
    env: testEnv({ ACCESS_AUDIENCE: undefined }),
  });
  expect(response.status).toBe(404);
  expect(await response.text()).toBe("Not found");
});
