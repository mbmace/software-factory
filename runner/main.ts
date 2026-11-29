// Software Factory – Runner
// Läuft dauerhaft auf dem Mac (als dein Nutzer). Holt GitHub Issues mit dem Label "factory",
// startet pro Issue einen Job mit Claude Code als Nutzer factory-agent (über sf-job) und hält Labels und Board aktuell.
// Er schreibt selbst nie Code. Das macht der Agent im Job.

import {
  appendFileSync, closeSync, constants, existsSync, fstatSync, mkdirSync, openSync, readdirSync, readFileSync, readSync,
  rmSync, statSync, writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export type Config = {
  repos: string[];
  label: string;
  /** Wie viele Agent-Läufe gleichzeitig, über alle Phasen und Repos (Prüfung, Bau, Abnahme, Verbesserung) */
  maxParallel: number;
  model: string;
  workflow: string;
  /** Abweichender Workflow pro Repo, z. B. { "ich/kit-app": "ai-eng-kit" }. Sonst gilt `workflow`. */
  workflows?: Record<string, string>;
  pollSeconds: number;
  jobTimeoutMinutes: number;
  /** Daten des Runners (Job-Einträge, Testszenarien, Metriken). Liegt in deinem Home, für factory-agent unlesbar. */
  dataDir: string;
  /** macOS-Nutzer, als der die Jobs laufen */
  agentUser: string;
  /** Job-Ordner von factory-agent (für den Runner lesbar, nicht schreibbar) */
  agentJobsDir: string;
  /** Das einzige Programm, das der Runner per sudo als agentUser starten darf */
  sfJob: string;
  /** Wie oft die Abnahme zurück in die Entwicklung geben darf. Danach entscheidet der Mensch. */
  maxReworks: number;
  /** GitHub-Nutzer, deren Kommentare die Factory als Antwort oder Änderungswunsch annimmt (zusätzlich zum eigenen Login) */
  allowedUsers?: string[];
  project?: { owner: string; number: number };
  /** Factory-Repo, in dem der Verbesserungs-Lauf Vorschläge als Pull Request öffnet */
  factoryRepo?: string;
  /** Verbesserungs-Lauf automatisch alle X Tage (zusätzlich zu `factory-improve`). Standard: aus */
  improve?: { everyDays?: number };
};

type Comment = { author: { login: string } | null; body: string; createdAt: string };
type Issue = { number: number; title: string; body: string; url: string; labels: { name: string }[]; comments: Comment[]; parent?: { number: number } | null };
/** Ein Lauf als factory-agent. Repo, Issue, Phase und Start hält der Runner selbst fest, Laufzustand und Exit-Code kommen aus dem Job-Ordner. */
type Job = { id: string; repo: string; issue: number; phase: Phase; mode: string; running: boolean; startedAt: string; finishedAt: string; exitCode: number };
type Phase = "check" | "build" | "accept";
type Mode = "new" | "answer" | "change-request" | "retry" | "rework";

const CONFIG_PATH = process.env.FACTORY_CONFIG ?? join(homedir(), ".config", "software-factory", "config.json");
/** Installierte Factory-Dateien (Playbooks, Workflows, Werkzeuge), von scripts/install-mac.sh */
export const FACTORY_HOME = "/usr/local/share/software-factory";
const MARK = "<!-- software-factory:";
// Status eines Issues (Label factory:<status>) und die Spalte dazu auf dem Board
const STATUS: Record<string, { name: string; color: string; description: string }> = {
  new: { name: "Neu", color: "GRAY", description: "Angelegt, die Factory hat es noch nicht geprüft" },
  checking: { name: "In Prüfung", color: "BLUE", description: "Die Factory prüft Spec bzw. Bug-Beschreibung" },
  question: { name: "Rückfrage", color: "YELLOW", description: "Die Factory braucht eine Antwort von dir" },
  rejected: { name: "Abgelehnt", color: "RED", description: "So nicht baubar, die Spec muss überarbeitet werden" },
  approved: { name: "Freigegeben", color: "PURPLE", description: "Prüfung bestanden, wartet auf einen freien Platz" },
  working: { name: "In Arbeit", color: "ORANGE", description: "Architektur, Umsetzung, Tests" },
  accepting: { name: "Abnahme", color: "BLUE", description: "Ein unabhängiger Agent testet den Pull Request" },
  review: { name: "Review", color: "PINK", description: "PR ist bereit, du bist dran" },
  done: { name: "Fertig", color: "GREEN", description: "Gemergt" },
  failed: { name: "Fehlgeschlagen", color: "RED", description: "Technisch hängen geblieben, Kommentar startet neuen Versuch" },
};
const STEPS: Record<string, string> = { architecture: "Architektur", implementing: "Umsetzung", verifying: "Tests" };
// Alte Labels (vor dem neuen Status-Modell) → neue
const LEGACY: Record<string, string> = {
  queued: "new", triage: "checking", investigating: "working", implementing: "working",
  verifying: "working", pr: "review", waiting: "question",
};
/** GitHub-Login, unter dem die Factory kommentiert. Nur Marker dieses Logins zählen als Factory-Zustand. */
let FACTORY_LOGIN = "";
export const setFactoryLogin = (login: string) => { FACTORY_LOGIN = login; };

function log(event: string, data: Record<string, unknown> = {}) {
  console.log(JSON.stringify({ t: new Date().toISOString(), event, ...data }));
}

export function loadConfig(path = CONFIG_PATH): Config {
  const c = JSON.parse(readFileSync(path, "utf8"));
  return {
    label: "factory", maxParallel: 2, model: "opus", workflow: "starter-kit", pollSeconds: 60,
    jobTimeoutMinutes: 90, dataDir: join(homedir(), "Library", "Application Support", "software-factory"),
    agentUser: "factory-agent", agentJobsDir: "/Users/factory-agent/jobs", sfJob: "/usr/local/libexec/software-factory/sf-job",
    maxReworks: 2, ...c,
  };
}

async function run(cmd: string[], opts: { input?: string; env?: Record<string, string>; timeoutMs?: number; cwd?: string } = {}): Promise<string> {
  const proc = Bun.spawn(cmd, {
    cwd: opts.cwd,
    stdin: opts.input !== undefined ? new Blob([opts.input]) : "ignore",
    stdout: "pipe", stderr: "pipe",
    env: { ...process.env, ...opts.env },
  });
  // Kein Aufruf darf den Runner dauerhaft blockieren
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; proc.kill(); }, opts.timeoutMs ?? 5 * 60_000);
  const [out, err, code] = await Promise.all([
    new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited,
  ]).finally(() => clearTimeout(timer));
  if (timedOut) throw new Error(`${cmd.slice(0, 3).join(" ")}: Zeitlimit überschritten`);
  if (code !== 0) throw new Error(`${cmd.slice(0, 3).join(" ")}: ${err.trim() || out.trim()}`);
  return out;
}
const gh = (args: string[], input?: string) => run(["gh", ...args], { input });
/** Job-ID für den Selbsttest beim Start. Muss die Prüfung in sf-job bestehen (beginnt mit Buchstabe oder Ziffer). */
export const SELFTEST_JOB = "sf-selftest";
/** sf-job als factory-agent. sudo setzt die Umgebung zurück, Werte gehen deshalb nur über die Standardeingabe.
 *  Start in "/": Aus deinem gesperrten Home heraus meldet die Shell des Agenten sonst getcwd-Fehler. */
