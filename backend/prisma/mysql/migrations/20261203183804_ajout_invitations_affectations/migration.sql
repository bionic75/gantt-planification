-- CreateTable
CREATE TABLE `assignment_invitations` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `resource_id` INTEGER NOT NULL,
    `attendee_email` LONGTEXT NOT NULL,
    `attendee_name` LONGTEXT NOT NULL,
    `uid` VARCHAR(191) NOT NULL,
    `sequence` INTEGER NOT NULL DEFAULT 0,
    `status` VARCHAR(191) NOT NULL DEFAULT 'active',
    `activity_code` LONGTEXT NOT NULL,
    `activity` LONGTEXT NOT NULL,
    `location` VARCHAR(191) NOT NULL DEFAULT '',
    `slots` LONGTEXT NOT NULL,
    `organizer_id` INTEGER NULL,
    `organizer_name` LONGTEXT NOT NULL,
    `organizer_email` LONGTEXT NOT NULL,
    `created_at` VARCHAR(32) NULL DEFAULT (date_format(utc_timestamp(),'%Y-%m-%d %H:%i:%s')),
    `updated_at` VARCHAR(32) NULL DEFAULT (date_format(utc_timestamp(),'%Y-%m-%d %H:%i:%s')),

    UNIQUE INDEX `assignment_invitations_uid_key`(`uid`),
    INDEX `idx_assign_invit_resource`(`resource_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

