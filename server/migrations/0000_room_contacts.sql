CREATE TABLE `room_cards` (
	`id` integer PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`avatar` text NOT NULL,
	`create_hash` text NOT NULL,
	CONSTRAINT "room_cards_seats" CHECK("room_cards"."id" BETWEEN 1 AND 8),
	CONSTRAINT "room_cards_has_name" CHECK(length(trim("room_cards"."name")) > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `room_cards_create_hash_unique` ON `room_cards` (`create_hash`);--> statement-breakpoint
CREATE TABLE `room_claims` (
	`token_hash` text PRIMARY KEY NOT NULL,
	`card_id` integer NOT NULL,
	`saved_revision` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`card_id`) REFERENCES `room_cards`(`id`) ON UPDATE no action ON DELETE no action
);
