/**
 * Runs a request with a time limit: settles as `run` does, or rejects after `ms` or as soon as `stop` is aborted. The signal
 * alone is not enough: the bot check (botid) holds a request back until its own script answers, and until then nothing
 * listens to the signal.
 */
export function withTimeLimit<T>(ms: number, run: (signal: AbortSignal) => Promise<T>, stop?: AbortSignal): Promise<T> {
  const own = new AbortController()
  let end = () => {}
  const limit = new Promise<never>((_, reject) => {
    const give = (why: string) => {
      own.abort()
      reject(new Error(why))
    }
    const onStop = () => give('stopped')
    const timer = setTimeout(() => give('timeout'), ms)
    end = () => {
      clearTimeout(timer)
      stop?.removeEventListener('abort', onStop)
    }
    if (stop?.aborted) onStop()
    else stop?.addEventListener('abort', onStop)
  })
  return Promise.race([limit, run(own.signal)]).finally(() => end())
}
