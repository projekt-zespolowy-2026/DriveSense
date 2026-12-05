import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"

type PlaceholderSectionProps = {
  title: string
}

export function PlaceholderSection({ title }: PlaceholderSectionProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
          Do uzupełnienia
        </div>
      </CardContent>
    </Card>
  )
}
