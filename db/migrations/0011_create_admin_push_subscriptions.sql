CREATE TABLE `admin_push_subscriptions` (
	`id` serial AUTO_INCREMENT NOT NULL,
	`endpoint` varchar(700) NOT NULL,
	`p256dh` varchar(255) NOT NULL,
	`auth` varchar(255) NOT NULL,
	`deviceName` varchar(150),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `admin_push_subscriptions_id` PRIMARY KEY(`id`),
	CONSTRAINT `admin_push_endpoint_unique` UNIQUE(`endpoint`)
);
--> statement-breakpoint
CREATE INDEX `admin_push_created_idx` ON `admin_push_subscriptions` (`createdAt`);