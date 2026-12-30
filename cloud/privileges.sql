-- Only in the dedicated KobaPair staging database, after schema.sql.
-- Provision kobapair_app as a login without elevated database membership first.
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO kobapair_app;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM kobapair_app;
GRANT SELECT,INSERT,UPDATE ON users,spaces TO kobapair_app;
GRANT SELECT,INSERT,UPDATE,DELETE ON drafts,members,quotas,codes TO kobapair_app;
GRANT SELECT,INSERT,DELETE ON sessions,oauth_state TO kobapair_app;
GRANT SELECT,INSERT ON key_check TO kobapair_app;