const sfJob = (cfg: Config, args: string[], input?: string) =>
  run(["sudo", "-n", "-H", "-u", cfg.agentUser, cfg.sfJob, ...args], { input: input ?? "", cwd: "/" });

// ---------- Dateien aus Job-Ordnern ----------
// Der Agent kann in seinem Job-Ordner beliebige Dateien anlegen, auch Symlinks auf deine Dateien.
// Der Runner liest dort deshalb nur normale Dateien und folgt keinen Links. Schreiben geht nur über sf-job.

/** Liest eine normale Datei (keine Symlinks, keine Geräte oder Pipes). Bei großen Dateien das Ende. */
export function readJobFile(path: string, maxBytes = 1_000_000): string | null {
  let fd: number;
  try { fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK); } catch { return null; }
  try {
    const st = fstatSync(fd);
    if (!st.isFile()) return null;
    const len = Math.min(st.size, maxBytes);
    const start = st.size - len;
    const buf = Buffer.alloc(len);
    let off = 0;
    while (off < len) {
      const n = readSync(fd, buf, off, len - off, start + off);
      if (n <= 0) break;
      off += n;
    }
    return buf.subarray(0, off).toString("utf8");
  } finally { closeSync(fd); }
}

const readJobJson = (path: string, maxBytes = 200_000): any => {
  try { return JSON.parse(readJobFile(path, maxBytes) ?? ""); } catch { return null; }
};

