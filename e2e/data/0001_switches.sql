-- Only for the browser tests (scripts/e2e-server.sh): uploads go into the local bucket.
INSERT INTO site_switches (key, is_on) VALUES ('media_writes', 1);
