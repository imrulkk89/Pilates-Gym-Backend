import { Module } from "@nestjs/common";
import { PrismaModule } from "src/prisma/prisma.module";
import { CancelReasonService } from "./cancel-reason.service";

@Module({
    providers: [CancelReasonService],
    imports: [PrismaModule],
    exports: [CancelReasonService],
})
export class CancelReasonModule {}