/** Entfernt Zugangsdaten aus Texten, bevor sie öffentlich in GitHub landen. */
export function redact(text: string): string {
  return text
    .replace(/sk-ant-[A-Za-z0-9_-]+/g, "[Zugangsdaten entfernt]")
    .replace(/\b(gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g, "[Zugangsdaten entfernt]")
    .replace(/(CLAUDE_CODE_OAUTH_TOKEN|ANTHROPIC_API_KEY|GH_TOKEN|GITHUB_TOKEN)=\S+/g, "$1=[entfernt]");
}

// ---------- Dauerhafter Zustand pro Issue (nur für den Runner) ----------

type IssueState = { lostRetries?: number };
const stateFile = (cfg: Config, repo: string, n: number) => join(cfg.dataDir, "state", `${repo.replace("/", "__")}__${n}.json`);
function getState(cfg: Config, repo: string, n: number): IssueState {
  try { return JSON.parse(readFileSync(stateFile(cfg, repo, n), "utf8")); } catch { return {}; }
}
function setState(cfg: Config, repo: string, n: number, s: IssueState) {
  mkdirSync(join(cfg.dataDir, "state"), { recursive: true });
  writeFileSync(stateFile(cfg, repo, n), JSON.stringify(s));
}

// ---------- GitHub ----------

const stageOf = (issue: { labels: { name: string }[] }) =>
  issue.labels.map((l) => l.name).find((n) => n.startsWith("factory:"))?.slice("factory:".length);

async function setStage(repo: string, issue: Issue, stage: string) {
  const args = ["issue", "edit", String(issue.number), "-R", repo, "--add-label", `factory:${stage}`];
  for (const l of issue.labels) if (l.name.startsWith("factory:") && l.name !== `factory:${stage}`) args.push("--remove-label", l.name);
  await gh(args);
  issue.labels = issue.labels.filter((l) => !l.name.startsWith("factory:")).concat({ name: `factory:${stage}` });
}

async function comment(repo: string, n: number, stage: string, text: string) {
  await gh(["issue", "comment", String(n), "-R", repo, "--body-file", "-"], `${MARK}${stage} -->\n${text}`);
}

const loginOf = (c: Comment) => c.author?.login ?? "";
/** Kommentar der Factory selbst: Marker zählen nur, wenn sie vom Login der Factory stammen. */
export const isFactoryComment = (c: Comment) => !!FACTORY_LOGIN && loginOf(c) === FACTORY_LOGIN && c.body.includes(MARK);
/** Darf diese Person der Factory antworten oder Änderungen wünschen? */
export const isTrusted = (cfg: Config, login: string) =>
  !!login && (login === FACTORY_LOGIN || (cfg.allowedUsers ?? []).some((u) => u.toLowerCase() === login.toLowerCase()));

/** Letzter Kommentar der Factory: Status und Phase aus dem Marker. */
export function lastFactoryMarker(issue: Issue): { status: string; phase?: Phase } | null {
  for (let i = issue.comments.length - 1; i >= 0; i--) {
    if (!isFactoryComment(issue.comments[i])) continue;
    const m = issue.comments[i].body.match(/<!-- software-factory:(\w+)(?::(\w+))? -->/);
    if (m) return { status: m[1], phase: m[2] as Phase | undefined };
  }
  return null;
}

/** Wie oft die Abnahme seit der letzten Freigabe bzw. dem letzten Review zurückgegeben hat. */
export function reworksSinceApproval(issue: Issue): number {
  let n = 0;
  for (const c of issue.comments.filter(isFactoryComment)) {
    if (c.body.includes(`${MARK}approved:`) || c.body.includes(`${MARK}review:`)) n = 0;
    else if (c.body.includes(`${MARK}rework:`)) n++;
  }
  return n;
}

/** Kommentare berechtigter Menschen nach dem letzten Kommentar der Factory. */
export function humanCommentsSinceFactory(cfg: Config, issue: Issue): Comment[] {
  let last = -1;
  issue.comments.forEach((c, i) => { if (isFactoryComment(c)) last = i; });
  return issue.comments.slice(last + 1).filter((c) => !c.body.includes(MARK) && isTrusted(cfg, loginOf(c)));
}

async function listOpenIssues(cfg: Config, repo: string): Promise<Issue[]> {
  const args = ["issue", "list", "-R", repo, "--label", cfg.label, "--state", "open", "--limit", "100", "--json"];
  try { return JSON.parse(await gh([...args, "number,title,body,url,labels,comments,parent"])); }
  catch (e) {
    // Ältere GitHub CLI kennt das Feld "parent" noch nicht
    if (!String(e).includes("parent")) throw e;
    log("gh:no-parent-field", { hint: "GitHub CLI aktualisieren (ab 2.94), sonst werden Sub-Issues nicht erkannt" });
    return JSON.parse(await gh([...args, "number,title,body,url,labels,comments"]));
  }
}

async function findPr(repo: string, n: number, state: "open" | "merged" | "all") {
  const prs = JSON.parse(await gh(["pr", "list", "-R", repo, "--head", `factory/${n}`, "--state", state, "--json", "number,url,state"]));
  return prs[0] as { number: number; url: string; state: string } | undefined;
}

// ---------- Board (GitHub Projects, optional) ----------
// Spalten = Standardfeld "Status" des Boards. Zusatzfeld "Schritt" zeigt bei "In Arbeit" den genauen Schritt.

type BoardField = { id: string; options: Record<string, string> };
let board: { id: string; status: BoardField; step: BoardField } | null = null;
const boardItems = new Map<string, { itemId: string; key?: string }>();

async function fieldList(owner: string, number: number) {
  return JSON.parse(await gh(["project", "field-list", String(number), "--owner", owner, "--format", "json"])).fields as any[];
}
const toField = (f: any): BoardField => ({ id: f.id, options: Object.fromEntries((f.options ?? []).map((o: any) => [o.name, o.id])) });

async function initBoard(cfg: Config) {
  if (!cfg.project) return;
  const { owner, number } = cfg.project;
  try {
    const project = JSON.parse(await gh(["project", "view", String(number), "--owner", owner, "--format", "json"]));
    let fields = await fieldList(owner, number);

    // Spalten im Standardfeld "Status" einrichten (ersetzt Todo / In Progress / Done)
    const status = fields.find((f) => f.name === "Status");
    const have = new Set((status?.options ?? []).map((o: any) => o.name));
    if (status && Object.values(STATUS).some((s) => !have.has(s.name))) {
      const options = Object.values(STATUS).map((s) => `{name: ${JSON.stringify(s.name)}, color: ${s.color}, description: ${JSON.stringify(s.description)}}`).join(", ");
      await gh(["api", "graphql", "-f", `query=mutation { updateProjectV2Field(input: {fieldId: "${status.id}", singleSelectOptions: [${options}]}) { clientMutationId } }`]);
      log("board:columns", { columns: Object.values(STATUS).map((s) => s.name) });
    }
    if (!fields.find((f) => f.name === "Schritt")) {
      await gh(["project", "field-create", String(number), "--owner", owner, "--name", "Schritt",
        "--data-type", "SINGLE_SELECT", "--single-select-options", Object.values(STEPS).join(",")]);
    }
    // Altes Zusatzfeld aus der ersten Version entfernen
    const legacy = fields.find((f) => f.name === "Factory");
    if (legacy) await gh(["project", "field-delete", "--id", legacy.id]);

    fields = await fieldList(owner, number);
    board = { id: project.id, status: toField(fields.find((f) => f.name === "Status")), step: toField(fields.find((f) => f.name === "Schritt")) };
    log("board:ready", { project: project.title });
  } catch (e) {
    log("board:error", { error: String(e) });
  }
}

async function syncBoard(cfg: Config, url: string, status: string, step?: string) {
  if (!board || !cfg.project) return;
  const optionId = board.status.options[STATUS[status]?.name];
  if (!optionId) return;
  const key = `${status}:${step ?? ""}`;
  let entry = boardItems.get(url);
  if (entry?.key === key) return;
  try {
    if (!entry) {
      const item = JSON.parse(await gh(["project", "item-add", String(cfg.project.number), "--owner", cfg.project.owner, "--url", url, "--format", "json"]));
      entry = { itemId: item.id };
      boardItems.set(url, entry);
    }
    await gh(["project", "item-edit", "--id", entry.itemId, "--project-id", board.id, "--field-id", board.status.id, "--single-select-option-id", optionId]);
    const stepId = status === "working" && step ? board.step.options[STEPS[step]] : undefined;
    if (stepId) await gh(["project", "item-edit", "--id", entry.itemId, "--project-id", board.id, "--field-id", board.step.id, "--single-select-option-id", stepId]);
    else await gh(["project", "item-edit", "--id", entry.itemId, "--project-id", board.id, "--field-id", board.step.id, "--clear"]);
    entry.key = key;
  } catch (e) {
    log("board:sync-error", { url, error: String(e) });
  }
}

// ---------- Jobs ----------

export const jobId = (repo: string, n: number) => `${repo.replace("/", "__")}__${n}`;
const jobDir = (cfg: Config, repo: string, n: number) => join(cfg.agentJobsDir, jobId(repo, n));
const scenarioDir = (cfg: Config, repo: string, n: number) => join(cfg.dataDir, "scenarios", jobId(repo, n));

// Job-Einträge des Runners: was gestartet wurde. Ersetzt die Container-Labels und liegt in deinem Home.
type JobRecord = { id: string; kind: "issue" | "improve"; repo: string; issue: number; phase: Phase; mode: string; startedAt: string };
const recordDir = (cfg: Config) => join(cfg.dataDir, "active");
const recordFile = (cfg: Config, id: string) => join(recordDir(cfg), `${id}.json`);
function writeRecord(cfg: Config, r: JobRecord) {
  mkdirSync(recordDir(cfg), { recursive: true });
  writeFileSync(recordFile(cfg, r.id), JSON.stringify(r));
}
const removeRecord = (cfg: Config, id: string) => rmSync(recordFile(cfg, id), { force: true });

/** Lebt der Prozess noch? Für Prozesse eines anderen Nutzers meldet kill(pid, 0) EPERM, das heißt: läuft. */
export function processAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 1) return false;
  try { process.kill(pid, 0); return true; } catch (e: any) { return e?.code === "EPERM"; }
}

