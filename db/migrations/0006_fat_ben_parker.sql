--> statement-breakpoint
CREATE TABLE `custom_order_requests` (
	`id` serial AUTO_INCREMENT NOT NULL,
	`customerId` int NOT NULL,
	`description` text NOT NULL,
	`preferredColor` varchar(120),
	`preferredSize` varchar(120),
	`quantity` int NOT NULL DEFAULT 1,
	`photoKey` varchar(500) NOT NULL,
	`status` enum('pending','reviewing','quoted','accepted','rejected','completed') NOT NULL DEFAULT 'pending',
	`quotedPrice` decimal(10,2),
	`estimatedDays` int,
	`adminNotes` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `custom_order_requests_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `custom_order_requests_customer_idx` ON `custom_order_requests` (`customerId`);--> statement-breakpoint
CREATE INDEX `custom_order_requests_status_idx` ON `custom_order_requests` (`status`);--> statement-breakpoint
CREATE INDEX `custom_order_requests_created_idx` ON `custom_order_requests` (`createdAt`);