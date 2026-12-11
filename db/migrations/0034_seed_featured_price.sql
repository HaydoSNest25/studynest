-- Featured rooms: A$9.95 a week including GST (Hayden, 11 Dec 2026). Changeable in Admin > Fees and rates.
INSERT INTO "price_settings" ("key", "value_cents", "effective_from", "reason")
SELECT 'featured_week_price_cents', 995, now(), 'Starting price set by Hayden: A$9.95 a week including GST'
WHERE NOT EXISTS (SELECT 1 FROM "price_settings" WHERE "key" = 'featured_week_price_cents');
