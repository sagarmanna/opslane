import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

export const SKILLS = ["api", "ui", "data", "security"] as const;
export type Skill = (typeof SKILLS)[number];
export type UnassignedReason = "no_matching_skill" | "no_capacity";
export type Agent = { id: string; name: string; skills: Skill[]; capacity: number };
export type RequestRecord = {
  id: string;
  title: string;
  priority: 1 | 2 | 3;
  createdAt: string;
  skill: Skill;
  effortPoints: number;
  assignedAgentId: string | null;
  unassignedReason: UnassignedReason | null;
};
export type QueueState = { agents: Agent[]; requests: RequestRecord[] };
export type AssignmentSummary = {
  assignedCount: number;
  assignedRequestIds: string[];
  unassigned: { id: string; reason: UnassignedReason }[];
};

const DATA_FILE = process.env.QUICKOPS_DATA_FILE ?? path.join(process.cwd(), "data", "queue.json");
const SEED_FILE = path.join(process.cwd(), "data", "seed.json");
let writeQueue: Promise<unknown> = Promise.resolve();

function serialized<T>(operation: () => Promise<T>): Promise<T> {
  const current = writeQueue.then(operation, operation);
  writeQueue = current.then(() => undefined, () => undefined);
  return current;
}

async function writeJson(filePath: string, state: QueueState): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
  const temporary = `${filePath}.${randomUUID()}.tmp`;
  await writeFile(temporary, `${JSON.stringify(state, null, 2)}\n`, "utf8");
  await rename(temporary, filePath);
}

export async function loadState(filePath = DATA_FILE): Promise<QueueState> {
  return serialized(async () => {
    try {
      return JSON.parse(await readFile(/*turbopackIgnore: true*/ filePath, "utf8")) as QueueState;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      const initial = normalizeSeed(JSON.parse(await readFile(SEED_FILE, "utf8")));
      await writeJson(filePath, initial);
      return initial;
    }
  });
}

export async function saveState(state: QueueState, filePath = DATA_FILE): Promise<void> {
  await serialized(() => writeJson(filePath, state));
}

export function validateRequest(input: unknown): string[] {
  if (!input || typeof input !== "object" || Array.isArray(input)) return ["Body must be a JSON object."];
  const value = input as Record<string, unknown>;
  const errors: string[] = [];
  if (typeof value.title !== "string" || value.title.trim().length < 3 || value.title.trim().length > 120) errors.push("Title must be 3–120 characters.");
  if (value.priority !== 1 && value.priority !== 2 && value.priority !== 3) errors.push("Priority must be 1, 2, or 3.");
  if (typeof value.skill !== "string" || !SKILLS.includes(value.skill as Skill)) errors.push("Skill must be api, ui, data, or security.");
  if (!Number.isInteger(value.effortPoints) || Number(value.effortPoints) < 1 || Number(value.effortPoints) > 5) errors.push("Effort points must be an integer from 1 to 5.");
  return errors;
}

export function createRequest(input: unknown): RequestRecord {
  const value = input as { title: string; priority: 1 | 2 | 3; skill: Skill; effortPoints: number };
  return {
    id: `R-${randomUUID()}`,
    title: value.title.trim(),
    priority: value.priority,
    createdAt: new Date().toISOString(),
    skill: value.skill,
    effortPoints: value.effortPoints,
    assignedAgentId: null,
    unassignedReason: null,
  };
}

export function assign(state: QueueState): AssignmentSummary {
  const used = new Map(state.agents.map((agent) => [agent.id, 0]));
  for (const request of state.requests) {
    if (request.assignedAgentId && used.has(request.assignedAgentId)) {
      used.set(request.assignedAgentId, used.get(request.assignedAgentId)! + request.effortPoints);
    }
  }
  const pending = state.requests.filter((request) => !request.assignedAgentId).sort(
    (a, b) => a.priority - b.priority || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
  );
  const assignedRequestIds: string[] = [];
  for (const request of pending) {
    const skilled = state.agents.filter((agent) => agent.skills.includes(request.skill));
    const eligible = skilled.filter((agent) => agent.capacity - used.get(agent.id)! >= request.effortPoints).sort(
      (a, b) => (b.capacity - used.get(b.id)! - request.effortPoints) - (a.capacity - used.get(a.id)! - request.effortPoints) || a.id.localeCompare(b.id),
    );
    if (!eligible.length) {
      request.unassignedReason = skilled.length ? "no_capacity" : "no_matching_skill";
      continue;
    }
    const agent = eligible[0];
    request.assignedAgentId = agent.id;
    request.unassignedReason = null;
    used.set(agent.id, used.get(agent.id)! + request.effortPoints);
    assignedRequestIds.push(request.id);
  }
  return {
    assignedCount: assignedRequestIds.length,
    assignedRequestIds,
    unassigned: state.requests.filter((request) => !request.assignedAgentId)
      .map(({ id, unassignedReason }) => ({ id, reason: unassignedReason ?? "no_capacity" })),
  };
}

export async function createRequestInStore(input: unknown): Promise<RequestRecord> {
  return serialized(async () => {
    const state = await readStateUnlocked(DATA_FILE);
    const request = createRequest(input);
    state.requests.push(request);
    await writeJson(DATA_FILE, state);
    return request;
  });
}

export async function runAssignment(): Promise<AssignmentSummary> {
  return serialized(async () => {
    const state = await readStateUnlocked(DATA_FILE);
    const result = assign(state);
    await writeJson(DATA_FILE, state);
    return result;
  });
}

async function readStateUnlocked(filePath: string): Promise<QueueState> {
  try {
    return JSON.parse(await readFile(filePath, "utf8")) as QueueState;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    const initial = normalizeSeed(JSON.parse(await readFile(SEED_FILE, "utf8")));
    await writeJson(filePath, initial);
    return initial;
  }
}

function normalizeSeed(input: unknown): QueueState {
  if (!input || typeof input !== "object" || !Array.isArray((input as { agents?: unknown }).agents) || !Array.isArray((input as { requests?: unknown }).requests)) {
    throw new Error("Seed file must include agents and requests arrays.");
  }
  const seed = input as {
    agents: Array<{ id: string; name: string; skills: Skill[]; capacity?: number; capacityPoints?: number }>;
    requests: Array<Omit<RequestRecord, "assignedAgentId" | "unassignedReason"> & Partial<Pick<RequestRecord, "assignedAgentId" | "unassignedReason">>>;
  };
  return {
    agents: seed.agents.map(({ capacity, capacityPoints, ...agent }) => ({ ...agent, capacity: capacity ?? capacityPoints ?? 0 })),
    requests: seed.requests.map((request) => ({ assignedAgentId: null, unassignedReason: null, ...request })),
  };
}
