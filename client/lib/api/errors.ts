import { toast } from "sonner"

import { ApiError } from "./client"

/** One place mutation errors become a toast with the server's own message. */
export function toastError(err: unknown) {
  toast.error(err instanceof ApiError ? err.message : "Something went wrong. Try again.")
}
