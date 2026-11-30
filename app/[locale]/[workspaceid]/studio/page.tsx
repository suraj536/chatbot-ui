import { AdStudio } from "@/components/adcraft/ad-studio"
import {
  resolveDefaultCopyModel,
  resolveDefaultCopyProvider
} from "@/types/adcraft"

export const dynamic = "force-dynamic"

export default function StudioPage({
  params
}: {
  params: { workspaceid: string }
}) {
  const workspaceId = params?.workspaceid || ""
  const defaultCopyProvider = resolveDefaultCopyProvider()
  const defaultCopyModel = resolveDefaultCopyModel(defaultCopyProvider)

  return (
    <AdStudio
      workspaceId={workspaceId}
      defaultCopyProvider={defaultCopyProvider}
      defaultCopyModel={defaultCopyModel}
    />
  )
}
