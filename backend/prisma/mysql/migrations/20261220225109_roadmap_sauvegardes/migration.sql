-- CreateTable
CREATE TABLE `roadmap_sauvegardes` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `nom_fichier` VARCHAR(191) NOT NULL,
    `generated_at` LONGTEXT NOT NULL,
    `auteur` LONGTEXT NOT NULL,
    `user_id` INTEGER NULL,

    UNIQUE INDEX `roadmap_sauvegardes_nom_fichier_key`(`nom_fichier`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

