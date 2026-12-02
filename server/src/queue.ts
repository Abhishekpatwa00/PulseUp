import { Queue } from "bullmq";
import { connection } from "./redis.ts";

export const pingQueue = new Queue("ping-queue", {
  connection,
  defaultJobOptions: {
    // Delete successful ping jobs from Redis immediately after they finish
    removeOnComplete: true,
    // Keep only the last 50 failed jobs for debugging, auto-prune the rest
    removeOnFail: { count: 50 },
  },
});
