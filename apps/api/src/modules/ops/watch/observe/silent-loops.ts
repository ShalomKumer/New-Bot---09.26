import { OpsHeartbeatModel } from '../../heartbeat/heartbeat.model.js';
import {
  LOOP_SILENT_AFTER_MS,
  LOOPS_JUDGED_BY_THEIR_OWN_PULSE,
  OPS_LOOPS,
  type OpsLoop,
} from '../../ops.constants.js';
import { problemKeyOf, type Observation, type Problem } from '../problem.types.js';

/**
 * Which loops of the worker are silent. A loop with a fresh pulse is well. One without is silent only after this watch has itself seen
 * the whole silence: right after a start of the API there may be no pulse yet, or an old one, so the loop is neither - an alert that is
 * already open stays open, and none is opened.
 */
export const observeLoops = async ({
  now,
  watchingSince,
  loops = OPS_LOOPS,
}: {
  readonly now: Date;
  readonly watchingSince: Date;
  /** The loops this deployment runs: a development machine with no second copy configured does not watch for one. */
  readonly loops?: readonly OpsLoop[];
}): Promise<Observation> => {
  const rows = await OpsHeartbeatModel.find().lean();
  const found: Problem[] = [];
  const unsure: string[] = [];

  for (const loop of loops) {
    const limit = LOOP_SILENT_AFTER_MS[loop];
    const row = rows.find((candidate) => candidate.loop === loop);
    const beatAt = row?.beatAt?.getTime();
    if (beatAt !== undefined && now.getTime() - beatAt <= limit) continue;

    // The copy's pulse is judged on its own; with none at all, the silence starts when the loop first ran (`armedAt`, kept in the database, so
    // that restarting the API every few hours cannot keep it quiet), and only when even that is missing, when this watch started (a first
    // deploy is not an alarm).
    const quietSince = LOOPS_JUDGED_BY_THEIR_OWN_PULSE.includes(loop)
      ? (beatAt ?? row?.armedAt?.getTime() ?? watchingSince.getTime())
      : Math.max(beatAt ?? 0, watchingSince.getTime());
    const problem: Problem = { kind: 'loop_silent', loop };
    if (now.getTime() - quietSince > limit) found.push(problem);
    else unsure.push(problemKeyOf(problem));
  }

  return { found, unsure };
};
