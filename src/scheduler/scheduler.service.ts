import { Injectable, OnModuleInit } from '@nestjs/common';
import { ScheduledJob, ScheduledJobType } from '@prisma/client';
import { PrismaService } from 'src/prisma/prisma.service';
import * as cron from 'node-cron';
import { TaskService } from './task.service';

@Injectable()
export class SchedulerService implements OnModuleInit {

    constructor(
        private readonly prisma: PrismaService,
        private readonly task: TaskService
    ) {}
    
    //this function will be triggered when application starts
    async onModuleInit() {        
        const jobs = await this.prisma.scheduledJob.findMany({
            where: { is_active: true }
        }); 

        jobs.forEach((item: ScheduledJob) => {
           return this.scheduleJob(item.id, new Date(item.execute_at), item.job_type, item.meta_data); 
        })   
    }

    private async scheduleJob(schedule_id: string, date: Date, jobType: ScheduledJobType, data: any){
        
        const cronString = `${date.getSeconds()} ${date.getMinutes()} ${date.getHours()} ${date.getDate()} ${date.getMonth()+1} *`;

        const job = cron.schedule(`${cronString}`, async () => {

            let nextScheduleDate: Date = date;
            let persist: boolean = false;

            switch(jobType){
                case ScheduledJobType.DEFAULT:
                        console.log(`Default Schedule job executed.`);
                    break;
                case ScheduledJobType.ANNUAL_SUBS_CREDIT_RENEW:                
                        nextScheduleDate = await this.task.renewYearlySubsCredit(data);
                        
                        //If next schedule date is in the future, only then activate the scheduler if needed
                        if(nextScheduleDate > new Date())
                            persist = true;
                        
                        console.log(`Annual Subscription Credit Renew Job executed for subscription id: ${data.subscription_id}`);
                    break;
            }
                        
            await this.createOrUpdateSchedule(nextScheduleDate, jobType, persist, data, schedule_id);
        });

       job.start();
    }

    async createOrUpdateSchedule(
        executeAt: Date, 
        jobType: ScheduledJobType, 
        persist: any, 
        data?: Object, 
        schedule_id?: string): Promise<ScheduledJob> 
        {

        const updateData: any = {
            execute_at: executeAt || new Date(),
            job_type: jobType || ScheduledJobType.DEFAULT,
            meta_data: data ?? {},
            is_active: persist || false
        }
        
        const scheduleInfo: ScheduledJob = await this.prisma.scheduledJob.upsert({
            where: { id: schedule_id ?? '' },
            update: updateData,
            create: updateData,
        }); 
        
        //Schedule the created/updated job 
        await this.scheduleJob(scheduleInfo.id, scheduleInfo.execute_at, scheduleInfo.job_type, scheduleInfo.meta_data);

        return scheduleInfo;
    }
}
