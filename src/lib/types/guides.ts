import { z } from "zod";
import { LocalizedTextSchema } from "./questions";

export const ApplyStepGuideSchema = z.object({
  title: LocalizedTextSchema,
  description: LocalizedTextSchema,
  mode: z.enum(["online", "in_person", "hybrid"]),
  portalUrl: z.string().url().startsWith("https://").optional(),
});

export const YouTubeGuideSchema = z.object({
  videoId: z
    .string()
    .regex(/^[A-Za-z0-9_-]{11}$/, "YouTube videoId must be 11 characters.")
    .optional(),
  title: LocalizedTextSchema,
  channelName: z.string().trim().min(1),
  searchQuery: z.string().trim().min(1),
});

export const SchemeGuideSchema = z.object({
  slug: z.string().trim().min(1),
  overview: LocalizedTextSchema,
  applicationSteps: z.array(ApplyStepGuideSchema).min(2),
  youtube: YouTubeGuideSchema,
});

export const SchemeGuidesMapSchema = z.record(z.string(), SchemeGuideSchema);

export type ApplyStepGuide = z.infer<typeof ApplyStepGuideSchema>;
export type YouTubeGuide = z.infer<typeof YouTubeGuideSchema>;
export type SchemeGuide = z.infer<typeof SchemeGuideSchema>;
export type SchemeGuidesMap = z.infer<typeof SchemeGuidesMapSchema>;
