/**
 * A member can vote while a refresh is reading. This runs the page's own
 * loadData and castVote, cut from index.html, against a hub that answers when
 * the test says so.
 */
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, it, expect } from "vitest";
import * as logic from "../src/logic.js";

const src = readFileSync(new URL("../src/index.html", import.meta.url), "utf8");
const cut = (from, to) => {
  const a = src.indexOf(from), b = src.indexOf(to, a);
  if (a < 0 || b < 0) throw new Error(`not found in index.html: ${a < 0 ? from : to}`);
  return src.slice(a, b);
};

/** `hooks.read` runs after a votes read is taken, before it is answered; `hooks.write` the same for a vote. */
function page(hooks) {
  const votes = [];
  const fetch = async (_url, { body }) => {
    const { sql, params } = JSON.parse(body);
    if (/^INSERT/.test(sql)) {
      const [id, meeting_id, motion_id, voter_id, vote] = params;
      votes.push({ id, meeting_id, motion_id, voter_id, vote });
      await hooks.write?.();
      return { ok: true, status: 200, json: async () => ({ changed: 1 }) };
    }
    let rows = [];
    if (/__meetings/.test(sql)) rows = [{ id: "m", status: "draft" }];
    else if (/__motions/.test(sql)) rows = [{ id: "mo", meeting_id: "m", sort_order: 0, created_at: "x" }];
    else { rows = [...votes]; await hooks.read?.(); }
    return { ok: true, status: 200, json: async () => ({ rows }) };
  };
  return new Function("fetch", "logic", `
    const { makeRowReader, isAdopted, myVote, tally, failureLine, unchangedLine } = logic;
    const DB = "/db", ME = { id: "me" }, isBoard = () => true, render = () => {}, showError = (m) => { throw new Error(m); };
    const nowIso = () => "now", uid = () => "v-mine", meetingById = (id) => meetings.find((m) => m.id === id);
    let meetings = [], motions = [], votes = [], detailId = null;
    ${cut("let writes = 0;", "// Only wording this app wrote")}
    ${cut("const readMotions", "function seedDemo")}
    ${cut("async function castVote", "// ── Modals")}
    return { loadData, castVote: () => castVote("mo", "yea"), tally: () => tally(votes, "mo").yea };
  `)(fetch, logic);
}

describe("voting around a refresh", () => {
  it("a refresh whose votes were read before the vote does not drop it", async () => {
    const hooks = {};
    const p = page(hooks);
    await p.loadData();
    hooks.read = async () => { hooks.read = null; await p.castVote(); };
    await p.loadData();
    expect(p.tally()).toBe(1);
  });

  it("nor does one that read the vote before its answer came back count it twice", async () => {
    const hooks = {};
    const p = page(hooks);
    await p.loadData();
    hooks.write = () => p.loadData();
    await p.castVote();
    expect(p.tally()).toBe(1);
  });
});

describe("the assistant's vote tally", () => {
  it("is one whole row per motion, the latest first", () => {
    const db = new DatabaseSync(":memory:");
    db.exec("CREATE TABLE app_board_minutes__votes (id, motion_id, vote, created_at)");
    const add = db.prepare("INSERT INTO app_board_minutes__votes VALUES (?, ?, ?, ?)");
    for (let i = 0; i < 300; i++) for (const vote of ["yea", "yea", "nay", "abstain"]) add.run("", `mo${i}`, vote, String(1000 + i));
    const rows = db.prepare(readFileSync(new URL("../src/queries/vote_tally.sql", import.meta.url), "utf8")).all();
    expect(rows).toHaveLength(300);
    expect({ ...rows[0] }).toEqual({ motion_id: "mo299", yea: 2, nay: 1, abstain: 1 });
  });
});
