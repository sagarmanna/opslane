# OpsLane request queue

Small request triage and assignment app built with Next.js App Router, TypeScript, and a local JSON store. No login or external service is required.

## Live demo

[Open OpsLane](https://opslane.onrender.com/)

## Setup and run

Requires Node.js 20.9 or newer.

```sh
npm install
npm run dev
```

Open <http://localhost:3000>. On first run, `data/seed.json` is normalized and copied into `data/queue.json`. The seed accepts `capacityPoints`; the runtime store uses `capacity`. The app retains requests and assignments in that file across restarts. Keep the `data` directory when restarting. `QUICKOPS_DATA_FILE` can point to another local file.

```sh
npm test
npm run build
npm start
```

## API

| Method | Route | Behavior |
| --- | --- | --- |
| `GET` | `/api/queue` | Returns the agents and requests, with assignment and unassigned reason fields. |
| `GET` | `/api/agents` | Returns the agent array. |
| `GET` | `/api/requests` | Returns the request array. |
| `POST` | `/api/requests` | Creates a request. Body: `title`, `priority`, `skill`, `effortPoints`. Returns `201` and the saved request. |
| `POST` | `/api/assign` | Runs deterministic assignment. Returns `assignedCount`, `assignedRequestIds`, and remaining unassigned IDs with reasons. |

Creation requires a trimmed title of 3-120 characters, priority `1`, `2`, or `3`, skill `api`, `ui`, `data`, or `security`, and integer effort points from `1` to `5`. Malformed JSON returns `400`; invalid fields return `422` with a `details` array. Server-generated IDs and UTC timestamps are included in created requests.

## Design Notes

The data model stores agents and requests in one JSON document. Each request carries its immutable assignment (`assignedAgentId`) and current unassigned reason. A serialized file operation protects read/modify/write updates from concurrent API calls, and writes use a temporary file followed by rename.

Assignment considers only unassigned requests, ordered by priority, creation timestamp, and request ID. It first accounts for effort on existing assignments, then selects a skilled agent who can fit the request, maximizing capacity left after assignment and breaking ties by agent ID. Missing skill and exhausted capacity have separate reason values. This makes a repeat run with no new requests a no-op.

Assumptions: IDs are compared lexicographically; the three seeded agents are the complete staffing pool; assignment is automatic and cannot be manually overridden. With more time, I would move the JSON store to SQLite with transactional constraints and add API integration tests that exercise HTTP errors and concurrent updates.

Queue screenshot: `submission/queue-screenshot.png`.

Time spent: about 25 minutes in this implementation pass. No required behavior is intentionally left incomplete.

