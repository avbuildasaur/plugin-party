const REQUEST_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const JOB_ID = /^[A-Za-z0-9_-]{1,80}$/;

/** A wallet link may name a server row. It may not name an amount or a person. */
export function payLink(search: string): { requestId: string | null; jobId: string | null } {
  const params = new URLSearchParams(search);
  const requestId = params.get("request") ?? "";
  const jobId = params.get("job") ?? "";
  return {
    requestId: REQUEST_ID.test(requestId) ? requestId : null,
    jobId: JOB_ID.test(jobId) ? jobId : null,
  };
}
