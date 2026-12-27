import type { DocumentNode, DocumentsMap } from "@/lib/types/documents";
import type { FactKey, UserProfileFacts } from "@/lib/types/facts";
import type { SchemeRuleDocument } from "@/lib/types/rules";
import type { ActionPlan, DeadlineAssessment, PlanStep } from "./types";

const MS_PER_DAY = 86_400_000;
const SUBMIT_STEP_ID = "submit_application";

export class PlannerError extends Error {
  readonly code: "UNKNOWN_DOCUMENT" | "CYCLE_DETECTED" | "INVALID_DATE";

  constructor(
    code: "UNKNOWN_DOCUMENT" | "CYCLE_DETECTED" | "INVALID_DATE",
    message: string
  ) {
    super(message);
    this.name = "PlannerError";
    this.code = code;
  }
}

function compareAscii(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function parseIsoDateUtcMs(isoDate: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) {
    throw new PlannerError(
      "INVALID_DATE",
      `Expected YYYY-MM-DD deadline date, received "${isoDate}".`
    );
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return Date.UTC(year, month - 1, day);
}

function formatUtcIsoDate(utcMs: number): string {
  const d = new Date(utcMs);
  const year = d.getUTCFullYear().toString().padStart(4, "0");
  const month = (d.getUTCMonth() + 1).toString().padStart(2, "0");
  const day = d.getUTCDate().toString().padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Expands `scheme.requiredDocuments` transitively through `prerequisites`
 * using a visited set and validates that every referenced document exists.
 */
function expandRequiredDocuments(
  scheme: Readonly<SchemeRuleDocument>,
  docs: Readonly<DocumentsMap>
): Map<string, DocumentNode> {
  const expanded = new Map<string, DocumentNode>();
  const queue: string[] = [...scheme.requiredDocuments];

  while (queue.length > 0) {
    const id = queue.shift()!;
    if (expanded.has(id)) {
      continue;
    }

    const node = docs[id];
    if (!node) {
      throw new PlannerError(
        "UNKNOWN_DOCUMENT",
        `Unknown document id "${id}" referenced while building action plan for "${scheme.slug}".`
      );
    }

    expanded.set(id, node);
    for (const prereqId of node.prerequisites) {
      if (!expanded.has(prereqId)) {
        queue.push(prereqId);
      }
    }
  }

  return expanded;
}

/**
 * Deterministic Kahn's algorithm topological sort with priority tie-break:
 *   1. `isStepZero === true` first (UDID Card, Aadhaar-Bank Seeding)
 *   2. Smaller `estimatedDays` first
 *   3. `id` ascending (ASCII)
 *
 * Throws `PlannerError("CYCLE_DETECTED")` if the subgraph contains a cycle.
 */
function topologicalSortKahn(
  nodes: ReadonlyMap<string, DocumentNode>,
  schemeSlug: string
): {
  order: string[];
  dependents: Map<string, string[]>;
} {
  const inDegree = new Map<string, number>();
  const dependents = new Map<string, string[]>();

  for (const id of nodes.keys()) {
    inDegree.set(id, 0);
    dependents.set(id, []);
  }

  for (const [id, node] of nodes.entries()) {
    const uniquePrereqs = new Set(node.prerequisites);
    for (const prereqId of uniquePrereqs) {
      if (!nodes.has(prereqId)) {
        continue;
      }
      dependents.get(prereqId)!.push(id);
      inDegree.set(id, (inDegree.get(id) ?? 0) + 1);
    }
  }

  // Propagate Step-0 urgency backward through prerequisite edges so any
  // prerequisite needed to obtain a Step-0 document (e.g. Medical Assessment
  // before UDID Card) is prioritized ahead of unrelated non-Step-0 paperwork.
  const unlocksStepZero = new Set<string>();
  const stack: string[] = [];
  for (const [id, node] of nodes.entries()) {
    if (node.isStepZero) {
      stack.push(id);
    }
  }
  while (stack.length > 0) {
    const cur = stack.pop()!;
    for (const prereqId of nodes.get(cur)?.prerequisites ?? []) {
      if (nodes.has(prereqId) && !unlocksStepZero.has(prereqId)) {
        unlocksStepZero.add(prereqId);
        stack.push(prereqId);
      }
    }
  }

  const compareNodes = (aId: string, bId: string): number => {
    const a = nodes.get(aId)!;
    const b = nodes.get(bId)!;
    if (a.isStepZero !== b.isStepZero) {
      return a.isStepZero ? -1 : 1;
    }
    const aUnlocks = unlocksStepZero.has(aId);
    const bUnlocks = unlocksStepZero.has(bId);
    if (aUnlocks !== bUnlocks) {
      return aUnlocks ? -1 : 1;
    }
    if (a.estimatedDays !== b.estimatedDays) {
      return a.estimatedDays - b.estimatedDays;
    }
    return compareAscii(aId, bId);
  };

  const ready: string[] = [];
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) {
      ready.push(id);
    }
  }

  const order: string[] = [];

  while (ready.length > 0) {
    ready.sort(compareNodes);
    const current = ready.shift()!;
    order.push(current);

    for (const dependentId of dependents.get(current) ?? []) {
      const nextDeg = (inDegree.get(dependentId) ?? 1) - 1;
      inDegree.set(dependentId, nextDeg);
      if (nextDeg === 0) {
        ready.push(dependentId);
      }
    }
  }

  if (order.length < nodes.size) {
    const cyclic = Array.from(nodes.keys())
      .filter((id) => !order.includes(id))
      .sort(compareAscii);
    throw new PlannerError(
      "CYCLE_DETECTED",
      `Cycle detected in document prerequisite DAG for "${schemeSlug}": ${cyclic.join(", ")}.`
    );
  }

  return { order, dependents };
}

