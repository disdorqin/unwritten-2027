import { readFileSync, writeFileSync } from 'node:fs';
import { detectTimingCapabilities } from '../../../../src/client/engine/diagnostics/q2/capabilities';
import { FrameWindow, type FrameTimingInput } from '../../../../src/client/engine/diagnostics/q2/frame-window';
import { StageWindow, type BudgetSummaryInput, type StageSample } from '../../../../src/client/engine/diagnostics/q2/stage-window';
import { formatLocalReport } from '../../../../src/client/engine/diagnostics/q2/report';

interface ReportInput {
  source: string;
  buildId?: string;
  manifestRevision?: string;
  software?: boolean | null;
  device?: unknown;
  samples: FrameTimingInput[];
  stages?: StageSample[];
  budget?: BudgetSummaryInput;
}

function fail(message: string): never {
  throw new Error(message);
}

export function render(input: ReportInput): string {
  if (typeof input.source !== 'string' || input.source.length === 0) fail('input.source is required');
  if (!Array.isArray(input.samples)) fail('input.samples must be an array');
  const frames = new FrameWindow(1200);
  for (const sample of input.samples) frames.record(sample);
  const stages = new StageWindow();
  for (const sample of input.stages ?? []) stages.recordStage(sample);
  if (input.budget) stages.ingestBudgetSummary(input.budget);
  const capabilities = detectTimingCapabilities({ device: input.device, windowLike: {} });
  const report = formatLocalReport({
    frame: frames.summary(),
    stage: stages.summary(),
    capabilities,
    software: input.software,
    buildId: input.buildId,
    manifestRevision: input.manifestRevision,
  });
  return `source=${input.source}\n${report}\n`;
}

const inputPath = process.argv[2];
if (inputPath) {
  const input = JSON.parse(readFileSync(inputPath, 'utf8')) as ReportInput;
  const report = render(input);
  const outputPath = process.argv[3];
  if (outputPath) writeFileSync(outputPath, report, 'utf8');
  else process.stdout.write(report);
}
