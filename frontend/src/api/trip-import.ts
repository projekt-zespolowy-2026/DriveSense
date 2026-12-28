import { useMutation, useQueryClient } from "@tanstack/react-query"

import { getImportTripUrl, getListTripsQueryKey } from "@/api/generated"
import type { TripIngestResult } from "@/api/generated/model"
import type { ImportContentType } from "@/lib/trip-import"

import { apiFetch } from "./mutator"

export interface ImportTripFileInput {
  body: string
  contentType: ImportContentType
}

export function importTripFile({
  body,
  contentType,
}: ImportTripFileInput): Promise<TripIngestResult> {
  return apiFetch<TripIngestResult>(getImportTripUrl(), {
    method: "POST",
    headers: { "Content-Type": contentType },
    body,
  })
}

export function useImportTripFile() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: importTripFile,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: getListTripsQueryKey() })
    },
  })
}
