CREATE TABLE `room_ballots` (
	`voter` integer NOT NULL,
	`topic` text NOT NULL,
	`target` integer,
	`receipt` text NOT NULL,
	PRIMARY KEY(`voter`, `topic`),
	FOREIGN KEY (`voter`) REFERENCES `room_cards`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`target`) REFERENCES `room_cards`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `room_ballots_receipt_unique` ON `room_ballots` (`receipt`);--> statement-breakpoint
CREATE TABLE `room_poll` (
	`id` integer PRIMARY KEY NOT NULL,
	`phase` text NOT NULL,
	`topics` text NOT NULL,
	CONSTRAINT "single_event" CHECK("room_poll"."id" = 1),
	CONSTRAINT "valid_phase" CHECK("room_poll"."phase" IN ('open', 'closed', 'cleared'))
);
