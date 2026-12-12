INSERT INTO songbooks (id, name) VALUES (1, 'Albins');
--> statement-breakpoint
INSERT INTO songbook_revision (id, version) VALUES (1, lower(hex(randomblob(16))));
--> statement-breakpoint
CREATE TRIGGER songbooks_revision_insert AFTER INSERT ON songbooks
BEGIN
  UPDATE songbook_revision SET version = lower(hex(randomblob(16))) WHERE id = 1;
END;
--> statement-breakpoint
CREATE TRIGGER songbooks_revision_update AFTER UPDATE ON songbooks
BEGIN
  UPDATE songbook_revision SET version = lower(hex(randomblob(16))) WHERE id = 1;
END;
--> statement-breakpoint
CREATE TRIGGER songbooks_revision_delete AFTER DELETE ON songbooks
BEGIN
  UPDATE songbook_revision SET version = lower(hex(randomblob(16))) WHERE id = 1;
END;
--> statement-breakpoint
CREATE TRIGGER categories_revision_insert AFTER INSERT ON categories
BEGIN
  UPDATE songbook_revision SET version = lower(hex(randomblob(16))) WHERE id = 1;
END;
--> statement-breakpoint
CREATE TRIGGER categories_revision_update AFTER UPDATE ON categories
BEGIN
  UPDATE songbook_revision SET version = lower(hex(randomblob(16))) WHERE id = 1;
END;
--> statement-breakpoint
CREATE TRIGGER categories_revision_delete AFTER DELETE ON categories
BEGIN
  UPDATE songbook_revision SET version = lower(hex(randomblob(16))) WHERE id = 1;
END;
--> statement-breakpoint
CREATE TRIGGER songs_revision_insert AFTER INSERT ON songs
BEGIN
  UPDATE songbook_revision SET version = lower(hex(randomblob(16))) WHERE id = 1;
END;
--> statement-breakpoint
CREATE TRIGGER songs_revision_update AFTER UPDATE ON songs
BEGIN
  UPDATE songbook_revision SET version = lower(hex(randomblob(16))) WHERE id = 1;
END;
--> statement-breakpoint
CREATE TRIGGER songs_revision_delete AFTER DELETE ON songs
BEGIN
  UPDATE songbook_revision SET version = lower(hex(randomblob(16))) WHERE id = 1;
END;
