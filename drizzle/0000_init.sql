CREATE TABLE `notes` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer NOT NULL,
	`duration_ms` integer NOT NULL,
	`audio_path` text NOT NULL,
	`status` text DEFAULT 'recorded' NOT NULL,
	`error` text,
	`attempts` integer DEFAULT 0 NOT NULL,
	`title` text
);
