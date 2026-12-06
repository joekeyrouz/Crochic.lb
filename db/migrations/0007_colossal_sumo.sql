CREATE TABLE `order_item_add_on_selections` (
	`id` serial AUTO_INCREMENT NOT NULL,
	`orderItemId` bigint unsigned NOT NULL,
	`groupId` bigint unsigned,
	`optionId` bigint unsigned,
	`groupName` varchar(160) NOT NULL,
	`optionName` varchar(160) NOT NULL,
	`optionPrice` decimal(10,2) NOT NULL DEFAULT '0',
	`sortOrder` int NOT NULL DEFAULT 0,
	CONSTRAINT `order_item_add_on_selections_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `product_add_on_groups` (
	`id` serial AUTO_INCREMENT NOT NULL,
	`productId` bigint unsigned NOT NULL,
	`name` varchar(160) NOT NULL,
	`description` text,
	`selectionType` enum('single','multiple','inclusion') NOT NULL DEFAULT 'single',
	`required` boolean NOT NULL DEFAULT false,
	`minSelections` int NOT NULL DEFAULT 0,
	`maxSelections` int NOT NULL DEFAULT 1,
	`sortOrder` int NOT NULL DEFAULT 0,
	`active` boolean NOT NULL DEFAULT true,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `product_add_on_groups_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `product_add_on_options` (
	`id` serial AUTO_INCREMENT NOT NULL,
	`groupId` bigint unsigned NOT NULL,
	`catalogProductId` bigint unsigned,
	`name` varchar(160) NOT NULL,
	`description` text,
	`image` varchar(500),
	`additionalPrice` decimal(10,2) NOT NULL DEFAULT '0',
	`active` boolean NOT NULL DEFAULT true,
	`sortOrder` int NOT NULL DEFAULT 0,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `product_add_on_options_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `order_items` ADD `baseUnitPrice` decimal(10,2) DEFAULT '0' NOT NULL;
--> statement-breakpoint
ALTER TABLE `order_item_add_on_selections` ADD CONSTRAINT `order_item_add_on_selections_orderItemId_order_items_id_fk` FOREIGN KEY (`orderItemId`) REFERENCES `order_items`(`id`) ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE `product_add_on_groups` ADD CONSTRAINT `product_add_on_groupsProductId_products_id_fk` FOREIGN KEY (`productId`) REFERENCES `products`(`id`) ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE `product_add_on_options` ADD CONSTRAINT `product_add_on_optionsGroupId_product_add_on_groups_id_fk` FOREIGN KEY (`groupId`) REFERENCES `product_add_on_groups`(`id`) ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE `product_add_on_options` ADD CONSTRAINT `product_add_on_optionsCatalogProductId_products_id_fk` FOREIGN KEY (`catalogProductId`) REFERENCES `products`(`id`) ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX `order_item_add_on_selections_item_idx` ON `order_item_add_on_selections` (`orderItemId`);
--> statement-breakpoint
CREATE INDEX `product_add_on_groups_product_idx` ON `product_add_on_groups` (`productId`);
--> statement-breakpoint
CREATE INDEX `product_add_on_groups_order_idx` ON `product_add_on_groups` (`sortOrder`);
--> statement-breakpoint
CREATE INDEX `product_add_on_options_group_idx` ON `product_add_on_options` (`groupId`);
--> statement-breakpoint
CREATE INDEX `product_add_on_options_catalog_idx` ON `product_add_on_options` (`catalogProductId`);
