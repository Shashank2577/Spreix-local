/// <reference types="vite/client" />
import type { SpreixApi } from '../../shared/types'

declare global {
  interface Window { spreix: SpreixApi }
}
