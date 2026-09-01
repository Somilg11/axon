import Link from 'next/link'
import { Button } from '@/components/ui/button'

export default function NotFound() {
  return (
    <div className="flex min-h-dvh items-center justify-center p-6">
      <div className="text-center">
        <p className="text-muted-foreground tabular font-mono text-[11px]">404</p>
        <h1 className="mt-2 text-[15px] font-medium">Page not found</h1>
        <p className="text-muted-foreground mt-1 text-[13px]">
          The page you are looking for does not exist.
        </p>
        <Button asChild size="sm" variant="secondary" className="mt-4">
          <Link href="/">Back to dashboard</Link>
        </Button>
      </div>
    </div>
  )
}
