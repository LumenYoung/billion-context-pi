import assert from "node:assert/strict";
import { test } from "node:test";
import { coreOutToAgentMessages } from "../src/messages.js";
import { sanitizeToolPairing } from "../src/tool-pair-sanitizer.js";
import { acquire, capture, fixture, type Message } from "./readonly-fixture.js";
import type { AcpReadonlyRecord } from "../src/readonly-context.js";

const allowWithoutBash = (record: AcpReadonlyRecord): string | null =>
  record.provenanceComplete && !record.toolNames.includes("bash") ? record.text : null;

function uncompressed() {
  const input = fixture();
  input.transformed = input.originals;
  input.projectedOutput = coreOutToAgentMessages(input.transformed, input.originalMessages);
  input.output = [...input.projectedOutput];
  return input;
}

async function assertDenied(input: ReturnType<typeof uncompressed>) {
  const lease = await acquire(capture(input), { sanitize: allowWithoutBash });
  try {
    assert.ok((await lease.context()).records.some((record) => record.text.includes("Task: diagnose safely")));
    assert.ok(!JSON.stringify(await lease.context()).includes("secret-secret"));
    assert.deepEqual((await lease.search({ query: "secret-secret" })).records, []);
    await assert.rejects(lease.decompress({ ref: "b1" }), { code: "unknown_ref" });
  } finally { lease.release(); }
}

test("host system messages cannot shift current-view references or bypass tool disclosure", async () => {
  const input = uncompressed();
  input.output.unshift({ role: "system", content: "Host policy" } as unknown as Message);
  const lease = await acquire(capture(input));
  try {
    const evidence = (await lease.context()).records.find((record) => record.kind === "tool-result" && record.text.includes("secret-secret"))!;
    assert.ok(evidence);
    assert.equal(evidence.ref, input.state.messageRefs.byRaw.result);
    assert.deepEqual(evidence.toolNames, ["bash"]);
    assert.equal(evidence.provenanceComplete, true);
  } finally { lease.release(); }
  await assertDenied(input);
});

test("upstream orphan-result removal cannot reattribute later compress anchors", async () => {
  const input = uncompressed();
  const call = input.projectedOutput[1]!;
  const sanitized = sanitizeToolPairing(input.output.filter((message) => message !== call));
  assert.deepEqual(sanitized.droppedResults, ["read-1"]);
  input.output = sanitized.messages;
  const lease = await acquire(capture(input));
  try {
    const anchor = (await lease.context()).records.find((record) => record.kind === "tool-call" && record.text.includes("Summary reveals"))!;
    assert.ok(anchor);
    assert.ok(anchor.toolNames.includes("bash"));
    assert.ok(anchor.toolNames.includes("compress"));
  } finally { lease.release(); }
  await assertDenied(input);
});

test("reordered output retains source provenance instead of trusting final positions", async () => {
  const input = uncompressed();
  input.output.reverse();
  await assertDenied(input);
});

test("inserted or replaced messages are unknown even when they copy known text", async () => {
  const input = uncompressed();
  input.output = input.output.map((message) => ({ ...message }));
  const lease = await acquire(capture(input));
  try {
    assert.ok((await lease.context()).records.every((record) => record.kind === "synthetic" && !record.provenanceComplete));
  } finally { lease.release(); }
  const denied = await acquire(capture(input), { sanitize: allowWithoutBash });
  try { assert.deepEqual((await denied.context()).records, []); }
  finally { denied.release(); }
});

test("ambiguous source-object aliases fail disclosure closed", async () => {
  const input = uncompressed();
  input.projectedOutput[2] = input.projectedOutput[0]!;
  input.output = [...input.projectedOutput];
  const lease = await acquire(capture(input));
  try {
    const aliases = (await lease.context()).records.filter((record) => record.text.includes("Task: diagnose safely"));
    assert.equal(aliases.length, 2);
    assert.ok(aliases.every((record) => !record.provenanceComplete && record.kind === "synthetic"));
  } finally { lease.release(); }
});

test("inconsistent source conversion metadata fails capture closed", async () => {
  const input = uncompressed();
  input.projectedOutput.pop();
  const bridge = capture(input);
  const result = await bridge.acquire({ version: 1, sessionId: "session-a", signal: new AbortController().signal, sanitize: allowWithoutBash, respond: () => {} });
  assert.deepEqual(result, { ok: false, error: "invalid_request" });
});
