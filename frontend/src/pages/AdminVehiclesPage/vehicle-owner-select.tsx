import type { User } from "@/api/generated/model"
import { Label } from "@/components/ui/label"

export interface VehicleOwnerSelectProps {
  id: string
  value: string
  users?: readonly User[]
  currentOwnerId?: number | null
  disabled?: boolean
  error?: string
  onChange: (value: string) => void
}

export function VehicleOwnerSelect({
  id,
  value,
  users,
  currentOwnerId,
  disabled,
  error,
  onChange,
}: VehicleOwnerSelectProps) {
  const activeDrivers = (users ?? []).filter(
    (user) => user.role === "driver" && user.status === "active",
  )
  const currentOwner =
    currentOwnerId != null
      ? users?.find((user) => user.id === currentOwnerId)
      : undefined
  const showCurrentOwnerOption =
    currentOwnerId != null &&
    !activeDrivers.some((user) => user.id === currentOwnerId)

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>Właściciel</Label>
      <select
        id={id}
        value={value}
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        className="h-10 w-full min-w-0 border border-transparent border-b-input bg-transparent px-0 py-1 text-base transition-[color,border-color] outline-none focus-visible:border-b-ring disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm"
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">Nieprzypisany</option>
        {showCurrentOwnerOption && (
          <option value={String(currentOwnerId)}>
            {currentOwner
              ? currentOwner.email
              : `Użytkownik #${currentOwnerId}`}
          </option>
        )}
        {activeDrivers.map((user) => (
          <option key={user.id} value={String(user.id)}>
            {user.email}
          </option>
        ))}
      </select>
      {error && (
        <p id={`${id}-error`} className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
