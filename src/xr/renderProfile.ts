import type { QualityTier } from '../app/quality'

const STANDALONE_SCALE = 0.85

// Flat-screen DPR does not constrain the XR framebuffer. Standalone headsets
// allocate stereo color/depth targets at entry, in addition to resident city
// assets. In three r180, antialias also creates a 4x MSAA projection target.
export const xrRenderProfile = (tier: QualityTier, questBrowser: boolean, requestedScale: string | null = null) => {
  const standalone = questBrowser || tier === 'quest'
  // 0.85 of the runtime's reference resolution was chosen in the headset by
  // toming (2026-12-24) over 1.0 and 0.8. Quest 3S, fps at arrival / cafe /
  // Old Town / overlook: 1.0 gives 55/57/64/59, 0.85 62/60/70/62, 0.8
  // 72/62/73/64; below 0.8 the CPU is the limit. Keep the standalone context
  // free of MSAA. ?xrScale= (0.7 to 1) overrides it after a reload; native XR
  // targets cannot be resized during a session.
  const scale = Number(requestedScale)
  const standaloneScale = Number.isFinite(scale) && scale >= 0.7 && scale <= 1 ? scale : STANDALONE_SCALE
  return {
    name: standalone ? 'standalone' : 'default',
    antialias: !standalone,
    framebufferScale: standalone ? standaloneScale : 1,
    foveation: 1
  } as const
}
