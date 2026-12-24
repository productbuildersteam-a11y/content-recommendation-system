const base = process.env.NEXT_PUBLIC_API_URL + "/admin/";
let pending: Promise<any> | undefined;
export async function api(
  path: string,
  method = "GET",
  body?: unknown,
  retry = true,
  signal?: AbortSignal,
): Promise<any> {
  const response = await fetch(base + path, {
    method,
    signal,
    credentials: "include",
    headers: { "Content-Type": "application/json", "X-Admin-Request": "1" },
    body: JSON.stringify(body),
  });
  if (response.status === 401 && retry && !path.startsWith("auth/login")) {
    pending ??= api("auth/refresh", "POST", undefined, false).finally(() => {
      pending = undefined;
    });
    await pending;
    return api(path, method, body, false, signal);
  }
  const result = await response.json();
  if (
    response.status === 401 &&
    path === "auth/refresh" &&
    location.pathname !== "/login"
  )
    location.replace("/login");
  if (!response.ok) throw Error(result.error || "Request failed");
  return result.data;
}
