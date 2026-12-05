-- Shown by default: every number in it comes from residences and Settings, nothing to write.
INSERT INTO "HomeChapter" ("key", "enabled", "content", "updatedAt")
VALUES ('AT_A_GLANCE', true, '{"title": "At a glance"}', now())
ON CONFLICT ("key") DO NOTHING;
