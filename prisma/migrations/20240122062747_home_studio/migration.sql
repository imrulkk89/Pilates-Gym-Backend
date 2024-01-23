-- CreateTable
CREATE TABLE "HomeStudio" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "seat" INTEGER NOT NULL,
    "occupied" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HomeStudio_pkey" PRIMARY KEY ("id")
);
