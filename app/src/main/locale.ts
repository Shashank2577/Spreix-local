import { app } from 'electron'
import { matchLocale } from '../shared/i18n'

/** The computer's language, among Spreix Local's. SPREIX_SYSTEM_LANGUAGES stands in for the computer's list (tests) */
export const systemLocale = () => matchLocale(process.env.SPREIX_SYSTEM_LANGUAGES?.split(',') ?? app.getPreferredSystemLanguages())

/** the computer's region and languages as it gives them ("en-IN,en-IN,hi-IN"), for defaults that follow where it is */
export const systemLocales = (): string => { try { return [app.getSystemLocale(), ...app.getPreferredSystemLanguages()].join(',') } catch { return '' } }
