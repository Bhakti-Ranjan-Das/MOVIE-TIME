CREATE TABLE `movie_library` (
	`user_id` text PRIMARY KEY NOT NULL,
	`state_json` text NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL,
	`recent_batches` text DEFAULT '[]' NOT NULL,
	`updated_at` integer NOT NULL
);
