/*
  Warnings:

  - You are about to drop the column `channel` on the `Event` table. All the data in the column will be lost.
  - You are about to drop the column `message` on the `Event` table. All the data in the column will be lost.
  - You are about to drop the column `messageId` on the `Event` table. All the data in the column will be lost.
  - You are about to drop the column `recipient` on the `Event` table. All the data in the column will be lost.

*/
-- DropForeignKey
ALTER TABLE "Event" DROP CONSTRAINT "Event_messageId_fkey";

-- DropIndex
DROP INDEX "Event_messageId_key";

-- AlterTable
ALTER TABLE "Event" DROP COLUMN "channel",
DROP COLUMN "message",
DROP COLUMN "messageId",
DROP COLUMN "recipient";

-- AlterTable
ALTER TABLE "Message" ADD COLUMN     "eventId" TEXT;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE SET NULL ON UPDATE CASCADE;
