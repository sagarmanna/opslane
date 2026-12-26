import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { assign, loadState, saveState, validateRequest, type QueueState, type RequestRecord } from "../lib/queue";

function fixture(): QueueState {
  return {
    agents: [
      { id: "A1", name: "Anika", skills: ["api", "ui"], capacity: 4 },
      { id: "A2", name: "Dev", skills: ["api", "data"], capacity: 5 },
      { id: "A3", name: "Mira", skills: ["ui", "data"], capacity: 3 },
    ], requests: [],
  };
}

function request(id: string, skill: RequestRecord["skill"], effortPoints: number, priority = 1, createdAt = "2026-11-10T09:00:00.000Z", extra: Partial<RequestRecord> = {}): RequestRecord {
  return { id, title: id, skill, effortPoints, priority: priority as RequestRecord["priority"], createdAt, assignedAgentId: null, unassignedReason: null, ...extra };
}

test("orders requests and chooses the agent with the most capacity left", () => {
  const state = fixture();
  state.requests = [request("R4", "api", 1, 2), request("R3", "api", 1, 1, "2026-11-10T09:01:00.000Z"), request("R2", "api", 2), request("R1", "api", 3)];
  const summary = assign(state);
  assert.deepEqual(summary.assignedRequestIds, ["R1", "R2", "R3", "R4"]);
  assert.equal(state.requests.find((item) => item.id === "R1")?.assignedAgentId, "A2");
  assert.equal(state.requests.find((item) => item.id === "R2")?.assignedAgentId, "A1");
  assert.equal(state.requests.find((item) => item.id === "R3")?.assignedAgentId, "A1");
  assert.equal(state.requests.find((item) => item.id === "R4")?.assignedAgentId, "A2");
});

test("breaks equal remaining-capacity ties by lowest agent ID", () => {
  const state: QueueState = { agents: [
    { id: "A2", name: "Second", skills: ["ui"], capacity: 4 },
    { id: "A1", name: "First", skills: ["ui"], capacity: 4 },
  ], requests: [request("R1", "ui", 2)] };
  assign(state);
  assert.equal(state.requests[0].assignedAgentId, "A1");
});

test("keeps no_matching_skill distinct from no_capacity", () => {
  const state = fixture();
  state.requests = [request("R1", "security", 1), request("R2", "ui", 5)];
  assert.deepEqual(assign(state).unassigned, [{ id: "R1", reason: "no_matching_skill" }, { id: "R2", reason: "no_capacity" }]);
});

test("preserves current assignments and is idempotent on a second run", () => {
  const state = fixture();
  state.requests = [
    request("R1", "api", 3, 1, "2026-11-10T09:00:00.000Z", { assignedAgentId: "A1" }),
    request("R0", "api", 4, 1, "2026-11-10T08:00:00.000Z", { assignedAgentId: "A2" }),
    request("R2", "api", 2, 2),
  ];
  assert.equal(assign(state).assignedCount, 0);
  const snapshot = structuredClone(state);
  const second = assign(state);
  assert.deepEqual(second.assignedRequestIds, []);
  assert.deepEqual(state, snapshot);
  assert.deepEqual(second.unassigned, [{ id: "R2", reason: "no_capacity" }]);
});

test("validates malformed input and every supported request field", () => {
  assert.deepEqual(validateRequest({ title: "Valid title", priority: 2, skill: "data", effortPoints: 3 }), []);
  assert.deepEqual(validateRequest(null), ["Body must be a JSON object."]);
  assert.equal(validateRequest({ title: "x", priority: 4, skill: "other", effortPoints: 1.5 }).length, 4);
});

test("new requests and assignments survive loading the store again", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "quickops-test-"));
  const file = path.join(directory, "queue.json");
  try {
    const state = await loadState(file);
    assert.equal(state.requests.length, 9);
    assert.equal(state.agents.find((agent) => agent.id === "A2")?.capacity, 5);
    state.requests.push(request("R-new", "security", 1));
    assign(state);
    await saveState(state, file);
    const restored = await loadState(file);
    assert.ok(restored.requests.some((item) => item.id === "R-new" && item.unassignedReason === "no_matching_skill"));
    assert.deepEqual(assign(restored).assignedRequestIds, []);
  } finally { await rm(directory, { recursive: true, force: true }); }
});
