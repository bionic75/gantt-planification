-- CreateTable
CREATE TABLE `formation_plans` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `samu_name` VARCHAR(191) NOT NULL,
    `parametres` LONGTEXT NOT NULL,
    `variante` LONGTEXT NOT NULL,
    `created_at` VARCHAR(32) NULL DEFAULT (date_format(utc_timestamp(),'%Y-%m-%d %H:%i:%s')),
    `updated_at` VARCHAR(32) NULL DEFAULT (date_format(utc_timestamp(),'%Y-%m-%d %H:%i:%s')),

    UNIQUE INDEX `formation_plans_samu_name_key`(`samu_name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

-- CreateTable
CREATE TABLE `formation_sequences` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `plan_id` INTEGER NOT NULL,
    `date` LONGTEXT NOT NULL,
    `debut` LONGTEXT NOT NULL,
    `fin` LONGTEXT NOT NULL,
    `salle` INTEGER NOT NULL,
    `population` LONGTEXT NOT NULL,
    `type` LONGTEXT NOT NULL,
    `formateurs` LONGTEXT NOT NULL,
    `capacite` INTEGER NOT NULL,
    `couleur` LONGTEXT NULL,

    INDEX `idx_formation_sequences_plan`(`plan_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

