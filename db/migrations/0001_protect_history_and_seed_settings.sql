-- Append-only protection: history tables reject UPDATE and DELETE at the database level,
-- so neither a bug nor a compromised admin screen can silently rewrite them.
CREATE FUNCTION prevent_history_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only: % is not allowed', TG_TABLE_NAME, TG_OP
    USING ERRCODE = 'restrict_violation';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER audit_log_append_only
  BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION prevent_history_change();
--> statement-breakpoint
CREATE TRIGGER commercial_settings_append_only
  BEFORE UPDATE OR DELETE ON commercial_settings
  FOR EACH ROW EXECUTE FUNCTION prevent_history_change();
--> statement-breakpoint
-- Starting values from the founder briefing (10 Dec 2026). Change them later by adding
-- a new row with a later effective_from, through admin, never by editing these.
INSERT INTO commercial_settings (key, value_bps, effective_from, reason) VALUES
  ('management_fee_bps', 1300, '2026-12-10T00:00:00Z', 'Initial management fee of 13% per founder briefing, 10 Dec 2026'),
  ('gst_rate_bps', 1000, '2026-12-10T00:00:00Z', 'Australian GST rate of 10%');
