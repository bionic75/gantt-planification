-- AlterTable
ALTER TABLE `users` ADD COLUMN `is_super_admin` INTEGER NULL DEFAULT 0;


-- Les administrateurs existants deviennent super administrateurs (aucune perte d'accès au déploiement)
UPDATE `users` SET `is_super_admin` = 1 WHERE `is_admin` = 1;