/** Zustand eines Jobs aus seinem Ordner (job.json von sf-job beim Start, exit.json am Ende). */
export function jobState(dir: string, alive = processAlive): { running: boolean; exitCode: number; finishedAt?: string } {
  const started = readJobJson(join(dir, "job.json"), 10_000);
  const exit = readJobJson(join(dir, "exit.json"), 10_000);
  if (exit && Number.isInteger(exit.exitCode)) return { running: false, exitCode: exit.exitCode, finishedAt: String(exit.finishedAt ?? "") || undefined };
  if (started && alive(Number(started.pid))) return { running: true, exitCode: 0 };
  return { running: false, exitCode: -1 }; // verschwunden ohne Ergebnis (z. B. Neustart des Macs)
}

function listRecords(cfg: Config): JobRecord[] {
  let files: string[] = [];
  try { files = readdirSync(recordDir(cfg)).filter((f) => f.endsWith(".json")); } catch { return []; }
  return files.flatMap((f) => { try { return [JSON.parse(readFileSync(join(recordDir(cfg), f), "utf8")) as JobRecord]; } catch { return []; } });
}

function listJobs(cfg: Config): Job[] {
  return listRecords(cfg).filter((r) => r.kind === "issue").map((r) => {
    const st = jobState(join(cfg.agentJobsDir, r.id));
    return { id: r.id, repo: r.repo, issue: r.issue, phase: r.phase, mode: r.mode, startedAt: r.startedAt,
      running: st.running, exitCode: st.exitCode, finishedAt: st.finishedAt ?? new Date().toISOString() };
  });
}

/** Umgebung für einen Job, als KEY=WERT-Zeilen für sf-job (nie auf der Kommandozeile, dort wäre sie für alle sichtbar). */
export function jobEnv(vars: Record<string, string | number>): string {
  return Object.entries(vars).map(([k, v]) => {
    const value = String(v);
    if (/[\r\n]/.test(value)) throw new Error(`Wert für ${k} enthält einen Zeilenumbruch`);
    return `${k}=${value}`;
  }).join("\n") + "\n";
}

async function authEnv(): Promise<Record<string, string>> {
  const ghToken = (await gh(["auth", "token"])).trim();
  const claude: Record<string, string> = process.env.CLAUDE_CODE_OAUTH_TOKEN
    ? { CLAUDE_CODE_OAUTH_TOKEN: process.env.CLAUDE_CODE_OAUTH_TOKEN }
    : { ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY ?? "" };
  return { GH_TOKEN: ghToken, ...claude };
}

/** Workflow für ein Repo: Eintrag in `workflows`, sonst der allgemeine `workflow`. */
export const workflowFor = (cfg: Config, repo: string): string => cfg.workflows?.[repo] || cfg.workflow;

