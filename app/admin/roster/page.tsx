import { realProject } from "../../project-listing";
import { routeWaitingApplicants } from "../../leader-actions";
import { requireOperatorView as requireOperator } from "../../access";
import { getDb } from "../../../db";
import {
applications,
participants,
projects,
progress,
projectTeams,
teamMembers,
} from "../../../db/schema";
import { Shell,Heading } from "../../components/shell";
import { indiaDay } from "../../team-metrics";
import { projectState,stateLabel,missedInfo } from "../../project-state";
import { eq } from "drizzle-orm";
export const dynamic = "force-dynamic";
export default async function Roster({
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>;
}) {
  const staff = await requireOperator();
  const q = await searchParams,
    db = getDb(),
    day = indiaDay();
  const jobs = await db.select().from(projects).where(realProject);
  const job = jobs.find((j) => j.id === q.project) || jobs[0];
  const rows = job
    ? await db
        .select()
        .from(applications)
        .innerJoin(participants, eq(participants.id, applications.userId))
        .where(eq(applications.projectId, job.id))
    : [];
  const reps = job
    ? await db.select().from(progress).where(eq(progress.projectId, job.id))
    : [];
  const assignments = job
    ? await db.select({ userId: teamMembers.userId, label: projectTeams.label })
        .from(teamMembers)
        .innerJoin(projectTeams, eq(projectTeams.id, teamMembers.teamId))
        .where(eq(teamMembers.projectId, job.id))
    : [];
  const teamByUser = new Map(assignments.map((row) => [row.userId, row.label]));
  const list = rows.map(({ applications: a, participants: p }) => {
    const mine = reps.filter((r) => r.userId === a.userId);
    return {
      a,
      p,
      days: mine.length,
      mins: mine.reduce((s, r) => s + r.minutes, 0),
      today: mine.some((r) => r.day === day),
      blocked: job
        ? missedInfo(
            mine
              .map((r) => r.day)
              .sort()
              .pop(),
            a.created,
            job,
          ).blocked
        : false,
    };
  });
  // Device information is restricted to the owner and reflects recorded profile data.
  const deviceOf = (p: typeof participants.$inferSelect) => p.device.trim() || "Not recorded";
  const deviceOptions = [...new Set(list.map(x => deviceOf(x.p)))].sort();
  const selectedDevice = staff.role === "owner" && deviceOptions.includes(q.device || "") ? q.device : "";
  const visible = selectedDevice ? list.filter(x => deviceOf(x.p) === selectedDevice) : list;
  const working = visible.filter((x) => x.a.status === "approved");
  return (
    <Shell admin active="Project roster">
      <Heading
        eyebrow="PER-PROJECT USERS"
        title="Who is on this project."
        description="Review each project's applicants, approval status and assigned teams. Owner exports include contact and onboarding details for payment reconciliation."
      />
      <form method="get" style={{ marginBottom: 20 }}>
        <label>
          Project
          <select name="project" defaultValue={job?.id}>
            {jobs.map((j) => (
              <option key={j.id} value={j.id}>
                {j.title}
              </option>
            ))}
          </select>
        </label>
        {staff.role === "owner" && <label>Recorded device<select name="device" defaultValue={selectedDevice}><option value="">All devices</option>{deviceOptions.map(device => <option key={device} value={device}>{device}</option>)}</select></label>}
        <button className="button light" style={{ marginTop: 10 }}>
          Show
        </button>
      </form>
      {job && staff.role === "owner" && (
        <p><a className="button light" href={"/admin/roster/export?project=" + encodeURIComponent(job.id)}>Export all project registrations</a></p>
      )}
      {job&&<section className="suite-card"><h2>Team assignment queue</h2><p>Direct applicants are balanced across eligible project TLs. Existing teams and TL referrals stay fixed. After appointing new TLs, route up to 100 waiting applications at a time. Contact consent and additional-project permissions still apply.</p><form action={routeWaitingApplicants}><input type="hidden" name="projectId" value={job.id}/><button>Route waiting applicants</button></form></section>}
      {job && (
        <p>
          <span
            className={
              "badge" + (projectState(job) === "online" ? " approved" : "")
            }
          >
            {stateLabel(projectState(job))}
          </span>{" "}
          {working.length} approved assignments · {visible.length - working.length}{" "}
          registered or pending · {working.filter((x) => !x.today).length} not
          reported today
        </p>
      )}
      <div className="table-scroll">
        <table className="suite-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Team</th>
              {staff.role === "owner" && <><th>Recorded device</th><th>OS / version</th></>}
              <th>Telegram</th>
              <th>Status</th>
              <th>Verified</th>
              <th>Today</th>
              <th>Access</th>
              <th>Days reported</th>
              <th>Minutes</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((x) => (
              <tr key={x.a.userId}>
                <td>{x.p.name}</td>
                <td>{teamByUser.get(x.a.userId) || "Awaiting assignment"}</td>
                {staff.role === "owner" && <><td>{deviceOf(x.p)}</td><td>{[x.p.mobileOs, x.p.osVersion].filter(Boolean).join(" · ") || "Not recorded"}</td></>}
                <td>{x.p.telegram}</td>
                <td>{x.a.status}</td>
                <td>{x.a.communityVerified ? "Yes" : "No"}</td>
                <td>
                  {x.a.status !== "approved"
                    ? "-"
                    : x.today
                      ? "Reported"
                      : "MISSING"}
                </td>
                <td>
                  {x.a.status !== "approved"
                    ? "-"
                    : x.blocked
                      ? "PAUSED (missed updates)"
                      : "Portal enabled"}
                </td>
                <td>{x.days}</td>
                <td>{x.mins}</td>
              </tr>
            ))}
            {!visible.length && (
              <tr>
                <td colSpan={staff.role === "owner" ? 11 : 9}>No registrations match the selected filters.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Shell>
  );
}
