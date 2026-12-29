const KEY = 'axon-theme'

/** Runs inline in <head>. Light is the default; storage can throw when it is blocked. */
export const THEME_SCRIPT = `try{if(localStorage.getItem('${KEY}')==='dark')document.documentElement.classList.add('dark')}catch{}`

/** Flips the workspace theme and remembers it in this browser. */
export function toggleTheme() {
  const dark = document.documentElement.classList.toggle('dark')
  try {
    localStorage.setItem(KEY, dark ? 'dark' : 'light')
  } catch {
    // The choice still applies to this visit.
  }
}