export function buildPrompt(cfg: Config, repo: string, issue: Issue, phase: Phase, mode: Mode, prUrl?: string, extra?: string): string {
  const modeText: Record<Mode, string> = {
    new: "Neuer Lauf",
    answer: "Fortsetzung nach einer Antwort des Menschen (siehe letzte Kommentare)",
    "change-request": `Änderungswunsch zum offenen PR ${prUrl ?? ""} (siehe letzte Kommentare). Arbeite auf demselben Branch weiter, keinen neuen PR öffnen.`,
    retry: "Erneuter Versuch nach einem Fehler (siehe letzte Kommentare für Hinweise)",
    rework: `Rückgabe aus der Abnahme: Behebe die Befunde aus dem letzten Kommentar „Abnahme nicht bestanden" am offenen PR ${prUrl ?? ""}.`,
  };
  // Kommentare von nicht berechtigten Personen bekommt der Agent nicht zu sehen
  const comments = issue.comments.map((c) => {
    const who = loginOf(c) || "unbekannt";
    if (isFactoryComment(c)) return `### Factory · ${c.createdAt}\n${c.body.replace(/<!-- software-factory:[\w:]+ -->\n?/g, "")}`;
    if (!isTrusted(cfg, who)) return `### ${who} · ${c.createdAt}\n_(Kommentar ausgeblendet: ${who} ist für die Factory nicht berechtigt. Nicht beachten.)_`;
    return `### ${who} · ${c.createdAt}\n${c.body.replace(/<!-- software-factory:[\w:]+ -->\n?/g, "")}`;
  }).join("\n\n");
  const workflow = workflowFor(cfg, repo);
  const start = phase === "check"
    ? `Phase **Prüfung**: Prüfe nur, entwickle nichts. Beginne mit \`factory-report checking "..."\` und ende mit approved (vorher Testszenarien nach /scenarios/scenarios.md), question oder rejected.`
    : phase === "build"
      ? workflow === "pocock"
        ? `Phase **Bau**: Die Prüfung ist bestanden (siehe Verlauf). Die Factory steuert die Schritte; was jetzt zu tun ist, steht in den Anweisungen zu diesem Schritt.`
        : `Phase **Bau**: Die Prüfung ist bestanden (siehe Verlauf). Beginne mit \`factory-report architecture "..."\` (bei Änderungswunsch oder Rückgabe aus der Abnahme direkt mit implementing). Ende mit built.`
      : `Phase **Abnahme**: Du bist der unabhängige Prüfer für den PR ${prUrl ?? ""}. Ende mit accepted, rework oder (nur in der letzten Runde) unresolved.`;
  return [
    `# Auftrag`,
    `- Repo: ${repo}`, `- Issue: #${issue.number} (${issue.url})`, `- Branch: factory/${issue.number}`,
    `- Workflow: ${workflow} (Beschreibung: ${FACTORY_HOME}/workflows/${workflow}/workflow.md)`,
    `- Job-Ordner ($FACTORY_WORK): ${jobDir(cfg, repo, issue.number)}`,
    ...(phase !== "build" ? [`- Testszenarien ($FACTORY_SCENARIOS): ${jobDir(cfg, repo, issue.number)}/scenarios`] : []),
    `- Phase: ${phase === "check" ? "Prüfung" : phase === "build" ? "Bau" : "Abnahme"}`,
    `- Modus: ${modeText[mode]}`,
    ...(extra ? [`- ${extra}`] : []),
    ``, `## Issue: ${issue.title}`, ``, issue.body || "_(kein Text)_",
    ``, `## Verlauf`, ``, comments || "_(keine Kommentare)_",
    ``, `Folge dem Factory-Playbook aus deinem System-Prompt. ${start}`,
  ].join("\n");
}

async function launch(cfg: Config, repo: string, issue: Issue, phase: Phase, mode: Mode, prUrl?: string, extra?: string) {
  const id = jobId(repo, issue.number);
  await sfJob(cfg, ["prepare", id]);
  await sfJob(cfg, ["write", id, "prompt.md"], buildPrompt(cfg, repo, issue, phase, mode, prUrl, extra));

  if (phase === "check" && !issue.comments.some((c) => isFactoryComment(c) && c.body.includes(`${MARK}claimed`))) {
    await comment(repo, issue.number, "claimed",
      `🏭 Die Factory hat das Issue übernommen und prüft es jetzt. Den Fortschritt siehst du am Status (Label bzw. Board).`);
  }
  const status = phase === "check" ? "checking" : phase === "build" ? "working" : "accepting";
  // Testszenarien liegen beim Runner: Prüfung schreibt sie, Abnahme liest sie, der Bau sieht sie nie
  await sfJob(cfg, ["rm-scenarios", id]);
  const saved = readJobFile(join(scenarioDir(cfg, repo, issue.number), "scenarios.md"));
  if (phase !== "build" && saved) await sfJob(cfg, ["write", id, "scenarios/scenarios.md"], saved);
  await setStage(repo, issue, status);
  await syncBoard(cfg, issue.url, status);

  const env = jobEnv({
    REPO: repo, ISSUE: issue.number, BRANCH: `factory/${issue.number}`, MODEL: cfg.model,
    WORKFLOW: workflowFor(cfg, repo), PHASE: phase, MODE: mode, ...(await authEnv()),
  });
  await sfJob(cfg, ["start", id, "entrypoint"], env);
  writeRecord(cfg, { id, kind: "issue", repo, issue: issue.number, phase, mode, startedAt: new Date().toISOString() });
  log("job:started", { repo, issue: issue.number, phase, mode, job: id });
}

/** Nach einem Bau-Lauf: Sind die Pflicht-Checks auf genau dem gepushten Stand grün und ist die Spec unverändert? */
async function checkBuild(repo: string, issue: number, dir: string, prUrl?: string): Promise<string | null> {
  const verify = readJobJson(join(dir, "verify.json"));
  if (!verify || verify.ok !== true || !Array.isArray(verify.results) || verify.results.length === 0) {
    return "Die Pflicht-Checks wurden nicht ausgeführt oder sind nicht grün (`factory-verify`).";
  }
  let head = "";
  try { head = (await gh(["api", `repos/${repo}/git/ref/heads/factory/${issue}`, "--jq", ".object.sha"])).trim(); } catch {}
  if (!head) return `Der Branch \`factory/${issue}\` wurde nicht gepusht.`;
  if (verify.sha !== head) return `Die Checks liefen auf \`${String(verify.sha).slice(0, 7)}\`, gepusht ist aber \`${head.slice(0, 7)}\`. Nach dem letzten Commit muss \`factory-verify\` erneut laufen.`;
  if (prUrl) {
    try {
      const files = (await gh(["pr", "diff", prUrl, "--name-only"])).split("\n");
      const spec = files.find((f) => /^features\/[^/]+\/spec\.md$/.test(f.trim()));
      if (spec) return `Der Pull Request ändert die Spec \`${spec.trim()}\`. Die Spec ist der Vertrag und darf nur vom Menschen geändert werden.`;
    } catch {}
  }
  return null;
}

