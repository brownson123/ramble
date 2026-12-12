CREATE TABLE `segments` (
	`note_id` text NOT NULL,
	`idx` integer NOT NULL,
	`start_ms` integer NOT NULL,
	`end_ms` integer NOT NULL,
	`text` text NOT NULL,
	`words` text NOT NULL,
	FOREIGN KEY (`note_id`) REFERENCES `notes`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `segments_note_idx` ON `segments` (`note_id`,`idx`);--> statement-breakpoint
CREATE TABLE `summary_points` (
	`note_id` text NOT NULL,
	`idx` integer NOT NULL,
	`text` text NOT NULL,
	`start_ms` integer NOT NULL,
	FOREIGN KEY (`note_id`) REFERENCES `notes`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `summary_note_idx` ON `summary_points` (`note_id`,`idx`);--> statement-breakpoint
CREATE TABLE `todos` (
	`id` text PRIMARY KEY NOT NULL,
	`note_id` text NOT NULL,
	`idx` integer NOT NULL,
	`text` text NOT NULL,
	`due_date` text,
	`due_phrase` text,
	`evidence_quote` text NOT NULL,
	`start_ms` integer NOT NULL,
	`done_at` integer,
	`snoozed_until` text,
	FOREIGN KEY (`note_id`) REFERENCES `notes`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `todos_note_idx` ON `todos` (`note_id`);--> statement-breakpoint
CREATE INDEX `todos_open_idx` ON `todos` (`done_at`);--> statement-breakpoint
ALTER TABLE `notes` ADD `next_attempt_at` integer;--> statement-breakpoint
ALTER TABLE `notes` ADD `notice` text;