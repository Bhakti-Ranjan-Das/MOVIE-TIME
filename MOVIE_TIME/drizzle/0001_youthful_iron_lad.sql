CREATE TABLE `movie_library_batches` (
	`user_id` text NOT NULL,
	`batch_id` text NOT NULL,
	`revision` integer NOT NULL,
	`applied_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `batch_id`)
);
--> statement-breakpoint
CREATE TABLE `movie_poster_cache` (
	`source_key` text PRIMARY KEY NOT NULL,
	`reference_json` text NOT NULL,
	`expires_at` integer NOT NULL
);