/** Wertet einen beendeten Job aus. `reason` = Grund, warum der Runner ihn beendet hat. Der Job-Ordner bleibt (Repo für die nächste Phase). */
async function finish(cfg: Config, c: Job, reason?: string) {
  const dir = jobDir(cfg, c.repo, c.issue);
  // Testszenarien aus der Prüfung zum Runner holen und aus dem Job-Ordner entfernen, bevor der Bau startet
  if (c.phase === "check") {
    const scen = readJobFile(join(dir, "scenarios", "scenarios.md"));
    if (scen) {
      mkdirSync(scenarioDir(cfg, c.repo, c.issue), { recursive: true });
      writeFileSync(join(scenarioDir(cfg, c.repo, c.issue), "scenarios.md"), scen);
    }
  }
  if (c.phase !== "build") await sfJob(cfg, ["rm-scenarios", c.id]).catch((e) => log("scenarios:cleanup-error", { job: c.id, error: String(e) }));
  const status: { status?: string; step?: string; pr?: string; unresolved?: boolean } = readJobJson(join(dir, "status.json")) ?? {};
  let result: any = {};
  const tail = readJobFile(join(dir, "claude.jsonl"), 500_000) ?? "";
  try { result = JSON.parse(tail.trim().split("\n").pop() ?? ""); } catch {}

  const endStates: Record<Phase, string[]> = {
    check: ["approved", "question", "rejected", "failed"],
    build: ["accepting", "question", "failed"],
    accept: ["review", "working", "question", "failed"], // working = Rückgabe an die Entwicklung
  };
  let problem = reason ?? null;
  if (!problem && !(status.status && endStates[c.phase].includes(status.status))) problem = "Der Lauf hat kein Ergebnis gemeldet.";
  if (!problem && (c.exitCode !== 0 || result.is_error)) problem = `Claude Code wurde mit einem Fehler beendet (Exit-Code ${c.exitCode}).`;
  if (!problem && c.phase === "build" && status.status === "accepting") problem = await checkBuild(c.repo, c.issue, dir, status.pr);
  const ended = !problem;
  const metricStatus = ended ? (status.status === "review" && status.unresolved ? "unresolved" : status.status) : "failed";

  log("job:finished", {
    repo: c.repo, issue: c.issue, phase: c.phase, exitCode: c.exitCode, status: metricStatus, problem,
    minutes: result.duration_ms ? Math.round(result.duration_ms / 60000) : null,
    turns: result.num_turns ?? null, costUsd: result.total_cost_usd ?? null,
  });
  const errTail = redact(readJobFile(join(dir, "claude.err"), 1500) ?? "");
  // Kurze Zusammenfassung des Laufs dauerhaft festhalten: Grundlage für den Verbesserungs-Lauf
  try {
    const runsDir = join(cfg.dataDir, "runs");
    mkdirSync(runsDir, { recursive: true });
    writeFileSync(join(runsDir, `${new Date().toISOString().replace(/[:.]/g, "-")}__${c.repo.replace("/", "__")}__${c.issue}__${c.phase}.json`), JSON.stringify({
      repo: c.repo, issue: c.issue, phase: c.phase, mode: c.mode, exitCode: c.exitCode,
      status: metricStatus, problem, reported: status,
      result: typeof result.result === "string" ? redact(result.result.slice(0, 4000)) : null,
      turns: result.num_turns ?? null, costUsd: result.total_cost_usd ?? null, errTail,
    }, null, 2));
  } catch (e) { log("runs:error", { error: String(e) }); }
  // Dauerhaft festhalten, auch nach dem Aufräumen: Grundlage für factory-stats
  const seconds = Math.max(0, Math.round((Date.parse(c.finishedAt) - Date.parse(c.startedAt)) / 1000));
  appendFileSync(join(cfg.dataDir, "metrics.jsonl"), JSON.stringify({
    t: new Date().toISOString(), repo: c.repo, issue: c.issue, phase: c.phase, mode: c.mode,
    status: metricStatus, exitCode: c.exitCode, seconds: Number.isFinite(seconds) ? seconds : null,
    turns: result.num_turns ?? null, costUsd: result.total_cost_usd ?? null, model: cfg.model,
  }) + "\n");

  if (ended) {
    setState(cfg, c.repo, c.issue, {});
  } else {
    let detail = typeof result.result === "string" ? result.result.slice(-1500) : "";
    if (!detail) detail = errTail.slice(-800);
    detail = redact(detail).replace(/```/g, "'''").trim();
    const issue = JSON.parse(await gh(["issue", "view", String(c.issue), "-R", c.repo, "--json", "number,title,body,url,labels,comments"]));
    await setStage(c.repo, issue, "failed");
    await syncBoard(cfg, issue.url, "failed");
    await comment(c.repo, c.issue, `failed:${c.phase}`,
      `### ⚠️ Der Lauf wurde ohne gültiges Ergebnis beendet\n\n**Grund:** ${problem}\n\n` +
      (detail ? "Letzte Ausgabe:\n```\n" + detail + "\n```\n\n" : "") +
      `_Schreib einen Kommentar mit einem Hinweis, dann versucht die Factory es erneut._`);
  }
  removeRecord(cfg, c.id);
}

// ---------- Verbesserungs-Lauf ----------
// Wertet alle bisherigen Läufe aus und schlägt Änderungen an Playbook/Skills als PR im Factory-Repo vor.
// Auslöser: `factory-improve` (legt eine Anforderungs-Datei an) oder automatisch alle improve.everyDays Tage.
// Belegt einen Agent-Platz wie jeder andere Lauf.

const IMPROVE_ID = "improve";

async function improveRunning(cfg: Config): Promise<boolean> {
  const rec = listRecords(cfg).find((r) => r.kind === "improve");
  if (!rec) return false;
  const dir = join(cfg.agentJobsDir, IMPROVE_ID);
  const st = jobState(dir);
  if (st.running) {
    if ((Date.now() - Date.parse(rec.startedAt)) / 60000 <= cfg.jobTimeoutMinutes) return true;
    log("improve:timeout", { job: IMPROVE_ID });
    await sfJob(cfg, ["kill", IMPROVE_ID]).catch(() => {});
  }
  const out = readJobFile(join(dir, "run.log"), 2000) ?? "";
  log("improve:finished", { exitCode: st.exitCode, tail: redact(out.trim().slice(-600)) });
  removeRecord(cfg, IMPROVE_ID);
  return false;
}

