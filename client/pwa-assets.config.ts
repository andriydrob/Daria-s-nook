import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config'

// Generates favicon.ico, pwa-64/192/512, maskable-512 and apple-touch-icon-180 from public/icon.svg.
// Run: npm run icons
export default defineConfig({
  preset: {
    ...minimal2023Preset,
    // Icon is already full-bleed, so no transparent frame around it
    transparent: { ...minimal2023Preset.transparent, padding: 0 },
    // Background matches the icon's cream so padded variants blend in
    maskable: { ...minimal2023Preset.maskable, resizeOptions: { background: '#FBF5EC' } },
    apple: { ...minimal2023Preset.apple, resizeOptions: { background: '#FBF5EC' } },
  },
  images: ['public/icon.svg'],
})
