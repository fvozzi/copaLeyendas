import type { Repository } from 'typeorm';
import type { PairRegistration } from '../registrations/pair-registration.entity';
import type { TournamentMatch } from './tournament-match.entity';
import { renderMatchResultCard, renderMatchLogoWatermark } from './match-result-card';
import { IsNull } from 'typeorm';
import { readMatchResultPhoto, removeMatchResultPhoto, storeMatchPhotoBuffer } from './match-result-photo-storage';

const pending = new Map<string, Promise<Buffer>>();
let queue = Promise.resolve();

function side(pair: PairRegistration, score: number) {
  return {
    team: pair.representingText?.trim() || pair.locality?.name || 'Pareja',
    players: [pair.playerOneName, pair.playerTwoName, pair.playerThreeName].filter(Boolean).join(' / '),
    score,
  };
}

// While both names coincide, the original is durable and the plate is pending.
// A photo request can resume publication after a process restart.
export function readPublishedPhoto(repository: Repository<TournamentMatch>, match: TournamentMatch) {
  const source = match.resultPhotoStoredName!;
  if (source !== match.resultSourcePhotoStoredName || match.homeScore == null || match.awayScore == null) {
    return readMatchResultPhoto(source);
  }
  const key = JSON.stringify([match.id, source, match.homeScore, match.awayScore]);
  const existing = pending.get(key);
  if (existing) return existing;
  const data = {
    home: side(match.homeRegistration!, match.homeScore),
    away: side(match.awayRegistration!, match.awayScore),
  };
  const criteria = { id: match.id, resultPhotoStoredName: source, resultSourcePhotoStoredName: source,
    homeScore: match.homeScore, awayScore: match.awayScore };
  return enqueue(key, async () => {
    const content = await renderMatchResultCard(await readMatchResultPhoto(source), data);
    const storedName = await storeMatchPhotoBuffer(content, '.jpg');
    try {
      const result = await repository.update(criteria, { resultPhotoStoredName: storedName, resultPhotoSize: content.length });
      if (result.affected === 0) await removeMatchResultPhoto(storedName);
    } catch (error) {
      await removeMatchResultPhoto(storedName);
      throw error;
    }
    return content;
  });
}

export function generateCleanPhoto(repository: Repository<TournamentMatch>, match: TournamentMatch) {
  const source = match.resultSourcePhotoStoredName!;
  const previous = match.resultCleanPhotoStoredName;
  return enqueue(JSON.stringify([match.id, source, 'logo']), async () => {
    const content = await renderMatchLogoWatermark(await readMatchResultPhoto(source));
    const storedName = await storeMatchPhotoBuffer(content, '.jpg');
    try {
      const result = await repository.update({
        id: match.id, resultSourcePhotoStoredName: source, resultCleanPhotoStoredName: previous ?? IsNull(),
      }, { resultCleanPhotoStoredName: storedName });
      if (result.affected === 0) await removeMatchResultPhoto(storedName);
    } catch (error) {
      await removeMatchResultPhoto(storedName);
      throw error;
    }
    return content;
  });
}

function enqueue(key: string, render: () => Promise<Buffer>) {
  const existing = pending.get(key);
  if (existing) return existing;
  const job = queue.then(render).finally(() => pending.delete(key));
  pending.set(key, job);
  queue = job.then(() => undefined, () => undefined);
  return job;
}