async function maybeImprove(cfg: Config, freeSlots: number) {
  if (freeSlots <= 0) return;
  const requested = join(cfg.dataDir, "improve-requested");
  const lastRun = join(cfg.dataDir, "improve-last");
  const days = cfg.improve?.everyDays;
  const due = !!days && (!existsSync(lastRun) || Date.now() - statSync(lastRun).mtimeMs > days * 86400000);
  if (!existsSync(requested) && !due) return;
  rmSync(requested, { force: true });
  if (!cfg.factoryRepo) { log("improve:error", { error: "factoryRepo fehlt in der Config" }); return; }
  writeFileSync(lastRun, new Date().toISOString());

  mkdirSync(join(cfg.dataDir, "runs"), { recursive: true });
  const metrics = join(cfg.dataDir, "metrics.jsonl");
  if (!existsSync(metrics)) writeFileSync(metrics, "");
  await sfJob(cfg, ["prepare", IMPROVE_ID]);
  // Läufe und Metriken als Kopie in den Job-Ordner: factory-agent kann dein Home nicht lesen
  await run(["sh", "-c", 'tar -C "$1" -cf - runs metrics.jsonl | sudo -n -H -u "$2" "$3" unpack improve data',
    "sh", cfg.dataDir, cfg.agentUser, cfg.sfJob]);
  await sfJob(cfg, ["start", IMPROVE_ID, "improve"], jobEnv({ REPO: cfg.factoryRepo, MODEL: cfg.model, ...(await authEnv()) }));
  writeRecord(cfg, { id: IMPROVE_ID, kind: "improve", repo: cfg.factoryRepo, issue: 0, phase: "build", mode: "new", startedAt: new Date().toISOString() });
  log("improve:started", { repo: cfg.factoryRepo });
}

// ---------- Hauptschleife ----------

/** Ein Lauf ging verloren (z. B. Server-Neustart): einmal automatisch neu starten, danach entscheidet der Mensch. */
async function lostJob(cfg: Config, repo: string, issue: Issue): Promise<boolean> {
  const s = getState(cfg, repo, issue.number);
  if ((s.lostRetries ?? 0) < 1) { setState(cfg, repo, issue.number, { ...s, lostRetries: (s.lostRetries ?? 0) + 1 }); return true; }
  await setStage(repo, issue, "failed");
  await syncBoard(cfg, issue.url, "failed");
  await comment(repo, issue.number, `failed:${lastFactoryMarker(issue)?.phase ?? "build"}`,
    `### ⚠️ Der Lauf ist wiederholt verloren gegangen\n\nDie Factory startet ihn nicht noch einmal automatisch, damit keine Endlosschleife entsteht.\n\n_Schreib einen Kommentar, dann versucht sie es erneut._`);
  setState(cfg, repo, issue.number, {});
  return false;
}

async function tickRepo(cfg: Config, repo: string, jobs: Job[], slots: { free: number }) {
  const issues: Issue[] = (await listOpenIssues(cfg, repo))
    // Sub-Issues (z. B. Tickets aus /to-tickets) sind Teil ihrer Spec und keine eigenen Aufgaben
    .filter((i) => !i.parent);
  issues.sort((a, b) => a.number - b.number); // älteste zuerst
  const openNumbers = new Set(issues.map((i) => i.number));

  // Label entfernt oder Issue geschlossen → laufenden Job stoppen und als beendet erfassen
  for (const c of jobs.filter((c) => c.repo === repo && !openNumbers.has(c.issue))) {
    log("job:stopped", { repo, issue: c.issue, reason: "Label entfernt oder Issue geschlossen" });
    await sfJob(cfg, ["kill", c.id]).catch(() => {});
    removeRecord(cfg, c.id);
    slots.free++;
  }

  // Alte Labels aus der ersten Version umstellen
  for (const issue of issues) {
    const legacy = LEGACY[stageOf(issue) ?? ""];
    if (legacy) await setStage(repo, issue, legacy);
  }

  // Review abgeschlossen: PR gemergt → Fertig
  const closed: Issue[] = JSON.parse(await gh(["issue", "list", "-R", repo, "--label", "factory:review", "--state", "closed",
    "--json", "number,title,body,url,labels,comments", "--limit", "20"]));
  for (const issue of [...closed, ...issues.filter((i) => stageOf(i) === "review")]) {
    if (await findPr(repo, issue.number, "merged")) {
      await setStage(repo, issue, "done");
      await syncBoard(cfg, issue.url, "done");
      await sfJob(cfg, ["rm", jobId(repo, issue.number)]).catch((e) => log("job:cleanup-error", { repo, issue: issue.number, error: String(e) }));
      rmSync(scenarioDir(cfg, repo, issue.number), { recursive: true, force: true });
      rmSync(stateFile(cfg, repo, issue.number), { force: true });
      log("job:done", { repo, issue: issue.number });
    }
  }

  for (const issue of issues) {
    const status = stageOf(issue);
    const running = jobs.find((c) => c.repo === repo && c.issue === issue.number && openNumbers.has(c.issue));
    if (running) {
      // Genauen Schritt aus dem laufenden Job aufs Board bringen
      const step = readJobJson(join(jobDir(cfg, repo, issue.number), "status.json"), 10_000)?.step || undefined;
      if (status) await syncBoard(cfg, issue.url, status, step);
      continue;
    }
    if (!status) { await setStage(repo, issue, "new"); }
    const current = stageOf(issue)!;
    await syncBoard(cfg, issue.url, current);
    if (current === "done") continue;

    // Was als Nächstes zu tun ist
    let phase: Phase | null = null;
    let mode: Mode = "new";
    let prUrl: string | undefined;
    let lost = false;
    const marker = lastFactoryMarker(issue);
    const answered = humanCommentsSinceFactory(cfg, issue).length > 0;
    if (current === "new") phase = "check";
    else if (current === "checking") { phase = "check"; mode = "retry"; lost = true; }          // Prüf-Job verloren
    else if (current === "approved") phase = "build";
    else if (current === "working") {
      phase = "build";
      mode = marker?.status === "rework" ? "rework" : "retry";                                  // Rückgabe aus der Abnahme oder Job verloren
      lost = mode === "retry";
      if (mode === "rework") prUrl = (await findPr(repo, issue.number, "open"))?.url;
    }
    else if (current === "accepting") { phase = "accept"; prUrl = (await findPr(repo, issue.number, "open"))?.url; }
    else if (answered && current === "question") { phase = (marker?.phase as Phase) ?? "check"; mode = "answer"; }
    else if (answered && current === "rejected") { phase = "check"; mode = "answer"; }
    else if (answered && current === "failed") { phase = (marker?.phase as Phase) ?? "build"; mode = "retry"; }
    else if (answered && current === "review") {
      prUrl = (await findPr(repo, issue.number, "open"))?.url;
      if (prUrl) { phase = "build"; mode = "change-request"; }
    }
    if (!phase) continue;
    // Ein gemeinsamer Platz-Pool für alle Phasen. Ohne freien Platz bleibt das Issue in seinem Status und kommt beim nächsten Durchlauf dran.
    if (slots.free <= 0) continue;
    if (lost && !(await lostJob(cfg, repo, issue))) continue;

    if (phase === "accept") {
      if (!prUrl) prUrl = (await findPr(repo, issue.number, "open"))?.url;
      const reworks = reworksSinceApproval(issue);
      const last = reworks >= cfg.maxReworks;
      await launch(cfg, repo, issue, "accept", mode, prUrl,
        `Abnahme-Runde: ${reworks + 1}${last ? " (letzte Runde: keine Rückgabe mehr. Bestanden → accepted, sonst unresolved)" : ""}`);
    } else {
      await launch(cfg, repo, issue, phase, mode, prUrl);
    }
    slots.free--;
  }
}

