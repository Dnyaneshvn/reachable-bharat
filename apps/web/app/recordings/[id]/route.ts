import { recording, recordingList } from "@/lib/run/recordings.ts";

/** A recorded search as JSON, made while building, so that the workspace can play one with the backend down. */
export const dynamic = "force-static";
export const dynamicParams = false;
export const generateStaticParams = async () => (await recordingList()).filter((r) => r.whole).map(({ id }) => ({ id }));

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  return Response.json(await recording((await params).id));
}
