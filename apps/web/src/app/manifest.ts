import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Axon',
    short_name: 'Axon',
    description: 'Support bots that cite your published policy.',
    start_url: '/',
    display: 'standalone',
    background_color: '#21153d',
    theme_color: '#21153d',
    icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
  }
}