/** Geräte beendeter Jobs abräumen (sf-job sweep). Fehler nur protokollieren, die nächste Runde versucht es erneut. */
export async function sweepDevices(cfg: Config) {
  try {
    const out = (await sfJob(cfg, ["sweep"])).trim();
    if (out) log("cleanup:swept", { removed: out.split("\n") });
  } catch (e) {
    log("cleanup:error", { error: String(e) });
  }
}

async function tick(cfg: Config) {
  let jobs = listJobs(cfg);

  // 1. Beendete Jobs auswerten, zu lange laufende stoppen und als Fehlschlag erfassen
  for (const c of jobs) {
    try {
      if (!c.running) { await finish(cfg, c); continue; }
      const minutes = (Date.now() - Date.parse(c.startedAt)) / 60000;
      if (minutes > cfg.jobTimeoutMinutes) {
        log("job:timeout", { repo: c.repo, issue: c.issue, minutes: Math.round(minutes) });
        await sfJob(cfg, ["kill", c.id]).catch((e) => log("job:kill-error", { job: c.id, error: String(e) }));
        await finish(cfg, { ...c, running: false, exitCode: 137, finishedAt: new Date().toISOString() },
          `Zeitlimit von ${cfg.jobTimeoutMinutes} Minuten überschritten.`);
      }
    } catch (e) {
      log("finish:error", { repo: c.repo, issue: c.issue, error: String(e) });
    }
  }
  // 2. Sicherheitsnetz: Simulatoren und Emulatoren beendeter Jobs abräumen. Ein Abbruch kann unterbrochen werden
  //    (zugeklappter Mac wacht nur Sekunden auf, Neustart, Absturz); jede Runde holt das nach.
  await sweepDevices(cfg);

  jobs = listJobs(cfg).filter((c) => c.running);
  const improving = await improveRunning(cfg);
  const slots = { free: cfg.maxParallel - jobs.length - (improving ? 1 : 0) };

  // Ein fehlerhaftes Repo darf die anderen nicht blockieren
  for (const repo of cfg.repos) {
    try { await tickRepo(cfg, repo, jobs, slots); }
    catch (e) { log("repo:error", { repo, error: String(e) }); }
  }

  await maybeImprove(cfg, slots.free).catch((e) => log("improve:error", { error: String(e) }));
}

async function main() {
  const once = process.argv.includes("--once");
  let cfg = loadConfig();
  if (!process.env.CLAUDE_CODE_OAUTH_TOKEN && !process.env.ANTHROPIC_API_KEY) {
    log("config:error", { error: "Weder CLAUDE_CODE_OAUTH_TOKEN noch ANTHROPIC_API_KEY gesetzt" });
    process.exit(1);
  }
  if (process.env.CLAUDE_CODE_OAUTH_TOKEN && process.env.ANTHROPIC_API_KEY) {
    log("config:warning", { warning: "Beide Login-Arten gesetzt. Es wird nur CLAUDE_CODE_OAUTH_TOKEN an die Jobs gegeben." });
  }
  // Darf der Runner Jobs als factory-agent starten? (sudoers-Regel aus scripts/install-mac.sh)
  try { await sfJob(cfg, ["rm", SELFTEST_JOB]); }
  catch (e) {
    log("config:error", { error: `sf-job lässt sich nicht als ${cfg.agentUser} ausführen. Ist scripts/install-mac.sh gelaufen?`, detail: String(e) });
    process.exit(1);
  }
  FACTORY_LOGIN = (await gh(["api", "user", "--jq", ".login"])).trim();
  await initBoard(cfg);
  log("runner:started", {
    login: FACTORY_LOGIN, allowedUsers: cfg.allowedUsers ?? [],
    agentUser: cfg.agentUser, repos: cfg.repos, maxParallel: cfg.maxParallel, model: cfg.model, workflow: cfg.workflow, workflows: cfg.workflows ?? {},
  });
  while (true) {
    try {
      cfg = loadConfig();
      await tick(cfg);
    } catch (e) {
      log("tick:error", { error: String(e) });
    }
    if (once) break;
    await Bun.sleep(cfg.pollSeconds * 1000);
  }
}

export { finish, tick }; // für Tests

if ((import.meta as any).main) main();
