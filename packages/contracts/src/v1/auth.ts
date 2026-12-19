import { z } from 'zod'

export const registerAccount = z
  .object({
    name: z.string().trim().min(2).max(100),
    email: z.string().trim().email().max(254),
    password: z.string().min(12).max(128),
    organizationName: z.string().trim().min(2).max(120),
    dataRegion: z.enum(['IN', 'EU', 'US']),
  })
  .strict()
export type RegisterAccount = z.infer<typeof registerAccount>

export const profile = z.object({
  id: z.string(),
  name: z.string().nullable(),
  email: z.string().email(),
})
export type Profile = z.infer<typeof profile>
