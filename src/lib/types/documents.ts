import { z } from "zod";
import { VALID_FACT_KEYS } from "./facts";

export const ApplicationModeSchema = z.enum([
  "online_only",
  "hybrid",
  "in_person_required",
]);

export type ApplicationMode = z.infer<typeof ApplicationModeSchema>;

export const DocumentNodeSchema = z
  .object({
    id: z
      .string()
      .trim()
      .regex(/^[a-z0-9_]+$/, "Document id must be snake_case alphanumeric."),
    name: z.string().trim().min(1),
    factKey: z.string().trim().min(1),
    prerequisites: z.array(z.string().trim().min(1)),
    estimatedDays: z.number().int().min(0).max(365),
    mode: ApplicationModeSchema,
    modeLabel: z.string().trim().min(1),
    portalUrl: z.string().url().startsWith("https://"),
    isStepZero: z.boolean(),
    note: z.string().optional(),
  })
  .superRefine((doc, ctx) => {
    if (!VALID_FACT_KEYS.has(doc.factKey)) {
      ctx.addIssue({
        code: "custom",
        path: ["factKey"],
        message: `Unknown factKey "${doc.factKey}" on document "${doc.id}".`,
      });
    }
  });

export type DocumentNode = z.infer<typeof DocumentNodeSchema>;

export interface DagValidationError {
  code: "KEY_MISMATCH" | "MISSING_PREREQUISITE" | "CYCLE_DETECTED";
  message: string;
  nodeId: string;
  path?: string[];
}

export interface DagValidationResult {
  valid: boolean;
  errors: DagValidationError[];
  topologicalOrder: string[];
}

/**
 * Validates that a document graph has:
 * 1. Matching map keys and `node.id` values
 * 2. All referenced prerequisite IDs present in the graph
 * 3. No directed cycles (detected via 3-color DFS recursion stack)
 *
 * Returns a deterministic prerequisite-first topological ordering when valid.
 */
export function validateDocumentDag(
  documents: Record<string, DocumentNode>
): DagValidationResult {
  const errors: DagValidationError[] = [];
  const nodeIds = Object.keys(documents);

  for (const key of nodeIds) {
    const node = documents[key];
    if (!node) continue;
    if (node.id !== key) {
      errors.push({
        code: "KEY_MISMATCH",
        nodeId: key,
        message: `Document map key "${key}" does not match node.id "${node.id}".`,
      });
    }
    for (const prereq of node.prerequisites) {
      if (!(prereq in documents)) {
        errors.push({
          code: "MISSING_PREREQUISITE",
          nodeId: key,
          message: `Document "${key}" references missing prerequisite "${prereq}".`,
        });
      }
    }
  }

  // 0 = unvisited, 1 = visiting (on active DFS stack), 2 = visited
  const color = new Map<string, 0 | 1 | 2>();
  const stack: string[] = [];
  const order: string[] = [];

  const visit = (id: string) => {
    const state = color.get(id) ?? 0;
    if (state === 2) return;
    if (state === 1) {
      const cycleStart = stack.indexOf(id);
      const cyclePath = [...stack.slice(cycleStart), id];
      errors.push({
        code: "CYCLE_DETECTED",
        nodeId: id,
        path: cyclePath,
        message: `Cycle detected in document DAG: ${cyclePath.join(" -> ")}.`,
      });
      return;
    }

    color.set(id, 1);
    stack.push(id);

    const node = documents[id];
    if (node) {
      for (const prereq of node.prerequisites) {
        if (prereq in documents) {
          visit(prereq);
        }
      }
    }

    stack.pop();
    color.set(id, 2);
    order.push(id);
  };

  for (const id of [...nodeIds].sort()) {
    if ((color.get(id) ?? 0) === 0) {
      visit(id);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    topologicalOrder: errors.length === 0 ? order : [],
  };
}

export const DocumentsMapSchema = z
  .record(z.string(), DocumentNodeSchema)
  .superRefine((docs, ctx) => {
    const result = validateDocumentDag(docs);
    for (const err of result.errors) {
      ctx.addIssue({
        code: "custom",
        path: [err.nodeId],
        message: err.message,
      });
    }
  });

export type DocumentsMap = z.infer<typeof DocumentsMapSchema>;
