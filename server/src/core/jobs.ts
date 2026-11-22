export interface JobResult {
  summary: string
}

type Job = () => Promise<JobResult>
const jobs = new Map<string, Job>()

/** Later phases register warranty reminders, the stuck digest, useful-life ending. */
export function registerJob(name: string, run: Job): void {
  jobs.set(name, run)
}

export function getJob(name: string): Job | undefined {
  return jobs.get(name)
}
