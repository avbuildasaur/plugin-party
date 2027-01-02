import assert from "node:assert/strict";
import test from "node:test";
import { keepLocalClaim, type BoardJob } from "./job-board";

function job(patch: Partial<BoardJob>): BoardJob {
  return {
    id: "job-1",
    posterId: "poster",
    posterName: "Poster",
    brief: "Fix the vocal",
    problem: "Fix the vocal",
    work: "Tune it",
    done: "It sits in the mix",
    bountySats: 2000,
    length: "8 bars",
    turnaround: "2026-08-01",
    tags: [],
    autoAccept: true,
    autoAcceptNames: ["worker"],
    status: "open",
    createdAt: 1,
    ...patch,
  };
}

test("a refresh does not undo an accept the server has not stored yet", () => {
  const kept = keepLocalClaim(
    job({ status: "filled", assigneeId: "worker", assigneeName: "Worker" }),
    job({ status: "open", problem: "Newer copy" }),
  );
  assert.equal(kept.status, "filled");
  assert.equal(kept.assigneeId, "worker");
  assert.equal(kept.problem, "Newer copy");
});

test("a stored open job stays open when nobody has accepted it locally", () => {
  const remote = job({ status: "open" });
  assert.equal(keepLocalClaim(remote, remote), remote);
});
