import assert from "node:assert/strict";
import test from "node:test";
import { describeNotice, encodePostTarget, newlyAddedNames, noticeRecipients } from "./notification-copy.ts";

const actor = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";

test("a notice is never for the actor, and only for real accounts", () => {
  const rows = noticeRecipients([
    { userId: other, actorId: actor, kind: "gas" },
    { userId: actor, actorId: actor, kind: "gas" },
    { userId: "guest", actorId: actor, kind: "gas" },
    { userId: other, actorId: "me", kind: "gas" },
  ]);
  assert.deepEqual(rows.map((row) => row.userId), [other]);
});

test("only names newly added to an auto-accept list are notified", () => {
  assert.deepEqual(newlyAddedNames(["Vox", "pitch"], ["vox", "@Pitch", "Nova"]), ["Nova"]);
  assert.deepEqual(newlyAddedNames([], ["@Nova", "nova"]), ["Nova"]);
});

test("each event reads as one line for the other person", () => {
  const post = encodePostTarget("note", "pro-q", "note-1");
  assert.equal(
    describeNotice({ kind: "job_auto_accepted", actorName: "Nova", targetId: "job-1", jobTitle: "tune the vocal" }).text,
    "Nova was auto-accepted on tune the vocal.",
  );
  assert.equal(describeNotice({ kind: "job_message", actorName: "Nova", targetId: "job-1", jobTitle: "tune the vocal" }).text, "Nova replied on tune the vocal.");
  assert.equal(
    describeNotice({ kind: "job_completed", actorName: "Nova", targetId: "job-1", jobTitle: "tune the vocal" }).text,
    "Nova marked tune the vocal complete.",
  );
  assert.equal(
    describeNotice({ kind: "auto_accept_added", actorName: "Nova", targetId: "job-1" }).text,
    "Nova added you to their auto-accept list.",
  );
  assert.equal(describeNotice({ kind: "gas", actorName: "Nova", targetId: post }).text, "Nova gassed your note.");
  assert.equal(describeNotice({ kind: "super_fire", actorName: "Nova", targetId: post }).text, "Nova super fired your note.");
  assert.equal(describeNotice({ kind: "tip_expired", actorName: "Nova", targetId: null }).text, "Your $1 tip jar expired. Open your wallet to turn it back on.");
  assert.equal(
    describeNotice({ kind: "bounty_paid", actorName: "Alex", targetId: "job-1", jobTitle: "tune the vocal" }).text,
    "Alex paid the bounty for tune the vocal. It is waiting for a block, then it shows in your wallet.",
  );
  assert.equal(
    describeNotice({ kind: "plugin_post", actorName: "Nova", targetId: post, pluginName: "Pro-Q" }).text,
    "Nova posted on Pro-Q.",
  );
});

test("a missing target keeps the line and drops the link", () => {
  const gone = describeNotice({
    kind: "job_message",
    actorName: "Nova",
    targetId: "job-1",
    jobTitle: null,
    jobMissing: true,
  });
  assert.equal(gone.text, "Nova replied on a job.");
  assert.equal(gone.href, null);
  const post = describeNotice({
    kind: "plugin_post",
    actorName: "Nova",
    targetId: encodePostTarget("sound", "gone", "sound-1"),
    pluginMissing: true,
  });
  assert.equal(post.text, "Nova posted on a plugin.");
  assert.equal(post.href, null);
});

test("a live target links to the job or the post", () => {
  assert.equal(
    describeNotice({ kind: "job_completed", actorName: "Nova", targetId: "job-9", jobTitle: "hats" }).href,
    "/jobs#job-9",
  );
  assert.equal(
    describeNotice({ kind: "gas", actorName: "Nova", targetId: encodePostTarget("guide", "pro-q", "g1") }).href,
    "/plugin/pro-q#post-guide-g1",
  );
});
