CREATE TABLE `custom_gallery_images` (
	`id` serial AUTO_INCREMENT NOT NULL,
	`title` varchar(200) NOT NULL,
	`description` text,
	`imageKey` varchar(500) NOT NULL,
	`isPublished` boolean NOT NULL DEFAULT false,
	`sortOrder` int NOT NULL DEFAULT 0,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `custom_gallery_images_id` PRIMARY KEY(`id`),
	CONSTRAINT `custom_gallery_images_imageKey_unique` UNIQUE(`imageKey`)
);