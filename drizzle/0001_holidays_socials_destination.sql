ALTER TABLE `event_type` ADD `destination_calendar_id` text REFERENCES calendar(id) ON DELETE set null;--> statement-breakpoint
ALTER TABLE `profile` ADD `socials` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `schedule` ADD `holiday_country` text;