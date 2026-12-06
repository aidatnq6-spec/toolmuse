import { db } from "@/lib/db";
import { getUserKey, getUserKeyLast4, saveUserKey } from "@/lib/apikey";
import { UserError } from "@/lib/google/errors";
import { getProfile, PUBLISH_MSG, type Platform } from "@/lib/publish/uploadpost";

export type PublishSettingsView = {
  last4: string | null;
  profile: string | null;
  facebookPageId: string | null;
  /** Channels connected at the last check: approval posts to these. */
  platforms: Platform[];
  /** Channels Upload-Post says need reconnecting (only known right after a check). */
  reauth: Platform[];
  checkedAt: string | null;
};

export async function publishSettingsView(userId: string, reauth: Platform[] = []): Promise<PublishSettingsView> {
  const [last4, s] = await Promise.all([getUserKeyLast4(userId, "uploadpost"), db.publishSettings.findUnique({ where: { userId } })]);
  return {
    last4,
    profile: s?.profile ?? null,
    facebookPageId: s?.facebookPageId ?? null,
    platforms: s?.platforms ?? [],
    reauth,
    checkedAt: s?.checkedAt?.toISOString() ?? null,
  };
}

/**
 * Asks Upload-Post which channels the profile has connected, then saves key + profile + channels.
 * Nothing is saved when the check fails. `apiKey` omitted = keep the stored key.
 */
export async function checkAndSave(
  userId: string,
  input: { apiKey?: string; profile?: string; facebookPageId?: string | null },
): Promise<PublishSettingsView> {
  const stored = await db.publishSettings.findUnique({ where: { userId } });
  const apiKey = input.apiKey ?? (await getUserKey(userId, "uploadpost"));
  const profile = input.profile ?? stored?.profile;
  if (!apiKey || !profile) throw new UserError(PUBLISH_MSG.noKey);
  const { connected, reauth } = await getProfile(apiKey, profile);
  if (input.apiKey) await saveUserKey(userId, input.apiKey, "uploadpost");
  const facebookPageId = input.facebookPageId === undefined ? (stored?.facebookPageId ?? null) : input.facebookPageId || null;
  const data = { profile, facebookPageId, platforms: connected, checkedAt: new Date() };
  await db.publishSettings.upsert({ where: { userId }, create: { userId, ...data }, update: data });
  return publishSettingsView(userId, reauth);
}

/** Where an approved render goes: nothing unless a key and a checked profile exist. */
export async function getPublishTargets(userId: string): Promise<Platform[]> {
  const [last4, s] = await Promise.all([getUserKeyLast4(userId, "uploadpost"), db.publishSettings.findUnique({ where: { userId } })]);
  return last4 && s ? s.platforms : [];
}
