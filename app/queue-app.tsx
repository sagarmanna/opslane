"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";

type Agent = { id: string; name: string; skills: string[]; capacity: number };
type RequestRecord = {
  id: string; title: string; priority: 1 | 2 | 3; createdAt: string; skill: string;
  effortPoints: number; assignedAgentId: string | null; unassignedReason: string | null;
};
type Queue = { agents: Agent[]; requests: RequestRecord[] };
type Feedback = { kind: "success" | "error"; message: string } | null;

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, headers: { ...(init?.body ? { "Content-Type": "application/json" } : {}), ...init?.headers } });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.details?.join(" ") || payload.error || `Request failed (${response.status}).`);
  return payload as T;
}

export default function QueueApp() {
  const [queue, setQueue] = useState<Queue>({ agents: [], requests: [] });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [priority, setPriority] = useState("all");
  const [assignment, setAssignment] = useState("all");
  const [title, setTitle] = useState("");
  const [formPriority, setFormPriority] = useState("2");
  const [skill, setSkill] = useState("api");
  const [effort, setEffort] = useState("1");

  const refresh = useCallback(async () => setQueue(await api<Queue>("/api/queue")), []);
  useEffect(() => {
    refresh().catch((error: Error) => setFeedback({ kind: "error", message: error.message })).finally(() => setLoading(false));
  }, [refresh]);

  const used = useMemo(() => {
    const totals: Record<string, number> = Object.fromEntries(queue.agents.map((agent) => [agent.id, 0]));
    queue.requests.forEach((request) => { if (request.assignedAgentId && request.assignedAgentId in totals) totals[request.assignedAgentId] += request.effortPoints; });
    return totals;
  }, [queue]);
  const assignedCount = queue.requests.filter((request) => request.assignedAgentId).length;
  const available = queue.agents.reduce((sum, agent) => sum + Math.max(0, agent.capacity - used[agent.id]), 0);
  const visible = queue.requests.filter((request) =>
    (priority === "all" || String(request.priority) === priority) &&
    (assignment === "all" || (assignment === "assigned" ? Boolean(request.assignedAgentId) : !request.assignedAgentId)),
  ).sort((a, b) => a.priority - b.priority || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));

  async function createRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (title.trim().length < 3 || title.trim().length > 120) {
      setFeedback({ kind: "error", message: "Title must be 3–120 characters." });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      await api<RequestRecord>("/api/requests", { method: "POST", body: JSON.stringify({ title, priority: Number(formPriority), skill, effortPoints: Number(effort) }) });
      setTitle("");
      await refresh();
      setFeedback({ kind: "success", message: "Request added to the queue. Run assignment when you’re ready." });
    } catch (error) { setFeedback({ kind: "error", message: (error as Error).message }); }
    finally { setBusy(false); }
  }

  async function runAssignment() {
    setBusy(true);
    setFeedback(null);
    try {
      const summary = await api<{ assignedCount: number; unassigned: { id: string; reason: string }[] }>("/api/assign", { method: "POST" });
      await refresh();
      const skills = summary.unassigned.filter((item) => item.reason === "no_matching_skill").length;
      const capacity = summary.unassigned.filter((item) => item.reason === "no_capacity").length;
      const why = summary.unassigned.length ? ` ${skills} lack a matching skill; ${capacity} lack capacity.` : " All requests have an assignment.";
      setFeedback({ kind: "success", message: `${summary.assignedCount} request${summary.assignedCount === 1 ? "" : "s"} assigned.${why}` });
    } catch (error) { setFeedback({ kind: "error", message: (error as Error).message }); }
    finally { setBusy(false); }
  }

  return <div className="app-shell">
    <aside className="sidebar">
      <a className="brand" href="/" aria-label="OpsLane home"><span className="brand-mark">O</span><span>ops<span className="brand-strong">lane</span></span></a>
      <div className="workspace-switch"><span className="workspace-icon">Q</span><span className="workspace-copy"><strong>QuickOps team</strong><small>Operations workspace</small></span><span className="switch-chevron" aria-hidden="true" /></div>
      <p className="nav-label">WORKSPACE</p>
      <nav aria-label="Workspace navigation"><a className="nav-item active" href="#queue"><span className="nav-icon">▤</span><span>Request queue</span><span className="nav-count">{queue.requests.length}</span></a></nav>
      <section className="team-capacity" aria-label="Team remaining capacity"><div className="team-heading"><strong>Team capacity</strong><span>{queue.agents.length} members</span></div>{queue.agents.map((agent) => { const left = Math.max(0, agent.capacity - used[agent.id]); const percent = agent.capacity ? Math.min(100, (used[agent.id] / agent.capacity) * 100) : 0; return <div className="team-member" key={agent.id}><span className={`team-avatar team-${agent.id.toLowerCase()}`}>{agent.name.slice(0, 1)}</span><span className="team-details"><strong>{agent.name}</strong><small>{agent.skills.join(" · ")}</small><span className="capacity-track"><i style={{ width: `${percent}%` }} /></span></span><span className="capacity-left"><strong>{left}</strong><small>left</small></span></div>; })}</section>
      <div className="sidebar-bottom"><div className="sidebar-note"><span className="note-icon">i</span><span><strong>Assignment is automatic</strong><small>Run the queue when work is ready.</small></span></div><div className="profile"><span className="profile-avatar">OC</span><span className="profile-copy"><strong>Ops coordinator</strong><small>Workspace member</small></span><span className="profile-menu">•••</span></div></div>
    </aside>

    <div className="main-area">
      <header className="topbar"><div className="breadcrumb"><span>Workspace</span><b>/</b><strong>Request queue</strong></div><div className="top-actions"><span className="sync-state"><span className="live-dot" />{loading ? "Syncing queue" : "Queue is live"}</span><span className="top-divider" /><span className="top-avatar">OC</span></div></header>
      <main className="content">
        <section className="intro"><div><p className="eyebrow">OPERATIONS OVERVIEW</p><h1>Request queue</h1><p className="subtitle">Triage incoming work and get it to the right people.</p></div><button className="button button-primary" type="button" onClick={runAssignment} disabled={busy}><span className="spark">✳</span>{busy ? "Working…" : "Run assignment"}</button></section>
        {feedback && <div className={`feedback ${feedback.kind}`} role="status" aria-live="polite"><span className="feedback-mark">{feedback.kind === "success" ? "✓" : "!"}</span>{feedback.message}</div>}

        <section className="stats" aria-label="Queue overview">
          <article className="stat-card"><div className="stat-top"><span className="stat-label">Total requests</span><span className="stat-icon icon-blue">▤</span></div><strong>{loading ? "—" : queue.requests.length}</strong><span className="stat-foot">Across all priorities</span></article>
          <article className="stat-card"><div className="stat-top"><span className="stat-label">Assigned</span><span className="stat-icon icon-green">✓</span></div><strong>{loading ? "—" : assignedCount}</strong><span className="stat-foot">Ready to move forward</span></article>
          <article className="stat-card"><div className="stat-top"><span className="stat-label">Unassigned</span><span className="stat-icon icon-amber">◷</span></div><strong>{loading ? "—" : queue.requests.length - assignedCount}</strong><span className="stat-foot">Waiting for a match</span></article>
          <article className="stat-card"><div className="stat-top"><span className="stat-label">Available capacity</span><span className="stat-icon icon-purple">⌁</span></div><strong>{loading ? "—" : available}<em> pts</em></strong><span className="stat-foot">Remaining across the team</span></article>
        </section>

        <section className="panel queue-panel" id="queue">
          <div className="panel-heading"><div className="queue-title"><div><h2>All requests</h2><p>{queue.requests.length} {queue.requests.length === 1 ? "request" : "requests"} · sorted by priority</p></div><span className="table-count">{loading ? "…" : queue.requests.length}</span></div><div className="filters"><label htmlFor="priority-filter">Priority</label><select id="priority-filter" value={priority} onChange={(event) => setPriority(event.target.value)}><option value="all">All priorities</option><option value="1">Priority 1</option><option value="2">Priority 2</option><option value="3">Priority 3</option></select><label htmlFor="assignment-filter">Assignment</label><select id="assignment-filter" value={assignment} onChange={(event) => setAssignment(event.target.value)}><option value="all">All requests</option><option value="assigned">Assigned</option><option value="unassigned">Unassigned</option></select></div></div>
          <div className="table-wrap"><table><thead><tr><th>Request</th><th>Priority</th><th>Skill</th><th>Effort</th><th>Assignment</th></tr></thead><tbody>{loading ? <tr><td colSpan={5} className="loading-cell"><span className="loading-dot" />Loading requests…</td></tr> : visible.map((request) => {
            const agent = queue.agents.find((item) => item.id === request.assignedAgentId);
            return <tr key={request.id}><td><div className="request-main"><span className={`request-symbol skill-${request.skill}`} aria-hidden="true">{request.skill === "security" ? "SE" : request.skill.slice(0, 2).toUpperCase()}</span><span><span className="request-name">{request.title}</span><span className="request-id">{request.id} <i>·</i> {new Date(request.createdAt).toLocaleDateString("en", { month: "short", day: "numeric" })}</span></span></div></td><td><span className={`priority-pill priority-${request.priority}`}><span className="priority-dot" />P{request.priority}<span className="priority-name">{(["", "Urgent", "Normal", "Low"] as const)[request.priority]}</span></span></td><td><span className={`skill-pill skill-${request.skill}`}>{request.skill}</span></td><td><span className="effort-value">{request.effortPoints}<small> pt{request.effortPoints === 1 ? "" : "s"}</small></span></td><td>{agent ? <div className="assignment"><span className="avatar">{agent.name.slice(0, 1)}</span><span className="assignment-copy"><strong>{agent.name}</strong><small>Assigned</small></span></div> : <div className="assignment"><span className="unassigned-icon">○</span><span className="assignment-copy"><strong>Unassigned</strong><small className={request.unassignedReason ? "reason" : "awaiting"}>{request.unassignedReason === "no_matching_skill" ? "No matching skill" : request.unassignedReason === "no_capacity" ? "No capacity available" : "Awaiting assignment"}</small></span></div>}</td></tr>;
          })}</tbody></table></div>
          {!loading && visible.length === 0 && <div className="empty-state"><span className="empty-icon">⌕</span><strong>No requests found</strong><span>Try changing the filters or add a new request.</span></div>}
          {!loading && visible.length > 0 && <div className="table-footer"><span>Showing <strong>{visible.length}</strong> of <strong>{queue.requests.length}</strong> requests</span><span>Assignment runs on demand</span></div>}
        </section>

        <section className="panel create-panel"><div className="create-heading"><div className="create-copy"><span className="section-icon">＋</span><div><h2>Add a request</h2><p>Give your team the context they need to get started.</p></div></div><span className="required-note"><b>*</b> Required fields</span></div><form onSubmit={createRequest}><div className="form-field title-field"><label htmlFor="title">Request title <b>*</b></label><input id="title" value={title} onChange={(event) => setTitle(event.target.value)} minLength={3} maxLength={120} placeholder="e.g. Investigate checkout latency" required /><small>Use a clear, concise description (3-120 characters).</small></div><div className="form-field"><label htmlFor="priority">Priority <b>*</b></label><select id="priority" value={formPriority} onChange={(event) => setFormPriority(event.target.value)}><option value="1">1 · Urgent</option><option value="2">2 · Normal</option><option value="3">3 · Low</option></select></div><div className="form-field"><label htmlFor="skill">Required skill <b>*</b></label><select id="skill" value={skill} onChange={(event) => setSkill(event.target.value)}><option value="api">API</option><option value="ui">UI</option><option value="data">Data</option><option value="security">Security</option></select></div><div className="form-field"><label htmlFor="effort">Effort points <b>*</b></label><select id="effort" value={effort} onChange={(event) => setEffort(event.target.value)}>{[1, 2, 3, 4, 5].map((point) => <option key={point} value={point}>{point} {point === 1 ? "point" : "points"}</option>)}</select></div><button className="button button-dark" type="submit" disabled={busy}>{busy ? "Adding…" : "Add request"}<span aria-hidden="true">→</span></button></form></section>
        <footer><span>OPSLANE</span><span>Queue updated from your workspace</span></footer>
      </main>
    </div>
  </div>;
}
