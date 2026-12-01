import { Injectable } from '@nestjs/common';
import type { ProspectCard, SourcedField } from '@contactflow/types';

const WEIGHT: Record<string, number> = {
  official: 22,
  social: 16,
  directory: 14,
  aggregated: 10,
  inferred: 6,
};

function fieldScore<T>(field: SourcedField<T>): number {
  if (field.value === null || field.value === '') return 0;
  const t = field.sourceType ?? 'inferred';
  return WEIGHT[t] ?? WEIGHT.inferred;
}

export type ScoreCardHunterOpts = {
  hunterEmailConfidence?: number | null;
  hunterVerificationStatus?: string | null;
};

@Injectable()
export class ScoringService {
  scoreCard(
    card: ProspectCard,
    hunter?: ScoreCardHunterOpts | null,
  ): { score: number; label: string } {
    const parts = [
      fieldScore(card.fullName),
      fieldScore(card.jobTitle),
      fieldScore(card.company),
      fieldScore(card.department),
      fieldScore(card.linkedIn),
      fieldScore(card.companyWebsite),
      fieldScore(card.email),
      fieldScore(card.phone),
      fieldScore(card.officeAddress),
      fieldScore(card.personalEmail),
      fieldScore(card.personalPhone),
      fieldScore(card.personalAddress),
    ];
    const raw = parts.reduce((a, b) => a + b, 0);
    const presenceBonus = Math.min(
      18,
      (card.onlinePresences?.length ?? 0) * 4,
    );
    let hunterBonus = 0;
    if (hunter?.hunterVerificationStatus?.toLowerCase() === 'valid') {
      hunterBonus = 12;
    } else if (
      hunter?.hunterEmailConfidence != null &&
      hunter.hunterEmailConfidence >= 85
    ) {
      hunterBonus = 8;
    } else if (
      hunter?.hunterEmailConfidence != null &&
      hunter.hunterEmailConfidence >= 65
    ) {
      hunterBonus = 4;
    }
    const score = Math.min(100, Math.round(raw + presenceBonus + hunterBonus));

    let label: string;
    if (score >= 80) label = 'Très fiable';
    else if (score >= 60) label = 'Fiable';
    else if (score >= 40) label = 'À vérifier';
    else label = 'Faible confiance';

    return { score, label };
  }
}
