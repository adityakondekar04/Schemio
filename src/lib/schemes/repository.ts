import type { Scheme as SchemeRow } from "@prisma/client";
import rawDocuments from "@/data/documents.json";
import { prisma } from "@/lib/prisma";
import {
  DocumentsMapSchema,
  type DocumentsMap,
} from "@/lib/types/documents";
import {
  createSchemeRuleDocumentSchema,
  type SchemeRuleDocument,
} from "@/lib/types/rules";

export interface StoredSchemeRecord {
  id: string;
  slug: string;
  version: number;
  isActive: boolean;
  publishedAt: string;
  lastVerifiedDate: string;
  doc: SchemeRuleDocument;
}

type RawSchemeQueryRow = {
  id: string;
  slug: string;
  name: string;
  localized_names: unknown;
  level: string;
  state: string | null;
  version: number;
  last_verified_date: Date;
  rules_json: unknown;
  documents_json: unknown;
  metadata_json: unknown;
  is_active: boolean;
  published_at: Date;
};

let cachedDocuments: DocumentsMap | null = null;

/**
 * Returns the validated master document prerequisite DAG from `documents.json`.
 */
export function getDocumentDag(): DocumentsMap {
  if (cachedDocuments) return cachedDocuments;
  cachedDocuments = DocumentsMapSchema.parse(rawDocuments);
  return cachedDocuments;
}

function toIsoDate(value: Date | string): string {
  if (typeof value === "string") {
    return value.slice(0, 10);
  }
  return value.toISOString().slice(0, 10);
}

/**
 * Validates and hydrates a database scheme row into a typed `SchemeRuleDocument`.
 * Throws loudly with slug/version/issue paths if persisted DB data drifts from Zod.
 */
export function rowToSchemeDoc(row: {
  slug: string;
  name: string;
  localizedNames: unknown;
  level: string;
  state: string | null;
  version: number;
  lastVerifiedDate: Date | string;
  rulesJson: unknown;
  documentsJson: unknown;
  metadataJson: unknown;
}): SchemeRuleDocument {
  const validDocIds = new Set(Object.keys(getDocumentDag()));
  const schema = createSchemeRuleDocumentSchema(validDocIds);

  const meta =
    row.metadataJson &&
    typeof row.metadataJson === "object" &&
    !Array.isArray(row.metadataJson)
      ? (row.metadataJson as Record<string, unknown>)
      : {};

  const candidate = {
    slug: row.slug,
    name: row.name,
    localizedNames: row.localizedNames,
    department: meta.department ?? "Government Department",
    level: row.level,
    ...(row.state ? { state: row.state } : {}),
    version: row.version,
    lastVerifiedDate: toIsoDate(row.lastVerifiedDate),
    benefitSummary: meta.benefitSummary ?? "",
    applicationMode: meta.applicationMode ?? "hybrid",
    officialPortalUrl: meta.officialPortalUrl ?? "https://www.india.gov.in",
    ...(meta.deadline ? { deadline: meta.deadline } : {}),
    tags: Array.isArray(meta.tags) ? meta.tags : [],
    metadata: meta.metadata ?? {},
    rules: row.rulesJson,
    requiredDocuments: Array.isArray(row.documentsJson) ? row.documentsJson : [],
    alternativeSchemeSlugs: Array.isArray(meta.alternativeSchemeSlugs)
      ? meta.alternativeSchemeSlugs
      : [],
    ...(typeof meta.note === "string" ? { note: meta.note } : {}),
  };

  const parsed = schema.safeParse(candidate);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((i) => `${i.path.join(".") || "<root>"}: ${i.message}`)
      .join("; ");
    throw new Error(
      `Corrupt scheme record "${row.slug}" v${row.version} in database: ${details}`
    );
  }

  return parsed.data;
}

function hydrateRawRow(row: RawSchemeQueryRow): StoredSchemeRecord {
  return {
    id: row.id,
    slug: row.slug,
    version: row.version,
    isActive: row.is_active,
    publishedAt: row.published_at.toISOString(),
    lastVerifiedDate: toIsoDate(row.last_verified_date),
    doc: rowToSchemeDoc({
      slug: row.slug,
      name: row.name,
      localizedNames: row.localized_names,
      level: row.level,
      state: row.state,
      version: row.version,
      lastVerifiedDate: row.last_verified_date,
      rulesJson: row.rules_json,
      documentsJson: row.documents_json,
      metadataJson: row.metadata_json,
    }),
  };
}

function hydratePrismaRow(row: SchemeRow): StoredSchemeRecord {
  return {
    id: row.id,
    slug: row.slug,
    version: row.version,
    isActive: row.isActive,
    publishedAt: row.publishedAt.toISOString(),
    lastVerifiedDate: toIsoDate(row.lastVerifiedDate),
    doc: rowToSchemeDoc(row),
  };
}

/**
 * Fetches the highest version per `slug` using PostgreSQL `DISTINCT ON`.
 * - Default (`includeDemo: false`): returns only active, non-demo schemes.
 * - `includeDemo: true`: includes demo/unpublished schemes (admin use only).
 */
export async function getActiveSchemes(
  options: { includeDemo?: boolean } = {}
): Promise<StoredSchemeRecord[]> {
  const includeDemo = options.includeDemo === true;

  const rows = includeDemo
    ? await prisma.$queryRaw<RawSchemeQueryRow[]>`
        SELECT DISTINCT ON (slug)
          id,
          slug,
          name,
          localized_names,
          level,
          state,
          version,
          last_verified_date,
          rules_json,
          documents_json,
          metadata_json,
          is_active,
          published_at
        FROM schemes
        ORDER BY slug ASC, version DESC
      `
    : await prisma.$queryRaw<RawSchemeQueryRow[]>`
        SELECT DISTINCT ON (slug)
          id,
          slug,
          name,
          localized_names,
          level,
          state,
          version,
          last_verified_date,
          rules_json,
          documents_json,
          metadata_json,
          is_active,
          published_at
        FROM schemes
        WHERE is_active = true
        ORDER BY slug ASC, version DESC
      `;

  const hydrated = rows.map(hydrateRawRow);
  if (includeDemo) {
    return hydrated;
  }

  return hydrated.filter(
    (record) =>
      record.isActive &&
      record.doc.metadata?.isDemo !== true &&
      !record.doc.tags.includes("demo-unpublished")
  );
}

/**
 * Fetches the latest version of a scheme by `slug`, optionally including
 * unpublished/demo rows (`includeInactive: true`).
 */
export async function getSchemeBySlug(
  slug: string,
  options: { includeInactive?: boolean } = {}
): Promise<StoredSchemeRecord | null> {
  const row = await prisma.scheme.findFirst({
    where: {
      slug,
      ...(options.includeInactive ? {} : { isActive: true }),
    },
    orderBy: { version: "desc" },
  });

  return row ? hydratePrismaRow(row) : null;
}
