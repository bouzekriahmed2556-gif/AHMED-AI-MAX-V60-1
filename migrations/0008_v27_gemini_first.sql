-- V27 NOVA: Gemini-first provider routing. Additive and safe for existing accounts.
-- Keeps each provider's enabled flag; only changes the default priority order.
INSERT OR IGNORE INTO owner_provider_controls (provider, enabled, priority, updated_by, updated_at)
VALUES
 ('gemini',1,10,'system-v27',CAST(strftime('%s','now') AS INTEGER)*1000),
 ('nvidia',1,20,'system-v27',CAST(strftime('%s','now') AS INTEGER)*1000),
 ('sambanova',1,30,'system-v27',CAST(strftime('%s','now') AS INTEGER)*1000),
 ('openrouter',1,40,'system-v27',CAST(strftime('%s','now') AS INTEGER)*1000),
 ('groq',1,50,'system-v27',CAST(strftime('%s','now') AS INTEGER)*1000),
 ('cerebras',1,60,'system-v27',CAST(strftime('%s','now') AS INTEGER)*1000),
 ('cloudflare',1,90,'system-v27',CAST(strftime('%s','now') AS INTEGER)*1000);
UPDATE owner_provider_controls SET priority = CASE provider
 WHEN 'gemini' THEN 10 WHEN 'nvidia' THEN 20 WHEN 'sambanova' THEN 30
 WHEN 'openrouter' THEN 40 WHEN 'groq' THEN 50 WHEN 'cerebras' THEN 60
 WHEN 'cloudflare' THEN 90 ELSE priority END,
 updated_by='system-v27', updated_at=CAST(strftime('%s','now') AS INTEGER)*1000
WHERE provider IN ('gemini','nvidia','sambanova','openrouter','groq','cerebras','cloudflare');
