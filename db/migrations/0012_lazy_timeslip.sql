SET @crochic_order_id_column_exists = (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'custom_order_requests'
    AND column_name = 'orderId'
);
--> statement-breakpoint
SET @crochic_order_id_ddl = IF(
  @crochic_order_id_column_exists = 0,
  'ALTER TABLE `custom_order_requests` ADD `orderId` bigint unsigned NULL',
  'SELECT 1'
);
--> statement-breakpoint
PREPARE crochic_add_order_id_stmt FROM @crochic_order_id_ddl;
--> statement-breakpoint
EXECUTE crochic_add_order_id_stmt;
--> statement-breakpoint
DEALLOCATE PREPARE crochic_add_order_id_stmt;
--> statement-breakpoint
ALTER TABLE `custom_order_requests` MODIFY COLUMN `status` enum('pending','reviewing','quoted','accepted','rejected','completed','ordered') NOT NULL DEFAULT 'pending';
--> statement-breakpoint
SET @crochic_order_id_fk_exists = (
  SELECT COUNT(*)
  FROM information_schema.referential_constraints
  WHERE constraint_schema = DATABASE()
    AND table_name = 'custom_order_requests'
    AND constraint_name = 'custom_order_requests_orderId_orders_id_fk'
);
--> statement-breakpoint
SET @crochic_order_id_fk_ddl = IF(
  @crochic_order_id_fk_exists = 0,
  'ALTER TABLE `custom_order_requests` ADD CONSTRAINT `custom_order_requests_orderId_orders_id_fk` FOREIGN KEY (`orderId`) REFERENCES `orders`(`id`) ON DELETE SET NULL ON UPDATE NO ACTION',
  'SELECT 1'
);
--> statement-breakpoint
PREPARE crochic_add_order_id_fk_stmt FROM @crochic_order_id_fk_ddl;
--> statement-breakpoint
EXECUTE crochic_add_order_id_fk_stmt;
--> statement-breakpoint
DEALLOCATE PREPARE crochic_add_order_id_fk_stmt;
--> statement-breakpoint
ALTER TABLE `users` ADD `sessionVersion` int unsigned DEFAULT 0 NOT NULL;