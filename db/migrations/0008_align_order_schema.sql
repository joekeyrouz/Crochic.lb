ALTER TABLE `order_items` MODIFY COLUMN `productId` bigint unsigned;
--> statement-breakpoint
ALTER TABLE `order_items` ADD `customOrderRequestId` bigint unsigned;
--> statement-breakpoint
ALTER TABLE `order_items` ADD CONSTRAINT `order_items_customOrderRequestId_custom_order_requests_id_fk` FOREIGN KEY (`customOrderRequestId`) REFERENCES `custom_order_requests`(`id`) ON DELETE set null ON UPDATE no action;