/**
 * Determines which nodes are effectively completed.
 * A document is completed if `facts[doc.factKey] === true`, OR if it is not
 * directly required by the scheme and every downstream dependent in the DAG
 * is already completed (e.g. disability assessment already satisfied by UDID).
 */
function resolveCompletionStatus(
  order: readonly string[],
  nodes: ReadonlyMap<string, DocumentNode>,
  dependents: ReadonlyMap<string, string[]>,
  directRequired: ReadonlySet<string>,
  facts: Readonly<UserProfileFacts>
): Map<string, "completed" | "pending"> {
  const status = new Map<string, "completed" | "pending">();

  // Reverse topological order so downstream dependents are resolved first.
  for (let i = order.length - 1; i >= 0; i--) {
    const id = order[i]!;
    const node = nodes.get(id)!;
    const factValue = facts[node.factKey as FactKey];

    if (factValue === true) {
      status.set(id, "completed");
      continue;
    }

    const nodeDependents = dependents.get(id) ?? [];
    const satisfiedByDownstream =
      !directRequired.has(id) &&
      nodeDependents.length > 0 &&
      nodeDependents.every((depId) => status.get(depId) === "completed");

    status.set(id, satisfiedByDownstream ? "completed" : "pending");
  }

  return status;
}

/**
 * Builds a deterministic, prerequisite-ordered action plan with critical-path
 * duration (DAG longest-path DP), fixed-deadline risk assessment, backward
 * `startByDate` scheduling, and online vs physical trip summary.
 *
 * Pure function: `today` is injected as a parameter (never calls `new Date()`).
 */
