const CHECK_INTERVAL_MS = 3000
const REQUEST_TIMEOUT_MS = 8000

function notificationKey(menuPath: string) {
  return `cardapio:${menuPath}`
}

export function notifyMenuAvailability(menuPath: string, active: boolean) {
  const key = notificationKey(menuPath)
  try {
    const channel = new BroadcastChannel(key)
    channel.postMessage(active)
    channel.close()
  } catch {
    try {
      window.localStorage.setItem(key, String(active))
      window.localStorage.removeItem(key)
    } catch {
      // Browsers with restricted storage still check the server on the next interval.
    }
  }
}

export function watchMenuAvailability(menuPath: string, showingExperience = false) {
  const key = notificationKey(menuPath)
  let pending: AbortController | undefined
  let channel: BroadcastChannel | undefined
  let stopped = false

  async function check(immediate = false) {
    if (stopped || (!immediate && (document.hidden || pending))) return

    pending?.abort()
    const controller = new AbortController()
    pending = controller
    const timeout = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)

    try {
      const response = await fetch(`${menuPath}/status`, {
        cache: 'no-store',
        signal: controller.signal,
      })
      const status = response.ok ? await response.json() : null
      const unavailable = response.status === 404 || status?.isActive === false
      const experienceRemoved = showingExperience && status?.hasExperience === false

      if (!controller.signal.aborted && (unavailable || experienceRemoved)) {
        stopWatching()
        window.location.replace(menuPath)
      }
    } catch {
      // A failed request does not mean the team paused the menu. Retry on the next check.
    } finally {
      window.clearTimeout(timeout)
      if (pending === controller) pending = undefined
    }
  }

  const checkNow = () => void check(true)
  const checkWhenVisible = () => {
    if (!document.hidden) checkNow()
  }
  const checkAfterRestore = (event: PageTransitionEvent) => {
    if (event.persisted) checkWhenVisible()
  }
  const checkOnStorage = (event: StorageEvent) => {
    if (event.key === key && event.newValue !== null) checkNow()
  }

  try {
    channel = new BroadcastChannel(key)
    channel.addEventListener('message', checkNow)
  } catch {
    // The storage event and server checks also work without BroadcastChannel.
  }
  window.addEventListener('storage', checkOnStorage)
  window.addEventListener('pageshow', checkAfterRestore)
  document.addEventListener('visibilitychange', checkWhenVisible)
  const interval = window.setInterval(() => void check(), CHECK_INTERVAL_MS)

  function stopWatching() {
    stopped = true
    pending?.abort()
    channel?.close()
    window.clearInterval(interval)
    window.removeEventListener('storage', checkOnStorage)
    window.removeEventListener('pageshow', checkAfterRestore)
    document.removeEventListener('visibilitychange', checkWhenVisible)
  }

  checkWhenVisible()
  return stopWatching
}
