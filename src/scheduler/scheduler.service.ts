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
            
            await this.prisma.scheduledJob.update({
                where: { id: schedule_id},
                data: {
                    execute_at: nextScheduleDate,
                    is_active: persist
                }
            });
        });

       job.start();
    }

    async createOrUpdateSchedule(executeAt: Date, jobType: ScheduledJobType, data: any, persist: boolean, schedule_id?: string): Promise<ScheduledJob>{

        let scheduleInfo: ScheduledJob;

        if(schedule_id){
            scheduleInfo = await this.prisma.scheduledJob.update({
                where: { id: schedule_id },
                data: {
                    execute_at: executeAt,
                    job_type: jobType,
                    meta_data: data,
                    is_active: persist 
                }
            });
        }else {
            scheduleInfo = await this.prisma.scheduledJob.create({                
                data: {
                    execute_at: executeAt,
                    job_type: jobType,
                    meta_data: data,
                    is_active: persist 
                }
            });
        }

        await this.scheduleJob(scheduleInfo.id, scheduleInfo.execute_at, scheduleInfo.job_type, scheduleInfo.meta_data);

        return scheduleInfo;
    }
}
