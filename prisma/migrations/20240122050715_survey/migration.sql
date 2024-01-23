-- CreateTable
CREATE TABLE "Survey" (
    "id" SERIAL NOT NULL,
    "option" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "enable" BOOLEAN NOT NULL,

    CONSTRAINT "Survey_pkey" PRIMARY KEY ("id")
);
