import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Axon',
    short_name: 'Axon',
    description: 'Support bots that cite your published policy.',
    start_url: '/',
    display: 'standalone',
    background_color: '#080615',
    theme_color: '#080615',
    icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
  }
}
