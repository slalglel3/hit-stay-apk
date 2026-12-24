import type { Persona, PlayerState } from '../game/types';

export const AVATAR_URLS: Readonly<{ you: string } & Record<Persona, string>> = {
  you: './assets/avatar_you.webp',
  calculator: './assets/avatar_calc.webp',
  bluffer: './assets/avatar_bluff.webp',
  cautious: './assets/avatar_cautious.webp',
  aggressive: './assets/avatar_aggr.webp',
};

export function getPlayerAvatarUrl(
  player: Pick<PlayerState, 'isHuman' | 'persona'>,
): string {
  if (player.isHuman) {
    return AVATAR_URLS.you;
  }
  const persona = player.persona;
  if (persona && persona in AVATAR_URLS) {
    return AVATAR_URLS[persona];
  }
  return AVATAR_URLS.calculator;
}
