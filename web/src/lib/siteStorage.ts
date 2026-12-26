/** Whether this browser lets the site keep anything in localStorage. */
export function storageWorks(): boolean {
  const key = 'desk-probe'
  try {
    localStorage.setItem(key, '1')
    localStorage.removeItem(key)
    return true
  } catch {
    return false
  }
}
