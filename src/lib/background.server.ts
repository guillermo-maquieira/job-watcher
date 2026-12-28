// Scheduled callers stop waiting after a few seconds. On the published site the work is handed
// to the runtime to finish after the response; in the dev server it is simply awaited.
type WorkersModule = { waitUntil?: (work: Promise<unknown>) => void };

export async function respondAndFinish(work: Promise<unknown>): Promise<Response> {
  const specifier = "cloudflare:workers";
  let workers: WorkersModule | null = null;
  try {
    workers = (await import(/* @vite-ignore */ specifier)) as WorkersModule;
  } catch {
    workers = null;
  }
  if (workers?.waitUntil) {
    try {
      workers.waitUntil(work.catch((cause: unknown) => console.error("background work failed", cause)));
      return Response.json({ started: true }, { status: 202 });
    } catch (cause) {
      console.error("could not hand work to the runtime", cause);
    }
  }
  try {
    return Response.json(await work);
  } catch (cause) {
    console.error("scheduled work failed", cause);
    return new Response("Scheduled work failed", { status: 500 });
  }
}
