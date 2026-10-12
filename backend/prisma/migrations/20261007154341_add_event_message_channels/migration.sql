/*
  Warnings:

  - Added the required column `channels` to the `Event` table without a default value. This is not possible if the table is not empty.
  - Added the required column `message` to the `Event` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "channels" JSONB NOT NULL,
ADD COLUMN     "message" TEXT NOT NULL,
ALTER COLUMN "status" SET DEFAULT 'active';
