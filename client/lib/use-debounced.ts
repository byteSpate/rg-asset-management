import { useEffect, useState } from "react"

/** The value, `ms` after it last changed. Keeps a search box from sending a request per key. */
export function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value)
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms)
    return () => clearTimeout(id)
  }, [value, ms])
  return v
}
