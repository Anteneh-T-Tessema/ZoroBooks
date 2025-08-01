/**
 * Simple Scheduled Tasks Demo
 * 
 * This demonstrates the core concepts of the scheduled task system
 * without complex dependencies.
 */

import * as cron from 'node-cron';

interface SimpleTask {
  id: string;
  name: string;
  schedule: string;
  enabled: boolean;
  runCount: number;
  lastRun?: Date;
}

class SimpleScheduledTaskService {
  private tasks: Map<string, SimpleTask> = new Map();
  private cronJobs: Map<string, cron.ScheduledTask> = new Map();

  registerTask(id: string, name: string, schedule: string, taskFn: () => Promise<void>): void {
    const task: SimpleTask = {
      id,
      name,
      schedule,
      enabled: false,
      runCount: 0
    };

    this.tasks.set(id, task);

    const cronJob = cron.schedule(schedule, async () => {
      if (task.enabled) {
        try {
          console.log(`🚀 Executing: ${task.name}`);
          await taskFn();
          task.runCount++;
          task.lastRun = new Date();
          console.log(`✅ Completed: ${task.name}`);
        } catch (error) {
          console.error(`❌ Failed: ${task.name}`, error);
        }
      }
    });

    this.cronJobs.set(id, cronJob);
    console.log(`📝 Registered task: ${name}`);
  }

  enableTask(id: string): void {
    const task = this.tasks.get(id);
    const cronJob = this.cronJobs.get(id);
    
    if (task && cronJob) {
      task.enabled = true;
      if (!cronJob.getStatus()) {
        cronJob.start();
      }
      console.log(`▶️  Enabled task: ${task.name}`);
    }
  }

  disableTask(id: string): void {
    const task = this.tasks.get(id);
    const cronJob = this.cronJobs.get(id);
    
    if (task && cronJob) {
      task.enabled = false;
      cronJob.stop();
      console.log(`⏸️  Disabled task: ${task.name}`);
    }
  }

  getTaskStatuses(): SimpleTask[] {
    return Array.from(this.tasks.values());
  }

  stop(): void {
    for (const cronJob of this.cronJobs.values()) {
      cronJob.stop();
    }
    console.log('🛑 All tasks stopped');
  }
}

async function demonstrateSimpleScheduledTasks() {
  console.log('⏰ Simple Scheduled Tasks Demo\n');

  const taskService = new SimpleScheduledTaskService();

  try {
    // 1. Register tasks
    console.log('1. Registering Tasks:');
    console.log('====================');

    let bankSyncCount = 0;
    taskService.registerTask(
      'bank-sync',
      'Bank Synchronization',
      '*/5 * * * * *', // Every 5 seconds for demo
      async () => {
        bankSyncCount++;
        console.log(`   💳 Syncing bank transactions... (sync #${bankSyncCount})`);
        
        // Simulate sync work
        await new Promise(resolve => setTimeout(resolve, 1000));
        
        // Simulate random success/failure
        if (Math.random() < 0.8) {
          const imported = Math.floor(Math.random() * 10) + 1;
          console.log(`   ✅ Imported ${imported} transactions`);
        } else {
          throw new Error('Bank API temporarily unavailable');
        }
      }
    );

    let healthCheckCount = 0;
    taskService.registerTask(
      'health-check',
      'System Health Check',
      '*/10 * * * * *', // Every 10 seconds for demo
      async () => {
        healthCheckCount++;
        console.log(`   🏥 Performing health check... (check #${healthCheckCount})`);
        
        const memoryUsage = process.memoryUsage();
        const heapUsedMB = Math.round(memoryUsage.heapUsed / 1024 / 1024);
        
        console.log(`   📊 Memory usage: ${heapUsedMB}MB`);
        console.log(`   ⏱️  Uptime: ${Math.round(process.uptime())}s`);
      }
    );

    let cleanupCount = 0;
    taskService.registerTask(
      'cleanup',
      'Data Cleanup',
      '*/15 * * * * *', // Every 15 seconds for demo
      async () => {
        cleanupCount++;
        console.log(`   🧹 Cleaning up old data... (cleanup #${cleanupCount})`);
        
        // Simulate cleanup work
        await new Promise(resolve => setTimeout(resolve, 500));
        
        console.log(`   ✅ Cleaned up old records`);
      }
    );

    // 2. Show initial task statuses
    console.log('\n2. Initial Task Status:');
    console.log('=======================');
    
    const initialStatuses = taskService.getTaskStatuses();
    initialStatuses.forEach(task => {
      console.log(`📋 ${task.name}: ${task.enabled ? 'ENABLED' : 'DISABLED'}`);
      console.log(`   Schedule: ${task.schedule}`);
      console.log(`   Runs: ${task.runCount}`);
    });

    // 3. Enable tasks and let them run
    console.log('\n3. Enabling Tasks:');
    console.log('==================');
    
    taskService.enableTask('bank-sync');
    taskService.enableTask('health-check');
    
    console.log('\n⏳ Letting tasks run for 30 seconds...\n');
    
    // Let tasks run for 30 seconds
    await new Promise(resolve => setTimeout(resolve, 30000));

    // 4. Enable cleanup task
    console.log('\n4. Enabling Cleanup Task:');
    console.log('=========================');
    
    taskService.enableTask('cleanup');
    
    console.log('\n⏳ Running all tasks for 20 more seconds...\n');
    
    // Run all tasks for 20 more seconds
    await new Promise(resolve => setTimeout(resolve, 20000));

    // 5. Show final statistics
    console.log('\n5. Final Task Statistics:');
    console.log('=========================');
    
    const finalStatuses = taskService.getTaskStatuses();
    finalStatuses.forEach(task => {
      console.log(`📊 ${task.name}:`);
      console.log(`   Status: ${task.enabled ? 'ENABLED' : 'DISABLED'}`);
      console.log(`   Total runs: ${task.runCount}`);
      if (task.lastRun) {
        console.log(`   Last run: ${task.lastRun.toISOString()}`);
      }
      console.log();
    });

    // 6. Demonstrate task management
    console.log('6. Task Management:');
    console.log('==================');
    
    console.log('Disabling bank sync task...');
    taskService.disableTask('bank-sync');
    
    console.log('⏳ Running remaining tasks for 10 seconds...\n');
    await new Promise(resolve => setTimeout(resolve, 10000));
    
    console.log('✅ Task management demo completed');

    // 7. Features summary
    console.log('\n7. Scheduled Tasks Features:');
    console.log('============================');
    console.log('✅ Cron-based task scheduling');
    console.log('✅ Task registration and management');
    console.log('✅ Enable/disable task control');
    console.log('✅ Task execution monitoring');
    console.log('✅ Error handling and logging');
    console.log('✅ Runtime statistics tracking');
    console.log('✅ Flexible scheduling expressions');
    console.log('✅ Graceful task shutdown');

    console.log('\n⏰ Simple scheduled tasks demo completed successfully!');

  } finally {
    taskService.stop();
  }
}

// Run the demo if this file is executed directly
if (require.main === module) {
  demonstrateSimpleScheduledTasks().catch(console.error);
}

export { demonstrateSimpleScheduledTasks };