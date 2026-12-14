export interface ApiRequest {
  params: Record<string, string>;
  query: URLSearchParams;
  /** The parsed JSON body; rejects with a 400 ApiError when it is not JSON. */
  json(maxBytes?: number): Promise<unknown>;
}

export interface ApiReply {
  status: number;
  body?: unknown;
  headers?: Record<string, string>;
}

export type ApiHandler = (request: ApiRequest) => Promise<ApiReply>;

/** An error a handler throws to answer with a status and an error code. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export function errorReply(status: number, code: string, message: string): ApiReply {
  return { status, body: { error: { code, message } } };
}

interface Route {
  method: string;
  segments: string[];
  handler: ApiHandler;
}

export type RouteMatch =
  | { kind: "found"; handler: ApiHandler; params: Record<string, string> }
  | { kind: "method-not-allowed" }
  | { kind: "not-found" };

/** Matches "/a/:b/c" style path templates; ":name" segments become params. */
export class Router {
  private readonly routes: Route[] = [];

  on(method: string, template: string, handler: ApiHandler): this {
    this.routes.push({ method, segments: split(template), handler });
    return this;
  }

  match(method: string, pathname: string): RouteMatch {
    const segments = split(pathname);
    let pathMatched = false;
    for (const route of this.routes) {
      const params = matchSegments(route.segments, segments);
      if (!params) continue;
      if (route.method === method) return { kind: "found", handler: route.handler, params };
      pathMatched = true;
    }
    return pathMatched ? { kind: "method-not-allowed" } : { kind: "not-found" };
  }
}

function split(path: string): string[] {
  return path.split("/").filter(Boolean);
}

function matchSegments(template: string[], actual: string[]): Record<string, string> | null {
  if (template.length !== actual.length) return null;
  const params: Record<string, string> = {};
  for (const [i, part] of template.entries()) {
    const value = actual[i] ?? "";
    if (part.startsWith(":")) {
      try {
        params[part.slice(1)] = decodeURIComponent(value);
      } catch {
        return null;
      }
    } else if (part !== value) {
      return null;
    }
  }
  return params;
}
