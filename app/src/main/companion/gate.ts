import { phoneCompanionOn } from '../../shared/companion'

/** Whether to start the companion at all: never while the flag is off; in fake mode only when a test asks for it */
export const companionWanted = (env: Record<string, string | undefined>, fake: boolean): boolean =>
  phoneCompanionOn(env) && (!fake || env.SPREIX_FAKE_COMPANION === '1')
