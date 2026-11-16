-- Extend the global permission catalog for Phase 4 organization structure
-- management. The API also re-seeds this catalog idempotently at startup, but
-- keeping the definitions here means a freshly migrated database is consistent
-- before the first application boot.
INSERT INTO "permissions" ("key", "module", "description", "updatedAt")
VALUES
  ('departments.manage', 'departments', 'Create, update, and deactivate departments.', CURRENT_TIMESTAMP),
  ('job_titles.manage', 'job_titles', 'Create, update, and deactivate job titles.', CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO UPDATE SET
  "module" = EXCLUDED."module",
  "description" = EXCLUDED."description",
  "updatedAt" = CURRENT_TIMESTAMP;
