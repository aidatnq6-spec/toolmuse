-- One trial per user.
CREATE UNIQUE INDEX "Entitlement_one_trial" ON "Entitlement"("userId") WHERE "kind" = 'trial';

-- Default plans (prices editable later in Quản trị › Thuê bao).
INSERT INTO "Plan" ("id", "code", "name", "priceVnd", "days", "enabled", "sort") VALUES
  ('plan_1m', '1m', '1 tháng', 99000, 30, true, 1),
  ('plan_3m', '3m', '3 tháng', 279000, 90, true, 2),
  ('plan_12m', '12m', '12 tháng', 990000, 365, true, 3)
ON CONFLICT ("code") DO NOTHING;
