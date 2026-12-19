'use client'

import { useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowRight, Eye, EyeOff, Loader2, AlertCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Choice } from '@/components/ui/choice'
import { Separator } from '@/components/ui/separator'
import { AuthShell } from '@/components/marketing/auth-shell'
import styles from '@/components/marketing/landing.module.css'
import { TrazoIcon } from '@/components/marketing/trazo-icon'

/** Separate credential and MFA steps; session tokens never enter JavaScript storage. */
export function LoginForm({ signup = false }: { signup?: boolean }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [organizations, setOrganizations] = useState<Array<{ id: string; name: string }>>([])
  const [organization, setOrganization] = useState('')
  const [mfa, setMfa] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    const fields = new FormData(event.currentTarget)
    if (signup && fields.get('password') !== fields.get('confirmPassword')) {
      setError('Passwords do not match.')
      setBusy(false)
      return
    }
    try {
      const response = await fetch(mfa ? '/api/axon/auth/mfa' : '/api/session', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(
          mfa
            ? { code: fields.get('code') }
            : {
                email: String(fields.get('email') ?? '').trim(),
                password: fields.get('password'),
                ...(!signup && organization ? { organizationId: organization } : {}),
                ...(signup
                  ? {
                      intent: 'signup',
                      name: fields.get('name'),
                      organizationName: fields.get('organizationName'),
                      dataRegion: fields.get('dataRegion'),
                    }
                  : {}),
              },
        ),
      })
      const data = (await response.json()) as {
        status?: string
        detail?: string
        organizations?: Array<{ id: string; name: string }>
      }
      if (response.status === 300) {
        setOrganizations(data.organizations ?? [])
        setOrganization(data.organizations?.[0]?.id ?? '')
        return
      }
      if (!response.ok)
        throw new Error(data.detail ?? 'Sign-in failed. Check your email and password.')
      if (data.status === 'mfa_required') {
        setMfa(true)
        return
      }
      router.replace(signup ? '/dashboard?tour=1' : '/dashboard')
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cannot connect. Please try again.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <AuthShell>
      <Card className="rounded-none border-0 bg-transparent text-white shadow-none">
        <CardHeader className="items-center px-0 pb-7 pt-3 text-center">
          <div className="mb-6 flex size-14 items-center justify-center rounded-2xl border border-purple-300/70 bg-[#7955d9] text-white shadow-[inset_0_1px_0_#d3c2ff88,inset_0_-4px_0_#513398,0_0_0_4px_#141217]">
            <TrazoIcon name="mark" size={37} color="#fff" />
          </div>
          <p className="mb-3 font-mono text-[10px] tracking-[0.16em] text-purple-300">
            YOUR SUPPORT WORKSPACE
          </p>
          <CardTitle className="text-[27px] font-semibold tracking-[-0.04em]">
            {mfa ? 'Verify it’s you' : signup ? 'Create your workspace' : 'Welcome back'}
          </CardTitle>
          <CardDescription className="mt-2 text-sm leading-6">
            {mfa
              ? 'Enter the six-digit code from your authenticator app.'
              : signup
                ? 'A clearer picture of every customer issue starts here.'
                : 'Sign in and bring your support together.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="px-0">
          <form onSubmit={submit} className="space-y-5" aria-busy={busy}>
            {error && (
              <Alert variant="destructive">
                <AlertCircle />
                <AlertDescription role="alert">{error}</AlertDescription>
              </Alert>
            )}
            {mfa ? (
              <div className="space-y-2">
                <Label htmlFor="code">Authentication code</Label>
                <Input
                  id="code"
                  name="code"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  autoComplete="one-time-code"
                  required
                  autoFocus
                  className="h-11 tracking-[0.5em]"
                  aria-describedby="code-hint"
                />
                <p id="code-hint" className="text-muted-foreground text-xs">
                  Use the current code. Each code works once.
                </p>
              </div>
            ) : (
              <>
                {signup && (
                  <>
                    <div className="space-y-2">
                      <Label htmlFor="name">Full name</Label>
                      <Input
                        id="name"
                        name="name"
                        autoComplete="name"
                        required
                        minLength={2}
                        maxLength={100}
                        disabled={busy}
                        className="h-11"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="organizationName">Organization name</Label>
                      <Input
                        id="organizationName"
                        name="organizationName"
                        autoComplete="organization"
                        required
                        minLength={2}
                        maxLength={120}
                        disabled={busy}
                        className="h-11"
                      />
                    </div>
                  </>
                )}
                <div className="space-y-2">
                  <Label htmlFor="email">Work email</Label>
                  <Input
                    id="email"
                    name="email"
                    type="email"
                    placeholder="you@company.com"
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    maxLength={254}
                    required
                    disabled={busy}
                    className="h-11"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="password">Password</Label>
                  <div className="relative">
                    <Input
                      id="password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={signup ? 'new-password' : 'current-password'}
                      required
                      minLength={signup ? 12 : 1}
                      maxLength={signup ? 128 : 1024}
                      disabled={busy}
                      className="h-11 pr-12"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="absolute right-1 top-1.5"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      aria-pressed={showPassword}
                      onClick={() => setShowPassword((current) => !current)}
                    >
                      {showPassword ? <EyeOff /> : <Eye />}
                    </Button>
                  </div>
                </div>
                {signup && (
                  <>
                    <p className="text-muted-foreground text-xs">Use at least 12 characters.</p>
                    <div className="space-y-2">
                      <Label htmlFor="confirmPassword">Confirm password</Label>
                      <Input
                        id="confirmPassword"
                        name="confirmPassword"
                        type="password"
                        autoComplete="new-password"
                        required
                        minLength={12}
                        maxLength={128}
                        disabled={busy}
                        className="h-11"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Data region</Label>
                      <Choice
                        label="Data region"
                        value={organization || 'IN'}
                        onChange={setOrganization}
                        options={[
                          { value: 'IN', label: 'India' },
                          { value: 'EU', label: 'European Union' },
                          { value: 'US', label: 'United States' },
                        ]}
                        className="h-11 w-full"
                      />
                      <input type="hidden" name="dataRegion" value={organization || 'IN'} />
                      <p className="text-muted-foreground text-xs leading-5">
                        Your data region is permanent once the workspace is created.
                      </p>
                    </div>
                  </>
                )}
                {organizations.length > 0 && (
                  <div className="space-y-2">
                    <Label>Organization</Label>
                    <Choice
                      label="Organization"
                      value={organization}
                      onChange={setOrganization}
                      options={organizations.map((o) => ({ value: o.id, label: o.name }))}
                      className="w-full"
                    />
                  </div>
                )}
              </>
            )}
            <Button type="submit" disabled={busy} className={`${styles.authSubmit} h-11 w-full`}>
              {busy ? (
                <>
                  <Loader2 className="animate-spin" />
                  {mfa ? 'Verifying…' : signup ? 'Creating workspace…' : 'Signing in…'}
                </>
              ) : (
                <>
                  {mfa ? 'Verify and continue' : signup ? 'Create workspace' : 'Sign in'}
                  <ArrowRight />
                </>
              )}
            </Button>
          </form>
        </CardContent>
      </Card>
      <p className="mt-6 text-center text-sm text-zinc-400">
        {signup ? 'Already have a workspace?' : 'New to axon?'}{' '}
        <Button asChild variant="link" className="h-auto px-1 text-purple-300">
          <Link href={signup ? '/login' : '/signup'}>
            {signup ? 'Sign in' : 'Create a workspace'}
          </Link>
        </Button>
      </p>
      <Separator className="my-6" />
      <p className="text-center text-xs leading-6 text-zinc-500">
        {signup
          ? 'Your new workspace starts in shadow mode. No business action executes automatically.'
          : 'Your workspace administrator manages team access.'}
      </p>
      {!signup && process.env.NODE_ENV === 'development' && (
        <p className="mt-5 rounded-lg border border-dashed border-[#252525] p-3 text-center text-[11px] leading-5 text-zinc-500">
          Local demo: <code>owner@acme.test</code>
          <br />
          Password: <code>axon-dev-password</code>
        </p>
      )}
    </AuthShell>
  )
}
