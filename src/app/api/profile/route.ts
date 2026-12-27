import { Prisma } from "@prisma/client";
import { isAdminEmail } from "@/lib/auth/admin";
import {
  mergeProfilePatch,
  ProfilePatchSchema,
  type StoredPreferences,
} from "@/lib/auth/schemas";
import { getSessionUser } from "@/lib/auth/session";
import { fail, ok, parseBody } from "@/lib/http";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DEFAULT_PREFERENCES: StoredPreferences = {
  language: "en",
  role: "self",
};

function asPlainObject(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return fail("UNAUTHORIZED", "Authentication required.", 401);
  }

  const [record, accountMeta] = await Promise.all([
    prisma.userProfile.upsert({
      where: { userId: user.id },
      create: {
        userId: user.id,
        profileJson: { name: user.name } as Prisma.InputJsonValue,
        preferencesJson: DEFAULT_PREFERENCES as unknown as Prisma.InputJsonValue,
        version: 1,
      },
      update: {},
      select: {
        profileJson: true,
        preferencesJson: true,
        version: true,
        updatedAt: true,
      },
    }),
    prisma.user.findUnique({
      where: { id: user.id },
      select: {
        email: true,
        phoneE164: true,
        createdAt: true,
        passwordHash: true,
        googleSub: true,
      },
    }),
  ]);

  const profile = asPlainObject(record.profileJson);
  const preferences = {
    ...DEFAULT_PREFERENCES,
    ...asPlainObject(record.preferencesJson),
  };
  const resolvedPhone =
    accountMeta?.phoneE164 ??
    (typeof profile.phone === "string" && profile.phone.trim()
      ? profile.phone.trim()
      : null);

  const resolvedEmail = accountMeta?.email ?? user.email;

  return ok({
    user: {
      ...user,
      isAdmin: isAdminEmail(resolvedEmail),
    },
    account: {
      email: resolvedEmail,
      isAdmin: isAdminEmail(resolvedEmail),
      phoneE164: resolvedPhone,
      needsPhone: !resolvedPhone,
      createdAt: accountMeta?.createdAt.toISOString(),
      hasPassword: Boolean(accountMeta?.passwordHash),
      googleLinked: Boolean(accountMeta?.googleSub),
    },
    profile: {
      name: user.name,
      ...(resolvedPhone ? { phone: resolvedPhone } : {}),
      ...profile,
    },
    preferences,
    version: record.version,
    updatedAt: record.updatedAt.toISOString(),
  });
}

export async function PUT(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return fail("UNAUTHORIZED", "Authentication required.", 401);
  }

  const parsed = await parseBody(req, ProfilePatchSchema);
  if (!parsed.ok) return parsed.response;

  const { expectedVersion, ...patchFields } = parsed.data;

  const outcome = await prisma.$transaction(async (tx) => {
    const existing = await tx.userProfile.upsert({
      where: { userId: user.id },
      create: {
        userId: user.id,
        profileJson: { name: user.name } as Prisma.InputJsonValue,
        preferencesJson: DEFAULT_PREFERENCES as unknown as Prisma.InputJsonValue,
        version: 1,
      },
      update: {},
      select: {
        profileJson: true,
        preferencesJson: true,
        version: true,
        updatedAt: true,
      },
    });

    if (expectedVersion !== undefined && existing.version !== expectedVersion) {
      return {
        conflict: true as const,
        profile: { name: user.name, ...asPlainObject(existing.profileJson) },
        preferences: {
          ...DEFAULT_PREFERENCES,
          ...asPlainObject(existing.preferencesJson),
        },
        version: existing.version,
        updatedAt: existing.updatedAt,
      };
    }

    const merged = mergeProfilePatch(
      asPlainObject(existing.profileJson),
      asPlainObject(existing.preferencesJson) as Partial<StoredPreferences>,
      patchFields
    );

    // Atomic compare-and-swap on `version` prevents lost updates across tabs/devices
    const updated = await tx.userProfile.updateMany({
      where: {
        userId: user.id,
        version: existing.version,
      },
      data: {
        profileJson: merged.profile as Prisma.InputJsonValue,
        preferencesJson: merged.preferences as unknown as Prisma.InputJsonValue,
        version: { increment: 1 },
      },
    });

    if (updated.count === 0) {
      const latest = await tx.userProfile.findUniqueOrThrow({
        where: { userId: user.id },
        select: {
          profileJson: true,
          preferencesJson: true,
          version: true,
          updatedAt: true,
        },
      });
      return {
        conflict: true as const,
        profile: { name: user.name, ...asPlainObject(latest.profileJson) },
        preferences: {
          ...DEFAULT_PREFERENCES,
          ...asPlainObject(latest.preferencesJson),
        },
        version: latest.version,
        updatedAt: latest.updatedAt,
      };
    }

    // Keep User.name and User.phoneE164 in sync when updated on /profile
    const userUpdates: { name?: string; phoneE164?: string | null } = {};
    if (patchFields.name && patchFields.name !== user.name) {
      userUpdates.name = patchFields.name;
    }
    if (patchFields.phone !== undefined) {
      userUpdates.phoneE164 = patchFields.phone;
    }
    if (Object.keys(userUpdates).length > 0) {
      await tx.user.update({
        where: { id: user.id },
        data: userUpdates,
      });
    }

    const fresh = await tx.userProfile.findUniqueOrThrow({
      where: { userId: user.id },
      select: {
        profileJson: true,
        preferencesJson: true,
        version: true,
        updatedAt: true,
      },
    });

    return {
      conflict: false as const,
      profile: {
        name: patchFields.name ?? user.name,
        ...asPlainObject(fresh.profileJson),
      },
      preferences: merged.preferences,
      version: fresh.version,
      updatedAt: fresh.updatedAt,
    };
  });

  if (outcome.conflict) {
    return fail(
      "VERSION_CONFLICT",
      "Your profile was updated in another tab or device. Reloaded latest version.",
      409,
      {
        details: {
          profile: outcome.profile,
          preferences: outcome.preferences,
          version: outcome.version,
          updatedAt: outcome.updatedAt.toISOString(),
        },
      }
    );
  }

  return ok({
    profile: outcome.profile,
    preferences: outcome.preferences,
    version: outcome.version,
    updatedAt: outcome.updatedAt.toISOString(),
  });
}
