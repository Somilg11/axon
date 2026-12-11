import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'axon',
    short_name: 'axon',
    description: 'Your customer support workspace.',
    start_url: '/',
    display: 'standalone',
    background_color: '#08070b',
    theme_color: '#7955d9',
    icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
  }
}
