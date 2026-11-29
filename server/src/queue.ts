import { Queue } from "bullmq";
import { connection } from "./redis.ts";

export const pingQueue = new Queue("ping-queue", { connection });
