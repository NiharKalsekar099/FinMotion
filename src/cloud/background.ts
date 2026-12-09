import {after} from 'next/server';
import type {StudioStorage} from './storage';
import {executeStudioRun} from './orchestrator';

export function scheduleBackgroundStudioRun(storage: StudioStorage, projectId: string, runId: string) {
  const job = async () => {
    try {
      await executeStudioRun({storage, projectId, runId});
    } catch (err) {
      console.error(`[FinMotion Run ${runId}] failed:`, (err as Error).message);
    }
  };

  try {
    after(job);
  } catch {
    // Fallback when invoked directly in unit tests outside a Next.js request context
    void job();
  }
}
