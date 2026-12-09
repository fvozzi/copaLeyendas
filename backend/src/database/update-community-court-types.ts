import 'dotenv/config';
import 'reflect-metadata';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { CommunityCourtImportCandidate, parseCommunityCourtImportCsv, previewCandidate } from '../court-directory/court-directory-import.service';
import { CommunityCourt, CommunityCourtType } from '../court-directory/community-court.entity';
import dataSource from './data-source';

type CliOptions = { filePath: string; apply: boolean };

export function buildTypeUpdatePlan(candidates: CommunityCourtImportCandidate[], courts: CommunityCourt[]) {
  const updates = new Map<number, { court: CommunityCourt; candidate: CommunityCourtImportCandidate }>();
  const alreadyCorrect: CommunityCourtImportCandidate[] = [];
  const unmatched: Array<{ candidate: CommunityCourtImportCandidate; action: string; reasons: string[] }> = [];
  const conflicts: string[] = [];

  for (const candidate of candidates) {
    if (!candidate.courtType) {
      unmatched.push({ candidate, action: 'INVALID_TYPE', reasons: ['tipo_cancha debe ser TRINQUET o FRONTON.'] });
      continue;
    }
    const preview = previewCandidate(candidate, courts);
    if (preview.action !== 'EXISTING' || !preview.existing) {
      unmatched.push({ candidate, action: preview.action, reasons: preview.reasons });
      continue;
    }
    const court = courts.find((item) => item.id === preview.existing!.id)!;
    const previous = updates.get(court.id);
    if (previous && previous.candidate.courtType !== candidate.courtType) {
      conflicts.push(`${court.id} (${court.institutionName}): ${previous.candidate.courtType} / ${candidate.courtType}`);
      continue;
    }
    if (court.courtType === candidate.courtType) alreadyCorrect.push(candidate);
    else updates.set(court.id, { court, candidate });
  }
  return { updates: [...updates.values()], alreadyCorrect, unmatched, conflicts };
}

function parseArguments(args: string[]): CliOptions {
  const fileIndex = args.indexOf('--file');
  if (fileIndex < 0 || !args[fileIndex + 1]) throw new Error('Uso: --file <tipos.csv> [--apply]');
  return { filePath: resolve(args[fileIndex + 1]), apply: args.includes('--apply') };
}

async function run() {
  const options = parseArguments(process.argv.slice(2));
  const candidates = parseCommunityCourtImportCsv(await readFile(options.filePath, 'utf8'));
  await dataSource.initialize();
  try {
    const repository = dataSource.getRepository(CommunityCourt);
    const courts = await repository.find({ relations: { photos: true } });
    const plan = buildTypeUpdatePlan(candidates, courts);
    console.log(JSON.stringify({
      mode: options.apply ? 'apply' : 'dry-run',
      manifestRows: candidates.length,
      updates: plan.updates.length,
      alreadyCorrect: plan.alreadyCorrect.length,
      unmatched: plan.unmatched.length,
      conflicts: plan.conflicts.length,
    }, null, 2));

    if (plan.conflicts.length) {
      for (const conflict of plan.conflicts) console.error(`- Conflicto: ${conflict}`);
      throw new Error('No se aplicaron cambios porque hay tipos contradictorios para una misma cancha.');
    }
    if (plan.unmatched.length) {
      console.log('Registros no actualizables automáticamente:');
      for (const item of plan.unmatched) console.log(`- ${item.candidate.recordId} (${item.candidate.institutionName}): ${item.action}. ${item.reasons.join(' ')}`);
    }
    if (!options.apply) {
      console.log('Simulación terminada. Repetí el comando con --apply para guardar los tipos.');
      return;
    }

    await dataSource.transaction(async (manager) => {
      for (const { court, candidate } of plan.updates) {
        court.courtType = candidate.courtType;
        if (candidate.courtType === CommunityCourtType.TRINQUET) {
          court.frontonWallOrientation = null;
          court.frontonTambur = null;
          court.frontonHasCacerola = null;
          court.frontonBackType = null;
          court.frontonReboundMaterial = null;
        } else {
          court.trinquetShareMaterial = null;
          court.trinquetShareMaterialOther = null;
        }
        await manager.save(court);
      }
    });
    console.log(`Actualización terminada: ${plan.updates.length} tipos guardados.`);
  } finally {
    await dataSource.destroy();
  }
}

if (require.main === module) {
  run().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
