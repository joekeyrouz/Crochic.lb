CREATE TABLE `admin_notifications` (
	`id` serial AUTO_INCREMENT NOT NULL,
	`title` varchar(200) NOT NULL,
	`message` text NOT NULL,
	`type` varchar(50) NOT NULL DEFAULT 'new_order',
	`orderId` bigint unsigned,
	`isRead` boolean NOT NULL DEFAULT false,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `admin_notifications_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `admin_notifications` ADD CONSTRAINT `admin_notifications_orderId_orders_id_fk` FOREIGN KEY (`orderId`) REFERENCES `orders`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `admin_notifications_read_idx` ON `admin_notifications` (`isRead`);
--> statement-breakpoint
CREATE INDEX `admin_notifications_created_idx` ON `admin_notifications` (`createdAt`);