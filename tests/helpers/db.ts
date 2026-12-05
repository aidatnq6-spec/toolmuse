import { db } from "@/lib/db";

/** Truncate every table (test DB only). */
export async function resetDb() {
  await db.$executeRawUnsafe(
    'TRUNCATE "TemplateVersion","Template","McpKey","Build","Runner","UserPreset","Job","Render","Scene","Asset","Project","ApiKey","Session","User" RESTART IDENTITY CASCADE',
  );
}