export function buildActionPlan(
  scheme: Readonly<SchemeRuleDocument>,
  facts: Readonly<UserProfileFacts>,
  docs: Readonly<DocumentsMap>,
  today: Date
): ActionPlan {
  if (!(today instanceof Date) || Number.isNaN(today.getTime())) {
    throw new PlannerError(
      "INVALID_DATE",
      "buildActionPlan requires a valid `today` Date instance."
    );
  }

  const nodes = expandRequiredDocuments(scheme, docs);
  const { order, dependents } = topologicalSortKahn(nodes, scheme.slug);
  const directRequired = new Set<string>(scheme.requiredDocuments);
  const statusMap = resolveCompletionStatus(
    order,
    nodes,
    dependents,
    directRequired,
    facts
  );

  // Forward longest-path DP over pending nodes:
  // days(u) = 0 if completed, else estimatedDays(u) + max(days(prereq))
  const forwardDays = new Map<string, number>();
  for (const id of order) {
    if (statusMap.get(id) === "completed") {
      forwardDays.set(id, 0);
      continue;
    }
    const node = nodes.get(id)!;
    let maxPrereqDays = 0;
    for (const prereqId of node.prerequisites) {
      const prereqDays = forwardDays.get(prereqId) ?? 0;
      if (prereqDays > maxPrereqDays) {
        maxPrereqDays = prereqDays;
      }
    }
    forwardDays.set(id, node.estimatedDays + maxPrereqDays);
  }

  let criticalPathDays = 0;
  for (const days of forwardDays.values()) {
    if (days > criticalPathDays) {
      criticalPathDays = days;
    }
  }

  // Backward longest-path DP (days needed from start of node `u` until submission)
  // used to compute Latest Start (`startByDate`) when a fixed deadline exists.
  const backwardDays = new Map<string, number>();
  for (let i = order.length - 1; i >= 0; i--) {
    const id = order[i]!;
    if (statusMap.get(id) === "completed") {
      backwardDays.set(id, 0);
      continue;
    }
    const node = nodes.get(id)!;
    let maxDependentDays = 0;
    for (const depId of dependents.get(id) ?? []) {
      const depDays = backwardDays.get(depId) ?? 0;
      if (depDays > maxDependentDays) {
        maxDependentDays = depDays;
      }
    }
    backwardDays.set(id, node.estimatedDays + maxDependentDays);
  }

  let deadlineAssessment: DeadlineAssessment | undefined;
  let deadlineUtcMs: number | undefined;

  if (scheme.deadline?.type === "fixed" && scheme.deadline.date) {
    deadlineUtcMs = parseIsoDateUtcMs(scheme.deadline.date);
    const daysLeft = Math.ceil((deadlineUtcMs - today.getTime()) / MS_PER_DAY);
    deadlineAssessment = {
      date: scheme.deadline.date,
      daysLeft,
      atRisk: criticalPathDays > daysLeft,
    };
  }

  const steps: PlanStep[] = [];
  let online = 0;
  let visits = 0;

  for (const id of order) {
    const node = nodes.get(id)!;
    const status = statusMap.get(id)!;

    let startByDate: string | undefined;
    if (deadlineUtcMs !== undefined && status === "pending") {
      const leadDays = backwardDays.get(id) ?? node.estimatedDays;
      startByDate = formatUtcIsoDate(deadlineUtcMs - leadDays * MS_PER_DAY);
    }

    if (status === "pending") {
      if (node.mode === "online_only") {
        online += 1;
      } else {
        visits += 1;
      }
    }

    steps.push({
      docId: node.id,
      name: node.name,
      status,
      isStepZero: node.isStepZero,
      mode: node.mode,
      estimatedDays: node.estimatedDays,
      ...(startByDate ? { startByDate } : {}),
      portalUrl: node.portalUrl,
    });
  }

  // Final virtual step: Submit application (depends on all required documents)
  const submitStartBy =
    deadlineUtcMs !== undefined ? formatUtcIsoDate(deadlineUtcMs) : undefined;
  if (scheme.applicationMode === "online_only") {
    online += 1;
  } else {
    visits += 1;
  }

  steps.push({
    docId: SUBMIT_STEP_ID,
    name: "Submit application",
    status: "pending",
    isStepZero: false,
    mode: scheme.applicationMode,
    estimatedDays: 0,
    ...(submitStartBy ? { startByDate: submitStartBy } : {}),
    portalUrl: scheme.officialPortalUrl,
  });

  return {
    slug: scheme.slug,
    steps,
    criticalPathDays,
    tripSummary: {
      online,
      visits,
    },
    ...(deadlineAssessment ? { deadline: deadlineAssessment } : {}),
  };
}
