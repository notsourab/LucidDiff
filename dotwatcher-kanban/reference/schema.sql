CREATE TABLE `activity` (
	`id` text PRIMARY KEY NOT NULL,
	`task_id` text NOT NULL,
	`title` text NOT NULL,
	`message` text NOT NULL,
	`from_status` text,
	`to_status` text NOT NULL,
	`created_at` text NOT NULL
);

CREATE TABLE `update_receipts` (
	`id` text PRIMARY KEY NOT NULL,
	`applied_at` text NOT NULL
);

CREATE TABLE `work_tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`data` text NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`updated_at` text NOT NULL
);
