/*
  Warnings:

  - A unique constraint covering the columns `[externalId]` on the table `words` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "words" ADD COLUMN     "externalId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "words_externalId_key" ON "words"("externalId");
