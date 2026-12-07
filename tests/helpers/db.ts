import { db } from "@/lib/db";
import { seedDefaultPlans } from "@/lib/billing/plans";

/** Truncate every table (test DB only). */
export async function resetDb() {
  await db.$executeRawUnsafe(
    'TRUNCATE "BrandFont","BrandKit","GeneratedImage","ImageSetAsset","ImageSet","Payment","Entitlement","Order","Plan","BillingCursor","TemplateVersion","Template","McpKey","Build","Runner","UserPreset","Job","Render","Scene","Asset","Project","ApiKey","Session","User" RESTART IDENTITY CASCADE',
  );
  await seedDefaultPlans();
}
