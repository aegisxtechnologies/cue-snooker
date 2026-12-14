-- DEVELOPMENT DATABASE ONLY. Do not run this against production.
-- Obviously fake manual-payment details so the phone's "How to pay" screen can be seen end to end.
-- None of these numbers belongs to anyone. The real ones are typed into the owner console (Phase 7) and live only in
-- the database, never in git and never in the app.
--   psql "<local dev database url>" -f prisma/pro-dev-seed.sql
-- Safe to re-run.

UPDATE "PlatformSwitch" SET "enabled" = true, "updatedBy" = 'dev-seed', "updatedAt" = CURRENT_TIMESTAMP WHERE "key" = 'manualPayments';

INSERT INTO "PaymentMethodSetting" ("key","enabled","data","updatedBy") VALUES
 ('easypaisa', true, '{"number":"03000000001","title":"Dev Account"}'::jsonb, 'dev-seed'),
 ('jazzcash',  true, '{"number":"03000000002","title":"Dev Account"}'::jsonb, 'dev-seed'),
 ('bank',      true, '{"bank":"Dev Bank","title":"Dev Account","iban":"PK00DEVB0000000000000000"}'::jsonb, 'dev-seed'),
 ('messages',  true, '{"whatsappNumber":"03000000009","messageTemplate":"Hi, I paid Rs {amount} for {club}. Code {code}."}'::jsonb, 'dev-seed')
ON CONFLICT ("key") DO UPDATE SET "enabled" = EXCLUDED."enabled", "data" = EXCLUDED."data", "updatedBy" = EXCLUDED."updatedBy", "updatedAt" = CURRENT_TIMESTAMP;
