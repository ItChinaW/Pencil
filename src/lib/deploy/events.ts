// src/lib/deploy/events.ts
export type DeployPhase =
  | 'resolve_account'
  | 'resolve_repo'
  | 'find_or_create_project'
  | 'trigger_build'
  | 'wait_build'
  | 'finalize';

export type BuildStageName = 'queued' | 'initialize' | 'clone_repo' | 'build' | 'deploy';
export type BuildStageStatus = 'idle' | 'active' | 'success' | 'failure' | 'canceled';

export type DeployEvent =
  | { kind: 'phase'; phase: DeployPhase; message: string; at: number }
  | {
      kind: 'build_stage';
      stage: BuildStageName;
      status: BuildStageStatus;
      deploymentId: string;
      at: number;
    }
  | { kind: 'log'; level: 'info' | 'warn'; message: string; at: number };

export interface DeployResult {
  url: string;
  projectName: string;
  deploymentId: string;
  environment: 'production' | 'preview';
}
