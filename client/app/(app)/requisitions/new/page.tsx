"use client"

import { useMutation } from "@tanstack/react-query"
import { useRouter } from "next/navigation"
import { useState } from "react"
import { toast } from "sonner"

import { fieldErrorFrom, RequisitionForm } from "@/components/requisitions/requisition-form"
import { PageHeader } from "@/components/shell/page"
import { api } from "@/lib/api/app"
import { toastError } from "@/lib/api/errors"
import type { DraftBody } from "@/lib/api/types"
import { useToken } from "@/lib/auth/use-token"

export default function NewRequisitionPage() {
  const token = useToken()
  const router = useRouter()
  const [errors, setErrors] = useState({})
  const onError = (err: unknown) => {
    const fe = fieldErrorFrom(err)
    if (fe) setErrors(fe)
    else toastError(err)
  }
  const save = useMutation({
    mutationFn: async ({ body, send }: { body: DraftBody; send: boolean }) => {
      const { requisition } = await api.createRequisition(token, body)
      if (!send) return { r: requisition, sent: false, error: null as unknown }
      try {
        const s = await api.submitRequisition(token, requisition.id)
        return { r: s.requisition, sent: true, error: null as unknown }
      } catch (error) {
        // The draft is saved; tell the person why it could not go out yet.
        return { r: requisition, sent: false, error }
      }
    },
    onSuccess: ({ r, sent, error }) => {
      if (error) toastError(error)
      else toast.success(sent ? `${r.refNo} sent for department check` : "Draft saved")
      router.push(`/requisitions/${r.id}`)
    },
    onError,
  })
  return (
    <>
      <PageHeader title="New requisition" subtitle="One kind of item per requisition. Submitting turns it into a letter to the IT Manager." />
      <RequisitionForm
        busy={save.isPending}
        errors={errors}
        onSaveDraft={(body) => { setErrors({}); save.mutate({ body, send: false }) }}
        onSubmit={(body) => { setErrors({}); save.mutate({ body, send: true }) }}
      />
    </>
  )
}
